"""Exporta e quantiza em INT8 (256d) a tabela estática de embeddings para o Mini-Laya Go."""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from pathlib import Path

import numpy as np
from scipy import sparse
from scipy.sparse.linalg import svds

BASE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE_DIR))

from features_ptbr import EMBED_DIM, tokenize_ptbr

DATASETS_DIR = BASE_DIR / "datasets"
OUT_DIR = BASE_DIR / "out"
MAX_VOCAB = 30000


def _quantize_rows_int8(mat: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Normaliza L2 cada linha float32 e quantiza em int8 [-127, 127] + escala por linha."""
    mat = mat.astype(np.float32)
    norms = np.linalg.norm(mat, axis=1, keepdims=True)
    norms = np.maximum(norms, 1e-8)
    mat = mat / norms

    max_abs = np.max(np.abs(mat), axis=1)
    scales = np.maximum(max_abs / 127.0, 1e-8).astype(np.float32)
    q = np.clip(np.round(mat / scales[:, None]), -127, 127).astype(np.int8)
    return q, scales


def export_from_corpus(train_path: Path, max_vocab: int = MAX_VOCAB) -> tuple[list[str], np.ndarray, np.ndarray]:
    """Constrói embeddings estáticos 256d via TF-IDF + SVD truncado determinístico sobre o corpus PT-BR."""
    docs: list[list[str]] = []
    freq: Counter[str] = Counter()
    with train_path.open("r", encoding="utf-8") as f:
        for line in f:
            row = json.loads(line)
            toks = tokenize_ptbr(row["text"])
            docs.append(toks)
            freq.update(set(toks))

    vocab = [tok for tok, _ in freq.most_common(max_vocab)]
    tok_to_id = {tok: idx for idx, tok in enumerate(vocab)}

    rows_idx: list[int] = []
    cols_idx: list[int] = []
    vals: list[float] = []
    n_docs = len(docs)
    for d_idx, toks in enumerate(docs):
        counts = Counter(toks)
        for tok, cnt in counts.items():
            t_idx = tok_to_id.get(tok)
            if t_idx is not None:
                idf = np.log((1.0 + n_docs) / (1.0 + freq[tok])) + 1.0
                rows_idx.append(t_idx)
                cols_idx.append(d_idx)
                vals.append(float((1.0 + np.log(cnt)) * idf))

    tfidf_t = sparse.csr_matrix((vals, (rows_idx, cols_idx)), shape=(len(vocab), n_docs), dtype=np.float64)
    k = min(EMBED_DIM, min(tfidf_t.shape) - 1)
    u, s, _ = svds(tfidf_t, k=k, random_state=42)
    # Ordena componentes em ordem decrescente e fixa sinal determinístico
    order = np.argsort(-s)
    u = u[:, order] * np.sqrt(np.maximum(s[order], 1e-12))
    for col in range(u.shape[1]):
        if u[np.argmax(np.abs(u[:, col])), col] < 0:
            u[:, col] *= -1.0

    if k < EMBED_DIM:
        rng = np.random.default_rng(42)
        pad = rng.normal(0.0, 0.05, size=(len(vocab), EMBED_DIM - k))
        dense = np.hstack([u, pad])
    else:
        dense = u[:, :EMBED_DIM]

    emb_int8, emb_scales = _quantize_rows_int8(dense)
    return vocab, emb_int8, emb_scales


def export_from_huggingface(model_id: str, train_path: Path, max_vocab: int = MAX_VOCAB) -> tuple[list[str], np.ndarray, np.ndarray]:
    """Poda minishlab/potion-multilingual-128M para PT-BR+EN e quantiza em INT8."""
    from model2vec import StaticModel  # import tardio para manter fallback 100% offline

    static_model = StaticModel.from_pretrained(model_id)
    corpus_tokens: Counter[str] = Counter()
    with train_path.open("r", encoding="utf-8") as f:
        for line in f:
            corpus_tokens.update(tokenize_ptbr(json.loads(line)["text"]))

    vocab = [tok for tok, _ in corpus_tokens.most_common(max_vocab)]
    if hasattr(static_model, "tokenizer") and hasattr(static_model.tokenizer, "get_vocab"):
        seen = set(vocab)
        for tok in static_model.tokenizer.get_vocab().keys():
            if len(vocab) >= max_vocab:
                break
            clean = tok.lstrip("▁#")
            if clean and clean not in seen and clean.isascii() or any("á" <= c.lower() <= "ú" or c.lower() in "ãõçâêô" for c in clean):
                if len(clean) >= 2 and not clean.startswith("["):
                    seen.add(clean)
                    vocab.append(clean)

    vecs = static_model.encode(vocab, show_progress_bar=False)
    if vecs.shape[1] != EMBED_DIM:
        vecs = vecs[:, :EMBED_DIM]
    emb_int8, emb_scales = _quantize_rows_int8(vecs)
    return vocab, emb_int8, emb_scales


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", choices=["corpus", "huggingface"], default="corpus")
    parser.add_argument("--use-model2vec", action="store_true", help="Atalho para --source huggingface (com fallback seguro ao corpus se model2vec não estiver instalado).")
    parser.add_argument("--hf-model", default="minishlab/potion-multilingual-128M")
    args = parser.parse_args()

    train_path = DATASETS_DIR / "train.jsonl"
    if not train_path.exists():
        raise FileNotFoundError(f"Arquivo de treino não encontrado: {train_path}")

    source = "huggingface" if args.use_model2vec else args.source
    if source == "huggingface":
        try:
            vocab, emb_int8, emb_scales = export_from_huggingface(args.hf_model, train_path)
        except ImportError:
            print("⚠️ Pacote 'model2vec' não instalado; mantendo fallback determinístico via corpus TF-IDF+SVD.")
            source = "corpus"
            vocab, emb_int8, emb_scales = export_from_corpus(train_path)
    else:
        vocab, emb_int8, emb_scales = export_from_corpus(train_path)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_path = OUT_DIR / "embeddings_int8.npz"
    np.savez_compressed(out_path, vocab=np.array(vocab, dtype=object), emb_int8=emb_int8, emb_scales=emb_scales)
    print(f"Embeddings INT8 exportados ({source}): vocab={len(vocab)}, shape={emb_int8.shape} -> {out_path}")


if __name__ == "__main__":
    main()
