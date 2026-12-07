const axios = require("axios");
const fs = require("fs");
const path = require("path");
const ORDER_SERVICE_URL = process.env.ORDER_SERVICE_URL;
const PRODUCT_SERVICE_URL = process.env.PRODUCT_SERVICE_URL;
const CUSTOMER_SERVICE_URL = process.env.CUSTOMER_SERVICE_URL;
const ANALYTICS_SERVICE_URL = process.env.ANALYTICS_SERVICE_URL;
const STORE_SERVICE_URL = process.env.STORE_SERVICE_URL || "http://127.0.0.1:3005";
const MALL_ROOT = path.resolve(__dirname, "..", "..");
const MALL_RESULT_DIR = path.join(MALL_ROOT, "experiment", "results");
const MALL_DATASET = path.join(MALL_ROOT, "experiment", "datasets", "Mall_Customers.csv");
function readMallJson(name) { return JSON.parse(fs.readFileSync(path.join(MALL_RESULT_DIR, name), "utf8")); }
function readMallCsv(name) { const lines = fs.readFileSync(path.join(MALL_RESULT_DIR, name), "utf8").trim().split(/\r?\n/); const headers = lines.shift().split(","); return lines.map((line) => { const row = {}; line.split(",").forEach((value, i) => { row[headers[i]] = value; }); return row; }); }
function loadMall() {
  const audit = readMallJson("mall-dataset-audit.json"); const selected = readMallJson("mall-selected-k.json");
  const numeric = new Set(["cluster_id", "customer_count", "avg_age", "avg_income", "avg_spending", "min_income", "max_income", "min_spending", "max_spending", "female_count", "male_count"]);
  const profiles = readMallCsv("mall-cluster-profiles.csv").map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, numeric.has(k) ? Number(v) : v])));
  const data = fs.existsSync(MALL_DATASET) ? fs.readFileSync(MALL_DATASET, "utf8").trim().split(/\r?\n/).slice(1).map((line) => line.split(",")) : [];
  return { audit, selected, profiles, data, clusterCounts: Object.fromEntries(profiles.map((row) => [String(row.cluster_id), row.customer_count])) };
}
function mallNumericClaims(metrics, names) { return names.filter((metric) => metrics[metric] !== undefined).map((metric) => ({ type: "numeric", metric, value: metrics[metric] })); }
function getMallEvidence(intent) { const source = loadMall(); const metrics = { customer_count: source.audit.rows, avg_age: source.audit.numeric_summary.Age.mean, avg_income: source.audit.numeric_summary["Annual Income (k$)"].mean, avg_spending: source.audit.numeric_summary["Spending Score (1-100)"].mean, male_count: source.audit.gender_counts.Male || 0, female_count: source.audit.gender_counts.Female || 0, selected_k: source.selected.selected_k, silhouette: source.selected.selected_metrics.silhouette, davies_bouldin: source.selected.selected_metrics.davies_bouldin, cluster_count: source.selected.selected_k, cluster_counts: source.clusterCounts }; source.profiles.forEach((row) => { metrics[`cluster_count_${row.cluster_id}`] = row.customer_count; metrics[`cluster_${row.cluster_id}_customer_count`] = row.customer_count; metrics[`cluster_${row.cluster_id}_avg_age`] = row.avg_age; metrics[`cluster_${row.cluster_id}_avg_income`] = row.avg_income; metrics[`cluster_${row.cluster_id}_avg_spending`] = row.avg_spending; }); const behavior = source.profiles.slice().sort((a, b) => (b.avg_spending + b.avg_income) - (a.avg_spending + a.avg_income))[0]; metrics.selected_behavior_cluster = behavior?.cluster_id; return { domain: "mall_customer", intent, source: "Mall_Customers.csv", metrics, records: source.profiles, required_fields: [] }; }
function mallAnswerFor(intent, evidence) { const m = evidence.metrics; const profiles = evidence.records || []; if (intent === "customer_statistics") return { answer: `There are ${m.customer_count} customers; average age ${m.avg_age.toFixed(2)}, average income ${m.avg_income.toFixed(2)} k$, and average spending ${m.avg_spending.toFixed(2)}.`, claims: mallNumericClaims(m, ["customer_count", "avg_age", "avg_income", "avg_spending", "male_count", "female_count"]) }; if (intent === "customer_segmentation") return { answer: `K=${m.selected_k}; cluster sizes: ${Object.entries(m.cluster_counts).map(([k, v]) => `${k}:${v}`).join(", ")}.`, claims: [{ type: "numeric", metric: "selected_k", value: m.selected_k }, ...profiles.map((p) => ({ type: "numeric", metric: `cluster_count_${p.cluster_id}`, value: p.customer_count }))] }; if (intent === "customer_ranking") { const rank = (field) => profiles.slice().sort((a, b) => b[field] - a[field]).map((p) => p.cluster_id); return { answer: `Income ranking ${rank("avg_income").join(" > ")}; spending ranking ${rank("avg_spending").join(" > ")}.`, claims: [{ type: "ranking", metric: "avg_income", label: "cluster_id", items: rank("avg_income") }, { type: "ranking", metric: "avg_spending", label: "cluster_id", items: rank("avg_spending") }] }; } return { answer: null, claims: [], validationError: "UNSUPPORTED_INTENT" }; }

