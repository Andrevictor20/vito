"""Vito Senso v3: MLP rasa (InputDim -> 64 ReLU -> K) + IDF + bigramas + 8 features multi-turno + 4 novos heads."""

from __future__ import annotations

import json
import math
import random
import struct
import sys
import zlib
from collections import Counter
from pathlib import Path
from typing import Any

import numpy as np

BASE_DIR = Path(__file__).resolve().parent
ROOT_DIR = BASE_DIR.parent.parent
sys.path.insert(0, str(BASE_DIR))

from features_ptbr import EMBED_DIM, NUM_FEATURES, extract_features_ptbr, tokenize_ptbr

MAGIC_V3 = b"VSNS"
VERSION_V3 = 3
HIDDEN_DIM = 64
CONTEXT_DIM = 8
CRITICAL_BIGRAMS = [
    "não marca", "nao marca", "só vê", "so ve", "dá pra", "da pra", "vale a pena",
    "semana que vem", "quanto sobra", "manda isso", "errou de novo", "não era isso",
    "nao era isso", "boleto vencendo", "agora comprar", "agenda verificar", "prefiro reunião",
    "prefiro reuniao", "meu sócio", "meu socio", "meu chefe", "cotação do", "cotacao do",
]
BIGRAM_DIM = len(CRITICAL_BIGRAMS)
INPUT_DIM_V3 = EMBED_DIM + NUM_FEATURES + CONTEXT_DIM + BIGRAM_DIM

HEAD_WEB_LABELS = ["no", "yes"]
HEAD_MEM_LABELS = ["no", "yes"]
HEAD_FRUST_LABELS = ["no", "yes"]
HEAD_TIER_LABELS = ["fast", "balanced", "reasoning"]

OUT_DATA = ROOT_DIR / "backend" / "data" / "models" / "vito_senso.bin"
OUT_CONFIG = ROOT_DIR / "backend" / "configs" / "models" / "vito_senso.bin"
PARITY_V3 = ROOT_DIR / "backend" / "internal" / "ai" / "minilaya" / "testdata" / "senso_v3_parity.json"


def extract_bigrams(text: str) -> np.ndarray:
    low = text.lower()
    vec = np.zeros(BIGRAM_DIM, dtype=np.float32)
    for i, bg in enumerate(CRITICAL_BIGRAMS):
        if bg in low:
            vec[i] = 1.0
    return vec


def embed_idf(text: str, token_to_id: dict[str, int], emb_int8: np.ndarray, emb_scales: np.ndarray, idf: np.ndarray) -> np.ndarray:
    tokens = tokenize_ptbr(text)
    acc = np.zeros(EMBED_DIM, dtype=np.float32)
    w_sum = 0.0
    for tok in tokens:
        idx = token_to_id.get(tok)
        if idx is not None:
            w = float(idf[idx])
            acc += emb_int8[idx].astype(np.float32) * emb_scales[idx] * w
            w_sum += w
    if w_sum > 0:
        acc /= w_sum
    norm = float(np.linalg.norm(acc))
    if norm > 1e-8:
        acc /= norm
    return acc


