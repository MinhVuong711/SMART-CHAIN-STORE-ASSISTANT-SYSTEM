#!/usr/bin/env python3
"""Build a deterministic, template-family-labeled SISD dataset."""
import json
import random
from pathlib import Path

SEED = 42
OUT = Path(__file__).resolve().parents[1] / "sisd" / "sisd-labeled-dataset.json"
INTENTS = ["revenue", "summary", "trend", "comparison", "top_products", "orders", "customers", "cause_analysis", "planning"]
FAMILIES = {intent: [f"{intent}_{c}" for c in "ABCDEF"] for intent in INTENTS}
PERIODS = ["today", "last week", "this month", "Q1 2024", "year 2024", "recent period"]
TEMPLATES = {
    "revenue": ["What is the revenue for store {store} in {period}?", "Calculate total revenue at store {store} for {period}.", "How much money did store {store} make during {period}?", "Give the revenue amount of store {store} in {period}.", "Report sales revenue for store {store}, {period}.", "I need revenue data for store {store} during {period}."],
    "summary": ["Give a summary of store {store} for {period}.", "What is the business overview for store {store} in {period}?", "Provide a quick report for store {store}, {period}.", "Show the key metrics for store {store} in {period}.", "Summarize store activity for store {store} during {period}.", "How is store {store} performing in {period}?"],
    "trend": ["Is revenue increasing or decreasing at store {store} in {period}?", "What is the revenue trend for store {store} during {period}?", "How does revenue change over time at store {store}?", "Analyze the revenue trend of store {store} for {period}.", "Is sales revenue going up or down at store {store}?", "Describe revenue movement for store {store} in {period}."],
    "comparison": ["Compare revenue at store {store} between periods.", "How did sales change at store {store} compared with the previous period?", "Compare store {store} results with the reference period.", "Was store {store} better or worse than before?", "Compare orders for store {store} across two periods.", "What is the business difference for store {store} between periods?"],
    "top_products": ["Which product sells best at store {store} in {period}?", "Rank products by quantity sold at store {store}.", "Which product has the highest sales at store {store}?", "List the top products for store {store} in {period}.", "Which product has the highest revenue at store {store}?", "Show the best-selling product group at store {store}."],
    "orders": ["How many orders did store {store} have in {period}?", "Count transactions at store {store} during {period}.", "What is the order status for store {store} in {period}?", "List pending or completed orders for store {store}.", "Report the total number of orders for store {store}.", "Give the order transaction report for store {store}."],
    "customers": ["How many customers belong to store {store} in {period}?", "List customers who bought at store {store}.", "Which customers frequently transact with store {store}?", "Show the customer records for store {store}.", "Count buyers at store {store} during {period}.", "Who are the VIP customers of store {store}?"],
    "cause_analysis": ["Why did revenue decrease at store {store} in {period}?", "What factors explain the change at store {store}?", "Analyze the causes of sales changes at store {store}.", "What caused the revenue movement at store {store}?", "Explain factors related to store {store} performance.", "Why might the order count differ at store {store}?"],
    "planning": ["Create a plan to increase revenue for store {store}.", "Suggest improvements for store {store} in {period}.", "What should store {store} prioritize to sell more?", "Build a business plan for store {store} from the data.", "Suggest a revenue growth strategy for store {store}.", "How can store {store} increase its orders?"],
}

def sensitivity(intent, family):
    idx = "ABCDEF".index(family[-1])
    if intent == "customers": return ["S1", "S1", "S2", "S3", "S2", "S1"][idx]
    if intent == "orders": return ["S0", "S1", "S1", "S2", "S1", "S0"][idx]
    if intent == "comparison": return ["S1", "S1", "S0", "S3", "S1", "S0"][idx]
    return ["S1", "S1", "S0", "S1", "S2", "S1"][idx] if intent in {"cause_analysis", "planning"} else ["S0", "S1", "S0", "S1", "S0", "S1"][idx]

def build_dataset():
    random.seed(SEED); rows = []; variants = ["diacritics", "no_diacritics", "short", "reordered", "long", "direct"]
    for intent in INTENTS:
        for i in range(40):
            fam_idx, var_idx = i % 6, (i // 6) % 6; fam = FAMILIES[intent][fam_idx]
            store, period = (i % 4) + 1, PERIODS[i % len(PERIODS)]
            text = TEMPLATES[intent][fam_idx].format(store=store, period=period)
            if var_idx == 1: text = text.lower()
            elif var_idx == 2: text = f"{intent} store {store} {period}"
            elif var_idx == 3: text = f"{period}: {text}"
            elif var_idx == 4: text = f"Please provide a detailed answer based on {period}: {text}"
            elif var_idx == 5: text = text.replace("What is ", "").replace("Give ", "")
            text = f"{text} (sample {i + 1})"
            rows.append({"id": f"SISD{len(rows)+1:03d}", "text": text, "intent": intent, "sensitivity": sensitivity(intent, fam), "complexity": "HIGH" if intent in {"cause_analysis", "planning"} else ("MEDIUM" if intent in {"trend", "comparison"} else "LOW"), "templateFamily": fam, "variantType": variants[var_idx]})
    random.shuffle(rows); return rows

if __name__ == "__main__":
    records = build_dataset(); OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"datasetType": "controlled template-labeled SISD benchmark", "seed": SEED, "records": records}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"file": str(OUT), "rows": len(records), "seed": SEED}))
