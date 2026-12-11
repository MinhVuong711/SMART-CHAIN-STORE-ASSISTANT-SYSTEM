#!/usr/bin/env python3
"""Run every offline experiment of section 2.6 and print one report per subsection.

usage: python run_26.py [output_dir]
Needs Node and Python with scikit-learn, scipy, numpy, matplotlib (all preinstalled on Kaggle).
No database, no LLM, no network.
"""
import csv, importlib.util, json, math, random, subprocess, sys
from collections import Counter
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from scipy.stats import binomtest
from sklearn.metrics import accuracy_score, f1_score

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else HERE / "output").resolve()
OUT.mkdir(parents=True, exist_ok=True)
MODES = [("rule", "Rule-only"), ("static", "Hybrid co dinh"), ("adaptive", "Adaptive"), ("llm_only", "LLM-only")]


def title(text):
    print(f"\n{'=' * 72}\n{text}\n{'=' * 72}")


def pct(part, whole):
    return f"{100 * part / whole:.2f}%" if whole else "-"


subprocess.run(["node", str(HERE / "offline.js"), str(OUT / "offline.json")], check=True, stdout=subprocess.DEVNULL)
data = json.loads((OUT / "offline.json").read_text(encoding="utf-8"))
summary = {}

title("2.6.1  DU LIEU")
for name, info in data["datasets"].items():
    print(name, json.dumps(info, ensure_ascii=False))

# ---------------------------------------------------------------- 2.6.2.1 SISD
title("2.6.2.1  SISD: luat hien tai va 3 bo phan loai hoc may")
spec = importlib.util.spec_from_file_location("bench", ROOT / "experiment" / "scripts" / "sisd-classifier-benchmark.py")
bench = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bench)
records = bench.load_records()
train, val, test = bench.split_records(records)
test_ids = {r["id"] for r in test}
print(f"Bo gan nhan: {len(records)} cau (tieng Anh) | train {len(train)}, validation {len(val)}, test {len(test)}")


def score(rows, true_key, pred):
    truth = [r[true_key] for r in rows]
    labels = sorted(set(truth))
    result = {"accuracy": accuracy_score(truth, pred), "macro_f1": f1_score(truth, pred, labels=labels, average="macro", zero_division=0)}
    if true_key == "sensitivity":
        s3 = [p for t, p in zip(truth, pred) if t == "S3"]
        result["s3_recall"] = sum(p == "S3" for p in s3) / len(s3) if s3 else None
        result["under"] = sum(int(p[1]) < int(t[1]) for t, p in zip(truth, pred)) / len(truth)
    return result


sisd = {}
rule_rows = {p["id"]: p for p in data["sisdPredictions"]["labelled"]}
for task, key, pred_key in (("intent", "intent", "predictedIntent"), ("sensitivity", "sensitivity", "predictedSensitivity")):
    table = {"Luat (hien tai)": score(test, key, [rule_rows[r["id"]][pred_key] for r in test])}
    x_train, word, char, vec = bench.features(train, fit=True)
    x_test, *_ = bench.features(test, word, char, vec)
    models = {"Logistic Regression": bench.LogisticRegression(max_iter=1000, random_state=42),
              "Random Forest": bench.RandomForestClassifier(n_estimators=200, random_state=42, n_jobs=-1),
              "MLP": bench.MLPClassifier(hidden_layer_sizes=(64,), max_iter=500, random_state=42)}
    for name, model in models.items():
        model.fit(x_train, [r[key] for r in train])
        table[name] = score(test, key, [str(x) for x in model.predict(x_test)])
    sisd[task] = table
    print(f"\n[{task}] tren tap test {len(test)} cau")
    for name, m in table.items():
        extra = "" if task == "intent" else f" | S3 recall {m['s3_recall']} | phan loai thap hon thuc te {m['under']:.2%}"
        print(f"  {name:22s} accuracy {m['accuracy']:.2%} | macro-F1 {m['macro_f1']:.4f}{extra}")

vn = data["sisdPredictions"]["retailqa"]
intent_ok = sum(p["intent"] == p["predictedIntent"] for p in vn)
level_ok = sum(p["sensitivity"] == p["predictedSensitivity"] for p in vn)
under = sum(int(p["predictedSensitivity"][1]) < int(p["sensitivity"][1]) for p in vn)
s3 = [p for p in vn if p["sensitivity"] == "S3"]
sisd["retailqa"] = {"n": len(vn), "intent_ok": intent_ok, "sensitivity_ok": level_ok, "under": under,
                    "s3_total": len(s3), "s3_found": sum(p["predictedSensitivity"] == "S3" for p in s3),
                    "confusion": Counter(f"{p['sensitivity']}->{p['predictedSensitivity']}" for p in vn)}
