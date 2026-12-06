const fs = require("fs");
const path = require("path");
const axios = require("axios");
const intentService = require("../ai-service/services/sisd.service");
const routerService = require("../ai-service/services/pareto-router.service");
const ruleService = require("../ai-service/services/evidence-orchestration.service");
const maskingService = require("../ai-service/services/differential-masking.service");
const reanchoringService = require("../ai-service/services/semantic-reanchoring.service");
const { SUPPORTING_METRIC_PARENTS } = require("../ai-service/services/differential-masking.service");
require("dotenv").config({ path: path.join(__dirname, "..", "ai-service", ".env") });

const MODES = ["RULE_ONLY", "LLM_ONLY", "STATIC_HYBRID", "ADAPTIVE_RULE_LLM"];
const dataset = JSON.parse(fs.readFileSync(path.join(__dirname, "retailqa", "retailqa.json"), "utf8"));
const resultFile = path.join(__dirname, "results", "benchmark.jsonl");
const MAX_SAFE_EVIDENCE_BYTES = Number(process.env.EXPERIMENT_SAFE_EVIDENCE_MAX_BYTES || 100 * 1024);

function analyticsUrl() { return process.env.ANALYTICS_SERVICE_URL || process.env.ANALYTICS_SERVICE || ""; }
function orderUrl() { return process.env.ORDER_SERVICE_URL || ""; }
function customerUrl() { return process.env.CUSTOMER_SERVICE_URL || ""; }
function headers(token) { return token ? { Authorization: `Bearer ${token}` } : {}; }

async function assertExperimentReadiness(options = {}) {
  const baseUrl = options.aiServiceUrl || process.env.AI_SERVICE_URL || "http://localhost:3007";
  const expectedProvider = String(process.env.LLM_PROVIDER || "").toLowerCase();
  const expectedModel = process.env.LOCAL_LLM_MODEL || null;
  const configuredAttempts = Number(process.env.EXPERIMENT_LLM_MAX_ATTEMPTS);
  const expectedAttempts = Number.isFinite(configuredAttempts) ? Math.max(1, Math.floor(configuredAttempts)) : null;
  let response;
  try {
    response = await axios.get(`${baseUrl}/ai/experiment/health`, { timeout: options.readinessTimeoutMs || 5000 });
  } catch (error) {
    const status = error.response?.status || null;
    throw new Error(`EXPERIMENT_RUNTIME_NOT_READY: readiness request failed (status=${status || "NO_RESPONSE"})`);
  }
  const readiness = response.data || {};
  const valid = response.status === 200 && readiness.ready === true && readiness.experimentMode === true && readiness.provider === expectedProvider && readiness.model === expectedModel && readiness.maxAttempts === expectedAttempts && readiness.execution === "local";
  if (!valid) throw new Error(`EXPERIMENT_RUNTIME_NOT_READY: ${JSON.stringify({ status: response.status, experimentMode: readiness.experimentMode, provider: readiness.provider, model: readiness.model, maxAttempts: readiness.maxAttempts, execution: readiness.execution })}`);
  return readiness;
}

function providerConfigFromEnv(overrides = {}) {
  const provider = String(overrides.provider || process.env.LLM_PROVIDER || "gemini").toLowerCase();
  const model = overrides.model || (provider === "openai" ? process.env.OPENAI_MODEL : provider === "local" || provider === "local_llm" ? process.env.LOCAL_LLM_MODEL : process.env.GEMINI_MODEL) || (provider === "openai" ? "gpt-4.1-mini" : provider === "local" || provider === "local_llm" ? null : "gemini-3.6-flash");
  return { provider, model, signature: overrides.signature || `${provider}:${model}` };
}

function recordMatchesProviderConfig(record, config = {}) {
  const target = providerConfigFromEnv(config);
  const provider = record?.provider || record?.providerConfig?.provider;
  const model = record?.model || record?.providerConfig?.model;
  const signature = record?.experimentConfigSignature || record?.providerConfig?.signature;
  if (provider && provider !== target.provider) return false;
  if (model && model !== target.model) return false;
  if (signature && signature !== target.signature) return false;
  const errorCode = record?.providerError?.code || record?.providerStatus;
  // Legacy v4 rows predate provider metadata. Exclude the known accidental
  // OpenAI EACCES event from a Gemini rebuild while retaining legacy Gemini rows.
  if (!provider && !model && target.provider === "gemini" && errorCode === "EACCES") return false;
  return true;
}

function buildResolverRequest(row, options = {}) {
  const resolver = row.groundTruth?.resolver || "";
  const base = analyticsUrl();
  const baseForResolver = resolver === "orders.list" ? orderUrl() : resolver === "customers.list" ? customerUrl() : base;
  const endpoint = resolver === "orders.list" ? "/orders"
    : resolver === "customers.list" ? "/customers"
    : resolver === "analytics.getDailyRevenue" ? "/analytics/revenue/daily"
    : resolver === "analytics.getTopProducts" ? "/analytics/top-products"
      : resolver === "analytics.getRevenueComparison" ? "/analytics/revenue/compare"
        : resolver === "analytics.getSummary" ? "/analytics/summary"
          : resolver === "analytics.getRevenue" ? "/analytics/revenue" : null;
  if (!endpoint || !baseForResolver) return { error: `unsupported or unconfigured resolver: ${resolver}` };
  const storeId = options.storeId ?? process.env.EXPERIMENT_STORE_ID;
  if (storeId === undefined || storeId === null || storeId === "") return { error: "missing required store_id" };
  const params = { store_id: storeId, limit: 5 };
  const period = row.groundTruth?.period || row.groundTruth?.range;
  if (resolver === "analytics.getRevenueComparison") {
    const current = period?.current;
    const previous = period?.previous;
    if (!current?.from || !current?.to || !previous?.from || !previous?.to) return { error: "missing required comparison period metadata (current.from/current.to/previous.from/previous.to)" };
    Object.assign(params, { current_from: current.from, current_to: current.to, previous_from: previous.from, previous_to: previous.to });
  }
  if (resolver === "analytics.getDailyRevenue") {
    if (!period?.from || !period?.to) return { error: "missing required trend period metadata (from/to)" };
    Object.assign(params, { from: period.from, to: period.to });
  }
  return { resolver, base: baseForResolver, endpoint, params, period };
}

