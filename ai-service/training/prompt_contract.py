"""Single prompt contract shared by dataset, trainer, parity audit and runtime."""
import json
SYSTEM_INSTRUCTION = ("Return unified JSON only: behaviorLabel, semanticPlan, responsePolicy, draftResponse. "
"For BUSINESS_QUERY, draftResponse.answer must be Vietnamese and every number must have a matching draftResponse.claims entry. "
"Use only SafeEvidence metrics allowed by ClaimContract. For missing evidence or non-business requests, keep draftResponse empty.")
def _history(history, max_turns=6, max_chars=1200):
    items = history if isinstance(history, list) else []
    out=[]; used=0
    for item in reversed(items[-max_turns:]):
        if not isinstance(item, dict): continue
        text=str(item.get("content", "")); remain=max_chars-used
        if remain<=0: break
        clean={"role":item.get("role","user"),"content":text[:remain]}
        out.append(clean); used += len(clean["content"])
    return list(reversed(out))
def build_unified_runtime_payload(query_profile, route_plan, safe_evidence, claim_contract, conversation_history=None):
    return {"queryProfile":query_profile or {},"routePlan":route_plan or {},"safeEvidence":safe_evidence or {},"claimContract":claim_contract or {},"conversationHistory":_history(conversation_history)}
def build_messages(query_profile, route_plan, safe_evidence, claim_contract, conversation_history=None):
    payload=build_unified_runtime_payload(query_profile,route_plan,safe_evidence,claim_contract,conversation_history)
    return [{"role":"system","content":SYSTEM_INSTRUCTION},{"role":"user","content":json.dumps(payload,ensure_ascii=False,separators=(",",":"))}]
