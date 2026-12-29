"""Gate de qualidade offline (MLY-01, MLY-02) e geração da fixture Golden Parity para a Onda M3."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import numpy as np

BASE_DIR = Path(__file__).resolve().parent
ROOT_DIR = BASE_DIR.parent.parent
sys.path.insert(0, str(BASE_DIR))

from features_ptbr import (
    HEAD_TYPE_NOUL,
    INPUT_DIM,
    embed_text_int8,
    extract_features_ptbr,
    read_minilaya_bin,
    tokenize_ptbr,
)

TEST_PATH = BASE_DIR / "datasets" / "test.jsonl"
ARTIFACT_PATH = ROOT_DIR / "backend" / "data" / "models" / "vito_minilaya.bin"
REPORT_PATH = BASE_DIR / "out" / "eval_report.json"
PARITY_FIXTURE_PATH = ROOT_DIR / "backend" / "internal" / "ai" / "minilaya" / "testdata" / "golden_parity.json"

MAX_SIZE_BYTES = 25 * 1024 * 1024
MIN_MACRO_F1 = 0.90
MAX_FASTPATH_FP = 0.015
MAX_ECE = 0.06
FASTPATH_THRESHOLD = 0.88


def _softmax32(logits: np.ndarray) -> np.ndarray:
    m = np.max(logits, axis=1, keepdims=True)
    e = np.exp(logits - m)
    return (e / np.sum(e, axis=1, keepdims=True)).astype(np.float32)


def _macro_f1(y_true: np.ndarray, y_pred: np.ndarray, num_classes: int) -> float:
    f1s: list[float] = []
    for c in range(num_classes):
        tp = int(np.sum((y_true == c) & (y_pred == c)))
        fp = int(np.sum((y_true != c) & (y_pred == c)))
        fn = int(np.sum((y_true == c) & (y_pred != c)))
        denom = 2 * tp + fp + fn
        f1s.append((2.0 * tp / denom) if denom > 0 else 0.0)
    return float(np.mean(f1s))


def _compute_ece(probs: np.ndarray, y_true: np.ndarray, n_bins: int = 15) -> float:
    confs = np.max(probs, axis=1)
    preds = np.argmax(probs, axis=1)
    correct = (preds == y_true).astype(np.float64)
    ece = 0.0
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    for b in range(n_bins):
        lo, hi = bins[b], bins[b + 1]
        mask = (confs >= lo) & (confs <= hi if b == n_bins - 1 else confs < hi)
        if np.any(mask):
            ece += (np.sum(mask) / len(confs)) * abs(float(np.mean(correct[mask])) - float(np.mean(confs[mask])))
    return float(ece)


def _predict_head(x: np.ndarray, head: dict[str, Any]) -> np.ndarray:
    logits = (x @ head["weights"].T + head["bias"]) / np.float32(head["temperature"])
    if head["head_type"] == HEAD_TYPE_NOUL:
        return (1.0 / (1.0 + np.exp(-np.clip(logits, -30.0, 30.0)))).astype(np.float32)
    return _softmax32(logits.astype(np.float32))


def main() -> None:
    if not ARTIFACT_PATH.exists():
        raise FileNotFoundError(f"Artefato ausente: {ARTIFACT_PATH}")

    size_bytes = ARTIFACT_PATH.stat().st_size
    model_data = read_minilaya_bin(ARTIFACT_PATH)
    vocab = model_data["vocab"]
    token_to_id = {t: i for i, t in enumerate(vocab)}
    emb_int8 = model_data["emb_int8"]
    emb_scales = model_data["emb_scales"]
    heads_by_name = {h["name"]: h for h in model_data["heads"]}

    with TEST_PATH.open("r", encoding="utf-8") as f:
        test_rows = [json.loads(line) for line in f]

    x_test = np.zeros((len(test_rows), INPUT_DIM), dtype=np.float32)
    for i, r in enumerate(test_rows):
        emb = embed_text_int8(r["text"], token_to_id, emb_int8, emb_scales)
        feats = extract_features_ptbr(r["text"], r.get("channel", "app_mobile"))
        x_test[i] = np.concatenate([emb, feats]).astype(np.float32)

    route_h = heads_by_name["route"]
    route_probs = _predict_head(x_test, route_h)
    route_map = {lbl: idx for idx, lbl in enumerate(route_h["labels"])}
    y_route = np.array([route_map[r["route"]] for r in test_rows], dtype=np.int64)
    route_preds = np.argmax(route_probs, axis=1)
    route_confs = np.max(route_probs, axis=1)
    route_f1 = _macro_f1(y_route, route_preds, len(route_h["labels"]))
    route_ece = _compute_ece(route_probs, y_route)

    # Taxa de falso-positivo Fast-Path no limiar >= 0.88:
    # Casos realmente ADK (não-fast) que receberam predição fast_* com conf >= 0.88
    is_true_adk = np.array([not r["route"].startswith("fast_") for r in test_rows])
    pred_is_fast = np.array([route_h["labels"][p].startswith("fast_") for p in route_preds])
    fp_mask = is_true_adk & pred_is_fast & (route_confs >= FASTPATH_THRESHOLD)
    fp_rate = float(np.sum(fp_mask) / max(int(np.sum(is_true_adk)), 1))

    effort_h = heads_by_name["effort"]
    effort_probs = _predict_head(x_test, effort_h)
    effort_map = {lbl: idx for idx, lbl in enumerate(effort_h["labels"])}
    y_effort = np.array([effort_map[r["effort"]] for r in test_rows], dtype=np.int64)
    effort_f1 = _macro_f1(y_effort, np.argmax(effort_probs, axis=1), len(effort_h["labels"]))

    urgency_h = heads_by_name["urgency"]
    urgency_probs = _predict_head(x_test, urgency_h)
    y_urg = np.array([int(r["urgency"]) for r in test_rows], dtype=np.float32)
    scores_vec = np.array([float(l) for l in urgency_h["labels"]], dtype=np.float32)
    pred_urg = urgency_probs @ scores_vec
    urgency_mae = float(np.mean(np.abs(pred_urg - y_urg)))

    det_h = heads_by_name["detectors"]
    det_probs = _predict_head(x_test, det_h)
    y_det = np.array([r["detectors"] for r in test_rows], dtype=np.int64)
    det_f1s: dict[str, float] = {}
    for k, lbl in enumerate(det_h["labels"]):
        det_f1s[lbl] = round(_macro_f1(y_det[:, k], (det_probs[:, k] >= 0.5).astype(np.int64), 2), 4)

    amb_h = heads_by_name["ambiguity"]
    amb_probs = _predict_head(x_test, amb_h)
    y_amb = np.array([int(r["ambiguity"]) for r in test_rows], dtype=np.float32)
    amb_scores_vec = np.array([float(l) for l in amb_h["labels"]], dtype=np.float32)
    amb_mae = float(np.mean(np.abs((amb_probs @ amb_scores_vec) - y_amb)))

    reg_h = heads_by_name["register"]
    reg_probs = _predict_head(x_test, reg_h)
    reg_map = {lbl: idx for idx, lbl in enumerate(reg_h["labels"])}
    y_reg = np.array([reg_map[r["register"]] for r in test_rows], dtype=np.int64)
    reg_f1 = _macro_f1(y_reg, np.argmax(reg_probs, axis=1), len(reg_h["labels"]))

    risk_h = heads_by_name["action_risk"]
    risk_probs = _predict_head(x_test, risk_h)
    risk_map = {lbl: idx for idx, lbl in enumerate(risk_h["labels"])}
    y_risk = np.array([risk_map[r["action_risk"]] for r in test_rows], dtype=np.int64)
    risk_f1 = _macro_f1(y_risk, np.argmax(risk_probs, axis=1), len(risk_h["labels"]))

    inv_h = heads_by_name["investigate"]
    inv_probs = _predict_head(x_test, inv_h)
    y_inv = np.array([r["investigate"] for r in test_rows], dtype=np.int64)
    inv_f1s: dict[str, float] = {}
    for k, lbl in enumerate(inv_h["labels"]):
        inv_f1s[lbl] = round(_macro_f1(y_inv[:, k], (inv_probs[:, k] >= 0.5).astype(np.int64), 2), 4)

    report = {
        "artifact_bytes": size_bytes,
        "artifact_mb": round(size_bytes / (1024.0 * 1024.0), 4),
        "test_samples": len(test_rows),
        "heads_count": len(heads_by_name),
        "route_macro_f1": round(route_f1, 4),
        "effort_macro_f1": round(effort_f1, 4),
        "fastpath_fp_rate_at_088": round(fp_rate, 5),
        "route_ece": round(route_ece, 5),
        "urgency_mae": round(urgency_mae, 4),
        "detectors_macro_f1": det_f1s,
        "ambiguity_mae": round(amb_mae, 4),
        "register_macro_f1": round(reg_f1, 4),
        "action_risk_macro_f1": round(risk_f1, 4),
        "investigate_macro_f1": inv_f1s,
        "gate_passed": (
            size_bytes <= MAX_SIZE_BYTES
            and route_f1 >= MIN_MACRO_F1
            and effort_f1 >= MIN_MACRO_F1
            and fp_rate < MAX_FASTPATH_FP
            and route_ece < MAX_ECE
            and reg_f1 >= 0.85
            and risk_f1 >= 0.85
        ),
    }

    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORT_PATH.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(report, indent=2, ensure_ascii=False))

    if not report["gate_passed"]:
        print("ERRO: Gate offline MLY-01/MLY-02 reprovado!", file=sys.stderr)
        sys.exit(1)

    # Exporta 20 casos diversos para fixture Golden Parity do runtime Go (Onda M3)
    seen_routes: set[str] = set()
    parity_rows: list[dict[str, Any]] = []
    for idx, r in enumerate(test_rows):
        if len(parity_rows) >= 20:
            break
        if r["route"] in seen_routes and len(seen_routes) < len(route_h["labels"]):
            continue
        seen_routes.add(r["route"])
        emb = embed_text_int8(r["text"], token_to_id, emb_int8, emb_scales)
        feats = extract_features_ptbr(r["text"], r.get("channel", "app_mobile"))
        x_one = np.concatenate([emb, feats]).astype(np.float32)[None, :]
        rp = _predict_head(x_one, route_h)[0]
        ep = _predict_head(x_one, effort_h)[0]
        up = _predict_head(x_one, urgency_h)[0]
        dp = _predict_head(x_one, det_h)[0]
        ap = _predict_head(x_one, amb_h)[0]
        regp = _predict_head(x_one, reg_h)[0]
        rskp = _predict_head(x_one, risk_h)[0]
        invp = _predict_head(x_one, inv_h)[0]
        parity_rows.append({
            "text": r["text"],
            "channel": r.get("channel", "app_mobile"),
            "tokens": tokenize_ptbr(r["text"]),
            "features": [round(float(v), 6) for v in feats.tolist()],
            "embedding": [round(float(v), 6) for v in emb.tolist()],
            "route_label": route_h["labels"][int(np.argmax(rp))],
            "route_confidence": round(float(np.max(rp)), 6),
            "effort_label": effort_h["labels"][int(np.argmax(ep))],
            "effort_confidence": round(float(np.max(ep)), 6),
            "urgency_score": round(float(up @ scores_vec), 6),
            "detectors": {lbl: round(float(dp[k]), 6) for k, lbl in enumerate(det_h["labels"])},
            "ambiguity_score": round(float(ap @ amb_scores_vec), 6),
            "register_label": reg_h["labels"][int(np.argmax(regp))],
            "action_risk_label": risk_h["labels"][int(np.argmax(rskp))],
            "investigate": {lbl: round(float(invp[k]), 6) for k, lbl in enumerate(inv_h["labels"])},
        })

    PARITY_FIXTURE_PATH.parent.mkdir(parents=True, exist_ok=True)
    PARITY_FIXTURE_PATH.write_text(json.dumps(parity_rows, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Fixture Golden Parity gravada em {PARITY_FIXTURE_PATH} ({len(parity_rows)} casos)")


if __name__ == "__main__":
    main()