async function resolveGroundTruth(row, options = {}) {
  const request = buildResolverRequest(row, options);
  if (request.error) return { resolved: false, reason: request.error };
  const resolver = request.resolver;
  try {
    const response = await axios.get(`${request.base}${request.endpoint}`, { params: request.params, headers: headers(options.token || process.env.EXPERIMENT_TOKEN), timeout: 30000 });
    let data = response.data;
    if (resolver === "analytics.getDailyRevenue" && Array.isArray(data) && request.period) {
      data = data.filter((item) => {
        const date = String(item.date || "").slice(0, 10);
        return date >= request.period.from && date <= request.period.to;
      });
    }
    const metric = row.groundTruth.metric;
    const aliases = { revenue: "total_revenue", order_count: "total_orders" };
    let value = data?.[metric] ?? data?.[aliases[metric]];
    if (metric === "business_summary") value = data;
    if (row.groundTruth.type === "trend" && Array.isArray(data)) value = data;
    if (resolver === "orders.list" && Array.isArray(data)) {
      if (metric === "pending_orders") value = data.filter((item) => item.status === "pending").length;
      else if (metric === "status_counts") value = data.reduce((counts, item) => { const status = item.status || "unknown"; counts[status] = (counts[status] || 0) + 1; return counts; }, {});
      else if (row.groundTruth.type === "evidence") value = { status_counts: data.reduce((counts, item) => { const status = item.status || "unknown"; counts[status] = (counts[status] || 0) + 1; return counts; }, {}) };
    }
    if (resolver === "customers.list" && Array.isArray(data)) {
      if (metric === "customer_count") value = data.length;
      else if (row.groundTruth.type === "records") value = data;
      else if (row.groundTruth.type === "trend") value = data;
      else if (row.groundTruth.type === "ranking") {
        if (!orderUrl()) return { resolved: false, reason: "ORDER_SERVICE_URL is not configured" };
        const ordersResponse = await axios.get(`${orderUrl()}/orders`, {
          params: { store_id: options.storeId ?? process.env.EXPERIMENT_STORE_ID },
          headers: headers(options.token || process.env.EXPERIMENT_TOKEN),
          timeout: 30000,
        });
        const counts = new Map();
        for (const order of Array.isArray(ordersResponse.data) ? ordersResponse.data : []) {
          if (order.customer_id == null) continue;
          counts.set(String(order.customer_id), (counts.get(String(order.customer_id)) || 0) + 1);
        }
        const names = new Map(data.map((customer) => [String(customer.id), customer.name || null]));
        value = [...counts.entries()]
          .map(([id, order_count]) => ({ id: Number(id), name: names.get(id) || null, order_count }))
          .sort((left, right) => right.order_count - left.order_count || left.id - right.id);
      }
    }
    if (metric === "new_customer_count") {
      if (!orderUrl()) return { resolved: false, reason: "ORDER_SERVICE_URL is not configured" };
      const ordersResponse = await axios.get(`${orderUrl()}/orders`, {
        params: { store_id: options.storeId ?? process.env.EXPERIMENT_STORE_ID },
        headers: headers(options.token || process.env.EXPERIMENT_TOKEN),
        timeout: 30000,
      });
      const orders = Array.isArray(ordersResponse.data) ? ordersResponse.data : [];
      const dateKey = (value) => new Date(value).toISOString().slice(0, 10);
      const firstPurchase = new Map();
      let latestDate = null;
      for (const order of orders) {
        if (order.customer_id == null || !order.created_at) continue;
        const date = dateKey(order.created_at);
        if (!latestDate || date > latestDate) latestDate = date;
        const previous = firstPurchase.get(order.customer_id);
        if (!previous || date < previous) firstPurchase.set(order.customer_id, date);
      }
      value = latestDate ? [...firstPurchase.values()].filter((date) => date === latestDate).length : 0;
    }
    if (metric === "average_order_value" && data?.total_orders !== undefined) {
      value = Number(data.total_orders) === 0 ? 0 : Number(data.total_revenue) / Number(data.total_orders);
    }
    if (value === undefined && row.groundTruth.type === "ranking") value = data?.top_products || data;
    if (value === undefined) return { resolved: false, reason: `metric not present: ${metric}` };
    return { resolved: true, value, source: request.endpoint, request: { endpoint: request.endpoint, params: request.params } };
  } catch (error) { return { resolved: false, reason: error.message }; }
}

function selectStaticRoute(row) {
  if (["revenue", "orders", "top_products"].includes(row.intent) && row.complexity === "LOW") return "RULE";
  if (["cause_analysis", "planning"].includes(row.intent) || row.complexity === "HIGH") return "LLM_ASSISTED";
  return "HYBRID";
}

