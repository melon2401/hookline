"""Train and evaluate Hookline's domain classifier with a time-based split.

Positives: registrable domains from PhishTank verified-online reports.
Negatives: registrable domains sampled across all ranks of the Tranco top-1M list.

Leakage controls
- Time split: phishing domains first reported Jan-Aug 2026 train the model, Sept 2026
  picks the regularisation strength and thresholds, and domains first reported from
  Oct 2026 on are the untouched test set. Reports before 2026 are dropped: in a
  "still online" feed they are mostly long-lived compromised sites, a different
  population from freshly registered phishing domains.
- Group split: every registrable domain lives in exactly one split.
- Phishing reports hosted on a domain that is itself in Tranco (shared hosting,
  compromised popular sites, URL shorteners) are excluded: a domain-level model
  cannot judge them, and that is the reputation layer's job.

Never visits any URL. Usage:
  python ml/train.py --phishing .benchmark/data/online-valid.csv --benign .benchmark/data/top-1m.csv
"""
from __future__ import annotations

import argparse
import base64
import csv
import hashlib
import json
import random
import struct
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

import numpy as np
import tldextract
from scipy.sparse import csr_matrix
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, roc_auc_score, roc_curve

from features import N_FEATURES, vector

ROOT = Path(__file__).resolve().parent.parent
EXTRACT = tldextract.TLDExtract(suffix_list_urls=())  # bundled public-suffix snapshot, no network
TRAIN_START = "2026-01-01"  # older still-online reports are mostly long-lived compromised sites
VAL_START = "2026-09-01"
CUTOFF = "2026-10-01"
SEED = 2401


def registrable(host: str) -> str | None:
    parts = EXTRACT(host)
    if not parts.domain or not parts.suffix:
        return None
    return f"{parts.domain}.{parts.suffix}".lower()


def load_phishing(path: Path) -> dict[str, str]:
    """registrable domain -> earliest submission time."""
    first_seen: dict[str, str] = {}
    with path.open(encoding="utf-8", errors="replace") as handle:
        for row in csv.DictReader(handle):
            try:
                host = urlsplit(row["url"]).hostname
            except ValueError:
                continue
            domain = registrable(host or "")
            if domain and (domain not in first_seen or row["submission_time"] < first_seen[domain]):
                first_seen[domain] = row["submission_time"]
    return first_seen


def load_tranco(path: Path) -> list[str]:
    with path.open() as handle:
        return [line.split(",", 1)[1].strip().lower() for line in handle if "," in line]


def matrix(domains: list[str]) -> csr_matrix:
    rows, cols, vals = [], [], []
    for r, domain in enumerate(domains):
        for c, v in vector(domain).items():
            rows.append(r); cols.append(c); vals.append(v)
    return csr_matrix((vals, (rows, cols)), shape=(len(domains), N_FEATURES), dtype=np.float32)


def recall_at_fpr(y, scores, target_fpr):
    fpr, tpr, thr = roc_curve(y, scores)
    ok = np.where(fpr <= target_fpr)[0]
    i = ok[-1]
    return float(tpr[i]), float(thr[i]), float(fpr[i])


