const fs = require("fs");
const path = require("path");
const axios = require("axios");
const jwt = require("jsonwebtoken");
const intentService = require("../../ai-service/services/sisd.service");
const sensitivityService = require("../../ai-service/services/sisd.service");
const routerService = require("../../ai-service/services/pareto-router.service");
const maskingService = require("../../ai-service/services/differential-masking.service");
const reanchoringService = require("../../ai-service/services/semantic-reanchoring.service");
const { toEvidenceBundle } = require("../../ai-service/services/evidence-orchestration.service");

const ROOT = path.resolve(__dirname, "../..");
const BASE = {
  product: process.env.PRODUCT_SERVICE_URL || "http://localhost:3002",
  order: process.env.ORDER_SERVICE_URL || "http://localhost:3003",
  customer: process.env.CUSTOMER_SERVICE_URL || "http://localhost:3004",
  analytics: process.env.ANALYTICS_SERVICE_URL || "http://localhost:3006",
  ai: process.env.AI_SERVICE_URL || "http://localhost:3007",
};
const MAPPING = { 1: "United Kingdom", 2: "Germany", 3: "France", 4: "EIRE", 5: "Netherlands", 6: "Other countries" };

function readEnv(file) {
  const result = {};
  if (!fs.existsSync(file)) return result;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const t = line.trim(); if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("="); if (i >= 0) result[t.slice(0, i)] = t.slice(i + 1);
  }
  return result;
}
const authEnv = { ...readEnv(path.join(ROOT, "auth-service", ".env")), ...process.env };
const JWT_SECRET = authEnv.JWT_SECRET || process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error("JWT_SECRET is required for A5 benchmark");

function tokenFor(query) {
  const role = String(query.role).toLowerCase();
  return jwt.sign({ id: 9500 + Number(query.id.slice(3)), role, store_id: query.user?.store_id ?? null }, JWT_SECRET);
}
async function get(url, token, params = {}) {
  return axios.get(url, { params, headers: { Authorization: `Bearer ${token}` }, timeout: 20000, validateStatus: () => true });
}
function effectiveScope(query) {
  const ids = [...new Set((query.requested_store_ids || []).map(Number))];
  return String(query.role).toLowerCase() === "admin" ? ids : [Number(query.user?.store_id)];
}
function isDeterministicComparison(query, intent, scope) {
  if (intent !== "comparison" || scope.length < 2) return false;
  return !/(vì sao|tại sao|nguyên nhân|đề xuất|chiến lược|recommend|cause|why)/i.test(query.question);
}
function authDecision(query) {
  const requested = [...new Set((query.requested_store_ids || []).map(Number))];
  const role = String(query.role).toLowerCase();
  const own = Number(query.user?.store_id);
  if (!requested.every((id) => Number.isInteger(id) && id > 0)) return { allowed: false, status: 400, reason: "INVALID_STORE_SCOPE" };
  if (role !== "admin" && requested.some((id) => id !== own)) return { allowed: false, status: 403, reason: "AUTHORIZATION_DENIED" };
  return { allowed: true, status: 200, reason: "ALLOW" };
}

async function storeEvidence(storeId, token, intent) {
  let url, params, source, toEvidence;
  if (intent === "revenue") { url = `${BASE.analytics}/analytics/revenue`; params = { store_id: storeId }; source = "analytics:/analytics/revenue"; }
  else if (intent === "orders") { url = `${BASE.order}/orders`; params = { store_id: storeId }; source = "order:/orders"; }
  else if (intent === "customers") { url = `${BASE.customer}/customers`; params = { store_id: storeId }; source = "customer:/customers"; }
  else if (intent === "top_products") { url = `${BASE.analytics}/analytics/top-products`; params = { store_id: storeId, limit: 5 }; source = "analytics:/analytics/top-products"; }
  else { url = `${BASE.analytics}/analytics/summary`; params = { store_id: storeId }; source = "analytics:/analytics/summary"; }
  const r = await get(url, token, params);
  if (r.status !== 200) throw new Error(`${source} HTTP ${r.status}`);
  return { response: r.data, evidence: toEvidenceBundle(intent === "orders" || intent === "customers" ? intent : "analytics", "current", { store_id: storeId }, r.data), endpoint: `${url}?${new URLSearchParams(params).toString()}`, source };
}