function toEvidenceBundle(source, period, filters, payload) {
  const records = Array.isArray(payload) ? payload : (payload?.records || payload?.top_products || []);
  const metrics = {};
  if (Array.isArray(payload)) {
    if (payload.every((row) => row && row.total_revenue !== undefined)) { metrics.total_revenue = payload.reduce((s, r) => s + Number(r.total_revenue || 0), 0); metrics.total_orders = payload.reduce((s, r) => s + Number(r.total_orders || r.order_count || 0), 0); }
    else if (payload.every((row) => row && row.customer_id !== undefined)) metrics.customer_count = new Set(payload.map((r) => r.customer_id)).size;
    else { metrics.total_orders = payload.length; metrics.status_counts = payload.reduce((c, r) => { const status = r.status || "unknown"; c[status] = (c[status] || 0) + 1; return c; }, {}); }
  } else if (payload && typeof payload === "object") { for (const key of ["total_revenue", "total_orders", "total_products", "customer_count", "pending_orders", "completed_orders", "cancelled_orders", "vip_customer_count", "regular_customer_count"]) if (payload[key] !== undefined) metrics[key] = Number(payload[key]); if (payload.status_counts) { metrics.status_counts = payload.status_counts; for (const status of ["pending", "completed", "cancelled"]) if (payload.status_counts[status] !== undefined) metrics[status + "_orders"] = Number(payload.status_counts[status]) || 0; } if (payload.customer_type_counts) { metrics.customer_type_counts = payload.customer_type_counts; for (const [type, count] of Object.entries(payload.customer_type_counts)) metrics[type + "_customer_count"] = Number(count) || 0; } if (payload.top_products !== undefined) metrics.top_products = payload.top_products; if (payload.top_customers !== undefined) metrics.top_customers = payload.top_customers; if (payload.cause_analysis_evidence) metrics.cause_analysis_evidence = payload.cause_analysis_evidence; }
  return { source, period, filters, metrics, records };
}
function addPeriodScopedClaimMetrics(evidence) {
  const comparison = evidence?.metrics?.comparison;
  if (!comparison || typeof comparison !== "object" || Array.isArray(comparison)) return evidence;
  for (const [periodLabel, values] of Object.entries(comparison)) {
    const periodKey = String(periodLabel).replace(/[^0-9a-z]+/gi, "_").replace(/^_+|_+$/g, "").toLowerCase();
    if (!periodKey) continue;
    for (const metric of ["total_revenue", "total_orders"]) {
      if (Number.isFinite(Number(values?.[metric]))) evidence.metrics[`${metric}_${periodKey}`] = Number(values[metric]);
    }
  }
  return evidence;
}
function addPeriodParams(params, period) { if (typeof period === "string" && /^\d{4}-\d{2}$/.test(period)) params.set("month", period); else if (period && typeof period === "object") { if (period.from) params.set("from", period.from); if (period.to) params.set("to", period.to); } return params; }
async function getSummary(store_id, token, signal, period) { const params = addPeriodParams(new URLSearchParams({ store_id: String(store_id) }), period); return (await axios.get(`${ANALYTICS_SERVICE_URL}/analytics/summary?${params}`, { headers: { Authorization: `Bearer ${token}` }, timeout: 15000, signal })).data; }
async function getRevenue(store_id, token, signal, period) { const params = addPeriodParams(new URLSearchParams({ store_id: String(store_id) }), period); const endpoint = period ? `${ANALYTICS_SERVICE_URL}/analytics/summary?${params}` : `${ANALYTICS_SERVICE_URL}/analytics/revenue?${params}`; return (await axios.get(endpoint, { headers: { Authorization: `Bearer ${token}` }, timeout: 15000, signal })).data; }
async function getDailyRevenue(store_id, token, signal, period) { const params = addPeriodParams(new URLSearchParams({ store_id: String(store_id) }), period); const payload=(await axios.get(`${ANALYTICS_SERVICE_URL}/analytics/revenue/daily?${params}`, { headers: { Authorization: `Bearer ${token}` }, timeout: 5000, signal })).data; return Array.isArray(payload) ? payload : (payload?.daily_revenue || payload?.rows || []); }
async function getTopProducts(store_id, token, signal, limit = 5, period) { const params = addPeriodParams(new URLSearchParams({ store_id: String(store_id), limit: String(limit) }), period); return (await axios.get(`${ANALYTICS_SERVICE_URL}/analytics/top-products?${params}`, { headers: { Authorization: `Bearer ${token}` }, timeout: 5000, signal })).data; }
async function getOrders(store_id, token, signal) { return (await axios.get(`${ORDER_SERVICE_URL}/orders/aggregate/summary?store_id=${store_id}`, { headers: { Authorization: `Bearer ${token}` }, timeout: 10000, signal })).data; }
async function getCustomers(store_id, token, signal) { return (await axios.get(`${CUSTOMER_SERVICE_URL}/customers?store_id=${store_id}`, { headers: { Authorization: `Bearer ${token}` }, timeout: 5000, signal })).data; }
async function getCustomerTypeCounts(store_id, token, signal) { return (await axios.get(`${CUSTOMER_SERVICE_URL}/customers/aggregate/counts?store_id=${encodeURIComponent(store_id)}`, { headers: { Authorization: `Bearer ${token}` }, timeout: 5000, signal })).data; }
async function getTopCustomers(store_id, token, signal, limit = 5, period) { const params = addPeriodParams(new URLSearchParams({ store_id: String(store_id), limit: String(limit) }), period); return (await axios.get(`${ANALYTICS_SERVICE_URL}/analytics/top-customers?${params}`, { headers: { Authorization: `Bearer ${token}` }, timeout: 5000, signal })).data; }
async function getNewCustomers(store_id, token, signal, period) { const params = addPeriodParams(new URLSearchParams({ store_id: String(store_id) }), period); return (await axios.get(`${ORDER_SERVICE_URL}/orders/aggregate/new-customers?${params}`, { headers: { Authorization: `Bearer ${token}` }, timeout: 5000, signal })).data; }
async function getStores(token, signal) { return (await axios.get(`${STORE_SERVICE_URL}/stores?limit=100`, { headers: { Authorization: `Bearer ${token}` }, timeout: 5000, signal })).data; }
async function getProducts(store_id, token, signal) { return (await axios.get(`${PRODUCT_SERVICE_URL}/${store_id}/products`, { headers: token ? { Authorization: `Bearer ${token}` } : undefined, timeout: 5000, signal })).data; }
async function getEvidence(intent, store_id, token, signal) {
  const getters = { revenue: getRevenue, revenue_daily: getDailyRevenue, top_products: getTopProducts, orders: getOrders, customers: getCustomers };
  const payload = await (getters[intent] || getSummary)(store_id, token, signal);
  return toEvidenceBundle(["orders", "customers"].includes(intent) ? intent : "analytics", "current", { store_id }, payload);
}