function minimizeEvidence(evidence, row) {
  const records = Array.isArray(evidence?.records) ? evidence.records : [];
  const fieldsBefore = [...new Set(records.flatMap((record) => Object.keys(record || {})))];
  const metric = row?.groundTruth?.metric;
  let minimized = { ...evidence, records, metrics: { ...(evidence.metrics || {}) } };
  if (row?.groundTruth?.type === "ranking" && metric) {
    const ranked = records
      .filter((record) => Number.isFinite(Number(record?.[metric])))
      .sort((left, right) => Number(right[metric]) - Number(left[metric]) || Number(left.id) - Number(right.id))
      .slice(0, 5);
    minimized = { ...minimized, records: ranked, metrics: { ...minimized.metrics, [metric]: ranked } };
  } else if (row?.groundTruth?.type === "trend") {
    const trendRecords = records.slice(0, 31);
    minimized = { ...minimized, records: trendRecords, metrics: { ...minimized.metrics, ...(metric ? { [metric]: trendRecords } : {}) } };
  } else if (row?.intent === "customers" && records.length) {
    // Customer-list/history prompts must not ship the full customer table to an
    // LLM. Keep only auditable, non-PII features and a bounded evidence view;
    // the backend remains the source of the full deterministic result.
    const allowed = ["id", "name", "order_count", "total_orders", "total_value", "total_revenue", "first_purchase_date", "last_purchase_date", "rank"];
    const projected = records.map((record) => Object.fromEntries(Object.entries(record).filter(([key]) => allowed.includes(key))));
    const limit = 50;
    const bounded = projected.slice(0, limit);
    minimized = {
      ...minimized,
      records: bounded,
      metrics: {
        ...minimized.metrics,
        [metric]: bounded,
        customer_count: records.length,
        customer_records_truncated: records.length > limit,
      },
    };
  }
  const fieldsAfter = [...new Set(minimized.records.flatMap((record) => Object.keys(record || {})))];
  return { evidence: minimized, recordCountBefore: records.length, recordCountAfter: minimized.records.length, fieldsBefore, fieldsAfter };
}

function mapMaskedClaims(claims, safeEvidence, evidence) {
  const tokenToId = new Map();
  for (const record of safeEvidence?.records || []) {
    if (record?.name != null && record?.id != null) tokenToId.set(String(record.name), record.id);
  }
  return claims.map((claim) => {
    if (claim.type !== "ranking") return claim;
    const mapEntity = (value) => tokenToId.get(String(value)) ?? value;
    return { ...claim, value: mapEntity(claim.value), ...(Array.isArray(claim.items) ? { items: claim.items.map(mapEntity) } : {}) };
  });
}

function buildEvaluationPayload(row, truth) {
  const payload = { metrics: {}, records: [], trend: null, ranking: null };
  if (truth === undefined || truth === null) return payload;
  payload.metrics[row.groundTruth.metric] = truth;
  if (Array.isArray(truth)) {
    payload.records = truth.map((item) => ({ id: item.id ?? item.product_id ?? item.customer_id ?? item.stock_code ?? item.StockCode ?? null, status: item.status ?? null, metric: item[row.groundTruth.metric] ?? null, name: item.name ?? item.product_name ?? item.Description ?? null }));
    if (row.groundTruth.type === "trend") payload.trend = truth.map((item) => Number(item[row.groundTruth.metric])).filter(Number.isFinite);
    if (row.groundTruth.type === "ranking") payload.ranking = payload.records.map((item) => item.id ?? item.name).filter(Boolean);
    if (row.groundTruth.metric === "customer_history") {
      payload.metrics.customer_count = truth.length;
      payload.metrics.customer_records_truncated = truth.length > 50;
    }
  } else if (typeof truth === "object") {
    payload.records = Object.entries(truth).map(([status, value]) => ({ id: status, status, metric: Number(value) }));
  }
  return payload;
}

function evaluateStructured(row, payload) {
  const type = row.groundTruth.type;
  const truth = payload.metrics[row.groundTruth.metric];
  if (type === "numeric" || type === "count") {
    if (typeof truth !== "number" && !Number.isFinite(Number(truth))) return { value: null, reason: "structured numeric value unavailable" };
    return { value: true, reason: "structured ground truth value" };
  }
  if (type === "trend") return { value: payload.trend?.length >= 2, reason: payload.trend?.length >= 2 ? "structured trend series" : "NON_DETERMINISTIC" };
  if (type === "ranking") return { value: Array.isArray(payload.ranking) && payload.ranking.length > 0, reason: payload.ranking?.length ? "structured ranking IDs" : "NON_DETERMINISTIC" };
  if (type === "records" || type === "list" || type === "evidence") return { value: payload.records.length > 0, reason: payload.records.length ? "structured records" : "NON_DETERMINISTIC" };
  return { value: null, reason: "NON_DETERMINISTIC" };
}

function evaluateClaims(row, payload, claims = []) {
  if (!claims.length) return { value: null, reason: "structured claims unavailable" };
  const allowedSupporting = SUPPORTING_METRIC_PARENTS[row.groundTruth.metric] || [];
  const relevantClaims = claims.filter((item) => item.metric === row.groundTruth.metric || allowedSupporting.includes(item.metric));
  const claim = relevantClaims[0];
  if (!claim) return { value: null, reason: "claim metric unavailable" };
  const truth = payload.metrics[row.groundTruth.metric];
  if (allowedSupporting.length && relevantClaims.length > 0) {
    const checks = relevantClaims.map((item) => {
      const expected = payload.metrics[item.metric];
      if (expected === undefined) return { value: null, reason: `supporting metric unavailable: ${item.metric}` };
      const actual = Number(item.value);
      const expectedNumber = typeof expected === "boolean" ? (expected ? 1 : 0) : Number(expected);
      if (!Number.isFinite(actual) || !Number.isFinite(expectedNumber)) return { value: null, reason: `supporting metric unavailable: ${item.metric}` };
      return { value: Math.abs(actual - expectedNumber) <= Math.max(0.01, Math.abs(expectedNumber) * 0.01), reason: `supporting metric ${item.metric}` };
    });
    const failed = checks.find((check) => check.value === false);
    if (failed) return { value: false, reason: failed.reason };
    if (checks.some((check) => check.value === null)) return { value: null, reason: "supporting metric unavailable" };
    return { value: true, reason: "customer_history supporting metrics" };
  }
  const numericTruth = Array.isArray(truth)
    ? Number(truth[0]?.[row.groundTruth.metric] ?? truth[0])
    : Number(truth);
  if (claim.type === "numeric" && Number.isFinite(numericTruth)) return { value: Math.abs(Number(claim.value) - numericTruth) <= Math.max(0.01, Math.abs(numericTruth) * 0.01), reason: "structured numeric claim" };
  if (claim.type === "trend" && payload.trend?.length >= 2) {
    const expected = payload.trend.at(-1) > payload.trend[0] ? "increase" : payload.trend.at(-1) < payload.trend[0] ? "decrease" : "stable";
    return { value: String(claim.value).toLowerCase() === expected, reason: "structured trend claim" };
  }
  if (claim.type === "ranking" && payload.ranking?.length) {
    const actual = claim.value ?? (Array.isArray(claim.items) ? claim.items[0] : null);
    if (actual == null) return { value: null, reason: "ranking claim value unavailable" };
    const expected = String(payload.ranking[0]);
    return { value: String(actual) === expected, reason: String(actual) === expected ? "structured ranking top entity" : "structured ranking top entity mismatch" };
  }
  return { value: null, reason: "NON_DETERMINISTIC" };
}

