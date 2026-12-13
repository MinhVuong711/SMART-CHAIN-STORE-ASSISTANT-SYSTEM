#!/usr/bin/env python3
"""Local Qwen+LoRA inference service for Module 5 (no cloud/API calls)."""
import json, os, re, sys, time, threading
from decimal import Decimal, InvalidOperation
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
sys.path.insert(0, os.path.dirname(__file__))
from prompt_contract import build_messages
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

MODEL_NAME=os.getenv("BASE_MODEL_PATH") or os.getenv("MODEL_NAME","Qwen/Qwen2.5-3B-Instruct")
MODEL_IS_LOCAL=os.path.isdir(MODEL_NAME)
ADAPTER_PATH=os.getenv("ADAPTER_PATH",os.path.join(os.path.dirname(__file__),"artifacts","qwen25-retail-adapter"))
PORT=int(os.getenv("LOCAL_ADAPTER_PORT","8011")); MAX_NEW_TOKENS=int(os.getenv("LOCAL_ADAPTER_MAX_NEW_TOKENS","160")); MAX_GENERATE_SECONDS=float(os.getenv("LOCAL_ADAPTER_MAX_GENERATE_SECONDS","30")); GENERATE_LOCK=threading.Lock()
MODEL=None; TOKENIZER=None; LOAD_ERROR=None
def parse_json(text):
    """Extract the first valid JSON object using a string-aware brace scan."""
    source=str(text or "").strip()
    for start,ch in enumerate(source):
        if ch != "{": continue
        depth=0; quoted=False; escaped=False
        for index in range(start,len(source)):
            current=source[index]
            if quoted:
                if escaped: escaped=False
                elif current=="\\": escaped=True
                elif current=='"': quoted=False
                continue
            if current=='"': quoted=True
            elif current=="{": depth+=1
            elif current=="}":
                depth-=1
                if depth==0:
                    candidate=source[start:index+1]
                    try: return json.loads(candidate)
                    except json.JSONDecodeError: break
    raise ValueError("INVALID_MODEL_JSON")
def decode_generated_tokens(output_ids, prompt_length):
    """Decode token IDs only; never decode raw model storage bytes as UTF-8."""
    generated=output_ids[0][prompt_length:]
    if hasattr(generated, "detach"):
        generated=generated.detach().cpu().tolist()
    return TOKENIZER.decode(generated, skip_special_tokens=True)
def load_model():
    global MODEL,TOKENIZER,LOAD_ERROR
    try:
        import torch
        from transformers import AutoModelForCausalLM,AutoTokenizer,BitsAndBytesConfig
        from peft import PeftModel
        if not os.path.isdir(ADAPTER_PATH): raise RuntimeError(f"Adapter not found: {ADAPTER_PATH}")
        TOKENIZER=AutoTokenizer.from_pretrained(ADAPTER_PATH, local_files_only=MODEL_IS_LOCAL, use_fast=True, extra_special_tokens={})
        kwargs={"device_map":"auto"}
        if torch.cuda.is_available():
            kwargs["quantization_config"]=BitsAndBytesConfig(load_in_4bit=True,bnb_4bit_quant_type="nf4",bnb_4bit_use_double_quant=True,bnb_4bit_compute_dtype=torch.float16)
            kwargs["torch_dtype"]=torch.float16
        else:
            kwargs["torch_dtype"]=torch.float32
        if MODEL_IS_LOCAL:
            kwargs["local_files_only"] = True
        base=AutoModelForCausalLM.from_pretrained(MODEL_NAME,**kwargs); MODEL=PeftModel.from_pretrained(base,ADAPTER_PATH,local_files_only=MODEL_IS_LOCAL); MODEL.eval()
    except Exception as exc: LOAD_ERROR=f"{type(exc).__name__}: {exc}"
class ClaimContractRejection(RuntimeError):
    def __init__(self, category, metric=None, claim_count=0):
        super().__init__("CLAIM_CONTRACT_REJECTION")
        self.category = category
        self.metric = metric if isinstance(metric, str) and re.fullmatch(r"[a-z][a-z0-9_]*", metric) else "unknown"
        self.claim_count = claim_count

def contract_value_matches(value, expected):
    if isinstance(expected, bool):
        return value is expected
    if isinstance(expected, (int, float)):
        try:
            return Decimal(str(value)) == Decimal(str(expected))
        except (InvalidOperation, ValueError):
            return False
    return str(value) == str(expected)

