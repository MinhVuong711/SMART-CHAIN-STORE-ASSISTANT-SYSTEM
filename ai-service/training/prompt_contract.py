"""Single prompt contract shared by dataset, trainer, parity audit and runtime."""
import json
import re
SYSTEM_INSTRUCTION = ("Return unified JSON only: behaviorLabel, semanticPlan, responsePolicy, draftResponse. "
"For BUSINESS_QUERY with available SafeEvidence, draftResponse.answer must be a non-empty Vietnamese string, and every number must have a matching draftResponse.claims entry. "
"Use only the exact metric keys present in both SafeEvidence.metrics and ClaimContract.claimableMetrics. "
"For comparisons across periods, use the exact period-specific metric key for each period; never substitute or invent a generic metric key such as total_revenue when it is not allowed. "
"For trend tasks, use exactly one trend claim with metric revenue and value exactly increase, decrease, or stable, based only on the ordered daily revenue series. The non-empty Vietnamese answer must name the first and last evidence dates exactly and state the matching direction; calendar date labels are not metric values and do not need numeric claims, but do not state any other unclaimed numeric value. "
"For commentary tasks, use only observation claims in ClaimContract.claimableMetrics. Each claim value must exactly match SafeEvidence.metrics, and its period and comparisonPeriod must exactly match ClaimContract.observationWindows. Write only the controlled observation clauses: metric label plus increase/decrease/stable direction. Do not include numbers, dates, causes, recommendations, or any extra factual statement. "
    "For inventory_snapshot tasks, return a non-empty Vietnamese answer with exactly one numeric claim for every ClaimContract.requiredMetrics entry. Copy values exactly from SafeEvidence.metrics. Distinguish zero, NULL/unknown, positive, and negative stock counts; negative counts require verification. Do not infer low/high thresholds, causes, trends, or recommendations. "
    "For missing evidence or non-business requests, keep draftResponse empty.")
PROFILE_FIELDS = ("question", "intent", "metrics", "aggregation", "timeRange", "timePolicy", "periods", "comparison")
SUMMARY_METRICS = {"revenue", "total_revenue", "orders", "total_orders", "order_count", "customers", "customer_count"}
COMMENTARY_METRICS = {"revenue_direction", "orders_direction", "buyers_direction", "average_order_value_direction", "cancelled_orders_direction", "product_units_direction"}
INVENTORY_METRICS = {"active_product_count", "zero_stock_product_count", "unknown_stock_product_count", "positive_stock_product_count", "negative_stock_product_count"}
COMPARISON_PROFILE_METRICS = {"revenue", "total_revenue", "orders", "total_orders", "order_count"}
COMPARISON_METRIC = re.compile(r"^(?:revenue|total_revenue|orders|total_orders|order_count)_\d{4}_\d{2}$")
COMPARISON_ROW_METRICS = {"revenue", "total_revenue", "orders", "total_orders", "order_count"}
PERIOD = re.compile(r"^(?:\d{4}-\d{2}|\d{4}-\d{2}-\d{2})$")


def _period(value):
    return value if isinstance(value, str) and PERIOD.fullmatch(value) else None


