const CLAIM_TYPES = Object.freeze(["numeric", "trend", "ranking", "observation"]);
const TREND_DIRECTIONS = Object.freeze(["increase", "decrease", "stable"]);
const TREND_INSTRUCTION = `For trend claims, metric is the canonical metric key and value must be exactly one of: ${TREND_DIRECTIONS.join(", ")}. Never put the metric name in value.`;
const SUPPORTING_METRIC_PARENTS = Object.freeze({ customer_history: Object.freeze(["customer_count", "customer_records_truncated", "id", "name", "order_count", "total_orders", "total_value", "total_revenue", "first_purchase_date", "last_purchase_date", "rank"]) });
const defaults = { fields: null, required: [], remove: ["phone", "email"], tokenize: ["name", "customer_name"], generalize: ["age"] };
const tokenFor = (i) => `CUSTOMER_${String(i + 1).padStart(3, "0")}`;
function maskValue(key, value, config, index) { const lower = key.toLowerCase(); if (config.remove.includes(lower)) return undefined; if (config.tokenize.includes(lower)) return tokenFor(index); if (config.generalize.includes(lower) && Number.isFinite(Number(value))) { const age = Number(value); return `${Math.floor(age / 10) * 10}-${Math.floor(age / 10) * 10 + 9}`; } if (/(amount|price|revenue|money|total)/i.test(key)) { const n = Number(value); return Number.isFinite(n) ? Math.round(n * 100) / 100 : value; } if (/(date|created_at|updated_at|period)/i.test(key)) { const d = new Date(value); return Number.isNaN(d.getTime()) ? value : d.toISOString().slice(0, 10); } return value; }
function sanitize(value, config, state, key = "") { if (Array.isArray(value)) return value.map((item) => sanitize(item, config, state, key)); if (!value || typeof value !== "object") return maskValue(key, value, config, state.nextToken++); const out = {}; for (const [child, childValue] of Object.entries(value)) { if (config.fields && !config.fields.includes(child) && key === "") continue; const masked = childValue && typeof childValue === "object" ? sanitize(childValue, config, state, child) : maskValue(child, childValue, config, state.nextToken++); if (masked !== undefined) out[child] = masked; } return out; }
function normalizeClaim(claim, metrics = []) { if (!claim || !CLAIM_TYPES.includes(claim.type) || typeof claim.metric !== "string" || !["number", "string"].includes(typeof claim.value)) throw new Error("Claim schema invalid"); if (!metrics.includes(claim.metric)) throw new Error(`Claim metric is not evidence-backed: ${claim.metric}`); if (claim.type === "numeric") { const value = Number(String(claim.value).replace(/,/g, "").replace(/[^0-9.+-]/g, "")); if (!Number.isFinite(value)) throw new Error(`Numeric claim is not a number: ${claim.metric}`); return { ...claim, value }; } if (claim.type === "trend" || claim.type === "observation") { const value = String(claim.value).toLowerCase(); if (!TREND_DIRECTIONS.includes(value)) throw new Error(`${claim.type} claim value invalid: ${claim.metric}`); if (claim.type === "observation") { if (typeof claim.period !== "string" || typeof claim.comparisonPeriod !== "string") throw new Error("Observation claim periods are required"); return { type: claim.type, metric: claim.metric, value, period: claim.period, comparisonPeriod: claim.comparisonPeriod }; } return { ...claim, value }; } return { ...claim, value: String(claim.value) }; }
function normalizeStructured(parsed, metrics = []) { if (!parsed || typeof parsed.answer !== "string" || parsed.answer.length > 1200 || !Array.isArray(parsed.claims) || parsed.claims.length > 5) throw new Error("Structured output missing answer/claims"); return { ...parsed, claims: parsed.claims.map((c) => normalizeClaim(c, metrics)) }; }
function schemaFor(metrics = [], upper = false) { const type = (v) => upper ? v.toUpperCase() : v.toLowerCase(); return { type: type("object"), properties: { answer: { type: type("string") }, claims: { type: type("array"), maxItems: 5, items: { type: type("object"), properties: { type: { type: type("string"), enum: CLAIM_TYPES }, metric: { type: type("string"), enum: metrics.length ? metrics : ["__none__"] }, value: upper ? { type: type("string") } : { anyOf: [{ type: type("string") }, { type: type("number") }] }, period: { type: type("string") }, comparisonPeriod: { type: type("string") } }, required: ["type", "metric", "value"] } } }, required: ["answer", "claims"], additionalProperties: !upper }; }

function prepare({ evidence, route, sensitivity }) {
  if (route === "RULE") return { status: "ok", safeEvidence: null, claimableMetrics: [], metadata: { masked: false } };
  const config = { ...defaults, ...(sensitivity || {}) };
  config.remove = [...new Set(config.remove.map((key) => key.toLowerCase()))]; config.tokenize = [...new Set(config.tokenize.map((key) => key.toLowerCase()))]; config.generalize = [...new Set(config.generalize.map((key) => key.toLowerCase()))];
  if (config.required.some((field) => evidence?.metrics?.[field] === undefined && !evidence?.records?.some((row) => row[field] !== undefined))) return { status: "reroute", reason: "MASKING_REROUTE", claimableMetrics: [] };
  const safeEvidence = { source: evidence?.source, period: evidence?.period, filters: sanitize(evidence?.filters || {}, config, { nextToken: 0 }), metrics: sanitize(evidence?.metrics || {}, config, { nextToken: 0 }), records: sanitize(evidence?.records || [], config, { nextToken: 0 }) };
  if (safeEvidence?.status === "REROUTE") return { status: "reroute", reason: safeEvidence.reason || "MASKING_REROUTE", safeEvidence, claimableMetrics: [] };
  const claimableMetrics = [...new Set([
    ...Object.keys(safeEvidence?.metrics || {}),
    ...(safeEvidence?.records || []).flatMap((record) => Object.keys(record || {})),
  ])].filter((key) => /^[a-z][a-z0-9_]*$/.test(key));
  return { status: "ok", safeEvidence, claimableMetrics, metadata: { masked: true, recordCount: safeEvidence?.records?.length || 0 } };
}