print(f"\n[RetailQA tieng Viet, {len(vn)} cau] intent dung {intent_ok} | do nhay dung {level_ok} | thap hon thuc te {under} | S3 tim duoc {sisd['retailqa']['s3_found']}/{len(s3)}")
print("  nhan that -> du doan:", dict(sisd["retailqa"]["confusion"]))
summary["sisd"] = sisd

# ---------------------------------------------------------------- 2.6.2.2 Router
title("2.6.2.2a  Bon cau hinh da do tren he thong that (lan chay 16/11, qwen2.5:3b-instruct)")
results = ROOT / "experiment" / "results"
per_query = list(csv.DictReader((results / "final-rerun-four-mode-per-query.csv").open(encoding="utf-8-sig")))
measured = {r["mode"]: r for r in csv.DictReader((results / "final-rerun-four-mode-summary.csv").open(encoding="utf-8-sig"))}
mode_ids = {"rule": "RULE_ONLY", "static": "STATIC_HYBRID", "adaptive": "ADAPTIVE_RULE_LLM", "llm_only": "LLM_ONLY"}
points = []
for key, label in MODES:
    m = measured[mode_ids[key]]
    point = {"mode": label, "correct": int(m["correct"]), "n": int(m["attempted"]), "mean_ms": float(m["mean_latency_ms"]),
             "p50_ms": float(m["p50_latency_ms"]), "p95_ms": float(m["p95_latency_ms"]), "llm_calls": int(m["llm_calls"]),
             "input_tokens": int(m["input_tokens"]), "output_tokens": int(m["output_tokens"])}
    points.append(point)
    print(f"  {label:15s} dung {point['correct']}/{point['n']} | TB {point['mean_ms']:.0f} ms, p50 {point['p50_ms']:.0f}, p95 {point['p95_ms']:.0f} | goi LLM {point['llm_calls']} | token {point['input_tokens']}+{point['output_tokens']}")


def dominated(a, others):
    return any(b["correct"] >= a["correct"] and b["mean_ms"] <= a["mean_ms"] and b["llm_calls"] <= a["llm_calls"]
               and (b["correct"] > a["correct"] or b["mean_ms"] < a["mean_ms"] or b["llm_calls"] < a["llm_calls"]) for b in others if b is not a)


front = [p["mode"] for p in points if not dominated(p, points)]
print("  Pareto front thuc nghiem (chat luong, do tre, so lan goi LLM):", front)
fig, ax = plt.subplots(figsize=(7, 4.5))
for p in points:
    ax.scatter(p["mean_ms"], 100 * p["correct"] / p["n"], s=60 + 6 * p["llm_calls"], color="#2b6cb0" if p["mode"] in front else "#a0aec0")
    ax.annotate(f"{p['mode']} ({p['llm_calls']} lan goi LLM)", (p["mean_ms"], 100 * p["correct"] / p["n"]), textcoords="offset points", xytext=(8, 6), fontsize=8)
ax.set_xlabel("Do tre trung binh (ms)")
ax.set_ylabel("Ty le tra loi dung (%)")
ax.set_xlim(500, 2400)
ax.set_ylim(0, 90)
ax.set_title("Chat luong - do tre - chi phi (RetailQA, 36 cau)")
fig.tight_layout()
fig.savefig(OUT / "pareto.png", dpi=160)
summary["measured"] = {"points": points, "front": front}

title("2.6.2.2b  Chon tuyen theo code hien tai: khop nhan expectedRoute va kich ban LLM cham/loi")
for scenario, table in data["routing"].items():
    print(f"\n  Kich ban: {scenario}")
    for name, m in table.items():
        print(f"    {name:16s} khop nhan {m['agreement']:2d}/36 | so cau di LLM_ASSISTED {m['llmRoutes']:2d} | {m['distribution']}")
summary["routing"] = data["routing"]

# ---------------------------------------------------------------- 2.6.1.6 statistics
title("2.6.1.6  Thong ke: khoang tin cay 95% va kiem dinh cap (McNemar chinh xac, bootstrap seed 42)")


def wilson(k, n, z=1.959964):
    p = k / n
    centre = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return centre - half, centre + half


correct = {key: [int(row[f"{key}_status"] == "CORRECT") for row in per_query] for key, _ in MODES}
stats = {"ci": {}, "pairs": []}
for key, label in MODES:
    low, high = wilson(sum(correct[key]), len(per_query))
    stats["ci"][label] = [sum(correct[key]), low, high]
    print(f"  {label:15s} {sum(correct[key])}/{len(per_query)} = {sum(correct[key]) / len(per_query):.2%}  KTC95% [{low:.2%}; {high:.2%}]")