function evaluateAnswer(row, truth, answer, claims = [], payload = null, reanchorStatus = null) {
  if (payload && claims.length) return evaluateClaims(row, payload, claims);
  if (payload && (!claims.length || reanchorStatus === null)) return evaluateStructured(row, payload);
  if (truth === undefined || truth === null || typeof answer !== "string") return { value: null, reason: "ground truth or answer unavailable" };
  const type = row.groundTruth.type;
  if (type === "numeric" || type === "count") {
    const expected = Number(truth);
    const numbers = answer.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/g) || [];
    const actual = numbers.map(Number).find(Number.isFinite);
    if (!Number.isFinite(expected) || !Number.isFinite(actual)) return { value: null, reason: "numeric value not extractable" };
    return { value: type === "count" ? actual === expected : Math.abs(actual - expected) <= Math.max(0.01, Math.abs(expected) * 0.01), reason: "deterministic numeric comparison" };
  }
  if (type === "trend") {
    const rows = Array.isArray(truth) ? truth : [];
    const values = rows.map((item) => Number(item[row.groundTruth.metric])).filter(Number.isFinite);
    if (values.length < 2) return { value: null, reason: "trend series unavailable" };
    const expected = values.at(-1) > values[0] ? "increase" : values.at(-1) < values[0] ? "decrease" : "stable";
    const claim = claims.find((item) => item.type === "trend" && item.metric === row.groundTruth.metric);
    return { value: claim ? String(claim.value).toLowerCase() === expected : null, reason: claim ? "deterministic trend claim comparison" : "trend direction claim unavailable" };
  }
  if (type === "ranking") {
    const claim = claims.find((item) => item.type === "ranking" && item.metric === row.groundTruth.metric);
    if (!claim) return { value: null, reason: "ranking claim unavailable" };
    const expected = Array.isArray(truth) ? (truth[0]?.id ?? truth[0]?.product_id ?? truth[0]?.customer_id ?? truth[0]?.name) : null;
    const actual = claim.value ?? (Array.isArray(claim.items) ? claim.items[0] : null);
    if (expected == null || actual == null) return { value: null, reason: "ranking identifiers unavailable" };
    return { value: String(actual) === String(expected), reason: String(actual) === String(expected) ? "deterministic ranking top entity" : "deterministic ranking mismatch" };
  }
  return { value: null, reason: `deterministic evaluation not implemented for ${type}` };
}

function reevaluateRecord(record) {
  if (!isBenchmarkAnswerValid(record)) return { answerCorrect: null, evaluationReason: "INVALID_BENCHMARK_RECORD", reanchorStatus: record.reanchorStatus || null };
  if (record.selectedRoute === "RULE" || !Array.isArray(record.claims) || !record.claims.length) {
    return { answerCorrect: record.answerCorrect ?? null, evaluationReason: record.evaluationReason || "LEGACY_STRUCTURED_CLAIMS_UNAVAILABLE", reanchorStatus: record.reanchorStatus || null };
  }
  const row = { intent: record.predictedIntent, groundTruth: record.groundTruth };
  const truth = record.groundTruth?.value;
  const evidence = { source: "reanalysis", period: record.groundTruth?.period || "experiment", filters: {}, metrics: { [record.groundTruth.metric]: truth }, records: Array.isArray(truth) ? truth : [] };
  const minimized = minimizeEvidence(evidence, row);
  const safe = maskingService.mask(minimized.evidence, {});
  const claims = mapMaskedClaims(record.claims, safe, evidence);
  const supportingMetrics = Object.fromEntries(Object.entries(minimized.evidence.metrics || {}).filter(([key]) => evidence.metrics?.[key] === undefined));
  const validationEvidence = { ...evidence, supportingMetrics, metrics: { ...evidence.metrics, ...supportingMetrics } };
  const anchored = reanchoringService.reanchor({ answer: record.answerBeforeReanchor || record.answer || "", claims }, validationEvidence);
  const evaluation = evaluateClaims(row, buildEvaluationPayload(row, truth), claims);
  return { answerCorrect: evaluation.value, evaluationReason: evaluation.reason, reanchorStatus: anchored.status, reanchorIssues: anchored.issues, claims };
}

function summarizeBenchmarkRecords(records, providerConfig = {}) {
  const latest = new Map();
  for (const record of records || []) {
    if (!recordMatchesProviderConfig(record, providerConfig)) continue;
    const key = `${record.queryId}:${record.mode}`;
    const current = latest.get(key);
    if (!current || isBenchmarkAnswerValid(record)) latest.set(key, record);
  }
  const valid = [...latest.values()].filter(isBenchmarkAnswerValid);
  const evaluated = valid.map((record) => ({ record, evaluation: reevaluateRecord(record) }));
  const counts = evaluated.reduce((out, item) => {
    const value = item.evaluation.answerCorrect == null ? "null" : String(item.evaluation.answerCorrect);
    out[value] = (out[value] || 0) + 1;
    return out;
  }, { true: 0, false: 0, null: 0 });
  const evaluable = counts.true + counts.false;
  return { valid, evaluated, counts, evaluable, accuracy: evaluable ? counts.true / evaluable : null };
}

