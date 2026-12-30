#!/usr/bin/env python3
"""
Cliente de teste do Modo Live (Gemini 4 Live) fora do app.
Envia áudio PCM 16kHz real (gerado via espeak-ng + ffmpeg) ou texto para:
  wss://vito.rasppi.cloud/api/v1/voice/stream

Uso:
  VITO_JWT="<seu_jwt>" python3 scripts/test_live_ws.py
  VITO_JWT="<seu_jwt>" python3 scripts/test_live_ws.py --mode text "Qual meu saldo livre por dia?"
"""
import asyncio
import base64
import json
import math
import os
import struct
import subprocess
import sys
import tempfile
import websockets


DEFAULT_PROMPTS = [
    "Olá Vito, qual é o meu saldo livre por dia?",
    "Qual é a cotação do dólar hoje?",
    "Qual é a rota do MASP até o Aeroporto de Guarulhos?",
    "Quais são os meus últimos e-mails no Gmail?",
    "Quais são as minhas últimas conversas no WhatsApp?",
]


def synthesize_pcm16k(text: str) -> bytes:
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as wav_f:
        wav_path = wav_f.name
    try:
        subprocess.run(
            ["espeak-ng", "-v", "pt-br", "-s", "140", "-a", "200", "-w", wav_path, text],
            check=True,
        )
        proc = subprocess.run(
            [
                "ffmpeg", "-y", "-i", wav_path,
                "-f", "s16le", "-acodec", "pcm_s16le", "-ac", "1", "-ar", "16000",
                "pipe:1",
            ],
            check=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
        )
        return proc.stdout
    finally:
        if os.path.exists(wav_path):
            os.remove(wav_path)


def calc_rms_pcm16(data: bytes) -> float:
    n = len(data) // 2
    if n == 0:
        return 0.0
    samples = struct.unpack(f"<{n}h", data[: n * 2])
    return math.sqrt(sum(s * s for s in samples) / n)


async def run_live_test(url: str, jwt: str, prompts: list[str], mode: str) -> None:
    headers = {"Authorization": f"Bearer {jwt}"}
    print(f"Conectando em {url} (mode={mode})...")
    async with websockets.connect(url, additional_headers=headers) as ws:
        init = {
            "mode": "live",
            "trigger_source": "CLI_TEST",
            "timezone": "America/Sao_Paulo",
            "screen_context": "Chat",
            "thread_id": f"cli-live-{int(asyncio.get_event_loop().time())}",
            "voice": "Puck",
            "sample_rate": 16000,
        }
        await ws.send(json.dumps(init))

        ready = False
        for _ in range(10):
            raw = await asyncio.wait_for(ws.recv(), timeout=15)
            ev = json.loads(raw)
            print("<<", ev.get("type"), ev.get("text", "")[:100])
            if ev.get("type") == "LIVE_READY":
                ready = True
                break
            if ev.get("type") == "ERROR":
                raise RuntimeError(f"Servidor retornou erro: {ev}")
        if not ready:
            raise RuntimeError("Não recebeu LIVE_READY")

        for idx, prompt in enumerate(prompts, start=1):
            print(f"\n=== Turno {idx}: {prompt} ===")
            if mode == "text":
                await ws.send(json.dumps({"type": "TEXT", "text": prompt}))
            else:
                pcm = synthesize_pcm16k(prompt)
                print(f"PCM gerado: {len(pcm)} bytes, RMS={calc_rms_pcm16(pcm):.1f}")
                chunk_size = 1280  # 40ms @ 16kHz 16-bit mono
                for i in range(0, len(pcm), chunk_size):
                    chunk = pcm[i : i + chunk_size]
                    await ws.send(json.dumps({
                        "type": "AUDIO_CHUNK",
                        "audio_b64": base64.b64encode(chunk).decode("ascii"),
                        "sample_rate": 16000,
                    }))
                    await asyncio.sleep(0.04)
                await ws.send(json.dumps({"type": "AUDIO_END"}))

            audio_chunks = 0
            audio_bytes = 0
            bot_text = ""
            while True:
                raw = await asyncio.wait_for(ws.recv(), timeout=30)
                ev = json.loads(raw)
                t = ev.get("type")
                if t == "AUDIO":
                    audio_chunks += 1
                    audio_bytes += len(base64.b64decode(ev.get("audio_b64", "")))
                elif t == "USER_TRANSCRIPT":
                    print(f"  [USER {'interim' if ev.get('interim') else 'final'}] {ev.get('text')}")
                elif t == "BOT_TRANSCRIPT_DELTA":
                    bot_text += ev.get("text", "")
                elif t == "BOT_TRANSCRIPT":
                    print(f"  [VITO] {ev.get('text') or bot_text}")
                    bot_text = ""
                elif t == "TURN_METADATA":
                    print(f"  [META] {str(ev.get('summary', ''))[:160]}")
                elif t == "STATE_CHANGED":
                    print(f"  [STATE] {ev.get('text')}")
                    if ev.get("text") == "LISTENING" and (audio_chunks > 0 or bot_text == ""):
                        break
                elif t == "ERROR":
                    print(f"  [ERROR] {ev.get('text')}")
                    break

            print(f"  Resumo áudio recebido: {audio_chunks} chunks ({audio_bytes} bytes)")

        await ws.send(json.dumps({"type": "STOP"}))


def main() -> None:
    url = os.environ.get("VITO_WS_URL", "wss://vito.rasppi.cloud/api/v1/voice/stream")
    jwt = os.environ.get("VITO_JWT", "").strip()
    mode = "audio"
    args = sys.argv[1:]
    if "--mode" in args:
        i = args.index("--mode")
        mode = args[i + 1]
        args = args[:i] + args[i + 2 :]
    prompts = args if args else DEFAULT_PROMPTS

    if not jwt:
        pcm = synthesize_pcm16k(prompts[0])
        print(f"DRY-RUN (sem VITO_JWT): PCM 16kHz gerado com sucesso ({len(pcm)} bytes, RMS={calc_rms_pcm16(pcm):.1f})")
        print("Para testar contra produção, defina VITO_JWT=<seu_token> e execute novamente.")
        return

    asyncio.run(run_live_test(url, jwt, prompts, mode))


if __name__ == "__main__":
    main()