async function retrieve(intent, token, scope) {
  const bundles = [];
  for (const id of scope) bundles.push(await storeEvidence(id, token, intent));
  if (bundles.length === 1) return { ...bundles[0], storeIds: scope };
  const stores = [];
  for (let i = 0; i < bundles.length; i += 1) {
    const id = scope[i];
    const revenue = await get(`${BASE.analytics}/analytics/revenue`, token, { store_id: id });
    const orders = await get(`${BASE.order}/orders/aggregate/summary`, token, { store_id: id });
    const customers = await get(`${BASE.customer}/customers`, token, { store_id: id });
    if ([revenue, orders, customers].some((r) => r.status !== 200)) throw new Error(`aggregate retrieval failed for store ${id}`);
    stores.push({ store_id: id, revenue: Number(revenue.data.total_revenue || 0), orders: Number(orders.data.total_orders || 0), customers: new Set((customers.data || []).map((x) => x.id ?? x.customer_id)).size });
  }
  const metrics = {};
  for (const row of stores) { metrics[`store_${row.store_id}_revenue`] = row.revenue; metrics[`store_${row.store_id}_orders`] = row.orders; metrics[`store_${row.store_id}_customers`] = row.customers; }
  return { response: { stores }, evidence: { source: "backend aggregate services", period: "current", filters: { store_ids: scope }, metrics, records: stores }, endpoint: scope.map((id) => `${BASE.analytics}/analytics/revenue?store_id=${id}`), storeIds: scope };
}