def build_v3_samples(rng: random.Random) -> list[dict[str, Any]]:
    samples: list[dict[str, Any]] = []
    web_pos = [
        "qual a cotação do dólar hoje?", "noticias recentes sobre tecnologia", "quem ganhou o jogo ontem?",
        "previsão do tempo em são paulo amanhã", "quanto tá o bitcoin agora?", "resultado das eleições hoje",
        "qual o preço do iphone 17 hoje", "últimas notícias do mercado financeiro", "como tá o trânsito agora na paulista",
        "cotacao dolar agora", "novidade do gemini hoje", "horario do filme no cinema hoje",
    ]
    mem_pos = [
        "prefiro reunião de manhã", "o Carlos é meu sócio", "meu aniversário é em maio",
        "não gosto de ligações depois das 19h", "a Isa é minha namorada", "moro perto da vila madalena",
        "sempre me lembra de beber água", "meu banco principal é o Inter", "meu chefe se chama Ricardo",
        "prefiro respostas mais curtas e diretas", "esse gasto é da empresa não conta", "sou vegetariano",
    ]
    frust_pos = [
        "não era isso que eu pedi", "errou de novo", "para de falar isso", "vc não entendeu nada",
        "que resposta ruim", "nao era esse evento", "tá errado, corrige aí", "já te falei isso antes",
        "esquece, fez errado de novo", "isso tá totalmente errado", "n era isso", "voce errou a data",
    ]
    fast_msgs = [
        "bom dia vito!", "oi, tudo bem?", "valeu!", "obrigado", "boa noite", "que horas são?",
        "ok, perfeito", "show, obrigado", "tudo certo por aí?", "beleza, combinado",
    ]
    balanced_msgs = [
        "o que tenho na agenda hoje?", "quanto gastei no mercado esse mês?", "lista minhas tarefas pendentes",
        "cria tarefa comprar café", "e semana que vem?", "quanto sobra?", "manda isso pro carlos",
        "poderia verificar minha agenda de amanhã?", "qual meu disponível por dia?", "resume meus gastos",
    ]
    reasoning_msgs = [
        "analisa meu saldo, faturas e agenda e me diz 2 prioridades pra hoje",
        "vale a pena comprar um notebook de 4500 agora considerando minhas faturas?",
        "compara meus gastos de alimentação e transporte e sugere onde cortar 20%",
        "se eu parcelar a viagem em 6x aperta o disponível por dia dos próximos meses?",
        "cruza minhas reuniões da semana com os prazos de entrega e reorganiza meu foco",
        "diagnostica por que meu cartão estourou o orçamento este mês",
    ]
    # Hard negatives: "agora + comprar" vs "agora + boleto vencendo", "agenda + verificar" vs "agenda + marca"
    hard_neg = [
        ("agora quero comprar um fone, vale a pena?", [0, 0, 0, 0, 0, 0, 0, 0], 0, 0, 0, 2),
        ("boleto vencendo agora, me lembra urgente", [0, 0, 0, 0, 0, 0, 0, 0], 0, 0, 0, 1),
        ("não marca reunião amanhã, só vê se tá livre", [1, 0, 0, 0, 0, 0, 0, 0], 0, 0, 0, 1),
        ("e semana que vem?", [1, 0, 0, 0, 0, 0, 0, 0.3], 0, 0, 0, 1),
        ("quanto sobra?", [0, 1, 0, 0, 0, 1, 0, 0.4], 0, 0, 0, 1),
        ("manda isso", [0, 0, 0, 1, 1, 0, 0, 0.5], 0, 0, 0, 1),
    ]

    def add(text: str, ctx: list[float], w: int, m: int, f: int, t: int, ch: str = "app_mobile") -> None:
        samples.append({"text": text, "ctx": ctx, "channel": ch, "web": w, "mem": m, "frust": f, "tier": t})

    channels = ["app_mobile", "voice", "whatsapp", "app_desktop"]
    for _ in range(90):
        for txt in web_pos:
            add(txt, [0.0]*8, 1, 0, 0, 1, rng.choice(channels))
        for txt in mem_pos:
            add(txt, [0.0]*8, 0, 1, 0, 0, rng.choice(channels))
        for txt in frust_pos:
            add(txt, [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.5], 0, 0, 1, 2, rng.choice(channels))
        for txt in fast_msgs:
            add(txt, [0.0]*8, 0, 0, 0, 0, rng.choice(channels))
        for txt in balanced_msgs:
            ctx = [0.0]*8
            if "semana que vem" in txt:
                ctx[0] = 1.0
            elif "quanto sobra" in txt:
                ctx[1] = 1.0
            add(txt, ctx, 0, 0, 0, 1, rng.choice(channels))
        for txt in reasoning_msgs:
            add(txt, [0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.2], 0, 0, 0, 2, rng.choice(channels))
        for txt, ctx, w, m, f, t in hard_neg:
            add(txt, ctx, w, m, f, t, rng.choice(channels))

    rng.shuffle(samples)
    return samples