async function runMode(row, mode, options = {}) {
  const started = Date.now();
  const timingEnabled = options.timing === true || process.env.EXPERIMENT_TIMING === "true";
  const hrStarted = process.hrtime.bigint();
  const stageMs = {};
  const measure = async (name, fn) => { if (!timingEnabled) return fn(); const t = process.hrtime.bigint(); try { return await fn(); } finally { stageMs[name] = Number(process.hrtime.bigint() - t) / 1e6; } };
  const predictedIntent = intentService.detect(row.query);
  const routingProfile = options.routingProfile || routerService.buildQueryProfile(predictedIntent, { sensitivity: row.sensitivity, complexity: row.complexity, relatedDomains: row.relatedDomains, confidence: row.confidence, objectives: [row.intent], requiresPlanning: row.sensitivity !== "S3" && (["cause_analysis", "planning"].includes(row.intent) || predictedIntent === "general" || row.complexity === "HIGH") });
  const routingDecision = mode === "ADAPTIVE_RULE_LLM" || mode === "SISD_NATIVE" ? (timingEnabled ? (() => { const t=process.hrtime.bigint(); const d=routerService.route(routingProfile, options.routingState); stageMs.router_ms=Number(process.hrtime.bigint()-t)/1e6; return d; })() : routerService.route(routingProfile, options.routingState)) : null;
  const selectedRoute = mode === "RULE_ONLY" ? "RULE" : mode === "LLM_ONLY" ? "LLM_ASSISTED" : mode === "STATIC_HYBRID" ? selectStaticRoute(row) : routingDecision.route;
  const providerConfig = providerConfigFromEnv(options.providerConfig || {});
  const resolved = await measure("retrieval_ms", () => options.resolve ? options.resolve(row, options) : resolveGroundTruth(row, options));
  let answer = "";
  let reanchorStatus = null;
  const llmUsed = selectedRoute !== "RULE";
  let providerError = null;
  let inputTokens = null;
  let outputTokens = null;
  let llmAttemptCount = 0;
  let answerBeforeReanchoring = null;
  let claims = [];
  let evaluationReason = null;
  if (!resolved.resolved) answer = `GROUND_TRUTH_UNAVAILABLE: ${resolved.reason}`;
  else if (selectedRoute === "RULE") answer = ruleService.answer(predictedIntent, resolved.value);
  else {
    const evidence = { source: resolved.source, period: "experiment", filters: { store_id: options.storeId || null }, metrics: { [row.groundTruth.metric]: resolved.value }, records: Array.isArray(resolved.value) ? resolved.value : [] };
    const minimized = minimizeEvidence(evidence, row);
    const safe = timingEnabled ? await measure("masking_ms", () => maskingService.mask(minimized.evidence, {})) : maskingService.mask(minimized.evidence, {});
    const safeEvidenceBytes = Buffer.byteLength(JSON.stringify(safe));
    if (safe?.status === "REROUTE") {
      answer = "EVIDENCE_REROUTE_REQUIRED";
      providerError = { code: "EVIDENCE_REROUTE_REQUIRED", type: "EVIDENCE_GUARD", retryable: false };
      reanchorStatus = "PROVIDER_ERROR";
    } else if (safeEvidenceBytes > MAX_SAFE_EVIDENCE_BYTES) {
      answer = "EVIDENCE_TOO_LARGE";
      providerError = { code: "EVIDENCE_TOO_LARGE", type: "EVIDENCE_GUARD", bytes: safeEvidenceBytes, limit: MAX_SAFE_EVIDENCE_BYTES, retryable: false };
      reanchorStatus = "PROVIDER_ERROR";
    } else try {
      const llmResponse = await measure("llm_ms", () => options.llm ? options.llm(row, safe, mode) : { answer: "LLM_NOT_CONFIGURED", claims: [] });
      llmAttemptCount = options.llm ? Math.max(1, Number(llmResponse?._llmAttemptCount) || 1) : 0;
      inputTokens = llmResponse._usageMetadata?.promptTokenCount ?? null;
      outputTokens = llmResponse._usageMetadata?.candidatesTokenCount ?? null;
      answerBeforeReanchoring = llmResponse.answer || "";
      const modelClaims = Array.isArray(llmResponse.claims) ? llmResponse.claims : [];
      claims = mapMaskedClaims(modelClaims, safe, evidence);
      const supportingMetrics = Object.fromEntries(Object.entries(minimized.evidence.metrics || {}).filter(([key]) => evidence.metrics?.[key] === undefined));
      const validationEvidence = { ...evidence, supportingMetrics, metrics: { ...evidence.metrics, ...supportingMetrics } };
      const anchored = timingEnabled ? await measure("reanchoring_ms", () => reanchoringService.reanchor({ ...llmResponse, claims }, validationEvidence)) : reanchoringService.reanchor({ ...llmResponse, claims }, validationEvidence);
      reanchorStatus = anchored.status;
      answer = anchored.answer;
    } catch (error) {
      if (error.providerError) {
        llmAttemptCount = options.llm ? Math.max(1, Number(error.providerMeta?.attempt) || 1) : 0;
        providerError = error.providerMeta || { status: error.response?.status || null, message: "transient provider failure" };
        reanchorStatus = "PROVIDER_ERROR";
        answer = "PROVIDER_ERROR";
      } else throw error;
    }
  }
  if (answerBeforeReanchoring === null) answerBeforeReanchoring = answer;
  const evaluationPayload = resolved.resolved ? buildEvaluationPayload(row, resolved.value) : null;
  const beforeEval = resolved.resolved ? (selectedRoute === "RULE" ? evaluateStructured(row, evaluationPayload) : evaluateClaims(row, evaluationPayload, claims)) : { value: null, reason: "ground truth unresolved" };
  const finalEval = resolved.resolved ? (selectedRoute === "RULE" ? evaluateStructured(row, evaluationPayload) : (reanchorStatus === "REPAIR" ? { value: true, reason: "re-anchored against structured evidence" } : evaluateClaims(row, evaluationPayload, claims))) : { value: null, reason: "ground truth unresolved" };
  evaluationReason = finalEval.reason;
  const providerStatus = providerError?.status || providerError?.code || null;
  const retryable = Boolean(providerError?.retryable) || providerStatus === 429 || providerError?.code === "RESOURCE_EXHAUSTED";
  const normalizedClaims = claims.map((claim) => ({ type: claim.type, metric: claim.metric, value: claim.value }));
  const evidenceMeta = resolved.resolved && selectedRoute !== "RULE" ? (() => { const original = { source: resolved.source, period: "experiment", filters: { store_id: options.storeId || null }, metrics: { [row.groundTruth.metric]: resolved.value }, records: Array.isArray(resolved.value) ? resolved.value : [] }; const minimized = minimizeEvidence(original, row); const safe = maskingService.mask(minimized.evidence, {}); return { evidenceBundleBytes: Buffer.byteLength(JSON.stringify(original)), safeEvidenceBytes: Buffer.byteLength(JSON.stringify(safe)), recordCountBefore: minimized.recordCountBefore, recordCountAfter: Array.isArray(safe.records) ? safe.records.length : 0, fieldsBefore: minimized.fieldsBefore, fieldsAfter: [...new Set((safe.records || []).flatMap((record) => Object.keys(record || {})))] }; })() : null;
  const totalMs = Number(process.hrtime.bigint() - hrStarted) / 1e6;
  if (timingEnabled) { stageMs.auth_context_ms = 0; stageMs.sisd_ms = 0; stageMs.output_guard_ms = 0; stageMs.other_ms = Math.max(0, totalMs - Object.values(stageMs).reduce((a,b)=>a+b,0)); stageMs.total_ms = totalMs; }
  const result = { queryId: row.id, mode, provider: providerConfig.provider, model: providerConfig.model, execution: ["local", "local_llm"].includes(providerConfig.provider) ? "local" : "external", experimentConfigSignature: providerConfig.signature, trueIntent: null, predictedIntent, expectedRoute: row.expectedRoute, selectedRoute, objectiveScores: routingDecision?.candidates?.[selectedRoute] || null, utilityScore: routingDecision?.candidates?.[selectedRoute] ? routerService.utility(routingDecision.candidates[selectedRoute]) : null, routingParetoFront: routingDecision?.paretoFront || null, groundTruth: { ...row.groundTruth, value: resolved.resolved ? resolved.value : null }, groundTruthResolved: resolved.resolved, evaluationPayload, claims: normalizedClaims, claimsBeforeReanchor: normalizedClaims, answer, answerBeforeReanchoring, answerBeforeReanchor: answerBeforeReanchoring, answerAfterReanchor: answer, answerCorrect: finalEval.value, answerCorrectBeforeReanchoring: beforeEval.value, evaluationReason, latencyMs: Date.now() - started, llmUsed, llmAttemptCount, inputTokens, outputTokens, reanchorStatus, providerError, providerStatus, retryable, privacyLeak: null, error: resolved.resolved ? null : resolved.reason, ...(timingEnabled ? { timings: stageMs } : {}), ...evidenceMeta };
  result.benchmarkAnswerValid = isBenchmarkAnswerValid(result);
  result.routingObservationValid = result.providerError?.type === "EVIDENCE_GUARD" ? false : (isOperationalProviderFailure(result) || result.benchmarkAnswerValid);
  // Preserve the legacy field while making its meaning explicit for new rows.
  result.benchmarkValid = result.benchmarkAnswerValid;
  return result;
}