function protect({ evidenceBundle, queryProfile = {}, routePlan = {} }) {
  const result = prepare({ evidence: evidenceBundle, route: routePlan.route, sensitivity: { ...(queryProfile.sensitivity || {}), required: queryProfile.requiredFields || queryProfile.required_fields || [] } });
  const isTrend = queryProfile.intent === "trend";
  const trendReady = Array.isArray(result.safeEvidence?.metrics?.revenue) && result.safeEvidence.metrics.revenue.length >= 2;
  const claimableMetrics = isTrend ? (trendReady ? ["revenue"] : []) : (result.claimableMetrics || []);
  const claimContract = { claimableMetrics, ...(isTrend ? { requiredMetrics: trendReady ? ["revenue"] : [] } : {}), trendDirections: TREND_DIRECTIONS };
  return { status: result.status, safeEvidence: result.safeEvidence, claimContract, maskingReport: result.metadata || {}, rerouteReason: result.reason || null };
}

function mask(evidenceBundle, sensitivity = {}) {
  const result = prepare({ evidence: evidenceBundle, route: "LLM_ASSISTED", sensitivity });
  if (result.status === "reroute") return { status: "REROUTE" };
  return result.safeEvidence;
}

function protectInsight(insight = {}) {
  return { facts: (insight.facts || []).filter((fact) => !/\d/.test(fact)) };
}

const OBSERVATION_METRICS = Object.freeze(["revenue_direction", "orders_direction", "buyers_direction", "average_order_value_direction", "cancelled_orders_direction", "product_units_direction"]);
function protectCommentary(evidenceBundle = {}) {
  const source = evidenceBundle.metrics?.commentaryObservations;
  if (!source || typeof source !== "object" || Array.isArray(source)) return { status: "insufficient", safeEvidence: null, claimContract: { claimableMetrics: [], requiredMetrics: [], observationWindows: {} } };
  const metrics = {}, observationWindows = {};
  for (const metric of OBSERVATION_METRICS) {
    const fact = source[metric];
    if (!fact || typeof fact.currentValue !== "number" || !Number.isFinite(fact.currentValue) || typeof fact.comparisonValue !== "number" || !Number.isFinite(fact.comparisonValue)) continue;
    const expected = fact.currentValue > fact.comparisonValue ? "increase" : fact.currentValue < fact.comparisonValue ? "decrease" : "stable";
    if (fact.direction !== expected || typeof fact.period !== "string" || typeof fact.comparisonPeriod !== "string") continue;
    metrics[metric] = expected;
    observationWindows[metric] = { period: fact.period, comparisonPeriod: fact.comparisonPeriod };
  }
  const claimableMetrics = Object.keys(metrics);
  if (!claimableMetrics.length) return { status: "insufficient", safeEvidence: null, claimContract: { claimableMetrics: [], requiredMetrics: [], observationWindows: {} } };
  return { status: "ok", safeEvidence: { status: "available", metrics }, claimContract: { taskType: "commentary", claimableMetrics, requiredMetrics: claimableMetrics, observationWindows } };
}

function protectInventorySnapshot(evidenceBundle = {}) {
  const source = evidenceBundle.metrics?.inventorySnapshot;
  const keys = ["active_product_count", "zero_stock_product_count", "unknown_stock_product_count", "positive_stock_product_count", "negative_stock_product_count"];
  if (!source || typeof source !== "object" || Array.isArray(source)) return { status: "insufficient", safeEvidence: null, claimContract: { taskType: "inventory_snapshot", claimableMetrics: [], requiredMetrics: [] } };
  const metrics = {};
  for (const key of keys) {
    const value = source[key];
    if (!Number.isInteger(value) || value < 0) return { status: "insufficient", safeEvidence: null, claimContract: { taskType: "inventory_snapshot", claimableMetrics: [], requiredMetrics: [] } };
    metrics[key] = value;
  }
  if (metrics.zero_stock_product_count + metrics.unknown_stock_product_count + metrics.positive_stock_product_count + metrics.negative_stock_product_count !== metrics.active_product_count) {
    return { status: "insufficient", safeEvidence: null, claimContract: { taskType: "inventory_snapshot", claimableMetrics: [], requiredMetrics: [] } };
  }
  return { status: "ok", safeEvidence: { status: "available", metrics },
    claimContract: { taskType: "inventory_snapshot", claimableMetrics: keys, requiredMetrics: keys, snapshot: "current" } };
}

module.exports = { protectInsight, protectCommentary, protectInventorySnapshot, prepare, protect, mask, CLAIM_TYPES, TREND_DIRECTIONS, TREND_INSTRUCTION, SUPPORTING_METRIC_PARENTS, normalizeClaim, normalizeStructured, schemaFor, OBSERVATION_METRICS };