def _softmax(z: np.ndarray) -> np.ndarray:
    s = z - np.max(z, axis=1, keepdims=True)
    e = np.exp(np.clip(s, -30, 30))
    return e / np.sum(e, axis=1, keepdims=True)


def train_mlp(x: np.ndarray, y: np.ndarray, num_classes: int, hidden: int = HIDDEN_DIM, epochs: int = 80, lr: float = 0.08, seed: int = 42) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    rng = np.random.default_rng(seed)
    n, d = x.shape
    w1 = (rng.standard_normal((hidden, d)) * math.sqrt(2.0 / d)).astype(np.float32)
    b1 = np.zeros(hidden, dtype=np.float32)
    w2 = (rng.standard_normal((num_classes, hidden)) * math.sqrt(2.0 / hidden)).astype(np.float32)
    b2 = np.zeros(num_classes, dtype=np.float32)
    y_oh = np.eye(num_classes, dtype=np.float32)[y]
    batch = 256
    l2 = 1e-4

    for _ in range(epochs):
        perm = rng.permutation(n)
        for i in range(0, n, batch):
            idx = perm[i : i + batch]
            xb, yb = x[idx], y_oh[idx]
            bs = float(len(idx))
            h_pre = xb @ w1.T + b1
            h = np.maximum(h_pre, 0.0)
            probs = _softmax(h @ w2.T + b2)
            dz2 = (probs - yb) / bs
            dw2 = dz2.T @ h + l2 * w2
            db2 = np.sum(dz2, axis=0)
            dh = dz2 @ w2
            dz1 = dh * (h_pre > 0.0).astype(np.float32)
            dw1 = dz1.T @ xb + l2 * w1
            db1 = np.sum(dz1, axis=0)
            w2 -= lr * dw2
            b2 -= lr * db2
            w1 -= lr * dw1
            b1 -= lr * db1
    return w1, b1, w2, b2


def eval_mlp(x: np.ndarray, w1: np.ndarray, b1: np.ndarray, w2: np.ndarray, b2: np.ndarray) -> np.ndarray:
    h = np.maximum(x @ w1.T + b1, 0.0)
    return _softmax(h @ w2.T + b2)


def write_senso_v3_bin(path: Path, vocab: list[str], emb_int8: np.ndarray, emb_scales: np.ndarray, idf: np.ndarray, heads: list[dict[str, Any]]) -> int:
    buf = bytearray()
    buf.extend(struct.pack("<HHHHHI", EMBED_DIM, NUM_FEATURES, CONTEXT_DIM, BIGRAM_DIM, HIDDEN_DIM, len(vocab)))
    for tok in vocab:
        raw = tok.encode("utf-8")
        buf.extend(struct.pack("<H", len(raw)))
        buf.extend(raw)
    buf.extend(np.asarray(idf, dtype="<f4").tobytes())
    buf.extend(np.asarray(emb_scales, dtype="<f4").tobytes())
    buf.extend(np.asarray(emb_int8, dtype=np.int8).tobytes())
    buf.extend(struct.pack("<H", len(heads)))
    for h in heads:
        nb = h["name"].encode("utf-8")
        labels = h["labels"]
        buf.extend(struct.pack("<HHH", len(nb), len(labels), INPUT_DIM_V3))
        buf.extend(nb)
        for lbl in labels:
            lb = lbl.encode("utf-8")
            buf.extend(struct.pack("<H", len(lb)))
            buf.extend(lb)
        for arr in (h["w1"], h["b1"], h["w2"], h["b2"]):
            buf.extend(np.asarray(arr, dtype="<f4").tobytes())
    payload = bytes(buf)
    crc = zlib.crc32(payload) & 0xFFFFFFFF
    header = MAGIC_V3 + struct.pack("<III", VERSION_V3, crc, len(payload))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(header + payload)
    return len(header) + len(payload)