def split_benign(domain: str) -> str:
    bucket = int(hashlib.sha256(f"{SEED}:{domain}".encode()).hexdigest(), 16) % 100
    return "test" if bucket < 30 else ("val" if bucket < 45 else "train")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--phishing", type=Path, required=True)
    parser.add_argument("--benign", type=Path, required=True)
    parser.add_argument("--benign-sample", type=int, default=40000)
    parser.add_argument("--out", type=Path, default=ROOT / "assets" / "domain-model.json")
    parser.add_argument("--report", type=Path, default=ROOT / "docs" / "model-report.json")
    args = parser.parse_args()

    phishing = load_phishing(args.phishing)
    tranco = load_tranco(args.benign)
    tranco_set = set(tranco)
    excluded_shared = sorted(d for d in phishing if d in tranco_set)
    phishing = {d: t for d, t in phishing.items() if d not in tranco_set}

    rng = random.Random(SEED)
    benign = rng.sample(tranco, args.benign_sample)  # uniform over all ranks, not just the top

    ordered = sorted(phishing.items(), key=lambda kv: kv[1])
    phish_train = [d for d, t in ordered if TRAIN_START <= t < VAL_START]
    phish_val = [d for d, t in ordered if VAL_START <= t < CUTOFF]
    post = [d for d, t in ordered if t >= CUTOFF]
    dropped_old = sum(1 for _, t in ordered if t < TRAIN_START)
    splits = {"train": ([], []), "val": ([], []), "test": ([], [])}
    for d in phish_train: splits["train"][0].append(d); splits["train"][1].append(1)
    for d in phish_val: splits["val"][0].append(d); splits["val"][1].append(1)
    for d in post: splits["test"][0].append(d); splits["test"][1].append(1)
    for d in benign:
        s = split_benign(d); splits[s][0].append(d); splits[s][1].append(0)

    X = {k: matrix(v[0]) for k, v in splits.items()}
    y = {k: np.array(v[1]) for k, v in splits.items()}

    best = None
    for C in (0.3, 1, 3, 10, 30):
        model = LogisticRegression(C=C, max_iter=2000, class_weight="balanced")
        model.fit(X["train"], y["train"])
        ap = average_precision_score(y["val"], model.decision_function(X["val"]))
        print(f"C={C:<5} validation average precision {ap:.4f}")
        if best is None or ap > best[0]:
            best = (ap, C, model)
    _, C, model = best

    # Operating thresholds are chosen on validation only, then frozen for the test.
    val_scores = model.decision_function(X["val"])
    _, thr_high, _ = recall_at_fpr(y["val"], val_scores, 0.001)
    _, thr_medium, _ = recall_at_fpr(y["val"], val_scores, 0.01)

    test_scores = model.decision_function(X["test"])
    yt = y["test"]
    neg, pos = test_scores[yt == 0], test_scores[yt == 1]
    def at(thr):
        return {"recall": float((pos >= thr).mean()), "false_positive_rate": float((neg >= thr).mean())}
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "windows": {"train": [TRAIN_START, VAL_START], "validation": [VAL_START, CUTOFF], "test_from": CUTOFF},
        "dropped_pre_window_phishing_domains": dropped_old,
        "chosen_C": C,
        "counts": {k: {"phishing": int(v.sum()), "benign": int((v == 0).sum())} for k, v in y.items()},
        "excluded_shared_hosting_domains": len(excluded_shared),
        "test": {
            "roc_auc": float(roc_auc_score(yt, test_scores)),
            "average_precision": float(average_precision_score(yt, test_scores)),
            "high_threshold_from_val": at(thr_high),
            "medium_threshold_from_val": at(thr_medium),
        },
    }
    print(json.dumps(report, indent=2))

    weights = model.coef_[0].astype(np.float32)
    args.out.write_text(json.dumps({
        "version": 1,
        "nFeatures": N_FEATURES,
        "ngramSizes": [2, 3, 4, 5],
        "bias": float(model.intercept_[0]),
        "thresholds": {"high": float(thr_high), "medium": float(thr_medium)},
        "weights": base64.b64encode(weights.tobytes()).decode(),
        "trainedOn": f"PhishTank verified-online domains first reported {TRAIN_START} to {VAL_START}; Tranco top-1M sample",
    }))
    args.report.write_text(json.dumps(report, indent=2) + "\n")

    # Parity fixture: JS must reproduce these scores.
    fixture = splits["test"][0][:200:2] + splits["test"][0][-100::2]
    (ROOT / "tests" / "fixtures").mkdir(parents=True, exist_ok=True)
    hosts = ["www.google.com", "login.secure.example.co.uk", "a.b.c.kobe.jp", "city.kobe.jp",
             "foo.bar.sch.uk", "pm-depozyt61592.cyou", "xn--80ak6aa92e.com", "shop.amazon.co.jp", "localhost"]
    (ROOT / "tests" / "fixtures" / "model-parity.json").write_text(json.dumps({
        "scores": [{"domain": d, "score": float(model.decision_function(matrix([d]))[0])} for d in fixture],
        "registrable": [{"host": h, "domain": registrable(h)} for h in hosts],
    }))
    # Held-out split for the JS end-to-end comparison (kept out of Git with .benchmark/).
    (ROOT / ".benchmark" / "test-split.json").write_text(json.dumps(
        [{"domain": d, "label": int(l)} for d, l in zip(*splits["test"])]))


if __name__ == "__main__":
    main()