function mergeTopProducts(productsByStore, limit = 5) {
  const merged = new Map();
  for (const products of productsByStore) {
    for (const product of products.top_products || []) {
      const name = product.name || `Sản phẩm #${product.product_id}`;
      const key = name.trim().toLocaleLowerCase();
      const current = merged.get(key) || { name, total_quantity: 0, total_revenue: 0 };
      current.total_quantity += Number(product.total_quantity) || 0;
      current.total_revenue += Number(product.total_revenue) || 0;
      merged.set(key, current);
    }
  }
  return [...merged.values()].sort((a, b) => b.total_quantity - a.total_quantity).slice(0, limit);
}

function combineStoreData(intent, storeIds, branchData, includePerStore = false) {
  if (intent === "revenue") { const combined = { total_orders: branchData.reduce((s, d) => s + Number(d.total_orders || 0), 0), total_revenue: branchData.reduce((s, d) => s + Number(d.total_revenue || 0), 0) }; if (includePerStore) combined.per_store = branchData.map((d, i) => ({ store_id: storeIds[i], total_orders: Number(d.total_orders || 0), total_revenue: Number(d.total_revenue || 0) })).sort((a, b) => b.total_revenue - a.total_revenue); return combined; }
  if (intent === "revenue_daily") {
    const daily = new Map();
    branchData.flat().forEach((row) => { const current = daily.get(row.date) || { date: row.date, total_revenue: 0, total_orders: 0 }; current.total_revenue += Number(row.total_revenue ?? row.revenue) || 0; current.total_orders += Number(row.total_orders ?? row.order_count ?? row.orders) || 0; daily.set(row.date, current); });
    return [...daily.values()].sort((a, b) => b.date.localeCompare(a.date));
  }
  if (intent === "trend") {
    const rows = Array.isArray(data) ? data.slice().sort((a,b)=>String(a.date).localeCompare(String(b.date))) : [];
    if (rows.length < 2) return "Chưa có đủ dữ liệu theo ngày để xác định xu hướng.";
    const first=Number(rows[0].total_revenue ?? rows[0].revenue ?? 0), last=Number(rows.at(-1).total_revenue ?? rows.at(-1).revenue ?? 0), delta=last-first;
    return `Doanh thu theo ngày từ ${rows[0].date} đến ${rows.at(-1).date}: ${first.toLocaleString("vi-VN")} đến ${last.toLocaleString("vi-VN")}; xu hướng ${delta>=0?"tăng":"giảm"} ${Math.abs(delta).toLocaleString("vi-VN")}.`;
  }
  if (intent === "top_products") return { top_products: mergeTopProducts(branchData, 5) };
  if (intent === "orders") return branchData.flat();
  if (intent === "customers") return branchData.flatMap((customers, index) => customers.map((customer) => ({ ...customer, customer_id: `${storeIds[index]}:${customer.id ?? customer.customer_id}` })));
  return {
    total_orders: branchData.reduce((s, d) => s + Number(d.total_orders || 0), 0),
    total_revenue: branchData.reduce((s, d) => s + Number(d.total_revenue || 0), 0),
    today_orders: branchData.reduce((s, d) => s + Number(d.today_orders || 0), 0),
    today_revenue: branchData.reduce((s, d) => s + Number(d.today_revenue || 0), 0),
    total_products: branchData.reduce((s, d) => s + Number(d.total_products || 0), 0),
    top_products: mergeTopProducts(branchData, 5),
    cause_analysis_evidence: { status_counts: branchData.reduce((counts, d) => { for (const [status, count] of Object.entries(d.status_counts || {})) counts[status] = (counts[status] || 0) + (Number(count) || 0); return counts; }, {}) },
  };
}