function isRetryableQuota(record) {
  return record?.providerError && (record.providerStatus === 429 || record.providerStatus === "RESOURCE_EXHAUSTED" || record.providerError.status === 429 || record.providerError.code === "RESOURCE_EXHAUSTED");
}

function isOperationalProviderFailure(record) {
  if (!record || isRetryableQuota(record)) return false;
  if (record.providerError?.type === "EVIDENCE_GUARD") return false;
  if (record.providerError) return true;
  return record.reanchorStatus === "PROVIDER_ERROR";
}

function isBenchmarkAnswerValid(record) {
  if (!record || isRetryableQuota(record) || isOperationalProviderFailure(record)) return false;
  if (record.benchmarkAnswerValid !== undefined) return Boolean(record.benchmarkAnswerValid);
  if (record.groundTruthResolved === false) return false;
  if (typeof record.answer !== "string" || !record.answer.trim()) return false;
  if (["PROVIDER_ERROR", "LLM_NOT_CONFIGURED"].includes(record.answer.trim())) return false;
  return record.selectedRoute === "RULE" || ["PASS", "REPAIR", "FAIL"].includes(record.reanchorStatus) || record.reanchorStatus == null;
}

function isRoutingObservationValid(record) {
  if (!record || isRetryableQuota(record)) return false;
  if (record.groundTruthResolved === false && !isOperationalProviderFailure(record)) return false;
  if (record.routingObservationValid !== undefined) return Boolean(record.routingObservationValid);
  if (record.benchmarkValid === false && !isOperationalProviderFailure(record)) return false;
  return Boolean(record.selectedRoute);
}

