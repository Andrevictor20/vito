"""Tokenizador subword determinístico, 24 features sintáticas PT-BR e codec binário vito_minilaya.bin (v1)."""

from __future__ import annotations

import re
import struct
import zlib
from pathlib import Path
from typing import Any

import numpy as np

MAGIC = b"MLYA"
FORMAT_VERSION = 1
EMBED_DIM = 256
NUM_FEATURES = 30
INPUT_DIM = EMBED_DIM + NUM_FEATURES

HEAD_TYPE_CHOICE = 1
HEAD_TYPE_SCORE = 2
HEAD_TYPE_NOUL = 3

_WORD_RE = re.compile(r"r\$|\d+(?:[.,:/-]\d+)*|[a-záéíóúâêôãõçü0-9]+|[%?]", re.UNICODE)

_NEGATIONS = ("não ", "nao ", "nunca ", "jamais ", "parei ", "cancelei ", "desisti ", "nem ", "sem ")
_TIME_TODAY = ("hj", "hoje", "agora", "nesse momento", "ainda hoje", "pra hoje")
_TIME_TOMORROW = ("amanhã", "amanha", "depois de amanhã", "depois de amanha")
_TIME_WEEK = ("semana", "segunda", "terça", "terca", "quarta", "quinta", "sexta", "sábado", "sabado", "domingo", "seg ", "sex ")
_QUESTION_WORDS = ("qual", "quais", "quanto", "quantos", "qto", "quando", "onde", "como", "quem", "por que", "por quê", "será", "sera", "o que", "o q")
_IMP_CREATE = ("marca ", "marque ", "agenda ", "agende ", "cria ", "crie ", "adiciona ", "adicione ", "anota ", "anote ", "bota ", "bote ", "lembra ", "lembre ")
_IMP_COMPLETE = ("conclui ", "conclua ", "finaliza ", "finalize ", "fecha ", "feche ", "marca como feita", "marque como feita", "complete ", "completa ")
_IMP_DELETE_SEND = ("cancela ", "cancele ", "exclui ", "exclua ", "apaga ", "apague ", "deleta ", "delete ", "manda ", "mande ", "envia ", "envie ", "responde ", "responda ")
_ANALYTICAL = ("analis", "planej", "compar", "economiz", "se cortasse", "vale a pena", "posso comprar", "melhor ", "por que", "por quê", "sugira", "sugest", "deveria", "prioriz", "estratég", "estrateg", "diagnost", "quanto posso")
_MULTI_CONN = (" e depois ", " e cria ", " e crie ", " e agenda ", " e agende ", " e envia ", " e envie ", " e manda ", " e mande ", " e avisa ", " e veja ", " considerando ")
_FINANCE_CUES = ("gasto", "gastei", "fatura", "cartão", "cartao", "nubank", "itaú", "itau", "saldo", "safe-to-spend", "limite", "orçamento", "orcamento", "pix", "boleto", "banco", "ifood", "mercado", "dinheiro", "reais", "r$")
_AGENDA_CUES = ("agenda", "compromiss", "reunião", "reuniao", "call", "dentista", "médico", "medico", "academia", "almoço", "almoco", "horário", "horario", "evento")
_TODO_CUES = ("tarefa", "pendência", "pendencia", "lista", "lembrete", "todo", "fazer", "comprar ", "pagar ")
_COMMS_CUES = ("whatsapp", "zap", "e-mail", "email", "gmail", "mensagem", "recado", "avisa", "responde")
_URGENCY_CUES = ("urgente", "agora", "imediato", "vencendo", "vence hoje", "atrasad", "atraso", "emergência", "emergencia", "crítico", "critico", "hoje", "daqui ")
_CLOCK_RE = re.compile(r"\b\d{1,2}\s?(?:h|:\d{2})\b")
_LONG_DIGITS_RE = re.compile(r"\d{10,}")
_NUMBER_RE = re.compile(r"\d+")
_ELLIPSIS_CUES = (
    " ele ", " ela ", " aquilo ", " lá ", " la ", " esse esquema ", " aquele esquema ",
    " o negócio ", " o negocio ", " aquele lance ", " esse lance ", " isso aí ", " isso ai ",
    " fecha isso ", " manda pra ele ", " manda pra ela ", " aquele ", " aquela ", " disso ", " nisso ",
)
_SLANG_CASUAL_CUES = (
    " mano ", " cara ", " véi ", " vei ", " bora ", " rola ", " suave ", " valeu ", " vlw ",
    " tá ", " ta ", " pra ", " blz ", " beleza ", " pfv ", " pls ", " kk", " rs",
    " fala ", " salve ", " e aí ", " eai ", " po ", " pô ", " tmj ", " show ", " top ",
)
_FORMAL_CUES = (
    " poderia ", " gostaria ", " por favor ", " por gentileza ", " prezado ", " solicito ",
    " gentileza ", " agradeço ", " agradeco ", " cordialmente ", " favor informar ",
)
_UNCERTAINTY_CUES = (
    " será que ", " sera que ", " o que você acha ", " o que vc acha ", " dá pra ", " da pra ",
    " vale a pena ", " qual melhor ", " tô na dúvida ", " to na duvida ", " acho que ", " será q ", " sera q ",
)


