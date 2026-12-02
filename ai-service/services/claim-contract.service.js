const CLAIM_TYPES = Object.freeze(["numeric", "trend", "ranking"]);
const TREND_DIRECTIONS = Object.freeze(["increase", "decrease", "stable"]);
const SUPPORTING_METRIC_PARENTS = Object.freeze({
  customer_history: Object.freeze(["customer_count", "customer_records_truncated", "id", "name", "order_count", "total_orders", "total_value", "total_revenue", "first_purchase_date", "last_purchase_date", "rank"]),
});
const TREND_INSTRUCTION = `For trend claims, metric is the canonical metric key and value must be exactly one of: ${TREND_DIRECTIONS.join(", ")}. Never put the metric name in value.`;

function normalizeClaim(claim, claimableMetrics = []) {
  if (!claim || !CLAIM_TYPES.includes(claim.type) || typeof claim.metric !== "string" || !["number", "string"].includes(typeof claim.value)) {
    throw new Error("Claim schema invalid");
  }
  if (!claimableMetrics.includes(claim.metric)) throw new Error(`Claim metric is not evidence-backed: ${claim.metric}`);
  if (claim.type === "numeric") {
    const value = typeof claim.value === "number" ? claim.value : Number(String(claim.value).replace(/,/g, "").replace(/[^0-9.+-]/g, ""));
    if (!Number.isFinite(value)) throw new Error(`Numeric claim is not a number: ${claim.metric}`);
    return { ...claim, value };
  }
  if (claim.type === "trend") {
    const value = String(claim.value).toLowerCase();
    if (!TREND_DIRECTIONS.includes(value)) throw new Error(`Trend claim value invalid: ${claim.metric}`);
    return { ...claim, value };
  }
  return { ...claim, value: String(claim.value) };
}

function normalizeStructured(parsed, claimableMetrics = []) {
  if (!parsed || typeof parsed.answer !== "string" || parsed.answer.length > 1200 || !Array.isArray(parsed.claims) || parsed.claims.length > 5) {
    throw new Error("Structured output missing answer/claims");
  }
  return { ...parsed, claims: parsed.claims.map((claim) => normalizeClaim(claim, claimableMetrics)) };
}

function schemaFor(claimableMetrics = [], upperCase = false) {
  const type = (value) => upperCase ? value.toUpperCase() : value.toLowerCase();
  const schema = {
    type: type("object"),
    properties: {
      answer: { type: type("string") },
      claims: {
        type: type("array"),
        maxItems: 5,
        items: {
          type: type("object"),
          properties: {
            type: { type: type("string"), enum: CLAIM_TYPES },
            metric: { type: type("string"), enum: claimableMetrics.length ? claimableMetrics : ["__none__"] },
            value: upperCase
              ? { type: type("string") }
              : { anyOf: [{ type: type("string") }, { type: type("number") }] },
          },
          required: ["type", "metric", "value"],
        },
      },
    },
    required: ["answer", "claims"],
  };
  if (!upperCase) {
    schema.additionalProperties = false;
    schema.properties.claims.items.additionalProperties = false;
  }
  return schema;
}

module.exports = { CLAIM_TYPES, TREND_DIRECTIONS, TREND_INSTRUCTION, SUPPORTING_METRIC_PARENTS, normalizeClaim, normalizeStructured, schemaFor };