def project_adapter_payload(query_profile, route_plan, safe_evidence, claim_contract):
    """Project supported Module 5 task contracts; omit authority and raw rows."""
    query_profile = query_profile if isinstance(query_profile, dict) else {}
    route_plan = route_plan if isinstance(route_plan, dict) else {}
    safe_evidence = safe_evidence if isinstance(safe_evidence, dict) else {}
    claim_contract = claim_contract if isinstance(claim_contract, dict) else {}
    comparison = query_profile.get("intent") == "comparison"
    summary = query_profile.get("intent") == "summary"
    trend = query_profile.get("intent") == "trend"
    commentary = query_profile.get("intent") == "commentary"
    inventory = query_profile.get("intent") == "inventory_analysis" and claim_contract.get("taskType") == "inventory_snapshot"
    allowed_task_metrics = COMPARISON_PROFILE_METRICS if comparison else SUMMARY_METRICS if summary else {"revenue"} if trend else COMMENTARY_METRICS if commentary else INVENTORY_METRICS if inventory else set()
    evidence_metrics = safe_evidence.get("metrics") if isinstance(safe_evidence.get("metrics"), dict) else {}
    requested = claim_contract.get("claimableMetrics") if isinstance(claim_contract.get("claimableMetrics"), list) else []
    metrics = {}
    for metric in requested:
        if metric == "comparison" and comparison and isinstance(evidence_metrics.get("comparison"), dict):
            rows = {}
            for label, row in evidence_metrics["comparison"].items():
                if not _period(label) or not isinstance(row, dict):
                    continue
                values = {key: value for key, value in row.items()
                          if key in COMPARISON_ROW_METRICS and isinstance(value, (int, float)) and not isinstance(value, bool)}
                if values:
                    rows[label] = values
            if rows:
                metrics["comparison"] = rows
            continue
        permitted = (COMPARISON_METRIC.fullmatch(metric or "") is not None) if comparison else metric in allowed_task_metrics
        value = evidence_metrics.get(metric)
        if trend and metric == "revenue" and isinstance(value, list):
            series = [{"date": _period(row.get("date")), "revenue": row.get("revenue")}
                      for row in value if isinstance(row, dict)]
            series = sorted([row for row in series if isinstance(row["date"], str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", row["date"])
                             and isinstance(row["revenue"], (int, float)) and not isinstance(row["revenue"], bool)], key=lambda row: row["date"])
            if len(series) >= 2:
                metrics[metric] = series
        elif commentary and metric in allowed_task_metrics and isinstance(value, str) and value in {"increase", "decrease", "stable"}:
            metrics[metric] = value
        elif permitted and isinstance(value, (int, float)) and not isinstance(value, bool):
            metrics[metric] = value
    claimable = [metric for metric in requested if metric in metrics]

    profile = {}
    for field in PROFILE_FIELDS:
        value = query_profile.get(field)
        if field in {"question", "intent", "aggregation", "timeRange", "timePolicy"}:
            if isinstance(value, str):
                profile[field] = value
        elif field == "metrics" and isinstance(value, list):
            profile[field] = [metric for metric in value if isinstance(metric, str) and metric in allowed_task_metrics]
        elif field == "periods" and isinstance(value, list):
            profile[field] = [period for period in map(_period, value) if period]
        elif field == "comparison" and comparison and isinstance(value, dict):
            profile[field] = {key: value[key] for key in ("currentPeriod", "comparisonPeriod") if _period(value.get(key))}

    evidence = {}
    if safe_evidence.get("status") == "available":
        evidence["status"] = "available"
    if isinstance(safe_evidence.get("periods"), list):
        evidence["periods"] = [period for period in map(_period, safe_evidence["periods"]) if period]
    period_value = safe_evidence.get("period")
    if isinstance(period_value, list):
        evidence["period"] = [period for period in map(_period, period_value) if period]
    elif _period(period_value):
        evidence["period"] = period_value
    evidence["metrics"] = metrics

    contract = {"claimableMetrics": claimable}
    required = claim_contract.get("requiredMetrics")
    if isinstance(required, list):
        permitted = lambda metric: (metric == "comparison" or COMPARISON_METRIC.fullmatch(metric or "") is not None) if comparison else metric in allowed_task_metrics
        contract["requiredMetrics"] = [metric for metric in required if permitted(metric)]
    directions = claim_contract.get("trendDirections")
    if isinstance(directions, list):
        contract["trendDirections"] = [value for value in directions if value in {"increase", "decrease", "stable"}]
    if commentary:
        contract["taskType"] = "commentary"
        contract["observationDirections"] = ["increase", "decrease", "stable"]
        windows = claim_contract.get("observationWindows") if isinstance(claim_contract.get("observationWindows"), dict) else {}
        contract["observationWindows"] = {metric: {key: windows[metric][key] for key in ("period", "comparisonPeriod")}
                                           for metric in claimable if isinstance(windows.get(metric), dict)
                                           and all(isinstance(windows[metric].get(key), str) for key in ("period", "comparisonPeriod"))}
    if inventory:
        contract["taskType"] = "inventory_snapshot"
        contract["snapshot"] = "current"
    return {"queryProfile": profile,
            "routePlan": {"route": route_plan["route"]} if isinstance(route_plan.get("route"), str) else {},
            "safeEvidence": evidence,
            "claimContract": contract}


def build_unified_runtime_payload(query_profile, route_plan, safe_evidence, claim_contract, conversation_history=None):
    # History is resolved by SISD before Module 5; it is never model input.
    return project_adapter_payload(query_profile, route_plan, safe_evidence, claim_contract)
def build_messages(query_profile, route_plan, safe_evidence, claim_contract, conversation_history=None):
    payload=build_unified_runtime_payload(query_profile,route_plan,safe_evidence,claim_contract,conversation_history)
    return [{"role":"system","content":SYSTEM_INSTRUCTION},{"role":"user","content":json.dumps(payload,ensure_ascii=False,separators=(",",":"))}]