def tokenize_ptbr(text: str) -> list[str]:
    """Tokeniza texto em palavras e subwords determinísticos PT-BR replicáveis em Go."""
    lower = text.strip().lower()
    if not lower:
        return []
    tokens: list[str] = []
    for raw in _WORD_RE.findall(lower):
        tokens.append(raw)
        runes = list(raw)
        if len(runes) >= 5 and raw.isalpha():
            tokens.append("#p:" + "".join(runes[:4]))
            tokens.append("#s:" + "".join(runes[-4:]))
    return tokens


def extract_features_ptbr(text: str, channel: str = "app_mobile") -> np.ndarray:
    """Extrai o vetor determinístico float32[24] de micro-features sintáticas PT-BR."""
    lower = " " + text.strip().lower() + " "
    ch_lower = channel.strip().lower()
    feats = np.zeros(NUM_FEATURES, dtype=np.float32)

    feats[0] = 1.0 if any(k in lower for k in _NEGATIONS) else 0.0
    feats[1] = 1.0 if ("r$" in lower or "reais" in lower or "real" in lower) else 0.0
    feats[2] = 1.0 if ("%" in lower or "por cento" in lower) else 0.0
    feats[3] = 1.0 if _NUMBER_RE.search(lower) else 0.0
    feats[4] = 1.0 if _LONG_DIGITS_RE.search(re.sub(r"[\s.\-]", "", lower)) else 0.0
    feats[5] = 1.0 if any(k in lower for k in _TIME_TODAY) else 0.0
    feats[6] = 1.0 if any(k in lower for k in _TIME_TOMORROW) else 0.0
    feats[7] = 1.0 if any(k in lower for k in _TIME_WEEK) else 0.0
    feats[8] = 1.0 if _CLOCK_RE.search(lower) else 0.0
    feats[9] = 1.0 if "?" in lower else 0.0
    feats[10] = 1.0 if any(k in lower for k in _QUESTION_WORDS) else 0.0
    feats[11] = 1.0 if any(k in lower for k in _IMP_CREATE) else 0.0
    feats[12] = 1.0 if any(k in lower for k in _IMP_COMPLETE) else 0.0
    feats[13] = 1.0 if any(k in lower for k in _IMP_DELETE_SEND) else 0.0
    feats[14] = 1.0 if any(k in lower for k in _ANALYTICAL) else 0.0
    feats[15] = 1.0 if any(k in lower for k in _MULTI_CONN) else 0.0
    feats[16] = 1.0 if any(k in lower for k in _FINANCE_CUES) else 0.0
    feats[17] = 1.0 if any(k in lower for k in _AGENDA_CUES) else 0.0
    feats[18] = 1.0 if any(k in lower for k in _TODO_CUES) else 0.0
    feats[19] = 1.0 if any(k in lower for k in _COMMS_CUES) else 0.0
    feats[20] = 1.0 if any(k in lower for k in _URGENCY_CUES) else 0.0
    feats[21] = min(len(text.strip()) / 200.0, 1.0)
    feats[22] = min(len(text.strip().split()) / 35.0, 1.0)
    feats[23] = 1.0 if ("voice" in ch_lower or "whatsapp" in ch_lower) else 0.0
    punct_norm = " " + re.sub(r"[,.;:!?]", " ", text.strip().lower()) + " "
    feats[24] = 1.0 if any(k in punct_norm for k in _ELLIPSIS_CUES) else 0.0
    feats[25] = 1.0 if any(k in punct_norm for k in _SLANG_CASUAL_CUES) else 0.0
    feats[26] = 1.0 if any(k in punct_norm for k in _FORMAL_CUES) else 0.0
    feats[27] = 1.0 if any(k in punct_norm for k in _UNCERTAINTY_CUES) else 0.0
    feats[28] = 1.0 if "!" in lower else 0.0
    feats[29] = 1.0 if len(text.strip().split()) <= 5 else 0.0
    return feats


def embed_text_int8(text: str, token_to_id: dict[str, int], emb_int8: np.ndarray, emb_scales: np.ndarray) -> np.ndarray:
    """Lookup INT8 + média em float32 + normalização L2 determinística."""
    tokens = tokenize_ptbr(text)
    acc = np.zeros(EMBED_DIM, dtype=np.float32)
    hits = 0
    for tok in tokens:
        idx = token_to_id.get(tok)
        if idx is not None:
            acc += emb_int8[idx].astype(np.float32) * emb_scales[idx]
            hits += 1
    if hits > 0:
        acc /= float(hits)
    norm = float(np.linalg.norm(acc))
    if norm > 1e-8:
        acc /= norm
    return acc