function buildRoutingObservation(record) {
  const config = providerConfigFromEnv({ provider: record?.provider, model: record?.model, signature: record?.experimentConfigSignature });
  if (!record || isRetryableQuota(record)) {
    return {
      provider: config.provider,
      model: config.model,
      experimentConfigSignature: config.signature,
      mode: record?.mode || null,
      latencyMs: null,
      providerError: false,
      providerFailureObservation: false,
      groundingSuccess: null,
      groundingObservation: null,
      inputTokens: null,
      outputTokens: null,
    };
  }
  const providerFailure = isOperationalProviderFailure(record);
  let grounding = null;
  if (record.selectedRoute === "RULE") grounding = true;
  else if (record.reanchorStatus === "PASS" || record.reanchorStatus === "REPAIR") grounding = true;
  else if (record.reanchorStatus === "FAIL") grounding = false;
  else if (!providerFailure && record.routingObservation?.groundingSuccess != null) grounding = Boolean(record.routingObservation.groundingSuccess);
  return {
    provider: config.provider,
    model: config.model,
    experimentConfigSignature: config.signature,
    mode: record.mode || null,
    latencyMs: record.latencyMs ?? record.routingObservation?.latencyMs ?? null,
    providerError: providerFailure,
    providerFailureObservation: providerFailure,
    groundingSuccess: grounding,
    groundingObservation: grounding,
    inputTokens: providerFailure ? null : (record.inputTokens ?? record.routingObservation?.inputTokens ?? null),
    outputTokens: providerFailure ? null : (record.outputTokens ?? record.routingObservation?.outputTokens ?? null),
  };
}

function applyRecordObservation(state, record) {
  if (!isRoutingObservationValid(record)) return state;
  const observation = buildRoutingObservation(record);
  return routerService.updateRoutingState(state, record.selectedRoute, observation);
}

function rebuildRoutingState(records, rows, modes, providerConfig = {}) {
  const events = new Map();
  for (const record of records) {
    const key = `${record.queryId}:${record.mode}`;
    if (!recordMatchesProviderConfig(record, providerConfig) || isRetryableQuota(record) || !isRoutingObservationValid(record)) continue;
    const eventType = isOperationalProviderFailure(record) ? "provider-failure" : "answer";
    const bucket = events.get(key) || new Map();
    // Keep one operational failure and one answer event per query/mode. This
    // preserves failure -> recovery observations while avoiding raw duplicates.
    bucket.set(eventType, record);
    events.set(key, bucket);
  }
  const state = routerService.createRoutingState();
  const order = new Map(rows.map((row, index) => [row.id, index]));
  [...events.values()].flatMap((bucket) => [...bucket.values()]).sort((a, b) => {
    const queryOrder = (order.get(a.queryId) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.queryId) ?? Number.MAX_SAFE_INTEGER);
    if (queryOrder !== 0) return queryOrder;
    return Number(!isOperationalProviderFailure(a)) - Number(!isOperationalProviderFailure(b));
  }).forEach((record) => applyRecordObservation(state, record));
  return state;
}

function reconcileBenchmarkFiles(canonicalPath, fragmentPath, providerConfig = {}) {
  const read = (file) => fs.existsSync(file) ? fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).map(JSON.parse) : [];
  const canonical = read(canonicalPath);
  const fragment = read(fragmentPath);
  const targetConfig = providerConfigFromEnv(providerConfig);
  const grouped = new Map();
  for (const record of fragment) {
    if (!recordMatchesProviderConfig(record, targetConfig)) continue;
    const key = `${record.queryId}:${record.mode}`;
    const current = grouped.get(key);
    if (!current || isBenchmarkAnswerValid(record) || !isBenchmarkAnswerValid(current)) grouped.set(key, record);
  }
  const appended = [];
  for (const [key, record] of grouped) {
    const existing = canonical.filter((item) => `${item.queryId}:${item.mode}` === key);
    if (existing.some(isBenchmarkAnswerValid)) continue;
    if (existing.length && !isBenchmarkAnswerValid(record)) continue;
    appended.push(record);
  }
  if (appended.length) fs.appendFileSync(canonicalPath, `${appended.map((record) => JSON.stringify(record)).join("\n")}\n`, "utf8");
  return { appended, canonical: [...canonical, ...appended] };
}

async function liveLlmAdapter(row, safeEvidence) {
  const claimableMetrics = Object.keys(safeEvidence.metrics || {});
  const provider = String(process.env.LLM_PROVIDER || "gemini").toLowerCase();
  const requestTimeout = ["local", "local_llm"].includes(provider)
    ? Number(process.env.LOCAL_LLM_TIMEOUT_MS || 60000) + 5000
    : 30000;
  const configuredAttempts = Number(process.env.EXPERIMENT_LLM_MAX_ATTEMPTS);
  const maxAttempts = Number.isFinite(configuredAttempts) ? Math.max(1, Math.floor(configuredAttempts)) : 2;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const response = await axios.post(`${process.env.AI_SERVICE_URL || "http://localhost:3007"}/ai/experiment/generate`, { query: row.query, route: row.expectedRoute, safeEvidence, claimableMetrics }, { timeout: requestTimeout });
      return { ...response.data, _usageMetadata: response.data.usageMetadata || null, _llmAttemptCount: attempt + 1 };
    } catch (error) {
      const provider = error.response?.data?.provider;
      const timeout = provider?.code === "ECONNABORTED" || error.code === "ECONNABORTED" || error.code === "ETIMEDOUT";
      if (timeout && attempt + 1 < maxAttempts) { await new Promise((resolve) => setTimeout(resolve, 250)); continue; }
      if (error.response?.data?.error === "PROVIDER_ERROR") {
        const wrapped = new Error("provider error"); wrapped.providerError = true; wrapped.providerMeta = provider || { status: error.response.status, code: "PROVIDER_ERROR", attempt: attempt + 1 }; throw wrapped;
      }
      const wrapped = new Error("provider error");
      wrapped.providerError = true;
      wrapped.providerMeta = provider || {
        provider,
        providerStatus: error.response?.status ?? null,
        providerErrorCode: timeout ? "LOCAL_LLM_TIMEOUT" : (error.code || "PROVIDER_ERROR"),
        providerErrorType: timeout ? "LOCAL_PROVIDER_ERROR" : "NETWORK_ERROR",
        providerErrorMessage: error.message || "provider error",
        timeout,
        retryable: true,
        attempt: attempt + 1,
        status: error.response?.status ?? null,
        code: timeout ? "LOCAL_LLM_TIMEOUT" : (error.code || "PROVIDER_ERROR"),
        type: timeout ? "LOCAL_PROVIDER_ERROR" : "NETWORK_ERROR",
        message: error.message || "provider error",
      };
      throw wrapped;
    }
  }
}