async function getChainData(intent, storeIds, token, signal, includePerStore = false) {
  if (!Array.isArray(storeIds) || !storeIds.length) throw new Error("At least one store is required for chain-wide questions");
  const getter = intent === "revenue" ? (id) => getRevenue(id, token, signal)
    : intent === "revenue_daily" ? (id) => getDailyRevenue(id, token, signal)
      : intent === "top_products" ? (id) => getTopProducts(id, token, signal, 50)
        : intent === "orders" ? (id) => getOrders(id, token, signal)
          : intent === "customers" ? (id) => getCustomers(id, token, signal)
            : (id) => getSummary(id, token, signal);
  return combineStoreData(intent, storeIds, await Promise.all(storeIds.map((storeId) => getter(storeId))), includePerStore);
}

async function collect({ intent, storeId, storeIds, token, signal, period, periods = [], rankBy, aggregation, customerType, perStoreComparison = false, customerHistory = false }) {
  try {
    if (["customer_statistics", "customer_segmentation", "customer_ranking", "customer_comparison", "customer_behavior", "customer_validation"].includes(intent)) { const evidence = getMallEvidence(intent); return { status: "ok", data: evidence, evidence, metadata: { mode: "mall", source: evidence.source } }; }
    let data;
    if (storeId === "all") data = await getChainData(intent, storeIds, token, signal, perStoreComparison);
    else if (intent === "comparison" && periods.length >= 2) {
      const values = {};
      for (const p of periods) {
        const key = typeof p === "string" ? p : `${p.from || ""}_${p.to || ""}`;
        values[key] = await getRevenue(storeId, token, signal, p);
      }
      data = { comparison: values };
    }
    else if (intent === "revenue") data = await getRevenue(storeId, token, signal, period);
    else if (intent === "revenue_daily") data = await getDailyRevenue(storeId, token, signal, period);
    else if (intent === "trend") data = await getDailyRevenue(storeId, token, signal, period);
    else if (intent === "top_products") data = await getTopProducts(storeId, token, signal, 5, period);
    else if (intent === "orders") data = await getOrders(storeId, token, signal);
    else if (intent === "customers" && customerHistory) { const summary = await getSummary(storeId, token, signal, period); let top=[]; try { const payload=await getTopCustomers(storeId, token, signal, 5, period); top=payload?.top_customers || payload || []; } catch (_) { top=[]; } data = { ...summary, top_customers: Array.isArray(top) ? top : [] }; }
    else if (intent === "customers" && aggregation === "trend" && periods.length >= 2) { const values = {}; for (const p of periods) { const key = typeof p === "string" ? p : `${p.from || ""}_${p.to || ""}`; values[key] = await getSummary(storeId, token, signal, p); } data = { customer_comparison: values }; }
    else if (intent === "cause_analysis" || intent === "planning") { const [summary, daily, products] = await Promise.all([getSummary(storeId, token, signal, period), getDailyRevenue(storeId, token, signal, period), getTopProducts(storeId, token, signal, 5, period)]); data = { ...summary, daily_revenue: Array.isArray(daily) ? daily : (daily?.daily_revenue || []), top_products: products?.top_products || products || [] }; }
    else if (intent === "customers" && rankBy === "order_count") data = await getTopCustomers(storeId, token, signal, 5, period);
    else if (intent === "customers" && rankBy === "new_customer_count") data = await getNewCustomers(storeId, token, signal, period);
    else if (intent === "customers") data = await getCustomerTypeCounts(storeId, token, signal);
    else data = await getSummary(storeId, token, signal, period);
    const evidence = toEvidenceBundle(intent === "orders" || intent === "customers" ? intent : "analytics", periods.length >= 2 ? periods : (period || "current"), { store_id: storeId }, data);
    if (data?.comparison) {
      evidence.metrics.comparison = Object.fromEntries(Object.entries(data.comparison).map(([p, payload]) => [p, { total_revenue: Number(payload?.total_revenue ?? payload?.revenue ?? 0), total_orders: Number(payload?.total_orders ?? payload?.order_count ?? 0) }]));
      evidence.periods = periods;
      // The local adapter claim schema carries metric/value but strips extra
      // fields such as `period`, so encode each period in its evidence metric.
      addPeriodScopedClaimMetrics(evidence);
    }
    return { status: "ok", data, evidence, metadata: { source: evidence.source, period: evidence.period } };
  } catch (error) {
    return { status: "error", reason: "EVIDENCE_RETRIEVAL_ERROR", error, data: null, evidence: toEvidenceBundle(intent === "orders" || intent === "customers" ? intent : "analytics", "current", { store_id: storeId }, null) };
  }
}

