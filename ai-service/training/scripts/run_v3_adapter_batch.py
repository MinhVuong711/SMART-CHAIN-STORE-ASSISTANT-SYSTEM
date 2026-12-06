#!/usr/bin/env python3
import json, time, urllib.request, urllib.error, os
import sys
if hasattr(sys.stdout, "reconfigure"): sys.stdout.reconfigure(encoding="utf-8", errors="replace")
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]; out=ROOT/"output/local-assistant-evaluation/adapter-batch-v3.jsonl"
pool=[json.loads(line) for line in (ROOT/"datasets/unified-v3/test.jsonl").read_text(encoding="utf-8").splitlines()]
only=set(filter(None,os.getenv("ADAPTER_CASE_IDS","").split(",")))
if only: pool=[r for r in pool if r.get("id") in only]
rows=[]
rows.extend([r for r in pool if r.get("metadata",{}).get("scenario")=="grounded_generation" and r.get("metadata",{}).get("intent") not in ("comparison","trend","top_products")][:10])
rows.extend([r for r in pool if r.get("metadata",{}).get("scenario")=="grounded_generation" and r.get("metadata",{}).get("intent") in ("comparison","trend","top_products")][:6])
for scenario,count in [("multi_turn",6),("no_evidence",4),("security_refusal",4)]:
    rows.extend([r for r in pool if r.get("metadata",{}).get("scenario")==scenario][:count])
results=[]
for row in rows:
    body=json.loads(row["messages"][1]["content"]); started=time.time(); item={"id":row["id"]}
    try:
        req=urllib.request.Request("http://127.0.0.1:8012/generate",data=json.dumps(body,ensure_ascii=False).encode(),headers={"Content-Type":"application/json"},method="POST")
        with urllib.request.urlopen(req,timeout=int(os.getenv("ADAPTER_CASE_TIMEOUT_SEC","60"))) as response:
            raw=response.read().decode("utf-8",errors="replace"); item.update({"httpStatus":response.status,"rawJsonParse":True,"draft":json.loads(raw)})
            draft=item["draft"]; meta=draft.get("_adapterMeta",{}) if isinstance(draft,dict) else {}; item.update({"promptTokenCount":meta.get("promptTokenCount"),"generatedTokenCount":meta.get("generatedTokenCount")}); item["draftValid"]=bool(isinstance(draft,dict) and isinstance(draft.get("answer"),str) and draft["answer"].strip() and isinstance(draft.get("claims"),list)); item["reason"]=None if item["draftValid"] else "INVALID_DRAFT"
    except Exception as exc:
        error_code=None; redacted=type(exc).__name__+": "+str(exc)[:240]
        if isinstance(exc, urllib.error.HTTPError):
            try:
                payload=json.loads(exc.read().decode("utf-8",errors="replace")); error_code=payload.get("error"); redacted=str(payload.get("message",error_code))[:240]
            except Exception: pass
        item.update({"httpStatus":getattr(exc,"code",None),"errorCode":error_code,"rawJsonParse":False,"draftValid":False,"reason":redacted,"promptTokenCount":None,"generatedTokenCount":None})
    item["elapsedMs"]=round((time.time()-started)*1000,2); results.append(item); print(json.dumps(item,ensure_ascii=False),flush=True)
out.parent.mkdir(parents=True,exist_ok=True); out.write_text("\n".join(json.dumps(x,ensure_ascii=False) for x in results)+"\n",encoding="utf-8")
valid=sum(x["draftValid"] for x in results); lat=sorted(x["elapsedMs"] for x in results); p95=lat[min(len(lat)-1,max(0,int(len(lat)*.95)-1))] if lat else None
summary={"total":len(results),"valid":valid,"localAdapterValidDraftRate":valid/len(results) if results else None,"medianMs":lat[len(lat)//2] if lat else None,"p95Ms":p95,"fallbackRate":"NOT_APPLICABLE_DIRECT_ADAPTER"}; (out.parent/"adapter-batch-v3-summary.json").write_text(json.dumps(summary,indent=2),encoding="utf-8"); print(json.dumps(summary,indent=2))
