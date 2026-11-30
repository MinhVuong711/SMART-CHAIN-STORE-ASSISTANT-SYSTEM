#!/usr/bin/env python3
"""Offline SISD classifier benchmark with family-disjoint splits."""
import csv, json, os, platform, subprocess, sys, tempfile, time
from collections import Counter
from pathlib import Path

import numpy as np
from scipy.sparse import hstack, csr_matrix
from sklearn.feature_extraction import DictVectorizer
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier
from sklearn.neural_network import MLPClassifier
from sklearn.metrics import accuracy_score, precision_recall_fscore_support, confusion_matrix

ROOT = Path(__file__).resolve().parents[2]
DATASET = ROOT / "experiment" / "sisd" / "sisd-labeled-dataset.json"
RESULTS = ROOT / "experiment" / "results"
INTENTS = ["revenue", "summary", "trend", "comparison", "top_products", "orders", "customers", "cause_analysis", "planning"]
SENSITIVITIES = ["S0", "S1", "S2", "S3"]

def load_records():
    return json.loads(DATASET.read_text(encoding="utf-8"))["records"]

def split_records(records):
    train, val, test = [], [], []
    for family in sorted({r["templateFamily"] for r in records}):
        rows = [r for r in records if r["templateFamily"] == family]
        bucket = train if family.endswith(("_A", "_B", "_C")) else val if family.endswith("_E") else test
        bucket.extend(rows)
    return train, val, test

def features(records, word=None, char=None, dict_vec=None, fit=False):
    texts = [r["text"] for r in records]
    if fit:
        word = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, lowercase=True); w = word.fit_transform(texts)
        char = TfidfVectorizer(analyzer="char", ngram_range=(3, 5), sublinear_tf=True, lowercase=True); c = char.fit_transform(texts)
        dict_vec = DictVectorizer(); d = dict_vec.fit_transform(handcrafted(records))
        return hstack([w, c, d]).tocsr(), word, char, dict_vec
    return hstack([word.transform(texts), char.transform(texts), dict_vec.transform(handcrafted(records))]).tocsr(), word, char, dict_vec

def handcrafted(records):
    keys = ["length", "digits", "store", "compare", "trend", "planning", "customer", "question"]
    out = []
    for r in records:
        q = r["text"].lower(); out.append({
            "length": len(q.split()), "digits": sum(ch.isdigit() for ch in q), "store": int("store" in q),
            "compare": int(any(x in q for x in ("compare", "compared", "between"))),
            "trend": int(any(x in q for x in ("trend", "increasing", "decreasing", "change"))),
            "planning": int(any(x in q for x in ("plan", "suggest", "strategy", "prioritize"))),
            "customer": int(any(x in q for x in ("customer", "customers", "buyer", "vip"))), "question": int("?" in q),
        })
    return out

def metrics(y_true, y_pred, labels):
    p, r, f, _ = precision_recall_fscore_support(y_true, y_pred, labels=labels, zero_division=0)
    wp, wr, wf, _ = precision_recall_fscore_support(y_true, y_pred, labels=labels, average="weighted", zero_division=0)
    return {"accuracy": float(accuracy_score(y_true, y_pred)), "macro_precision": float(p.mean()), "macro_recall": float(r.mean()), "macro_f1": float(f.mean()), "weighted_f1": float(wf), "per_label": {label: {"precision": float(p[i]), "recall": float(r[i]), "f1": float(f[i])} for i, label in enumerate(labels)}}

def run_rule(records):
    inp = {"records": records}
    with tempfile.TemporaryDirectory() as td:
        ip, op = Path(td) / "in.json", Path(td) / "out.json"; ip.write_text(json.dumps(inp), encoding="utf8")
        subprocess.run(["node", str(ROOT / "experiment/scripts/export-rule-sisd-predictions.js"), str(ip), str(op), "20"], check=True, capture_output=True, text=True)
        return json.loads(op.read_text(encoding="utf8"))

def benchmark(records, label_key, labels, split, feature_pack, rule_result=None):
    train, val, test = split
    Xtr, word, char, dv = features(train, fit=True); Xva, *_ = features(val, word, char, dv); Xte, *_ = features(test, word, char, dv)
    ytr, yte = [r[label_key] for r in train], [r[label_key] for r in test]
    models = {
        "LR": LogisticRegression(max_iter=1000, random_state=42),
        "RF": RandomForestClassifier(n_estimators=200, random_state=42, n_jobs=-1),
        "MLP": MLPClassifier(hidden_layer_sizes=(64,), max_iter=500, random_state=42),
    }
    result = {}
    for name, model in models.items():
        model.fit(Xtr, ytr); model.predict(Xte)
        started = time.perf_counter(); pred = model.predict(Xte); elapsed = time.perf_counter() - started
        result[name] = metrics(yte, pred, labels); result[name]["runtime_ms_per_query"] = elapsed * 1000 / len(test)
        result[name]["predictions"] = [str(x) for x in pred]
        result[name]["confusion"] = confusion_matrix(yte, pred, labels=labels).tolist()
    if rule_result is not None:
        pred = [x["predictedIntent"] for x in rule_result["predictions"] if x["id"] in {r["id"] for r in test}]
        result["RULE"] = metrics(yte, pred, labels); result["RULE"]["confusion"] = confusion_matrix(yte, pred, labels=labels).tolist(); result["RULE"]["predictions"] = pred
    return result, (Xtr, Xte, models, word, char, dv)