function monthFromDate(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.slice(0, 7) : null; }
async function resolveDefaultPeriods(queryProfile = {}, storeId, token, signal) {
  if (Array.isArray(queryProfile.periods) && queryProfile.periods.length) return { period: queryProfile.periods.at(-1), periods: queryProfile.periods };
  const policy = queryProfile.timePolicy;
  if (policy === "EXPLICIT_DAY" && /^\d{4}-\d{2}-\d{2}$/.test(String(queryProfile.timeRange || ""))) {
    const date = queryProfile.timeRange;
    // Analytics/Order endpoints accept inclusive calendar-date bounds and
    // translate the upper date to the next-day exclusive SQL boundary.
    return { period: { from: date, to: date }, periods: [] };
  }
  if (!["LATEST_AVAILABLE", "LATEST_COMPLETE_PERIODS", "LATEST_COMPLETE_WEEKS", "LATEST_COMPLETE_DAYS", "LATEST_COMPLETE_WEEK", "EXPLICIT_DAY"].includes(policy)) return { period: queryProfile.timeRange || null, periods: [] };
  const summary = await getSummary(storeId, token, signal);
  const daily = Array.isArray(summary?.daily_revenue) ? summary.daily_revenue.map((row) => String(row.date).slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort() : [];
  const latestDate = summary?.latest_data_date || daily.at(-1) || null;
  if (!latestDate) return { period: null, periods: [] };
  if (policy === "EXPLICIT_DAY") return { period: { from: latestDate, to: latestDate }, periods: [] };
  if (policy === "LATEST_COMPLETE_WEEK" || policy === "LATEST_COMPLETE_WEEKS") {
    const counts = Object.fromEntries([...new Set(daily.map(monthFromDate).filter(Boolean))].map((m) => [m, daily.filter((d) => d.startsWith(m)).length]));
    const candidateMonth = Object.keys(counts).filter((m) => counts[m] >= 5 && counts[m] < 20).at(-1) || Object.keys(counts).filter((m) => counts[m] >= 20).at(-1);
    const usable = candidateMonth ? daily.filter((d) => d <= `${candidateMonth}-31`).slice(-10) : daily.slice(-14);
    const days = usable.slice(-7); const period = days.length > 1 ? { from: days[0], to: days.at(-1) } : { from: latestDate, to: latestDate };
    if (policy === "LATEST_COMPLETE_WEEKS") { const previous = usable.slice(-14, -7); return { period, periods: previous.length > 1 ? [{ from: previous[0], to: previous.at(-1) }, period] : [period] }; }
    return { period, periods: [] };
  }
  const months = [...new Set(daily.map(monthFromDate).filter(Boolean))];
  const completeMonths = months.filter((month) => daily.filter((date) => date.startsWith(month)).length >= 20);
  if (policy === "LATEST_COMPLETE_DAYS") { const dayMonth = months.filter((m) => daily.filter((d) => d.startsWith(m)).length >= 5).at(-1); const days = (dayMonth ? daily.filter((d) => d.startsWith(dayMonth)) : daily).slice(-2); return { period: days.at(-1) || latestDate, periods: days.map((d) => ({ from: d, to: d })) }; }
  if (policy === "LATEST_COMPLETE_PERIODS") { const usable = completeMonths.length >= 2 ? completeMonths : months; return { period: usable.at(-1) || monthFromDate(latestDate), periods: usable.slice(-2) }; }
  return { period: monthFromDate(latestDate), periods: [] };
}
async function collectEvidence({ queryProfile = {}, routePlan = {}, storeId, storeIds, token, evidenceInput, runtime = "production", signal }) {
  if (evidenceInput !== undefined && evidenceInput !== null) {
    return { status: "ok", data: evidenceInput, evidence: evidenceInput, metadata: { mode: "fixture" } };
  }
  if (queryProfile.unsupportedCapability === "ORDER_OLDEST_NOT_AVAILABLE") {
    return { status: "unsupported", reason: "ORDER_EXTREMA_API_UNAVAILABLE", data: null, evidence: null };
  }
  try {
    const resolved = await resolveDefaultPeriods(queryProfile, storeId, token, signal);
    let effectiveStoreIds = storeIds;
    if (queryProfile.perStoreComparison && queryProfile.access?.role === "admin") {
      const payload = await getStores(token, signal);
      const rows = Array.isArray(payload) ? payload : (payload?.stores || payload?.data || []);
      effectiveStoreIds = rows.map((row) => Number(row.id ?? row.store_id)).filter(Number.isInteger);
      if (effectiveStoreIds.length) return collect({ intent: "revenue", storeId: "all", storeIds: effectiveStoreIds, token, signal, period: resolved.period, periods: [], rankBy: queryProfile.ranking?.rankBy, aggregation: queryProfile.aggregation, route: routePlan.route, perStoreComparison: true, runtime });
    }
    return collect({ intent: queryProfile.intent, storeId, storeIds: effectiveStoreIds, token, signal, period: resolved.period, periods: resolved.periods, rankBy: queryProfile.ranking?.rankBy, aggregation: queryProfile.aggregation, customerType: queryProfile.filters?.customer_type, customerHistory: queryProfile.customerHistory, route: routePlan.route, runtime });
  } catch (error) {
    return { status: "error", reason: "EVIDENCE_RETRIEVAL_ERROR", error, data: null, evidence: toEvidenceBundle("analytics", "current", { store_id: storeId }, null) };
  }
}

function answer(intent, data, profile = {}) {
  if (!data) return "Hiện tại không thể lấy dữ liệu từ hệ thống. Vui lòng thử lại sau.";
  if (intent === "comparison" && data.comparison) { const entries=Object.entries(data.comparison); if(entries.length<2)return "Chưa đủ dữ liệu để so sánh hai kỳ đã chọn."; const vals=entries.map(([p,v])=>[p,Number(v.total_revenue||0),Number(v.total_orders||0)]); const metric=profile.metrics?.includes("order_count")?"orders":"revenue"; const first=metric==="orders"?vals[0][2]:vals[0][1]; const second=metric==="orders"?vals[1][2]:vals[1][1]; const diff=second-first; const pct=first ? Math.abs(diff)/first*100 : null; const label=metric==="orders"?"Số đơn hàng":"Doanh thu"; const renderPeriod=(p)=>typeof p==="string"?p:String(p).replace(/_/g," đến "); return `${label} kỳ ${renderPeriod(vals[0][0])} là ${first.toLocaleString("vi-VN")} và kỳ ${renderPeriod(vals[1][0])} là ${second.toLocaleString("vi-VN")}. Chênh lệch ${Math.abs(diff).toLocaleString("vi-VN")}, ${diff>=0?"tăng":"giảm"}${pct===null?"":" " + pct.toLocaleString("vi-VN") + "%"}.`; }
  if (intent === "orders" && data && !Array.isArray(data)) { const counts=data.status_counts||{}; const total=Number(data.total_orders||0); const q=String(profile.question||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase(); if(/hoan tat|completed/.test(q)&&/huy|cancel/.test(q)) return `Đã hoàn tất ${counts.completed||0} đơn hàng và hủy ${counts.cancelled||counts.canceled||0} đơn hàng.`; if(/tinh trang|status|phan bo/.test(q)) return `Phân bố trạng thái đơn hàng: ${Object.entries(counts).map(([k,v])=>`${k}: ${v}`).join(", ")}. Tổng cộng ${total} đơn hàng.`; if(/pending|cho xu ly/.test(q)) return `Có ${counts.pending||0} đơn hàng đang chờ xử lý.`; return `Tổng số đơn hàng là ${total}.`; }
  if (intent === "revenue") return `Tổng doanh thu cửa hàng đạt ${Number(data.total_revenue || 0).toLocaleString("vi-VN")} VNĐ với ${data.total_orders || 0} đơn hàng.`;
  if (intent === "revenue_daily") {
    const latest = Array.isArray(data) ? data[0] : null;
    return latest ? `Ngày ${latest.date}: doanh thu đạt ${Number(latest.total_revenue || 0).toLocaleString("vi-VN")} VNĐ với ${latest.total_orders || 0} đơn hàng.` : "Chưa có dữ liệu doanh thu theo ngày.";
  }
  if (intent === "trend") { const rows=Array.isArray(data)?data.slice().sort((a,b)=>String(a.date).localeCompare(String(b.date))):[]; if(rows.length<2)return "Chưa có đủ dữ liệu theo ngày để xác định xu hướng."; const first=Number(rows[0].total_revenue??rows[0].revenue??0),last=Number(rows.at(-1).total_revenue??rows.at(-1).revenue??0),delta=last-first; return `Doanh thu theo ngày từ ${rows[0].date} đến ${rows.at(-1).date}: ${first.toLocaleString("vi-VN")} đến ${last.toLocaleString("vi-VN")}; xu hướng ${delta>=0?"tăng":"giảm"} ${Math.abs(delta).toLocaleString("vi-VN")}.`; }
  if (intent === "top_products") {
    const limit = Number(profile?.ranking?.limit || 5);
    const products = (data.top_products || []).slice(0, Number.isFinite(limit) ? Math.max(1, Math.min(100, limit)) : 5);
    if (!products.length) return "Chưa có dữ liệu sản phẩm bán chạy.";
    const rankBy = profile?.ranking?.rankBy || "quantity";
    const label = rankBy === "revenue" ? "đạt" : "(";
    const rendered = products.map((p, i) => rankBy === "revenue" ? `${i + 1}. ${p.name || p.product} đạt ${Number(p.total_revenue ?? p.revenue ?? 0).toLocaleString("vi-VN")}đ` : `${i + 1}. ${p.name || p.product} (${p.total_quantity ?? p.quantity ?? 0} cái)`).join(", ");
    return rankBy === "revenue" ? `Top ${products.length} sản phẩm theo doanh thu${profile?.timeRange === "this_month" ? " tháng này" : ""} là: ${rendered}.` : `Sản phẩm bán chạy: ${rendered}.`;
  }
  if (intent === "orders") { const counts=data?.status_counts || {}; const total=Number(data?.total_orders || 0); const q=String(profile.question||"").toLowerCase(); if(/hoàn tất|completed/.test(q)&&/hủy|cancel/.test(q)) return `Đã hoàn tất ${counts.completed||0} đơn hàng và hủy ${counts.cancelled||counts.canceled||0} đơn hàng.`; if(/tình trạng|status|phân bố/.test(q)) return `Phân bố trạng thái đơn hàng: ${Object.entries(counts).map(([k,v])=>`${k}: ${v}`).join(", ")}. Tổng cộng ${total} đơn hàng.`; if(/pending|chờ xử lý/.test(q)) return `Có ${counts.pending||0} đơn hàng đang chờ xử lý.`; return `Tổng số đơn hàng là ${total}.`; }
  if (intent === "orders" && data && !Array.isArray(data)) { const counts=data.status_counts||{}; const total=Number(data.total_orders||0); const q=String(profile.question||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase(); if(/hoan tat|completed/.test(q)&&/huy|cancel/.test(q)) return `Đã hoàn tất ${counts.completed||0} đơn hàng và hủy ${counts.cancelled||counts.canceled||0} đơn hàng.`; if(/tinh trang|status|phan bo/.test(q)) return `Phân bố trạng thái đơn hàng: ${Object.entries(counts).map(([k,v])=>`${k}: ${v}`).join(", ")}. Tổng cộng ${total} đơn hàng.`; if(/pending|cho xu ly/.test(q)) return `Có ${counts.pending||0} đơn hàng đang chờ xử lý.`; return `Tổng số đơn hàng là ${total}.`; }
  if (intent === "customers") return `Cửa hàng hiện có ${(Array.isArray(data) ? data : []).length} khách hàng.`;
  return `Tổng quan: ${data.total_orders || 0} đơn hàng, doanh thu ${Number(data.total_revenue || 0).toLocaleString("vi-VN")} VNĐ. Hôm nay ${data.today_orders || 0} đơn, doanh thu ${Number(data.today_revenue || 0).toLocaleString("vi-VN")} VNĐ. Tổng ${data.total_products || 0} sản phẩm.`;
}

const baseAnswer = answer;
function answerWithPrivacy(intent, data, profile = {}) {
  const metricData = data?.metrics && typeof data.metrics === "object" ? { ...data, ...data.metrics } : (data || {});
  if (intent === "orders" && profile.operation === "extrema") {
    return "Hiện API chỉ cung cấp aggregate đơn hàng, chưa có truy vấn an toàn để xác định đơn mới nhất/cũ nhất; không thể suy ra từ tổng số đơn.";
  }
  if (intent === "orders" && ["latest", "oldest"].includes(profile.operation)) {
    return "Hiện API chỉ cung cấp aggregate đơn hàng, chưa có truy vấn an toàn cho mốc mới nhất/cũ nhất; không thể suy ra từ tổng số đơn.";
  }
  if (intent === "orders" && Array.isArray(profile.filters?.statuses) && profile.filters.statuses.length > 1) {
    const counts = metricData.status_counts;
    if (!counts || typeof counts !== "object") return "Evidence hiện không có phân bố trạng thái đơn hàng nên chưa thể trả số lượng theo trạng thái.";
    const labels = { pending: "đang chờ xử lý", completed: "đã hoàn tất", cancelled: "đã bị hủy" };
    const parts = profile.filters.statuses.map((status) => (Number(counts[status] ?? 0)).toLocaleString("vi-VN") + " đơn " + (labels[status] || status));
    return "Theo phân bố trạng thái, " + parts.join(" và ") + ".";
  }
  if (intent === "orders" && profile.filters?.status) {
    const status = profile.filters.status;
    if (status === "approval_wait") return "Hệ thống chưa xác định được trạng thái “chờ duyệt”; không thể đồng nhất với “chờ xử lý”.";
    const counts = metricData.status_counts;
    if (!counts || typeof counts !== "object") return "Evidence hiện không có phân bố trạng thái đơn hàng nên chưa thể trả số lượng theo trạng thái.";
    const labels = { pending: "đang chờ xử lý", completed: "đã hoàn tất", cancelled: "đã bị hủy" };
    const count = Number(counts[status] ?? 0);
    return Number.isFinite(count) ? "Có " + count.toLocaleString("vi-VN") + " đơn hàng " + (labels[status] || status) + "." : "Evidence trạng thái không hợp lệ; chưa thể trả số lượng.";
  }
  if (intent === "customers" && profile.filters?.customer_type) {
    const type = profile.filters.customer_type;
    const counts = metricData.customer_type_counts;
    const scalar = metricData[type + "_customer_count"];
    if (scalar === undefined && (!counts || counts[type] === undefined)) return "Evidence chưa có aggregate loại khách hàng trong Store được chọn.";
    const count = Number(scalar ?? counts[type]);
    const label = type === "vip" ? "VIP" : type === "regular" ? "thường" : type;
    return "Cửa hàng hiện có " + count.toLocaleString("vi-VN") + " khách hàng " + label + ".";
  }
  if (intent === "customers" && profile.metrics?.includes("customer_count")) {
    const count = metricData.customer_count;
    if (count === undefined || count === null || !Number.isFinite(Number(count))) return "Evidence ch\u01b0a c\u00f3 aggregate t\u1ed5ng s\u1ed1 kh\u00e1ch h\u00e0ng trong Store \u0111\u01b0\u1ee3c ch\u1ecdn.";
    return `C\u1eeda h\u00e0ng hi\u1ec7n c\u00f3 ${Number(count).toLocaleString("vi-VN")} kh\u00e1ch h\u00e0ng.`;
  }
  if (intent === "revenue_daily" && profile.explicitDate) {
    const rows = Array.isArray(data) ? data : (Array.isArray(metricData.daily_revenue) ? metricData.daily_revenue : []);
    const row = rows.find((item) => String(item.date).slice(0, 10) === profile.explicitDate);
    const d = profile.explicitDate.split("-").reverse().join("/");
    if (!row) return "Không có evidence doanh thu cho ngày " + d + "; hệ thống không thay bằng ngày khác.";
    const value = Number(row.total_revenue ?? row.revenue);
    if (!Number.isFinite(value)) return "Evidence ngày " + d + " không có metric doanh thu hợp lệ.";
    return "Doanh thu ngày " + d + " là " + value.toLocaleString("vi-VN") + ".";
  }
  if (intent === "customers" && profile.metrics?.includes("new_customer_count")) return `Trong kỳ dữ liệu đã chọn có ${Number(data?.new_customer_count || 0).toLocaleString("vi-VN")} khách hàng mới (xác định theo đơn hàng đầu tiên).`;
  if (intent === "customers" && profile.privacyMode === "REDACTED_SUMMARY") { const top = Array.isArray(data?.top_customers) ? data.top_customers : []; if (profile.customerHistory) return `Lịch sử mua hàng được cung cấp ở dạng tổng hợp: ${Number(data?.customer_count || data?.total_customers || 0).toLocaleString("vi-VN")} khách hàng, ${Number(data?.total_orders || 0).toLocaleString("vi-VN")} đơn hàng, doanh thu ${Number(data?.total_revenue || 0).toLocaleString("vi-VN")} VNĐ. Không hiển thị bản ghi định danh.`; return `Phân khúc khách hàng giá trị cao được xác định theo tổng chi tiêu và số đơn hoàn tất; số khách hàng trong aggregate: ${top.length}. ${top.length ? "Tỷ trọng được giới hạn ở nhóm dẫn đầu và không gắn định danh." : "Evidence top-customers hiện không có bản ghi phù hợp."}`; }
  if (intent === "customers" && profile.ranking?.rankBy === "order_count") {
    const top = Array.isArray(data?.top_customers) ? data.top_customers : [];
    return top.length ? `Nhóm khách hàng có số đơn cao nhất đã được tổng hợp từ ${top.length} khách hàng (định danh đã ẩn).` : "Chưa có dữ liệu xếp hạng khách hàng.";
  }
  if (intent === "customers" && data?.customer_comparison) {
    const entries = Object.entries(data.customer_comparison);
    if (entries.length >= 2) { const values = entries.map(([p,v]) => [p, Number(v.customer_count || v.total_customers || v.total_orders || 0)]); const delta = values[1][1] - values[0][1]; return `Số khách hàng kỳ ${values[0][0]} là ${values[0][1].toLocaleString("vi-VN")}, kỳ ${values[1][0]} là ${values[1][1].toLocaleString("vi-VN")}; thay đổi ${Math.abs(delta).toLocaleString("vi-VN")} (${delta >= 0 ? "tăng" : "giảm"}).`; }
  }
  if (intent === "cause_analysis") {
    const status = data?.cause_analysis_evidence?.status_counts || data?.status_counts || {};
    const daily = Array.isArray(data?.daily_revenue) ? data.daily_revenue : [];
    const parts = [];
    if (Object.keys(status).length) parts.push(`trạng thái đơn hàng quan sát được: ${Object.entries(status).map(([k,v]) => `${k} ${v}`).join(", ")}`);
    if (daily.length >= 2) parts.push(`doanh thu theo ngày biến động từ ${Number(daily.at(-1)?.total_revenue || 0).toLocaleString("vi-VN")} đến ${Number(daily[0]?.total_revenue || 0).toLocaleString("vi-VN")}`);
    return parts.length ? `Dựa trên dữ liệu quan sát được, ${parts.join("; ")}. Đây là mô tả dữ liệu, không khẳng định quan hệ nhân quả.` : "Chưa có đủ evidence trạng thái hoặc theo ngày để phân tích nguyên nhân.";
  }
  if (intent === "planning") return "Dựa trên dữ liệu quan sát được, có thể ưu tiên theo dõi doanh thu theo ngày, trạng thái đơn hàng và nhóm sản phẩm bán chạy trước khi lập kế hoạch tăng trưởng.";
  if (intent === "comparison" && data?.per_store) return `Doanh thu theo cửa hàng: ${data.per_store.map((s,i)=>`hạng ${i+1} Store ${s.store_id} ${Number(s.total_revenue||0).toLocaleString("vi-VN")} VNĐ`).join("; ")}.`;
  return baseAnswer(intent, data, profile);
}
module.exports = { collect, collectEvidence, resolveDefaultPeriods, getChainData, combineStoreData, mergeTopProducts, toEvidenceBundle, addPeriodScopedClaimMetrics, getEvidence, getSummary, getRevenue, getDailyRevenue, getTopProducts, getOrders, getCustomers, getCustomerTypeCounts, getTopCustomers, getNewCustomers, getStores, getProducts, answer: answerWithPrivacy, buildRuleAnswer: answerWithPrivacy, load: loadMall, getMallEvidence, getEvidenceMall: getMallEvidence, answerFor: mallAnswerFor };
