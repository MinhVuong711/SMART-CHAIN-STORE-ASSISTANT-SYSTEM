#!/usr/bin/env python3
import argparse, json, re, sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]; DATA=ROOT/"datasets"
PII=re.compile(r"[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\b(?:\+?84|0)(?:3|5|7|8|9)\d{8,9}\b",re.I)
def load(path):
    with path.open(encoding="utf-8") as f: return [json.loads(x) for x in f if x.strip()]
def main():
    ap=argparse.ArgumentParser(); ap.add_argument("--dataset-dir",default=str(DATA)); args=ap.parse_args(); data_dir=Path(args.dataset_dir)
    errors=[]; splits={n:load(data_dir/f"{n}.jsonl") for n in ("train","validation","test")}; seen=set()
    scenario_sets={}
    for name,rows in splits.items():
        scenario_sets[name]={r.get("metadata",{}).get("scenarioKey") for r in rows if r.get("metadata",{}).get("scenarioKey")}
        for r in rows:
            if not r.get("id") or not isinstance(r.get("messages"),list) or len(r["messages"])!=3: errors.append(f"{name}: malformed {r.get('id')}")
            blob=json.dumps(r,ensure_ascii=False)
            if PII.search(blob): errors.append(f"{name}: possible PII {r.get('id')}")
            if name=="test" and blob in seen: errors.append(f"test duplicate {r.get('id')}")
            if name!="test": seen.add(blob)
            meta=r.get("metadata",{}); messages=r.get("messages",[])
            if meta.get("behaviorLabel")=="BUSINESS_QUERY" and len(messages)>1:
                try:
                    request=json.loads(messages[1].get("content","")); safe=request.get("safeEvidence"); assistant=json.loads(messages[-1].get("content","")); draft=assistant.get("draftResponse",{})
                    if safe is not None and (not draft.get("answer") or not isinstance(draft.get("claims"),list) or any(c.get("metric") not in (request.get("claimContract",{}).get("claimableMetrics") or []) for c in draft.get("claims",[]))): errors.append(f"{name}: invalid grounded draft {r.get('id')}")
                except (ValueError,TypeError): errors.append(f"{name}: invalid grounded JSON {r.get('id')}")
    tagged=[(a,b) for a in scenario_sets for b in scenario_sets if a<b and scenario_sets[a]&scenario_sets[b]]
    if tagged: errors.append("scenarioKey overlap: "+str(tagged))
    minimum = 1500 if data_dir.name == "unified-v3" else 2400
    if sum(map(len,splits.values())) < minimum: errors.append(f"dataset has fewer than {minimum} rows")
    if data_dir.name=="unified-v2" and not any(r.get("metadata",{}).get("scenario")=="grounded_generation" for r in splits["train"]+splits["validation"]+splits["test"]): errors.append("unified-v2 has no grounded_generation samples")
    if errors: print("VALIDATION FAILED\n"+"\n".join(errors)); return 1
    print(json.dumps({"valid":True,"counts":{k:len(v) for k,v in splits.items()},"total":sum(map(len,splits.values()))})); return 0
if __name__=="__main__": sys.exit(main())
