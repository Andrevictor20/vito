"""Treina os 4 cabeçotes do Mini-Laya, calibra temperaturas (Platt/Temp Scaling) e gera vito_minilaya.bin."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import numpy as np
from scipy.optimize import minimize

BASE_DIR = Path(__file__).resolve().parent
ROOT_DIR = BASE_DIR.parent.parent
sys.path.insert(0, str(BASE_DIR))

from features_ptbr import (
    HEAD_TYPE_CHOICE,
    HEAD_TYPE_NOUL,
    HEAD_TYPE_SCORE,
    INPUT_DIM,
    build_input_vector,
    write_minilaya_bin,
)
from generate_dataset import (
    ACTION_RISK_LABELS,
    AMBIGUITY_LABELS,
    DETECTOR_LABELS,
    EFFORT_LABELS,
    INVESTIGATE_LABELS,
    REGISTER_LABELS,
    ROUTE_LABELS,
    URGENCY_LABELS,
)

DATASETS_DIR = BASE_DIR / "datasets"
OUT_DIR = BASE_DIR / "out"
ARTIFACT_PATH = ROOT_DIR / "backend" / "data" / "models" / "vito_minilaya.bin"
CONFIGS_ARTIFACT_PATH = ROOT_DIR / "backend" / "configs" / "models" / "vito_minilaya.bin"


def _load_jsonl(path: Path) -> list[dict[str, Any]]:
    with path.open("r", encoding="utf-8") as f:
        return [json.loads(line) for line in f]


def _featurize(rows: list[dict[str, Any]], token_to_id: dict[str, int], emb_int8: np.ndarray, emb_scales: np.ndarray) -> np.ndarray:
    x = np.zeros((len(rows), INPUT_DIM), dtype=np.float32)
    for i, row in enumerate(rows):
        x[i] = build_input_vector(row["text"], row.get("channel", "app_mobile"), token_to_id, emb_int8, emb_scales)
    return x


def _softmax(logits: np.ndarray) -> np.ndarray:
    shifted = logits - np.max(logits, axis=1, keepdims=True)
    exps = np.exp(shifted)
    return exps / np.sum(exps, axis=1, keepdims=True)


def _fit_multiclass_l2(x: np.ndarray, y_idx: np.ndarray, num_classes: int, l2_reg: float = 1e-3) -> tuple[np.ndarray, np.ndarray]:
    n, d = x.shape
    y_oh = np.eye(num_classes, dtype=np.float64)[y_idx]
    x64 = x.astype(np.float64)

    def loss_and_grad(params: np.ndarray) -> tuple[float, np.ndarray]:
        w = params[: num_classes * d].reshape(num_classes, d)
        b = params[num_classes * d :]
        logits = x64 @ w.T + b
        probs = _softmax(logits)
        nll = -np.mean(np.sum(y_oh * np.log(np.clip(probs, 1e-12, 1.0)), axis=1))
        reg = 0.5 * l2_reg * float(np.sum(w * w))
        diff = (probs - y_oh) / float(n)
        gw = diff.T @ x64 + l2_reg * w
        gb = np.sum(diff, axis=0)
        return nll + reg, np.concatenate([gw.ravel(), gb])

    init = np.zeros(num_classes * (d + 1), dtype=np.float64)
    res = minimize(loss_and_grad, init, jac=True, method="L-BFGS-B", options={"maxiter": 400})
    w = res.x[: num_classes * d].reshape(num_classes, d).astype(np.float32)
    b = res.x[num_classes * d :].astype(np.float32)
    return w, b


def _fit_binary_l2(x: np.ndarray, y_bin: np.ndarray, l2_reg: float = 1e-3) -> tuple[np.ndarray, float]:
    n, d = x.shape
    x64 = x.astype(np.float64)
    y64 = y_bin.astype(np.float64)

    def loss_and_grad(params: np.ndarray) -> tuple[float, np.ndarray]:
        w = params[:d]
        b = params[d]
        logits = np.clip(x64 @ w + b, -30.0, 30.0)
        probs = 1.0 / (1.0 + np.exp(-logits))
        nll = -np.mean(y64 * np.log(np.clip(probs, 1e-12, 1.0)) + (1.0 - y64) * np.log(np.clip(1.0 - probs, 1e-12, 1.0)))
        reg = 0.5 * l2_reg * float(np.sum(w * w))
        diff = (probs - y64) / float(n)
        gw = x64.T @ diff + l2_reg * w
        gb = float(np.sum(diff))
        return nll + reg, np.append(gw, gb)

    init = np.zeros(d + 1, dtype=np.float64)
    res = minimize(loss_and_grad, init, jac=True, method="L-BFGS-B", options={"maxiter": 300})
    return res.x[:d].astype(np.float32), float(res.x[d])


def _calibrate_temperature_multiclass(x_cal: np.ndarray, y_idx: np.ndarray, w: np.ndarray, b: np.ndarray) -> float:
    logits = (x_cal @ w.T + b).astype(np.float64)
    y_oh = np.eye(w.shape[0], dtype=np.float64)[y_idx]

    def nll(log_t: np.ndarray) -> float:
        t = float(np.exp(log_t[0]))
        probs = _softmax(logits / t)
        return float(-np.mean(np.sum(y_oh * np.log(np.clip(probs, 1e-12, 1.0)), axis=1)))

    res = minimize(nll, x0=np.array([0.0]), bounds=[(-1.5, 1.5)], method="L-BFGS-B")
    return float(np.exp(res.x[0]))


def _calibrate_temperature_binary(x_cal: np.ndarray, y_mat: np.ndarray, w: np.ndarray, b: np.ndarray) -> float:
    logits = (x_cal @ w.T + b).astype(np.float64)
    y64 = y_mat.astype(np.float64)

    def nll(log_t: np.ndarray) -> float:
        t = float(np.exp(log_t[0]))
        scaled = np.clip(logits / t, -30.0, 30.0)
        probs = 1.0 / (1.0 + np.exp(-scaled))
        return float(-np.mean(y64 * np.log(np.clip(probs, 1e-12, 1.0)) + (1.0 - y64) * np.log(np.clip(1.0 - probs, 1e-12, 1.0))))

    res = minimize(nll, x0=np.array([0.0]), bounds=[(-1.5, 1.5)], method="L-BFGS-B")
    return float(np.exp(res.x[0]))


def main() -> None:
    npz = np.load(OUT_DIR / "embeddings_int8.npz", allow_pickle=True)
    vocab = [str(v) for v in npz["vocab"].tolist()]
    emb_int8 = npz["emb_int8"]
    emb_scales = npz["emb_scales"]
    token_to_id = {tok: i for i, tok in enumerate(vocab)}

    train_rows = _load_jsonl(DATASETS_DIR / "train.jsonl")
    calib_rows = _load_jsonl(DATASETS_DIR / "calib.jsonl")

    x_train = _featurize(train_rows, token_to_id, emb_int8, emb_scales)
    x_calib = _featurize(calib_rows, token_to_id, emb_int8, emb_scales)

    heads: list[dict[str, Any]] = []
    for name, head_type, labels, key in [
        ("route", HEAD_TYPE_CHOICE, ROUTE_LABELS, "route"),
        ("effort", HEAD_TYPE_CHOICE, EFFORT_LABELS, "effort"),
        ("urgency", HEAD_TYPE_SCORE, URGENCY_LABELS, "urgency"),
        ("ambiguity", HEAD_TYPE_SCORE, AMBIGUITY_LABELS, "ambiguity"),
        ("register", HEAD_TYPE_CHOICE, REGISTER_LABELS, "register"),
        ("action_risk", HEAD_TYPE_CHOICE, ACTION_RISK_LABELS, "action_risk"),
    ]:
        lbl_map = {lbl: idx for idx, lbl in enumerate(labels)}
        y_tr = np.array([lbl_map[r[key]] for r in train_rows], dtype=np.int64)
        y_ca = np.array([lbl_map[r[key]] for r in calib_rows], dtype=np.int64)
        w, b = _fit_multiclass_l2(x_train, y_tr, len(labels), l2_reg=3e-4)
        temp = _calibrate_temperature_multiclass(x_calib, y_ca, w, b)
        heads.append({"name": name, "head_type": head_type, "labels": labels, "weights": w, "bias": b, "temperature": temp})
        print(f"Cabeçote {name}: K={len(labels)}, temp={temp:.4f}")

    # Cabeçote 4: detectores binários (Noul)
    y_det_tr = np.array([r["detectors"] for r in train_rows], dtype=np.float32)
    y_det_ca = np.array([r["detectors"] for r in calib_rows], dtype=np.float32)
    w_det = np.zeros((len(DETECTOR_LABELS), INPUT_DIM), dtype=np.float32)
    b_det = np.zeros(len(DETECTOR_LABELS), dtype=np.float32)
    for k in range(len(DETECTOR_LABELS)):
        w_det[k], b_det[k] = _fit_binary_l2(x_train, y_det_tr[:, k], l2_reg=5e-4)
    temp_det = _calibrate_temperature_binary(x_calib, y_det_ca, w_det, b_det)
    heads.append({"name": "detectors", "head_type": HEAD_TYPE_NOUL, "labels": DETECTOR_LABELS, "weights": w_det, "bias": b_det, "temperature": temp_det})
    print(f"Cabeçote detectors: K={len(DETECTOR_LABELS)}, temp={temp_det:.4f}")

    # Cabeçote 5 (v2): fontes investigáveis multi-label (Noul)
    y_inv_tr = np.array([r["investigate"] for r in train_rows], dtype=np.float32)
    y_inv_ca = np.array([r["investigate"] for r in calib_rows], dtype=np.float32)
    w_inv = np.zeros((len(INVESTIGATE_LABELS), INPUT_DIM), dtype=np.float32)
    b_inv = np.zeros(len(INVESTIGATE_LABELS), dtype=np.float32)
    for k in range(len(INVESTIGATE_LABELS)):
        w_inv[k], b_inv[k] = _fit_binary_l2(x_train, y_inv_tr[:, k], l2_reg=5e-4)
    temp_inv = _calibrate_temperature_binary(x_calib, y_inv_ca, w_inv, b_inv)
    heads.append({"name": "investigate", "head_type": HEAD_TYPE_NOUL, "labels": INVESTIGATE_LABELS, "weights": w_inv, "bias": b_inv, "temperature": temp_inv})
    print(f"Cabeçote investigate: K={len(INVESTIGATE_LABELS)}, temp={temp_inv:.4f}")

    size_bytes = write_minilaya_bin(ARTIFACT_PATH, vocab, emb_int8, emb_scales, heads)
    write_minilaya_bin(CONFIGS_ARTIFACT_PATH, vocab, emb_int8, emb_scales, heads)
    size_mb = size_bytes / (1024.0 * 1024.0)
    print(f"Artefato gravado em {ARTIFACT_PATH} e {CONFIGS_ARTIFACT_PATH} ({size_bytes} bytes / {size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