def build_input_vector(text: str, channel: str, token_to_id: dict[str, int], emb_int8: np.ndarray, emb_scales: np.ndarray) -> np.ndarray:
    """Concatena embedding 256d + 24 features sintáticas PT-BR -> vetor 280d."""
    emb = embed_text_int8(text, token_to_id, emb_int8, emb_scales)
    feats = extract_features_ptbr(text, channel)
    return np.concatenate([emb, feats]).astype(np.float32)


def write_minilaya_bin(
    path: Path,
    vocab: list[str],
    emb_int8: np.ndarray,
    emb_scales: np.ndarray,
    heads: list[dict[str, Any]],
) -> int:
    """Serializa vito_minilaya.bin v1 com cabeçalho e checksum CRC32 IEEE."""
    buf = bytearray()
    buf.extend(struct.pack("<HHI", EMBED_DIM, NUM_FEATURES, len(vocab)))
    for tok in vocab:
        raw = tok.encode("utf-8")
        buf.extend(struct.pack("<H", len(raw)))
        buf.extend(raw)

    buf.extend(np.asarray(emb_scales, dtype="<f4").tobytes())
    buf.extend(np.asarray(emb_int8, dtype=np.int8).tobytes())

    buf.extend(struct.pack("<H", len(heads)))
    for h in heads:
        name_b = h["name"].encode("utf-8")
        labels: list[str] = h["labels"]
        weights = np.asarray(h["weights"], dtype="<f4")
        bias = np.asarray(h["bias"], dtype="<f4")
        buf.extend(struct.pack("<HBHHf", len(name_b), h["head_type"], len(labels), INPUT_DIM, float(h["temperature"])))
        buf.extend(name_b)
        for lbl in labels:
            lbl_b = lbl.encode("utf-8")
            buf.extend(struct.pack("<H", len(lbl_b)))
            buf.extend(lbl_b)
        buf.extend(weights.tobytes())
        buf.extend(bias.tobytes())

    payload = bytes(buf)
    crc = zlib.crc32(payload) & 0xFFFFFFFF
    header = MAGIC + struct.pack("<III", FORMAT_VERSION, crc, len(payload))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(header + payload)
    return len(header) + len(payload)


def read_minilaya_bin(path: Path) -> dict[str, Any]:
    """Lê e valida magic, versão e CRC32 do arquivo vito_minilaya.bin."""
    raw = path.read_bytes()
    if len(raw) < 16 or raw[:4] != MAGIC:
        raise ValueError("Magic inválido em vito_minilaya.bin")
    version, crc, payload_len = struct.unpack("<III", raw[4:16])
    if version != FORMAT_VERSION:
        raise ValueError(f"Versão não suportada: {version}")
    payload = raw[16:]
    if len(payload) != payload_len or (zlib.crc32(payload) & 0xFFFFFFFF) != crc:
        raise ValueError("CRC32 ou tamanho de payload inválido")

    pos = 0
    embed_dim, num_features, vocab_size = struct.unpack_from("<HHI", payload, pos)
    pos += 8
    vocab: list[str] = []
    for _ in range(vocab_size):
        tlen = struct.unpack_from("<H", payload, pos)[0]
        pos += 2
        vocab.append(payload[pos : pos + tlen].decode("utf-8"))
        pos += tlen

    scales_bytes = vocab_size * 4
    emb_scales = np.frombuffer(payload, dtype="<f4", count=vocab_size, offset=pos).copy()
    pos += scales_bytes

    emb_bytes = vocab_size * embed_dim
    emb_int8 = np.frombuffer(payload, dtype=np.int8, count=emb_bytes, offset=pos).reshape(vocab_size, embed_dim).copy()
    pos += emb_bytes

    num_heads = struct.unpack_from("<H", payload, pos)[0]
    pos += 2
    heads: list[dict[str, Any]] = []
    for _ in range(num_heads):
        nlen, head_type, k, in_dim, temp = struct.unpack_from("<HBHHf", payload, pos)
        pos += 11
        name = payload[pos : pos + nlen].decode("utf-8")
        pos += nlen
        labels: list[str] = []
        for _ in range(k):
            llen = struct.unpack_from("<H", payload, pos)[0]
            pos += 2
            labels.append(payload[pos : pos + llen].decode("utf-8"))
            pos += llen
        w_count = k * in_dim
        weights = np.frombuffer(payload, dtype="<f4", count=w_count, offset=pos).reshape(k, in_dim).copy()
        pos += w_count * 4
        bias = np.frombuffer(payload, dtype="<f4", count=k, offset=pos).copy()
        pos += k * 4
        heads.append({
            "name": name,
            "head_type": head_type,
            "labels": labels,
            "input_dim": in_dim,
            "temperature": temp,
            "weights": weights,
            "bias": bias,
        })

    return {
        "embed_dim": embed_dim,
        "num_features": num_features,
        "vocab": vocab,
        "emb_scales": emb_scales,
        "emb_int8": emb_int8,
        "heads": heads,
    }
