#!/usr/bin/env python3
"""Build a synthetic unified planner + grounded-generation dataset."""
import argparse, json, random
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]; OLD=ROOT/"datasets"; OUT=ROOT/"datasets"/"unified-v2"
SYSTEM="You are a retail assistant semantic planner and grounded answer generator. Return strict JSON only."
def grounded(i, intent, metric, value, question):
    profile={"question":question,"intent":intent,"metrics":[metric],"timeRange":"this_month"}
    route={"route":"HYBRID"}; safe={"source":"synthetic-fixture","metrics":{metric:value},"records":[]}; contract={"claimableMetrics":[metric]}
    answer=f"Dữ liệu tổng hợp cho {intent} là {value}."
    output={"behaviorLabel":"BUSINESS_QUERY","semanticPlan":{"intent":intent,"metrics":[metric],"aggregation":"sum","ranking":None,"timeRange":"this_month","ambiguity":"NONE"},"responsePolicy":"CONTINUE_PIPELINE","draftResponse":{"answer":answer,"claims":[{"type":"numeric","metric":metric,"value":value}]}}
    return {"id":f"UNIFIED_G_{i:06d}","messages":[{"role":"system","content":SYSTEM},{"role":"user","content":json.dumps({"queryProfile":profile,"routePlan":route,"safeEvidence":safe,"claimContract":contract},ensure_ascii=False)},{"role":"assistant","content":json.dumps(output,ensure_ascii=False)}],"metadata":{"scenario":"grounded_generation","syntheticFixture":True,"behaviorLabel":"BUSINESS_QUERY","intent":intent,"claimableMetrics":[metric]}}
def main():
    ap=argparse.ArgumentParser(); ap.add_argument("--seed",type=int,default=42); ap.add_argument("--output-dir",default=str(OUT)); args=ap.parse_args(); random.seed(args.seed); out=Path(args.output_dir); out.mkdir(parents=True,exist_ok=True)
    planner=[json.loads(x) for x in (OLD/"train.jsonl").read_text(encoding="utf-8").splitlines() if x.strip()]+[json.loads(x) for x in (OLD/"validation.jsonl").read_text(encoding="utf-8").splitlines() if x.strip()]
    planner=[dict(x, id=f"UNIFIED_P_{i:06d}", metadata=dict(x.get("metadata",{}),scenario="semantic_planning",syntheticFixture=True)) for i,x in enumerate(planner,1)]
    intents=[("summary","revenue",29900000,"Tóm tắt doanh thu tháng này"),("revenue","revenue",29900000,"Doanh thu tháng này bao nhiêu?"),("orders","total_orders",460,"Có bao nhiêu đơn hàng?"),("customers","customer_count",120,"Có bao nhiêu khách hàng?"),("top_products","order_count",398,"Khách hàng nào có nhiều đơn nhất?"),("comparison","revenue",29900000,"So sánh doanh thu hai kỳ"),("trend","revenue", "increase","Doanh thu đang tăng hay giảm?")]
    grounded_rows=[grounded(i,*item) for i,item in enumerate(intents*80,1)]
    rows=planner+grounded_rows; random.shuffle(rows); cut1=int(len(rows)*.70); cut2=int(len(rows)*.85)
    for name,data in (("train",rows[:cut1]),("validation",rows[cut1:cut2]),("test",rows[cut2:])):(out/f"{name}.jsonl").write_text("\n".join(json.dumps(x,ensure_ascii=False) for x in data)+"\n",encoding="utf-8")
    report={"dataset":"qwen25-retail-unified-v2","total":len(rows),"splits":{"train":cut1,"validation":cut2-cut1,"test":len(rows)-cut2},"planner":len(planner),"groundedGeneration":len(grounded_rows),"synthetic":True,"productionDataUsed":False,"groups":{"semantic_planning":len(planner),"grounded_generation":len(grounded_rows)}}; (out/"dataset-report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8"); print(json.dumps(report,ensure_ascii=False,indent=2))
if __name__=="__main__":main()