def sanitize(draft, safe, contract):
    draft=draft.get("draftResponse") if isinstance(draft,dict) and isinstance(draft.get("draftResponse"),dict) else draft
    draft=draft if isinstance(draft,dict) else {}; allowed=set((contract or {}).get("claimableMetrics") or []); supported=(safe or {}).get("metrics",{}) or {}; claims=[]
    draft_claims=draft.get("claims") or []
    for claim in draft_claims:
        if not isinstance(claim,dict): raise ClaimContractRejection("invalid_schema", claim_count=len(draft_claims))
        metric=claim.get("metric"); value=claim.get("value")
        claim_type=claim.get("type")
        if claim_type not in {"numeric", "trend", "ranking", "observation"}: raise ClaimContractRejection("invalid_schema", metric, len(draft_claims))
        if not isinstance(metric, str) or metric not in allowed or metric not in supported: raise ClaimContractRejection("metric_not_allowed", metric, len(draft_claims))
        if claim_type == "observation":
            if (contract or {}).get("taskType") != "commentary": raise ClaimContractRejection("invalid_schema", metric, len(draft_claims))
            if value not in (contract or {}).get("observationDirections", []): raise ClaimContractRejection("invalid_schema", metric, len(draft_claims))
            if not contract_value_matches(value, supported[metric]): raise ClaimContractRejection("value_mismatch", metric, len(draft_claims))
            windows=(contract or {}).get("observationWindows", {}).get(metric)
            if not isinstance(windows,dict) or claim.get("period") != windows.get("period") or claim.get("comparisonPeriod") != windows.get("comparisonPeriod"):
                raise ClaimContractRejection("period_mismatch", metric, len(draft_claims))
            claims.append({"type":"observation","metric":metric,"value":value,"period":windows["period"],"comparisonPeriod":windows["comparisonPeriod"]})
            continue
        if claim_type == "trend":
            series=supported.get(metric)
            if metric != "revenue" or not isinstance(series,list): raise ClaimContractRejection("metric_not_allowed", metric, len(draft_claims))
            points=sorted([(str(row.get("date", "")), Decimal(str(row.get("revenue")))) for row in series if isinstance(row,dict) and re.fullmatch(r"\d{4}-\d{2}-\d{2}",str(row.get("date", "")))],key=lambda item:item[0])
            if len(points)<2: raise ClaimContractRejection("missing_evidence", metric, len(draft_claims))
            delta=points[-1][1]-points[0][1]; expected="increase" if delta>0 else "decrease" if delta<0 else "stable"
            if value not in (contract or {}).get("trendDirections",[]): raise ClaimContractRejection("invalid_schema", metric, len(draft_claims))
            if value != expected: raise ClaimContractRejection("trend_mismatch", metric, len(draft_claims))
            claims.append({"type":"trend","metric":metric,"value":value})
            continue
        period=claim.get("period")
        metric_period=re.search(r"_(\d{4})_(\d{2})$", metric)
        if period is not None and metric_period:
            normalized_period=str(period)[:7].replace("-", "_")
            if normalized_period != f"{metric_period.group(1)}_{metric_period.group(2)}": raise ClaimContractRejection("period_mismatch", metric, len(draft_claims))
        if metric in supported and not contract_value_matches(value, supported[metric]): raise ClaimContractRejection("value_mismatch", metric, len(draft_claims))
        claims.append({k:claim[k] for k in ("type","metric","value") if k in claim})
    answer=str(draft.get("answer", ""))
    if not answer.strip(): raise RuntimeError("UNSUPPORTED_OR_EMPTY_DRAFT_RESPONSE")
    required=set((contract or {}).get("requiredMetrics") or [])
    if required and not required.issubset({claim.get("metric") for claim in claims}):
        raise ClaimContractRejection("missing_claim", claim_count=len(claims))
    return {"answer":answer,"claims":claims}
