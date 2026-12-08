const CLAIM_TYPES = Object.freeze(["numeric", "trend", "ranking"]);
const TREND_DIRECTIONS = Object.freeze(["increase", "decrease", "stable"]);
const TREND_INSTRUCTION = `For trend claims, metric is the canonical metric key and value must be exactly one of: ${TREND_DIRECTIONS.join(", ")}. Never put the metric name in value.`;
const SUPPORTING_METRIC_PARENTS = Object.freeze({ customer_history: Object.freeze(["customer_count", "customer_records_truncated", "id", "name", "order_count", "total_orders", "total_value", "total_revenue", "first_purchase_date", "last_purchase_date", "rank"]) });
const defaults = { fields: null, required: [], remove: ["phone", "email"], tokenize: ["name", "customer_name"], generalize: ["age"] };
const tokenFor = (i) => `CUSTOMER_${String(i + 1).padStart(3, "0")}`;
function maskValue(key, value, config, index) { const lower = key.toLowerCase(); if (config.remove.includes(lower)) return undefined; if (config.tokenize.includes(lower)) return tokenFor(index); if (config.generalize.includes(lower) && Number.isFinite(Number(value))) { const age = Number(value); return `${Math.floor(age / 10) * 10}-${Math.floor(age / 10) * 10 + 9}`; } if (/(amount|price|revenue|money|total)/i.test(key)) { const n = Number(value); return Number.isFinite(n) ? Math.round(n * 100) / 100 : value; } if (/(date|created_at|updated_at|period)/i.test(key)) { const d = new Date(value); return Number.isNaN(d.getTime()) ? value : d.toISOString().slice(0, 10); } return value; }
function sanitize(value, config, state, key = "") { if (Array.isArray(value)) return value.map((item) => sanitize(item, config, state, key)); if (!value || typeof value !== "object") return maskValue(key, value, config, state.nextToken++); const out = {}; for (const [child, childValue] of Object.entries(value)) { if (config.fields && !config.fields.includes(child) && key === "") continue; const masked = childValue && typeof childValue === "object" ? sanitize(childValue, config, state, child) : maskValue(child, childValue, config, state.nextToken++); if (masked !== undefined) out[child] = masked; } return out; }
function normalizeClaim(claim, metrics = []) { if (!claim || !CLAIM_TYPES.includes(claim.type) || typeof claim.metric !== "string" || !["number", "string"].includes(typeof claim.value)) throw new Error("Claim schema invalid"); if (!metrics.includes(claim.metric)) throw new Error(`Claim metric is not evidence-backed: ${claim.metric}`); if (claim.type === "numeric") { const value = Number(String(claim.value).replace(/,/g, "").replace(/[^0-9.+-]/g, "")); if (!Number.isFinite(value)) throw new Error(`Numeric claim is not a number: ${claim.metric}`); return { ...claim, value }; } if (claim.type === "trend") { const value = String(claim.value).toLowerCase(); if (!TREND_DIRECTIONS.includes(value)) throw new Error(`Trend claim value invalid: ${claim.metric}`); return { ...claim, value }; } return { ...claim, value: String(claim.value) }; }
function normalizeStructured(parsed, metrics = []) { if (!parsed || typeof parsed.answer !== "string" || parsed.answer.length > 1200 || !Array.isArray(parsed.claims) || parsed.claims.length > 5) throw new Error("Structured output missing answer/claims"); return { ...parsed, claims: parsed.claims.map((c) => normalizeClaim(c, metrics)) }; }
function schemaFor(metrics = [], upper = false) { const type = (v) => upper ? v.toUpperCase() : v.toLowerCase(); return { type: type("object"), properties: { answer: { type: type("string") }, claims: { type: type("array"), maxItems: 5, items: { type: type("object"), properties: { type: { type: type("string"), enum: CLAIM_TYPES }, metric: { type: type("string"), enum: metrics.length ? metrics : ["__none__"] }, value: upper ? { type: type("string") } : { anyOf: [{ type: type("string") }, { type: type("number") }] } }, required: ["type", "metric", "value"] } } }, required: ["answer", "claims"], additionalProperties: !upper }; }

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
  return { status: result.status, safeEvidence: result.safeEvidence, claimContract: { claimableMetrics: result.claimableMetrics || [], trendDirections: TREND_DIRECTIONS }, maskingReport: result.metadata || {}, rerouteReason: result.reason || null };
}

function mask(evidenceBundle, sensitivity = {}) {
  const result = prepare({ evidence: evidenceBundle, route: "LLM_ASSISTED", sensitivity });
  if (result.status === "reroute") return { status: "REROUTE" };
  return result.safeEvidence;
}

function protectInsight(insight = {}) {
  return { facts: (insight.facts || []).filter((fact) => !/\d/.test(fact)) };
}

module.exports = { protectInsight, prepare, protect, mask, CLAIM_TYPES, TREND_DIRECTIONS, TREND_INSTRUCTION, SUPPORTING_METRIC_PARENTS, normalizeClaim, normalizeStructured, schemaFor };