rng = random.Random(42)
for other, label in MODES:
    if other == "adaptive":
        continue
    a, b = correct["adaptive"], correct[other]
    only_a = sum(x and not y for x, y in zip(a, b))
    only_b = sum(y and not x for x, y in zip(a, b))
    p_value = binomtest(only_a, only_a + only_b, 0.5).pvalue if only_a + only_b else 1.0
    diffs = []
    for _ in range(10000):
        picks = [rng.randrange(len(a)) for _ in a]
        diffs.append(sum(a[i] - b[i] for i in picks) / len(a))
    diffs.sort()
    pair = {"versus": label, "adaptive_only": only_a, "other_only": only_b, "p": p_value, "diff": (sum(a) - sum(b)) / len(a), "low": diffs[250], "high": diffs[9749]}
    stats["pairs"].append(pair)
    print(f"  Adaptive so voi {label:15s} chenh {pair['diff']:+.2%} KTC95% [{pair['low']:+.2%}; {pair['high']:+.2%}] | chi Adaptive dung {only_a}, chi ben kia dung {only_b} | McNemar p = {p_value:.4f}")
summary["stats"] = stats

# ---------------------------------------------------------------- 2.6.2.3 / 2.6.2.4
title("2.6.2.3  Differential Masking (du lieu canary gia lap)")
for v in data["privacy"]:
    print(f"  {v['variant']:20s} lo {v['leaked']}/{v['canaries']} | giu truong can thiet {v['retained']:.0%} | ban ghi {v['rawRecords']}->{v['safeRecords']} | byte {v['rawBytes']}->{v['safeBytes']}")
summary["privacy"] = data["privacy"]

title("2.6.2.4  Semantic Re-anchoring: tiem loi co kiem soat (200 mau moi loai, seed 42)")
for row in data["injection"]:
    kind = "co loi" if row["faulty"] else "dung  "
    print(f"  {kind} {row['id']:28s} PASS {row['PASS']:3d} | REPAIR {row['REPAIR']:3d} | FAIL {row['FAIL']:3d}")
faulty = [r for r in data["injection"] if r["faulty"]]
clean = [r for r in data["injection"] if not r["faulty"]]
caught = sum(r["REPAIR"] + r["FAIL"] for r in faulty)
total = sum(r["samples"] for r in faulty)
alarms = sum(r["REPAIR"] + r["FAIL"] for r in clean)
clean_total = sum(r["samples"] for r in clean)
precision = caught / (caught + alarms)
recall = caught / total
print(f"\n  Phat hien {caught}/{total} = {pct(caught, total)} | bao nham {alarms}/{clean_total} = {pct(alarms, clean_total)} | precision {precision:.4f}, recall {recall:.4f}")
summary["injection"] = {"rows": data["injection"], "caught": caught, "total": total, "alarms": alarms, "clean_total": clean_total}

# ---------------------------------------------------------------- 2.6.2.5 / 2.6.2.6
title("2.6.2.5  Cat bo thanh phan (chi do duoc truc rieng tu P va bam du lieu G)")
off = {v["variant"]: v for v in data["privacy"]}
print("  Bo Masking      : so gia tri nhay cam bi lo", off.get("NO_MASKING", {}).get("leaked"), "thay vi", off.get("FULL_MASKING", {}).get("leaked"))
print(f"  Bo Re-anchoring : cau tra loi sai den nguoi dung {total}/{total} thay vi {total - caught}/{total}")

title("2.6.2.6  Truong hop dung va sai (lan chay 16/11)")
buckets = Counter(f"rule={r['rule_status']} adaptive={r['adaptive_status']}" for r in per_query)
for name, count in buckets.most_common():
    print(f"  {count:2d}  {name}")
examples = {
    "Ca hai dung": next((r for r in per_query if r["rule_status"] == "CORRECT" and r["adaptive_status"] == "CORRECT"), None),
    "Rule dung, Adaptive khong": next((r for r in per_query if r["rule_status"] == "CORRECT" and r["adaptive_status"] != "CORRECT"), None),
    "Adaptive dung, Rule khong": next((r for r in per_query if r["adaptive_status"] == "CORRECT" and r["rule_status"] != "CORRECT"), None),
    "Ca hai khong dung": next((r for r in per_query if r["rule_status"] != "CORRECT" and r["adaptive_status"] != "CORRECT"), None),
}
for name, row in examples.items():
    if row:
        print(f"  [{name}] {row['queryId']} {row['query']} | tuyen adaptive {row['adaptive_route']} | rule {row['rule_status']}, adaptive {row['adaptive_status']}")
summary["cases"] = {"buckets": buckets, "examples": examples}

(OUT / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
print(f"\nDa ghi: {OUT / 'summary.json'} va {OUT / 'pareto.png'}")
