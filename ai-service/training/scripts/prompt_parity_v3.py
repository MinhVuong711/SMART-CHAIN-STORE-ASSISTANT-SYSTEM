#!/usr/bin/env python3
"""Exact parity audit between v3 JSONL and shared runtime contract."""
import json, sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]; sys.path.insert(0,str(ROOT))
from prompt_contract import SYSTEM_INSTRUCTION, build_messages
sample=json.loads((ROOT/"datasets/unified-v3/train.jsonl").read_text(encoding="utf-8").splitlines()[0])
payload=json.loads(sample["messages"][1]["content"])
runtime=build_messages(payload["queryProfile"],payload["routePlan"],payload["safeEvidence"],payload["claimContract"],payload["conversationHistory"])
output=json.loads(sample["messages"][2]["content"])
checks={"system_instruction_exact":sample["messages"][0]["content"]==SYSTEM_INSTRUCTION==runtime[0]["content"],"rendered_json_exact":sample["messages"][1]["content"]==runtime[1]["content"],"field_order":list(payload)==["queryProfile","routePlan","safeEvidence","claimContract","conversationHistory"],"queryProfile":"queryProfile" in payload,"routePlan":"routePlan" in payload,"safeEvidence.metrics":"metrics" in payload["safeEvidence"],"claimContract.claimableMetrics":"claimableMetrics" in payload["claimContract"],"conversationHistory":"conversationHistory" in payload,"output_schema":all(k in output for k in ("behaviorLabel","semanticPlan","responsePolicy","draftResponse"))}
result={"status":"PASS" if all(checks.values()) else "FAIL","checks":checks,"systemInstruction":SYSTEM_INSTRUCTION}
(ROOT/"output/local-assistant-evaluation").mkdir(parents=True,exist_ok=True); (ROOT/"output/local-assistant-evaluation/prompt-parity-v3.json").write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding="utf-8"); print(json.dumps(result,ensure_ascii=False,indent=2)); raise SystemExit(0 if result["status"]=="PASS" else 1)
