#!/usr/bin/env python3
"""Increase grounded-generation representation in unified-v2 TRAIN only."""
import argparse,json,random
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]; DEFAULT=ROOT/"datasets"/"unified-v2"
PERIODS=["hôm nay","tuần này","tháng này","quý này","năm nay","kỳ tham chiếu"]
TEMPLATES=[
 ("summary","revenue",29900000,"Tóm tắt doanh thu {period} cho tôi."),("summary","total_orders",460,"Tổng hợp số đơn hàng {period}."),
 ("customers","customer_count",120,"Có bao nhiêu khách hàng phát sinh trong {period}?"),("orders","total_orders",460,"Báo cáo số đơn hàng của {period}."),
 ("revenue","revenue",29900000,"Doanh thu cửa hàng trong {period} là bao nhiêu?"),("top_products","order_count",398,"Ai đứng đầu về số đơn trong {period}?"),
 ("top_products","revenue",12900000,"Sản phẩm dẫn đầu doanh thu {period} là gì?"),("trend","revenue","increase","Xu hướng doanh thu qua {period} thế nào?"),
 ("comparison","revenue",29900000,"So sánh doanh thu kỳ hiện tại với kỳ tham chiếu."),("customers","customer_records_truncated",0,"Dữ liệu khách hàng {period} có bị rút gọn không?")]
def sample(i,template):
 intent,metric,value,question=template; period=PERIODS[i%len(PERIODS)]; q=question.format(period=period); profile={"question":q,"intent":intent,"metrics":[metric],"timeRange":period}; route={"route":"HYBRID"}; safe={"source":"synthetic-fixture","period":period,"metrics":{metric:value},"records":[]}; contract={"claimableMetrics":[metric]}; output={"behaviorLabel":"BUSINESS_QUERY","semanticPlan":{"intent":intent,"metrics":[metric],"aggregation":"sum","ranking":None,"timeRange":period,"ambiguity":"NONE"},"responsePolicy":"CONTINUE_PIPELINE","draftResponse":{"answer":f"Kết quả {metric} trong {period}: {value}.","claims":[{"type":"numeric" if isinstance(value,(int,float)) else "trend","metric":metric,"value":value}]}}
 return {"id":f"UNIFIED_G_EXTRA_{i:06d}","messages":[{"role":"system","content":"You are a retail assistant semantic planner and grounded answer generator. Return strict JSON only."},{"role":"user","content":json.dumps({"queryProfile":profile,"routePlan":route,"safeEvidence":safe,"claimContract":contract},ensure_ascii=False)},{"role":"assistant","content":json.dumps(output,ensure_ascii=False)}],"metadata":{"scenario":"grounded_generation","scenarioKey":f"grounded_train_extra_{i:06d}","syntheticFixture":True,"behaviorLabel":"BUSINESS_QUERY","intent":intent,"claimableMetrics":[metric]}}
def main():
 ap=argparse.ArgumentParser(); ap.add_argument("--dataset-dir",default=str(DEFAULT)); ap.add_argument("--target-grounded-ratio",type=float,default=.55); ap.add_argument("--seed",type=int,default=42); args=ap.parse_args(); random.seed(args.seed); d=Path(args.dataset_dir)
 train=[json.loads(x) for x in (d/"train.jsonl").read_text(encoding="utf-8").splitlines() if x.strip()]; val=(d/"validation.jsonl").read_text(encoding="utf-8"); test=(d/"test.jsonl").read_text(encoding="utf-8")
 grounded=sum(1 for x in train if x.get("metadata",{}).get("scenario")=="grounded_generation"); need=max(0,int((args.target_grounded_ratio*len(train)-grounded)/(1-args.target_grounded_ratio))); extras=[sample(i+1,TEMPLATES[i%len(TEMPLATES)]) for i in range(need)]; train.extend(extras); random.shuffle(train); (d/"train.jsonl").write_text("\n".join(json.dumps(x,ensure_ascii=False) for x in train)+"\n",encoding="utf-8")
 report=json.loads((d/"dataset-report.json").read_text(encoding="utf-8")); report.update({"raw_counts":{"before_train":len(train)-need,"validation":len(val.splitlines()),"test":len(test.splitlines())},"effective_training_counts":{"train":len(train),"grounded_generation":sum(1 for x in train if x.get("metadata",{}).get("scenario")=="grounded_generation"),"semantic_planning":sum(1 for x in train if x.get("metadata",{}).get("scenario")=="semantic_planning"),"grounded_ratio":sum(1 for x in train if x.get("metadata",{}).get("scenario")=="grounded_generation")/len(train),"added_grounded":need},"validation_test_oversampled":False}); (d/"dataset-report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8"); print(json.dumps(report,ensure_ascii=False,indent=2))
if __name__=="__main__": main()