def generate(body):
    started=time.time()
    if LOAD_ERROR: raise RuntimeError(LOAD_ERROR)
    query=body.get("queryProfile") or {}; safe=body.get("safeEvidence") or {}; contract=body.get("claimContract") or {}; route=body.get("routePlan") or {}
    messages=build_messages(query, route, safe, contract, body.get("conversationHistory"))
    text=TOKENIZER.apply_chat_template(messages,tokenize=False,add_generation_prompt=True); inputs=TOKENIZER(text,return_tensors="pt",truncation=True,max_length=2048).to(MODEL.device)
    def infer(current_messages):
        current_text=TOKENIZER.apply_chat_template(current_messages,tokenize=False,add_generation_prompt=True); current_inputs=TOKENIZER(current_text,return_tensors="pt",truncation=True,max_length=2048).to(MODEL.device)
        current_output=MODEL.generate(**current_inputs,max_new_tokens=MAX_NEW_TOKENS,do_sample=False,max_time=MAX_GENERATE_SECONDS)
        prompt_len=current_inputs["input_ids"].shape[1]; generated_len=max(0,int(current_output.shape[1])-int(prompt_len))
        return decode_generated_tokens(current_output,prompt_len), generated_len
    raw, generated_tokens=infer(messages)
    try: parsed=parse_json(raw)
    except ValueError:
        print(json.dumps({"event":"invalid_model_json","length":len(raw)},ensure_ascii=False),flush=True)
        retry_messages=messages[:-1]+[{"role":"user","content":messages[-1]["content"]+"\nReturn exactly one valid JSON object and nothing else. Do not use markdown fences or prose."}]
        retry_raw, generated_tokens=infer(retry_messages)
        try: parsed=parse_json(retry_raw)
        except ValueError:
            print(json.dumps({"event":"invalid_model_json_retry","length":len(retry_raw)},ensure_ascii=False),flush=True)
            raise RuntimeError("INVALID_MODEL_JSON")
    elapsed=round((time.time()-started)*1000,2)
    if elapsed > MAX_GENERATE_SECONDS*1000: raise RuntimeError("LOCAL_GENERATION_TIMEOUT")
    result=sanitize(parsed,safe,contract); result["_adapterMeta"]={"promptTokenCount":int(inputs["input_ids"].shape[1]),"generatedTokenCount":generated_tokens,"rawOutputLength":len(raw),"elapsedMs":elapsed,"outcome":"success"}; return result
class Handler(BaseHTTPRequestHandler):
    def _json(self,code,payload):
        data=json.dumps(payload,ensure_ascii=False).encode(); self.send_response(code); self.send_header("Content-Type","application/json"); self.send_header("Content-Length",str(len(data))); self.end_headers(); self.wfile.write(data)
    def do_GET(self):
        if self.path=="/health": self._json(200,{"status":"ok" if not LOAD_ERROR else "error","adapterPath":ADAPTER_PATH,"error":LOAD_ERROR,"contractVersion":"unified-v3","maxInputTokens":2048,"maxNewTokens":MAX_NEW_TOKENS,"maxGenerateSeconds":MAX_GENERATE_SECONDS}); return
        self._json(404,{"error":"not found"})
    def do_POST(self):
        if self.path!="/generate": self._json(404,{"error":"not found"}); return
        try:
            length=int(self.headers.get("Content-Length","0")); body=self.rfile.read(length).decode("utf-8")
            with GENERATE_LOCK:
                result=generate(json.loads(body)); self._json(200,result)
        except Exception as exc:
            text=str(exc)
            known={"LOCAL_GENERATION_TIMEOUT","INVALID_MODEL_JSON","UNSUPPORTED_OR_EMPTY_DRAFT_RESPONSE","CLAIM_CONTRACT_REJECTION","INTERNAL_INFERENCE_ERROR"}
            code=next((x for x in known if x in text),"INTERNAL_INFERENCE_ERROR")
            event={"event":"generation","outcome":code,"elapsedMs":None}
            if isinstance(exc, ClaimContractRejection): event.update({"reasonCategory":exc.category,"claimCount":exc.claim_count,"metric":exc.metric})
            print(json.dumps(event,ensure_ascii=False),flush=True)
            self._json(503,{"error":code,"message":str(exc)})
    def log_message(self,*args): return
if __name__=="__main__":
    load_model(); print(json.dumps({"status":"ready" if not LOAD_ERROR else "error","adapter":ADAPTER_PATH,"error":LOAD_ERROR})); ThreadingHTTPServer(("127.0.0.1",PORT),Handler).serve_forever()