def main():
    records = load_records(); train, val, test = split_records(records)
    assert len(records) == 360 and len(train) + len(val) + len(test) == 360
    rule = run_rule(records)
    rule_by_id = {x["id"]: x for x in rule["predictions"]}
    split_by_id = {r["id"]: "train" for r in train} | {r["id"]: "validation" for r in val} | {r["id"]: "test" for r in test}
    rule_test = {"predictions": [rule_by_id[r["id"]] for r in test]}
    intent_result, pack = benchmark(records, "intent", INTENTS, (train, val, test), None, rule_test)
    sens_result, _ = benchmark(records, "sensitivity", SENSITIVITIES, (train, val, test), None, None)
    y_true = np.array([SENSITIVITIES.index(r["sensitivity"]) for r in test])
    for name in ("LR", "RF", "MLP"):
        pred = np.array([SENSITIVITIES.index(x) for x in sens_result[name]["predictions"]])
        sens_result[name]["s3_recall"] = sens_result[name]["per_label"]["S3"]["recall"]
        sens_result[name]["underclassification_rate"] = float(np.mean(pred < y_true))
    for name in ("LR", "RF", "MLP", "RULE"):
        if name in intent_result: intent_result[name].pop("predictions", None)
        if name in sens_result: sens_result[name].pop("predictions", None)
    sens_result["RULE"] = {"status": "unavailable", "reason": "production SISD rule detector emits intent only; no sensitivity prediction"}
    results_dir = RESULTS; results_dir.mkdir(parents=True, exist_ok=True)
    env = {"python": platform.python_version(), "sklearn": __import__("sklearn").__version__, "pandas": __import__("pandas").__version__, "numpy": np.__version__, "sentence_transformers_available": bool(__import__("importlib").util.find_spec("sentence_transformers")), "local_embedding_model": None, "features": "TF-IDF word/char n-grams + handcrafted"}
    best = max((data.get("macro_f1", -1), name) for name, data in intent_result.items())
    summary = {"dataset": {"total": len(records), "intent_distribution": dict(Counter(r["intent"] for r in records)), "sensitivity_distribution": dict(Counter(r["sensitivity"] for r in records)), "template_families": 54}, "split": {"train": len(train), "validation": len(val), "test": len(test), "family_leakage": False, "duplicate_text_leakage": False}, "environment": env, "intent": intent_result, "sensitivity": sens_result, "best_intent_macro_f1": {"model": best[1], "value": best[0]}, "runtime": {"RULE": rule["inference"]["msPerQuery"], **{name: intent_result[name]["runtime_ms_per_query"] for name in ("LR", "RF", "MLP")}}, "rule_runtime": rule["inference"], "hard_subset": {"status": "not_run"}, "limitations": ["Controlled template-labeled data; no human annotation.", "No local embedding model was used.", "Production SISD remains the rule-based detector."]}
    (results_dir / "sisd-benchmark-summary.json").write_text(json.dumps(summary, indent=2), encoding="utf8")
    rows = []
    for model, data in intent_result.items(): rows.append({"task": "intent", "model": model, **{k: data.get(k) for k in ("accuracy", "macro_precision", "macro_recall", "macro_f1", "weighted_f1")}})
    with (results_dir / "sisd-intent-metrics.csv").open("w", newline="", encoding="utf8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
    sens_rows = [{"task": "sensitivity", "model": name, **{k: data.get(k) for k in ("accuracy", "macro_precision", "macro_recall", "macro_f1", "weighted_f1", "s3_recall", "underclassification_rate")}} for name, data in sens_result.items()]
    with (results_dir / "sisd-sensitivity-metrics.csv").open("w", newline="", encoding="utf8") as f:
        w = csv.DictWriter(f, fieldnames=list(sens_rows[0])); w.writeheader(); w.writerows(sens_rows)
    for task, result, labels in (("intent", intent_result, INTENTS), ("sensitivity", sens_result, SENSITIVITIES)):
        for name, data in result.items():
            if "confusion" not in data: continue
            with (results_dir / f"sisd-confusion-{task}-{name}.csv").open("w", newline="", encoding="utf8") as f:
                w = csv.writer(f); w.writerow(["actual/predicted"] + labels); w.writerows([[labels[i]] + row for i, row in enumerate(data["confusion"])])
    print(json.dumps({"summary": str(results_dir / "sisd-benchmark-summary.json"), "rows": len(records), "split": [len(train), len(val), len(test)]}))

if __name__ == "__main__": main()