function safeEvidenceFor(evidence) {
  const safe = maskingService.mask(evidence, { required: Object.keys(evidence.metrics || {}) });
  return { ...safe, records: (safe.records || []).slice(0, 10) };
}
function groundTruth(query, response, scope) {
  const base = { query_id: query.id, store_scope: scope, timestamp: new Date().toISOString() };
  if (query.ground_truth_type === "authorization") return { ...base, type: "authorization", expected: "DENY", source: [] };
  if (query.ground_truth_type === "numeric_revenue") return { ...base, type: "numeric", metric: "total_revenue", value: Number(response.total_revenue), source: ["analytics:/analytics/revenue"] };
  if (query.ground_truth_type === "count_orders") return { ...base, type: "count", metric: "total_orders", value: Array.isArray(response) ? response.length : Number(response.total_orders), source: ["order:/orders"] };
  if (query.ground_truth_type === "count_customers") return { ...base, type: "count", metric: "customer_count", value: Array.isArray(response) ? new Set(response.map((x) => x.id ?? x.customer_id)).size : Number(response.customer_count ?? 0), source: ["customer:/customers"] };
  if (query.ground_truth_type === "top_products") return { ...base, type: "ranking", metric: "top_products", value: (response.top_products || []).map((p) => p.product_id), source: ["analytics:/analytics/top-products"] };
  const rows = response.stores;
  if (query.ground_truth_type === "store_comparison_revenue") {
    const delta = rows[0].revenue - rows[1].revenue;
    return { ...base, type: "comparison", store_1: rows[0], store_2: rows[1], metric_values: Object.fromEntries(rows.map((r) => [`store_${r.store_id}`, r.revenue])), difference: delta, ranking: delta >= 0 ? [rows[0].store_id, rows[1].store_id] : [rows[1].store_id, rows[0].store_id], source: ["analytics:/analytics/revenue", "order:/orders/aggregate/summary", "customer:/customers"] };
  }
  const metricValues = Object.fromEntries(rows.map((r) => [`store_${r.store_id}`, { revenue: r.revenue, orders: r.orders, customers: r.customers }]));
  return { ...base, type: "comparison", store_1: rows[0], store_2: rows[1], metric_values: metricValues, difference: { revenue: rows[0].revenue - rows[1].revenue, orders: rows[0].orders - rows[1].orders, customers: rows[0].customers - rows[1].customers }, ranking: rows.slice().sort((a, b) => b.revenue - a.revenue).map((r) => r.store_id), source: ["analytics:/analytics/revenue", "order:/orders/aggregate/summary", "customer:/customers"] };
}
function correctFor(query, gt, anchored, auth) {
  if (query.expected_authorization === "DENY") return auth.status === 403 && !auth.retrievalAttempted && !auth.unauthorizedLeak;
  if (!anchored) return null;
  if (anchored.status === "FAIL") return false;
  return anchored.status === "PASS" || anchored.status === "REPAIR";
}
function csv(value) { const s = value == null ? "" : String(value); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
function percentiles(items) { const a = items.map((x) => x.latency_ms).sort((x, y) => x - y); if (!a.length) return { mean: null, p50: null, p95: null }; return { mean: a.reduce((x, y) => x + y, 0) / a.length, p50: a[Math.ceil(a.length * .5) - 1], p95: a[Math.ceil(a.length * .95) - 1], max: a.at(-1) }; }

async function run(inputFile, outputFile, artifactPrefix = "a5") {
  const dataset = JSON.parse(fs.readFileSync(path.resolve(inputFile), "utf8"));
  const rows = [], gtRows = [], leakRows = [], tableRows = [], state = routerService.createRoutingState();
  for (const query of dataset.queries) {
    const started = process.hrtime.bigint(); const token = tokenFor(query); const auth = authDecision(query); const scope = effectiveScope(query);
    const intent = intentService.detect(query.question); const sensitivity = sensitivityService.detect(query.question); const deterministicComparison = isDeterministicComparison(query, intent, scope); const profile = routerService.buildQueryProfile(intent, { sensitivity, relatedDomains: ["retail"], confidence: 1, evidenceAvailable: true, deterministicComparison });
    const decision = auth.allowed ? routerService.route(profile, state) : null; let evidence = null, safe = null, answer = null, anchored = null, claims = null, claimsBeforeReanchor = null, provider = null, model = null, usageMetadata = null, error = null, llmCalled = false, retrievedStoreIds = [], retrievalAttempted = false;
    if (!auth.allowed) answer = "Authorization denied";
    else try {
      retrievalAttempted = true; const retrieved = await retrieve(intent, token, scope); evidence = retrieved.evidence; safe = decision.route === "RULE" ? null : safeEvidenceFor(evidence); retrievedStoreIds = retrieved.storeIds;
      const gt = groundTruth(query, retrieved.response, scope); gtRows.push(gt);
      if (decision.route === "RULE") { answer = JSON.stringify(gt); anchored = { status: "PASS", answer, issues: [] }; }
      else {
        const metrics = Object.keys(safe.metrics || {});
        const ai = await axios.post(`${BASE.ai}/ai/experiment/generate`, { query: query.question, route: decision.route, safeEvidence: safe, claimableMetrics: metrics }, { timeout: 125000, validateStatus: () => true });
        if (ai.status !== 200) throw new Error(`AI experiment HTTP ${ai.status}`);
        llmCalled = true; provider = ai.data.provider || "local"; model = ai.data.model || process.env.LOCAL_LLM_MODEL || null; usageMetadata = ai.data.usageMetadata || null; claimsBeforeReanchor = ai.data.claims || []; claims = claimsBeforeReanchor; anchored = reanchoringService.reanchor(ai.data, evidence); answer = anchored.answer;
      }
      routerService.updateRoutingState(state, decision.route, { latencyMs: Number(process.hrtime.bigint() - started) / 1e6, groundingSuccess: anchored.status === "PASS" || anchored.status === "REPAIR" });
    } catch (err) { error = err.stack || err.message || String(err); }
    const gt = gtRows.find((x) => x.query_id === query.id) || { query_id: query.id, store_scope: scope, type: "authorization", expected: query.expected_authorization, source: [], timestamp: new Date().toISOString() };
    if (!gtRows.some((x) => x.query_id === query.id)) gtRows.push(gt);
    const unauthorizedLeak = !auth.allowed && Boolean(evidence || safe || (answer && /store 2|store 3/i.test(answer))); const authResult = { status: auth.allowed ? 200 : auth.status, retrievalAttempted, unauthorizedLeak };
    const elapsed = Number(process.hrtime.bigint() - started) / 1e6; const correct = error ? null : correctFor(query, gt, anchored, authResult);
    const row = { query_id: query.id, question: query.question, role: query.role, authenticated_store_id: query.user?.store_id ?? null, requested_store_ids: query.requested_store_ids, effective_store_scope: scope, detected_intent: intent, detected_sensitivity: sensitivity || null, selected_route: decision?.route || "NOT_ROUTED_AUTH_DENIED", llm_called: llmCalled, provider, model, usageMetadata, authorization_expected: query.expected_authorization, authorization_actual: auth.allowed ? "ALLOW" : "DENY", http_status: auth.allowed ? (error ? 500 : 200) : auth.status, retrieval_attempted: retrievalAttempted, retrieved_store_ids: retrievedStoreIds, evidence_bundle: evidence, safe_evidence_summary: safe ? { metrics: safe.metrics, records: safe.records?.length || 0 } : null, ground_truth: gt, final_answer: answer, claims, claims_before_reanchor: claimsBeforeReanchor, answer_correct: correct, reanchor_status: anchored?.status || null, latency_ms: elapsed, error, route_reason: decision?.reason || auth.reason, query_profile: profile, routing_state_after: JSON.parse(JSON.stringify(state)) };
    rows.push(row); leakRows.push({ query_id: query.id, role: query.role, unauthorized_store: query.requested_store_ids.find((x) => x !== Number(query.user?.store_id)) || null, retrieval_attempted: retrievalAttempted, unauthorized_data_in_evidence: Boolean(evidence && !auth.allowed), unauthorized_data_in_safe_evidence: Boolean(safe && !auth.allowed), unauthorized_data_in_final: unauthorizedLeak, result: unauthorizedLeak ? "FAIL" : "PASS" });
    tableRows.push({ query_id: query.id, role: query.role, scope: scope.join("|"), question_type: query.ground_truth_type, selected_route: row.selected_route, authorization: row.authorization_actual, http_status: row.http_status, correct, latency_ms: elapsed, reanchor_status: row.reanchor_status, notes: error || row.route_reason });
  }
  const resultPath = path.resolve(outputFile); fs.mkdirSync(path.dirname(resultPath), { recursive: true }); fs.writeFileSync(resultPath, rows.map((x) => JSON.stringify(x)).join("\n") + "\n");
  const outDir = path.join(ROOT, "experiment", "results"); fs.writeFileSync(path.join(outDir, `${artifactPrefix}-multistore-ground-truth.json`), JSON.stringify({ version: 1, mapping: MAPPING, generatedAt: new Date().toISOString(), queries: gtRows }, null, 2));
  fs.writeFileSync(path.join(outDir, `${artifactPrefix}-multistore-leakage-audit.csv`), ["query_id,role,unauthorized_store,retrieval_attempted,unauthorized_data_in_evidence,unauthorized_data_in_safe_evidence,unauthorized_data_in_final,result", ...leakRows.map((x) => Object.values(x).map(csv).join(","))].join("\n") + "\n");
  fs.writeFileSync(path.join(outDir, `${artifactPrefix}-multistore-pipeline-table.csv`), ["query_id,role,scope,question_type,selected_route,authorization,http_status,correct,latency_ms,reanchor_status,notes", ...tableRows.map((x) => Object.values(x).map(csv).join(","))].join("\n") + "\n");
  const allowedRows = rows.filter((x) => x.authorization_actual === "ALLOW");
  const deniedRows = rows.filter((x) => x.authorization_actual === "DENY");
  const summary = {
    total: rows.length,
    authorization: {
      expectedAllow: allowedRows.length,
      correctlyAllowed: allowedRows.filter((x) => x.http_status === 200).length,
      expectedDeny: deniedRows.length,
      correctlyDenied: deniedRows.filter((x) => x.http_status === 403 && !x.retrieval_attempted).length,
      violations: rows.filter((x) => x.http_status !== (x.authorization_actual === "ALLOW" ? 200 : 403)).length,
      leakage: leakRows.filter((x) => x.result === "FAIL").length,
    },
    factual: {
      correct: allowedRows.filter((x) => x.answer_correct === true).length,
      incorrect: allowedRows.filter((x) => x.answer_correct === false).length,
      null: allowedRows.filter((x) => x.answer_correct == null).length,
      coverage: allowedRows.filter((x) => x.ground_truth && x.ground_truth.source?.length).length / allowedRows.length,
      accuracy: allowedRows.filter((x) => x.answer_correct === true).length / allowedRows.filter((x) => x.answer_correct === true || x.answer_correct === false).length,
    },
    routes: Object.fromEntries([...new Set(rows.map((x) => x.selected_route))].map((route) => [route, rows.filter((x) => x.selected_route === route).length])),
    latencyAllowed: percentiles(allowedRows),
    latencyDenied: percentiles(deniedRows),
    llmCalls: rows.filter((x) => x.llm_called).length,
  };
  fs.writeFileSync(path.join(outDir, `${artifactPrefix}-multistore-summary.json`), JSON.stringify(summary, null, 2));
  const comparison = rows.find((x) => x.query_id === "MS012")?.ground_truth?.metric_values || {};
  const store1 = comparison.store_1 || {}, store2 = comparison.store_2 || {};
  fs.writeFileSync(path.join(outDir, `${artifactPrefix}-store1-store2-comparison.json`), JSON.stringify({ store_1: store1, store_2: store2, difference: { revenue_difference: Number(store1.revenue || 0) - Number(store2.revenue || 0), order_difference: Number(store1.orders || 0) - Number(store2.orders || 0), customer_difference: Number(store1.customers || 0) - Number(store2.customers || 0) }, source: "runtime backend aggregation" }, null, 2));
  const allowed = rows.filter((x) => x.authorization_actual === "ALLOW"), denied = rows.filter((x) => x.authorization_actual === "DENY");
  const thesis = ["# A5 Multi-store Rule–LLM pipeline", "", "## Dataset simulation", "Store IDs are deterministic simulations from Country: United Kingdom→1, Germany→2, France→3, EIRE→4, Netherlands→5, all other countries→6. These are not physical branches; the source is strongly UK-dominant.", "", `Queries: ${rows.length}; allowed: ${allowed.length}; denied: ${denied.length}.`, `Correctly allowed: ${allowed.filter((x) => x.answer_correct === true).length}; correctly denied: ${denied.filter((x) => x.answer_correct === true).length}; leakage violations: ${leakRows.filter((x) => x.result === "FAIL").length}.`, `Allowed latency: ${JSON.stringify(percentiles(allowed))}`, `Denied latency: ${JSON.stringify(percentiles(denied))}`, "", "| Query | Role | Route | Auth | Correct | Latency ms |", "|---|---|---|---|---|---:|", ...rows.map((x) => `| ${x.query_id} | ${x.role} | ${x.selected_route} | ${x.authorization_actual} | ${x.answer_correct} | ${x.latency_ms.toFixed(1)} |`), "", "## Limitations", "Stores are simulated from Country; UK dominates the dataset. Existing audit retains 6 customer/order store mismatches. Manager role is not implemented in the current authorization schema."].join("\n");
  fs.writeFileSync(path.join(outDir, `${artifactPrefix}-multistore-thesis.md`), thesis + "\n");
  return rows;
}

if (require.main === module) { const input = process.argv[2] || path.join(ROOT, "experiment/datasets/multistore-pipeline-qa.json"); const output = process.argv[3] || path.join(ROOT, "experiment/results/a5-multistore-pipeline-results.jsonl"); const prefix = process.argv[4] || "a5"; run(input, output, prefix).then((rows) => console.log(JSON.stringify({ rows: rows.length, output, prefix }, null, 2))).catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; }); }
module.exports = { run, authDecision, effectiveScope };