def main() -> None:
    npz = np.load(BASE_DIR / "out" / "embeddings_int8.npz", allow_pickle=True)
    vocab = [str(v) for v in npz["vocab"].tolist()]
    emb_int8 = npz["emb_int8"]
    emb_scales = npz["emb_scales"]
    token_to_id = {t: i for i, t in enumerate(vocab)}

    rng = random.Random(2026)
    samples = build_v3_samples(rng)
    # Compute IDF from samples
    df = Counter()
    for s in samples:
        for t in set(tokenize_ptbr(s["text"])):
            df[t] += 1
    n_docs = len(samples) + 1
    idf = np.ones(len(vocab), dtype=np.float32)
    for tok, idx in token_to_id.items():
        idf[idx] = math.log((n_docs + 1.0) / (df.get(tok, 0) + 1.0)) + 1.0

    x = np.zeros((len(samples), INPUT_DIM_V3), dtype=np.float32)
    for i, s in enumerate(samples):
        emb = embed_idf(s["text"], token_to_id, emb_int8, emb_scales, idf)
        feats = extract_features_ptbr(s["text"], s["channel"])
        ctx = np.asarray(s["ctx"], dtype=np.float32)
        bg = extract_bigrams(s["text"])
        x[i] = np.concatenate([emb, feats, ctx, bg])

    split = int(len(samples) * 0.85)
    x_tr, x_te = x[:split], x[split:]
    heads_meta = [
        ("needs_web_search", HEAD_WEB_LABELS, "web"),
        ("memory_worthiness", HEAD_MEM_LABELS, "mem"),
        ("frustration_repair", HEAD_FRUST_LABELS, "frust"),
        ("model_tier", HEAD_TIER_LABELS, "tier"),
    ]
    heads = []
    report = {}
    for idx_h, (name, labels, key) in enumerate(heads_meta):
        y = np.asarray([s[key] for s in samples], dtype=np.int64)
        w1, b1, w2, b2 = train_mlp(x_tr, y[:split], len(labels), seed=100 + idx_h)
        preds = np.argmax(eval_mlp(x_te, w1, b1, w2, b2), axis=1)
        acc = float(np.mean(preds == y[split:]))
        report[name] = round(acc, 4)
        heads.append({"name": name, "labels": labels, "w1": w1, "b1": b1, "w2": w2, "b2": b2})
        print(f"Vito Senso v3 MLP head {name}: test_acc={acc:.4f}")

    sz = write_senso_v3_bin(OUT_DATA, vocab, emb_int8, emb_scales, idf, heads)
    write_senso_v3_bin(OUT_CONFIG, vocab, emb_int8, emb_scales, idf, heads)
    print(f"vito_senso.bin gravado ({sz} bytes / {sz/1024/1024:.2f} MB)")

    # Save 8 golden parity cases
    parity = []
    for i in range(8):
        s = samples[split + i]
        xi = x_te[i : i + 1]
        out_heads = {}
        for h in heads:
            probs = eval_mlp(xi, h["w1"], h["b1"], h["w2"], h["b2"])[0]
            out_heads[h["name"]] = {"label": h["labels"][int(np.argmax(probs))], "conf": round(float(np.max(probs)), 6)}
        parity.append({"text": s["text"], "channel": s["channel"], "ctx": s["ctx"], "heads": out_heads})
    PARITY_V3.parent.mkdir(parents=True, exist_ok=True)
    PARITY_V3.write_text(json.dumps(parity, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Parity v3 salvo em {PARITY_V3} | report={report}")


if __name__ == "__main__":
    main()