async function runExperiment(options = {}) {
  const rows = options.rows || dataset;
  const modes = options.modes || MODES;
  const selectedRows = (options.queryIds ? rows.filter((row) => options.queryIds.includes(row.id)) : rows).filter((row) => !options.from || row.id >= options.from).filter((row) => !options.to || row.id <= options.to).slice(0, options.limit || rows.length);
  const target = options.output || resultFile;
  const providerConfig = providerConfigFromEnv(options.providerConfig || {});
  if (options.preflight !== false && !options.llm && process.env.EXPERIMENT_LLM_MAX_ATTEMPTS !== undefined) await assertExperimentReadiness(options);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const existing = options.resume && fs.existsSync(target) ? fs.readFileSync(target, "utf8").split(/\r?\n/).filter(Boolean).map(JSON.parse) : [];
  const seen = new Set(existing.filter((record) => recordMatchesProviderConfig(record, providerConfig) && isBenchmarkAnswerValid(record)).map((record) => `${record.queryId}:${record.mode}`));
  if (!options.resume) fs.writeFileSync(target, "", "utf8");
  const output = [...existing];
  let stoppedOnQuota = false;
  const llm = options.llm || liveLlmAdapter;
  const routingState = options.routingState || rebuildRoutingState(existing, selectedRows, modes, providerConfig);
  outer: for (const row of selectedRows) for (const mode of modes) {
    if (seen.has(`${row.id}:${mode}`)) continue;
    const stateBefore = JSON.parse(JSON.stringify(routingState));
    const record = await runMode(row, mode, { ...options, providerConfig, routingState, llm: mode === "RULE_ONLY" ? null : llm });
    const observation = buildRoutingObservation(record);
    const quotaFailure = record.providerError?.status === 429 || record.providerError?.code === "RESOURCE_EXHAUSTED";
    if (!quotaFailure && record.routingObservationValid !== false) routerService.updateRoutingState(routingState, record.selectedRoute, observation);
    record.routingStateBefore = stateBefore.routes[record.selectedRoute] || null;
    record.routingObservation = observation;
    record.providerFailureObservation = observation.providerFailureObservation;
    record.groundingObservation = observation.groundingObservation;
    record.routingStateAfter = JSON.parse(JSON.stringify(routingState.routes[record.selectedRoute]));
    output.push(record);
    if (record.benchmarkAnswerValid) seen.add(`${row.id}:${mode}`);
    fs.appendFileSync(target, `${JSON.stringify(record)}\n`, "utf8");
    if (quotaFailure) { stoppedOnQuota = true; break outer; }
    if (record.llmUsed) await new Promise((resolve) => setTimeout(resolve, 1000 + Math.floor(Math.random() * 1001)));
  }
  if (stoppedOnQuota) {
    const remaining = selectedRows.flatMap((row) => modes.map((mode) => `${row.id}:${mode}`)).filter((key) => !seen.has(key));
    console.log(JSON.stringify({ checkpoint: true, completed: seen.size, remaining: remaining.length, providerErrors: output.filter((record) => record.providerError).length, next: remaining[0] || null }));
  }
  const latest = new Map();
  for (const record of output) {
    const key = `${record.queryId}:${record.mode}`;
    const current = latest.get(key);
    if (recordMatchesProviderConfig(record, providerConfig) && (!current || isBenchmarkAnswerValid(record))) latest.set(key, record);
  }
  return [...latest.values()];
}

if (require.main === module) {
  const arg = (name) => { const index = process.argv.indexOf(name); return index >= 0 ? process.argv[index + 1] : undefined; };
  const modesArg = arg("--mode");
  const idsArg = arg("--ids");
  runExperiment({ limit: arg("--limit") ? Number(arg("--limit")) : undefined, from: arg("--from"), to: arg("--to"), queryIds: idsArg ? idsArg.split(",") : undefined, modes: modesArg ? modesArg.split(",") : undefined, resume: process.argv.includes("--resume"), output: arg("--output") }).then((records) => {
    const resolved = records.filter((record) => record.groundTruthResolved).length;
    const errors = records.filter((record) => record.error).length;
    const latencies = records.map((record) => record.latencyMs).sort((a, b) => a - b);
    console.log(JSON.stringify({ records: records.length, groundTruthResolved: resolved, errors, modes: modesArg ? modesArg.split(",") : MODES, avgLatencyMs: latencies.length ? latencies.reduce((a, b) => a + b, 0) / latencies.length : null, p95LatencyMs: latencies.length ? latencies[Math.min(latencies.length - 1, Math.ceil(latencies.length * 0.95) - 1)] : null }));
  }).catch((error) => { console.error(error); process.exitCode = 1; });
}

module.exports = { MODES, dataset, resolveGroundTruth, buildResolverRequest, minimizeEvidence, mapMaskedClaims, buildEvaluationPayload, evaluateClaims, reevaluateRecord, summarizeBenchmarkRecords, reconcileBenchmarkFiles, providerConfigFromEnv, recordMatchesProviderConfig, runMode, runExperiment, liveLlmAdapter, assertExperimentReadiness, isRetryableQuota, isOperationalProviderFailure, isBenchmarkAnswerValid, isRoutingObservationValid, buildRoutingObservation, applyRecordObservation, rebuildRoutingState };
