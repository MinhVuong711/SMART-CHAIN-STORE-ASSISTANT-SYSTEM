const axios = require("axios");
const fs = require("fs");
const path = require("path");
const { normalize } = require("./sisd.service");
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
function dailyRevenueSeries(data) {
  if (!Array.isArray(data)) return [];
  return data.map((row) => ({ date: String(row?.date || "").slice(0, 10), revenue: Number(row?.total_revenue ?? row?.revenue) }))
    .filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.date) && Number.isFinite(row.revenue))
    .sort((a, b) => a.date.localeCompare(b.date));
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
async function getStore(id, token, signal) { return readJson(`${STORE_SERVICE_URL}/stores/${Number(id)}`, token, signal); }
async function getStores(token, signal) { return (await axios.get(`${STORE_SERVICE_URL}/stores?limit=100`, { headers: { Authorization: `Bearer ${token}` }, timeout: 5000, signal })).data; }
async function getProducts(store_id, token, signal) { return (await axios.get(`${PRODUCT_SERVICE_URL}/${store_id}/products`, { headers: token ? { Authorization: `Bearer ${token}` } : undefined, timeout: 5000, signal })).data; }
const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || "http://127.0.0.1:3001";
async function readJson(url, token, signal) { return (await axios.get(url, { headers: { Authorization: `Bearer ${token}` }, timeout: 15000, signal })).data; }
async function getProductSales(store_id, token, signal, period) { const params = addPeriodParams(new URLSearchParams({ store_id: String(store_id) }), period); return (await readJson(`${ORDER_SERVICE_URL}/orders/aggregate/product-sales?${params}`, token, signal))?.product_sales || []; }
async function getRecentOrders(store_id, token, signal, limit = 1) { return readJson(`${ORDER_SERVICE_URL}/orders/recent?store_id=${store_id}&limit=${limit}`, token, signal); }
async function getCategories(token, signal) { return readJson(`${PRODUCT_SERVICE_URL}/categories`, token, signal); }
async function getStaffCounts(token, signal) { return readJson(`${AUTH_SERVICE_URL}/auth/staff-counts`, token, signal); }
async function getEmployeePerformance(store_id, token, signal, period) { const params = addPeriodParams(new URLSearchParams({ store_id: String(store_id) }), period); return readJson(`${ANALYTICS_SERVICE_URL}/analytics/employee-performance?${params}`, token, signal); }
async function getEmployeeCompletions(store_id, token, signal, period) { const params = addPeriodParams(new URLSearchParams({ store_id: String(store_id) }), period); return readJson(`${ORDER_SERVICE_URL}/orders/aggregate/employee-completions?${params}`, token, signal); }
function aggregateEmployeeCompletionCount(payload) {
  const completions = Array.isArray(payload) ? payload : payload?.completions;
  if (!Array.isArray(completions)) throw new Error("EMPLOYEE_COMPLETIONS_SCHEMA_INVALID");
  let total = 0;
  for (const row of completions) {
    const count = Number(row?.completed_orders);
    if (!Number.isSafeInteger(count) || count < 0) throw new Error("EMPLOYEE_COMPLETIONS_COUNT_INVALID");
    total += count;
    if (!Number.isSafeInteger(total)) throw new Error("EMPLOYEE_COMPLETIONS_COUNT_INVALID");
  }
  return total;
}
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

function sumCounts(list) { const total = {}; for (const counts of list) for (const [key, count] of Object.entries(counts || {})) total[key] = (total[key] || 0) + (Number(count) || 0); return total; }

function combineStoreData(intent, storeIds, branchData, includePerStore = false) {
  if (intent === "revenue") { const combined = { total_orders: branchData.reduce((s, d) => s + Number(d.total_orders || 0), 0), total_revenue: branchData.reduce((s, d) => s + Number(d.total_revenue || 0), 0) }; if (includePerStore) combined.per_store = branchData.map((d, i) => ({ store_id: storeIds[i], total_orders: Number(d.total_orders || 0), total_revenue: Number(d.total_revenue || 0) })).sort((a, b) => b.total_revenue - a.total_revenue); return combined; }
  if (intent === "revenue_daily" || intent === "trend") {
    const daily = new Map();
    branchData.flat().forEach((row) => { const current = daily.get(row.date) || { date: row.date, total_revenue: 0, total_orders: 0 }; current.total_revenue += Number(row.total_revenue ?? row.revenue) || 0; current.total_orders += Number(row.total_orders ?? row.order_count ?? row.orders) || 0; daily.set(row.date, current); });
    return [...daily.values()].sort((a, b) => b.date.localeCompare(a.date));
  }
  if (intent === "top_products") return { top_products: mergeTopProducts(branchData, 5) };
  if (intent === "orders" && branchData.every(Array.isArray)) return branchData.flat();
  if (intent === "customers" && !branchData.every(Array.isArray)) return { customer_count: branchData.reduce((s, d) => s + Number(d.customer_count || 0), 0), customer_type_counts: sumCounts(branchData.map((d) => d.customer_type_counts)) };
  if (intent === "orders") return { total_orders: branchData.reduce((s, d) => s + Number(d.total_orders || 0), 0), total_revenue: branchData.reduce((s, d) => s + Number(d.total_revenue || 0), 0), status_counts: sumCounts(branchData.map((d) => d.status_counts)) };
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
    : intent === "revenue_daily" || intent === "trend" ? (id) => getDailyRevenue(id, token, signal)
      : intent === "top_products" ? (id) => getTopProducts(id, token, signal, 50)
        : intent === "orders" ? (id) => getOrders(id, token, signal)
          : intent === "customers" ? (id) => getCustomers(id, token, signal)
            : (id) => getSummary(id, token, signal);
  return combineStoreData(intent, storeIds, await Promise.all(storeIds.map((storeId) => getter(storeId))), includePerStore);
}

async function collect({ intent, storeId, storeIds, token, signal, period, periods = [], rankBy, aggregation, customerType, perStoreComparison = false, customerHistory = false, withCustomerCount = false }) {
  try {
    if (["customer_statistics", "customer_segmentation", "customer_ranking", "customer_comparison", "customer_behavior", "customer_validation"].includes(intent)) { const evidence = getMallEvidence(intent); return { status: "ok", data: evidence, evidence, metadata: { mode: "mall", source: evidence.source } }; }
    let data;
    if (storeId === "all" && intent === "comparison" && periods.length >= 2) {
      if (!Array.isArray(storeIds) || !storeIds.length) throw new Error("At least one store is required for chain-wide questions");
      const values = {};
      for (const p of periods) {
        const key = typeof p === "string" ? p : `${p.from || ""}_${p.to || ""}`;
        values[key] = combineStoreData("revenue", storeIds, await Promise.all(storeIds.map((id) => getRevenue(id, token, signal, p))));
      }
      data = { comparison: values };
    }
    else if (storeId === "all") data = await getChainData(intent, storeIds, token, signal, perStoreComparison);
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
    if (withCustomerCount) { const counts = await Promise.all((storeId === "all" ? storeIds : [storeId]).map((id) => getCustomerTypeCounts(id, token, signal))); data = { ...data, customer_count: counts.reduce((sum, item) => sum + Number(item?.customer_count || 0), 0) }; }
    if (intent === "summary") data = { ...data, report_period: period || "current" };
    const evidence = toEvidenceBundle(intent === "orders" || intent === "customers" ? intent : "analytics", periods.length >= 2 ? periods : (period || "current"), { store_id: storeId }, data);
    if (intent === "trend" && Array.isArray(data)) {
      // Keep the full daily series as the only trainable trend metric. Scalar
      // totals remain available to deterministic answers, but are not a trend.
      const series = dailyRevenueSeries(data);
      if (series.length >= 2) evidence.metrics.revenue = series;
      else delete evidence.metrics.revenue;
    }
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
async function resolveDefaultPeriods(queryProfile = {}, storeId, token, signal, storeIds) {
  if (Array.isArray(queryProfile.periods) && queryProfile.periods.length) return { period: queryProfile.periods.at(-1), periods: queryProfile.periods };
  const policy = queryProfile.timePolicy;
  if (policy === "EXPLICIT_DAY" && /^\d{4}-\d{2}-\d{2}$/.test(String(queryProfile.timeRange || ""))) {
    const date = queryProfile.timeRange;
    // Analytics/Order endpoints accept inclusive calendar-date bounds and
    // translate the upper date to the next-day exclusive SQL boundary.
    return { period: { from: date, to: date }, periods: [] };
  }
  // Ưu tiên kỳ lịch mà người dùng nêu rõ trước kỳ có dữ liệu gần nhất.
  // Giữ múi giờ báo cáo mà localToday() sử dụng.
  const explicitRelative = new Set(["today", "yesterday", "this_week", "last_week", "this_month", "last_month", "this_year", "this_quarter", "last_quarter"]);
  if (explicitRelative.has(queryProfile.timeRange)) {
    const range = relativeRange({ relative: queryProfile.timeRange }, localToday());
    return { period: range, periods: [] };
  }
  if (!["LATEST_AVAILABLE", "LATEST_COMPLETE_PERIODS", "LATEST_COMPLETE_WEEKS", "LATEST_COMPLETE_DAYS", "LATEST_COMPLETE_WEEK", "EXPLICIT_DAY"].includes(policy)) return { period: queryProfile.timeRange || null, periods: [] };
  const referenceStore = storeId === "all" ? storeIds?.[0] : storeId;
  const summary = await getSummary(referenceStore, token, signal);
  const daily = Array.isArray(summary?.daily_revenue) ? summary.daily_revenue.map((row) => String(row.date).slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort() : [];
  const latestDate = summary?.latest_data_date || daily.at(-1) || null;
  if (!latestDate) return { period: null, periods: [] };
  if (policy === "EXPLICIT_DAY") return { period: { from: latestDate, to: latestDate }, periods: [] };
  const anchor = anchorDate(latestDate);
  if (anchor !== latestDate) {
    const pick = (relative) => { const { from, to } = relativeRange({ relative }, anchor); return { from, to }; };
    const pair = { LATEST_COMPLETE_WEEKS: ["last_week", "this_week"], LATEST_COMPLETE_DAYS: ["yesterday", "today"], LATEST_COMPLETE_PERIODS: ["last_month", "this_month"] }[policy];
    if (pair) return { period: pick(pair[1]), periods: pair.map(pick) };
    if (policy === "LATEST_COMPLETE_WEEK") return { period: pick("this_week"), periods: [] };
  }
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

// ---- Coverage capabilities: deterministic lookups over the business APIs ----
const DAY = 86400000;
const num = (value) => Number(value || 0).toLocaleString("vi-VN");
const pad = (value) => String(value).padStart(2, "0");
const iso = (time) => new Date(time).toISOString().slice(0, 10);
const utc = (date) => Date.parse(`${date}T00:00:00Z`);
const vn = (date) => date.split("-").reverse().join("/");
const monthEnd = (year, month) => iso(Date.UTC(year, month, 0));
const monthRange = (year, month) => ({ from: `${year}-${pad(month)}-01`, to: monthEnd(year, month) });

const RECENT_DAYS = 31;
const localToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: process.env.REPORT_TIME_ZONE || "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
function anchorDate(latest) {
  const today = localToday();
  return utc(today) - utc(latest) <= RECENT_DAYS * DAY ? today : latest;
}

function relativeRange({ relative, days, count, counts, weekday, week, day, month: asked, from_day, to_day }, latest) {
  const time = utc(latest);
  const date = new Date(time);
  const year = date.getUTCFullYear(), month = date.getUTCMonth() + 1;
  const monday = time - ((date.getUTCDay() + 6) % 7) * DAY;
  const span = (from, to, label) => ({ from, to, label: `${label} (${from === to ? vn(from) : `${vn(from)} – ${vn(to)}`})` });
  const calendar = latest === localToday();
  if (relative === "today") return span(latest, latest, calendar ? "hôm nay" : "ngày dữ liệu mới nhất");
  if (relative === "yesterday") return span(iso(time - DAY), iso(time - DAY), calendar ? "hôm qua" : "ngày trước ngày dữ liệu mới nhất");
  if (relative === "last_days") return span(iso(time - (days - 1) * DAY), latest, `${days} ngày gần nhất`);
  if (relative === "this_week") return span(iso(monday), latest, "tuần này");
  if (relative === "last_week") return span(iso(monday - 7 * DAY), iso(monday - DAY), "tuần trước");
  if (relative === "this_month") return span(`${year}-${pad(month)}-01`, latest, "tháng này");
  if (relative === "last_month") {
    const previous = month === 1 ? monthRange(year - 1, 12) : monthRange(year, month - 1);
    return span(previous.from, previous.to, "tháng trước");
  }
  if (relative === "this_year") return span(`${year}-01-01`, latest, "năm nay");
  if (relative === "several") return span(iso(time - counts.at(-1) * DAY), iso(time - counts[0] * DAY), "khoảng ngày bạn hỏi");
  if (relative === "weekday_span") {
    const start = monday - (week === "last" ? 7 * DAY : 0);
    return span(iso(start + from_day * DAY), iso(start + to_day * DAY), week === "last" ? "các ngày đã chọn của tuần trước" : "các ngày đã chọn của tuần này");
  }
  if (relative === "month_of_year") { const found = monthRange(year - count, asked); return span(found.from, found.to, `tháng ${pad(asked)}/${year - count}`); }
  const onDay = (at, label) => span(iso(at), iso(at), label);
  if (relative === "days_ago") return onDay(time - count * DAY, calendar ? `${count} ngày trước` : `${count} ngày trước ngày dữ liệu mới nhất`);
  if (relative === "weeks_ago") return span(iso(monday - 7 * count * DAY), iso(monday - (7 * count - 6) * DAY), `${count} tuần trước`);
  const monthBack = (back) => { const at = new Date(Date.UTC(year, month - 1 - back, 1)); return monthRange(at.getUTCFullYear(), at.getUTCMonth() + 1); };
  if (relative === "months_ago") { const past = monthBack(count); return span(past.from, past.to, `${count} tháng trước`); }
  if (relative === "years_ago") return span(`${year - count}-01-01`, `${year - count}-12-31`, `${count} năm trước`);
  if (relative === "day_of_month") {
    const [y, m] = monthBack(count).from.split("-").map(Number);
    return onDay(Date.UTC(y, m - 1, Math.min(day, new Date(Date.UTC(y, m, 0)).getUTCDate())), `ngày ${day} ${count ? "tháng trước" : "tháng này"}`);
  }
  if (relative === "weekday") {
    let at = monday + weekday * DAY - (week === "last" ? 7 * DAY : 0);
    if (week === "latest" && at >= time) at -= 7 * DAY;
    return onDay(at, weekday === 6 ? "chủ nhật" : `thứ ${weekday + 2}`);
  }
  if (relative === "this_quarter" || relative === "last_quarter") {
    const quarter = Math.floor((month - 1) / 3) - (relative === "last_quarter" ? 1 : 0);
    const first = new Date(Date.UTC(year, quarter * 3, 1)), end = new Date(Date.UTC(year, quarter * 3 + 3, 0));
    return relative === "this_quarter" ? span(iso(first.getTime()), latest, "quý này") : span(iso(first.getTime()), iso(end.getTime()), "quý trước");
  }
  return span(`${year - 1}-01-01`, `${year - 1}-12-31`, "năm ngoái");
}

const storesOf = ({ storeId, storeIds }) => (storeId === "all" ? storeIds || [] : [storeId]);
const scopeName = (context) => (context.storeId === "all" ? `Toàn chuỗi (${storesOf(context).length} cửa hàng)` : "Cửa hàng");
const perStore = (context, fetch) => Promise.all(storesOf(context).map(async (id) => ({ storeId: id, data: await fetch(id) })));
const periodText = (range) => (range ? range.label : "toàn bộ dữ liệu");

async function latestDataDate(context) {
  const results = await perStore(context, (id) => getSummary(id, context.token, context.signal));
  return results.map(({ data }) => data.latest_data_date || [...(data.daily_revenue || [])].map((row) => String(row.date).slice(0, 10)).sort().at(-1)).filter(Boolean).sort().at(-1) || null;
}

async function resolveRange(range, context) {
  if (!range || range.from) return range || null;
  const latest = await latestDataDate(context);
  return latest ? relativeRange(range, anchorDate(latest)) : null;
}

async function totals(context, range) {
  const results = await perStore(context, (id) => getSummary(id, context.token, context.signal, range ? { from: range.from, to: range.to } : undefined));
  const total = { revenue: 0, orders: 0, status: {} };
  for (const { data } of results) {
    total.revenue += Number(data.total_revenue || 0);
    total.orders += Number(data.total_orders || 0);
    for (const [key, count] of Object.entries(data.status_counts || {})) {
      const status = key.toLowerCase() === "canceled" ? "cancelled" : key.toLowerCase();
      total.status[status] = (total.status[status] || 0) + Number(count || 0);
    }
  }
  return total;
}

// Distinct customers on orders created in the range. The purchase aggregate keys
// on completed_at, which imported orders do not have.
async function buyers(context, range) {
  const results = await perStore(context, async (id) => {
    const params = addPeriodParams(new URLSearchParams({ store_id: String(id) }), { from: range.from, to: range.to });
    const rows = await readJson(`${ORDER_SERVICE_URL}/orders?${params}`, context.token, context.signal);
    return Array.isArray(rows) ? rows : [];
  });
  return new Set(results.flatMap(({ data }) => data.filter((order) => order.customer_id != null).map((order) => order.customer_id))).size;
}

const percent = (part, whole) => (whole ? `${num(Math.round((part / whole) * 10000) / 100)}%` : "0%");
const dayOf = (value) => vn(new Intl.DateTimeFormat("en-CA", { timeZone: process.env.REPORT_TIME_ZONE || "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value)));
const VIP_SAMPLE = 50;
// Completed spending of each VIP customer. Only ids leave this function.
async function vipSpending(context) {
  const results = await perStore(context, async (id) => {
    const customers = await getCustomers(id, context.token, context.signal);
    const vips = (Array.isArray(customers) ? customers : []).filter((customer) => customer.customer_type === "vip").slice(0, VIP_SAMPLE);
    return Promise.all(vips.map(async (customer) => {
      const payload = await readJson(`${ORDER_SERVICE_URL}/orders/customers/${customer.id}/history?store_id=${id}`, context.token, context.signal);
      const done = (payload?.history || []).filter((order) => order.status === "completed");
      return { key: `${id}:${customer.id}`, orders: done.length, spent: done.reduce((s, order) => s + Number(order.total_price || 0), 0) };
    }));
  });
  return results.flatMap(({ data }) => data);
}
async function customerCounts(context) {
  const results = await perStore(context, (id) => getCustomerTypeCounts(id, context.token, context.signal));
  const sum = (pick) => results.reduce((s, { data }) => s + Number(pick(data) || 0), 0);
  return { all: sum((d) => d.customer_count), vip: sum((d) => d.customer_type_counts?.vip), regular: sum((d) => d.customer_type_counts?.regular) };
}

const FORECAST_WINDOW = 28;
async function dailyRows(context, range) {
  const results = await perStore(context, (id) => getSummary(id, context.token, context.signal, range ? { from: range.from, to: range.to } : undefined));
  const days = new Map();
  for (const { data } of results) for (const row of data.daily_revenue || []) {
    const date = String(row.date).slice(0, 10);
    const day = days.get(date) || { date, revenue: 0, orders: 0 };
    day.revenue += Number(row.revenue ?? row.total_revenue ?? 0);
    day.orders += Number(row.order_count ?? row.total_orders ?? 0);
    days.set(date, day);
  }
  return [...days.values()];
}
// A category named in the question narrows the answer to it.
const namedCategory = (categories, question = "") => categories.filter((c) => question.includes(normalize(c.name))).sort((a, b) => b.name.length - a.name.length)[0];
const uncategorised = (products, categories) => products.filter((p) => !categories.some((c) => String(c.id) === String(p.category_id))).length;

const CANCELLED_SAMPLE = 200;
// There is no per-product cancellation aggregate, so read the newest cancelled orders one by one.
async function cancelledTally(context, orders, products) {
  const checked = [...orders].sort((a, b) => Number(b.id) - Number(a.id)).slice(0, CANCELLED_SAMPLE);
  const names = new Map(products.map((product) => [`${product.storeId}:${product.id}`, product.name]));
  const tally = new Map();
  for (let start = 0; start < checked.length; start += 10) {
    const batch = checked.slice(start, start + 10);
    const details = await Promise.all(batch.map((order) => getOrderDetails(order.id, context.token, context.signal)));
    details.forEach((detail, index) => {
      const seen = new Set();
      for (const item of detail?.items || []) {
        const name = names.get(`${batch[index].store_id}:${item.product_id}`) || `Sản phẩm #${item.product_id}`;
        const row = tally.get(name) || { orders: 0, quantity: 0 };
        row.quantity += Number(item.quantity || 0);
        if (!seen.has(name)) row.orders += 1;
        seen.add(name);
        tally.set(name, row);
      }
    });
  }
  return { checked, ranked: [...tally.entries()].sort((a, b) => b[1].orders - a[1].orders || b[1].quantity - a[1].quantity) };
}
async function getCancelledOrders(storeId, token, signal, range) {
  const params = addPeriodParams(new URLSearchParams({ store_id: String(storeId), status: "cancelled" }), range ? { from: range.from, to: range.to } : undefined);
  const rows = await readJson(`${ORDER_SERVICE_URL}/orders?${params}`, token, signal);
  return Array.isArray(rows) ? rows : [];
}
const getOrderDetails = (orderId, token, signal) => readJson(`${ORDER_SERVICE_URL}/orders/${orderId}/details`, token, signal);

const STATUS_LABEL = { pending: "đang chờ xử lý", completed: "đã hoàn tất", cancelled: "đã bị hủy", pending_approval: "chờ duyệt" };

async function catalogue(context) {
  const results = await perStore(context, (id) => getProducts(id, context.token, context.signal));
  return results.flatMap(({ storeId, data }) => (Array.isArray(data) ? data : data?.products || []).map((product) => ({ ...product, storeId })));
}

const productName = (context, product) => (context.storeId === "all" ? `${product.name} (cửa hàng ${product.storeId})` : product.name);
const isActive = (product) => product.is_active == null || Number(product.is_active) !== 0;
const stockOf = (product) => (product.stock_quantity === null || product.stock_quantity === undefined ? null : Number(product.stock_quantity));
const listing = (items, limit = 15) => items.slice(0, limit).join(", ") + (items.length > limit ? ` và ${items.length - limit} mục khác` : "");

// Longest product name contained in the question wins.
function findProducts(products, question) {
  const named = products.filter((product) => question.includes(normalize(product.name)));
  // Keep every product named, but not a shorter name that is part of a longer match.
  const names = named.map((product) => normalize(product.name));
  return named.filter((product, i) => !names.some((other) => other !== names[i] && other.includes(names[i])));
}

async function productSales(context, range, knownProducts = null) {
  const [products, results] = await Promise.all([
    knownProducts ? Promise.resolve(knownProducts) : catalogue(context),
    perStore(context, (id) => getProductSales(id, context.token, context.signal, range ? { from: range.from, to: range.to } : undefined)),
  ]);
  const sold = new Map();
  for (const { storeId, data } of results) for (const row of data) sold.set(`${storeId}:${row.product_id}`, row);
  const merged = new Map();
  for (const product of products) {
    const row = sold.get(`${product.storeId}:${product.id}`);
    const key = normalize(product.name);
    const entry = merged.get(key) || { name: product.name, category_id: product.category_id, quantity: 0, revenue: 0 };
    entry.quantity += Number(row?.total_quantity || 0);
    entry.revenue += Number(row?.total_revenue || 0);
    merged.set(key, entry);
  }
  return [...merged.values()];
}

const DENIED_OTHER_STORES = "Tài khoản của bạn chỉ được xem chi nhánh được phân công. Thông tin chi nhánh khác hoặc toàn chuỗi chỉ dành cho quản trị viên.";
function precedingComparableRange(range) {
  if (!range?.from || !range?.to) return null;
  const day = 86400000, at = (text) => Date.parse(`${text}T00:00:00Z`), iso = (time) => new Date(time).toISOString().slice(0, 10);
  const before = iso(at(range.from) - day);
  const wholeMonth = range.from.endsWith("-01") && iso(at(range.to) + day).endsWith("-01") && range.from.slice(0, 7) === range.to.slice(0, 7);
  return { from: wholeMonth ? `${before.slice(0, 7)}-01` : iso(at(range.from) - (at(range.to) - at(range.from)) - day), to: before };
}
function precedingEqualLengthRange(range) {
  if (!range?.from || !range?.to) return null;
  const day = 86400000, at = (text) => Date.parse(`${text}T00:00:00Z`), iso = (time) => new Date(time).toISOString().slice(0, 10);
  const before = iso(at(range.from) - day);
  return { from: iso(at(range.from) - (at(range.to) - at(range.from)) - day), to: before };
}
// The asked period (or the last 30 days) against the same span just before it.
async function causeBreakdown(context, asked) {
  const range = await resolveRange(asked || { relative: "last_days", days: 30 }, context);
  if (!range?.from || !range?.to) return null;
  const previous = precedingComparableRange(range);
  const measure = async (period) => {
    const rows = await perStore(context, (id) => getSummary(id, context.token, context.signal, { from: period.from, to: period.to }));
    const sum = (pick) => rows.reduce((total, { data }) => total + Number(pick(data) || 0), 0);
    const isFiniteMetric = (value) => (typeof value === "number" && Number.isFinite(value)) || (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value)));
    const sumIfPresent = (has, pick) => rows.length && rows.every(({ data }) => data && has(data) && isFiniteMetric(pick(data)))
      ? sum(pick) : null;
    const orders = sum((d) => d.total_orders), revenue = sum((d) => d.total_revenue);
    const observed = {
      orders: sumIfPresent((d) => Object.prototype.hasOwnProperty.call(d, "total_orders"), (d) => d.total_orders),
      revenue: sumIfPresent((d) => Object.prototype.hasOwnProperty.call(d, "total_revenue"), (d) => d.total_revenue),
      cancelled: sumIfPresent((d) => d.status_counts && Object.prototype.hasOwnProperty.call(d.status_counts, "cancelled"), (d) => d.status_counts.cancelled),
    };
    observed.average = observed.orders > 0 && observed.revenue !== null ? observed.revenue / observed.orders : null;
    observed.buyers = await buyers(context, period);
    return { from: period.from, to: period.to, orders, revenue, cancelled: sum((d) => d.status_counts?.cancelled), average: orders ? revenue / orders : 0, buyers: observed.buyers, observed };
  };
  const [now, then] = await Promise.all([measure(range), measure(previous)]);
  return { label: range.label, now, then };
}
function commentaryObservations(breakdown, topic) {
  if (!breakdown?.now?.observed || !breakdown?.then?.observed || !["business", "customers"].includes(topic)) return {};
  const now = breakdown.now, then = breakdown.then, current = now.observed, previous = then.observed;
  const metrics = topic === "customers" ? ["buyers"] : ["revenue", "orders", "buyers", "average", "cancelled"];
  const keys = { revenue: "revenue_direction", orders: "orders_direction", buyers: "buyers_direction", average: "average_order_value_direction", cancelled: "cancelled_orders_direction" };
  const result = {};
  for (const metric of metrics) {
    const currentValue = current[metric], comparisonValue = previous[metric];
    if (typeof currentValue !== "number" || !Number.isFinite(currentValue) || typeof comparisonValue !== "number" || !Number.isFinite(comparisonValue)) continue;
    result[keys[metric]] = { currentValue, comparisonValue,
      direction: currentValue > comparisonValue ? "increase" : currentValue < comparisonValue ? "decrease" : "stable",
      period: `${now.from}/${now.to}`, comparisonPeriod: `${then.from}/${then.to}` };
  }
  return result;
}

function causeText({ label, now, then }, question) {
  if (!now.orders && !then.orders) return `Không có đơn hàng nào trong ${label} và kỳ liền trước nên chưa có gì để phân tích.`;
  const day = (text) => text.split("-").reverse().join("/");
  const round = (value) => Math.round(value * 100) / 100;
  const line = (name, current, old) => `- ${name}: ${num(round(old))} → ${num(round(current))}${current === old ? " (không đổi)" : old ? ` (${current > old ? "tăng" : "giảm"} ${num(Math.round(Math.abs(current - old) / old * 1000) / 10)}%)` : ""}`;
  const asked = normalize(question);
  const subject = /doanh/.test(asked) ? ["Doanh thu", now.revenue, then.revenue] : ["Số đơn", now.orders, then.orders];
  const falling = /giam|it di|it hon|tut|sut|xuong|vang|e am|\be\b|kem/.test(asked);
  const premise = falling && subject[1] >= subject[2] ? `Thực ra ${subject[0].toLowerCase()} không giảm so với kỳ trước.\n` : "";
  const reasons = [];
  if (now.buyers < then.buyers) reasons.push(`ít khách mua hơn (${num(then.buyers)} → ${num(now.buyers)})`);
  if (now.orders < then.orders && now.buyers >= then.buyers) reasons.push("khách mua thưa hơn, mỗi người ít đơn hơn");
  if (now.cancelled > then.cancelled) reasons.push(`đơn hủy nhiều lên (${num(then.cancelled)} → ${num(now.cancelled)})`);
  if (now.average < then.average) reasons.push("giá trị mỗi đơn thấp đi");
  const verdict = premise ? "" : reasons.length ? `\nĐiểm đáng chú ý: ${reasons.join("; ")}.` : "\nCác chỉ số đo được không cho thấy lý do rõ ràng.";
  const caution = now.orders + then.orders < SMALL_SAMPLE ? "\nSố đơn quá ít nên chênh lệch có thể chỉ là ngẫu nhiên." : "";
  return `${premise}So ${label.includes("(") ? label : `${label} (${day(now.from)} – ${day(now.to)})`} với kỳ liền trước (${day(then.from)} – ${day(then.to)}):\n${[line("Số đơn", now.orders, then.orders), line("Doanh thu", now.revenue, then.revenue), line("Khách mua", now.buyers, then.buyers), line("Đơn hủy", now.cancelled, then.cancelled), line("Giá trị mỗi đơn", now.average, then.average)].join("\n")}${verdict}${caution}\nĐây là đối chiếu số liệu, chưa khẳng định được nguyên nhân.`;
}

const PLAN_WINDOW = 30;
const SMALL_SAMPLE = 30;
const CAPABILITIES = {

  async multi(step, context) {
    const parts = [];
    for (const part of step.steps) parts.push(await CAPABILITIES[part.id](part, context));
    return parts.join("\n");
  },

  async sales(step, context) {
    // "doanh thu đồ uống": a category named in the question narrows the figure to it.
    if (step.question && step.metrics.includes("revenue") && !step.statuses.length) {
      const categories = (await getCategories(context.token, context.signal)).filter((c) => normalize(c.name).length > 3 && normalize(c.name) !== "khac");
      if (namedCategory(categories, step.question)) return CAPABILITIES.category_revenue(step, context);
    }
    // Several single days: one line each, in the same wording as a single day.
    if (step.range?.relative === "several" && !step.range.between) {
      const lines = [];
      for (const count of [...step.range.counts].reverse()) {
        const range = count === 0 ? { relative: "today" } : count === 1 ? { relative: "yesterday" } : { relative: "days_ago", count };
        lines.push(await CAPABILITIES.sales({ ...step, range }, context));
      }
      return lines.join("\n");
    }
    const range = await resolveRange(step.range, context);
    const total = await totals(context, range);
    context.metrics = { total_orders: total.orders, total_revenue: total.revenue, status_counts: total.status };
    if (step.statuses.length) {
      const parts = step.statuses.map((status) => `${num(total.status[status])} đơn ${STATUS_LABEL[status]}`);
      return `${scopeName(context)} có ${parts.join(" và ")}, tính trên ${periodText(range)}.`;
    }
    if (!total.orders) {
      const latest = step.range?.relative ? await latestDataDate(context) : null;
      return `${scopeName(context)} không có đơn hàng nào trong ${periodText(range)}.${latest ? ` Đơn gần nhất là ngày ${vn(latest)}.` : ""}`;
    }
    if (!step.metrics.includes("revenue")) return `${scopeName(context)} có ${num(total.orders)} đơn hàng, tính trên ${periodText(range)}.`;
    return `${scopeName(context)} đạt doanh thu ${num(total.revenue)} với ${num(total.orders)} đơn hàng, tính trên ${periodText(range)}.`;
  },

  async cancelled_products(step, context) {
    const range = await resolveRange(step.range, context);
    const results = await perStore(context, (id) => getCancelledOrders(id, context.token, context.signal, range));
    const orders = results.flatMap(({ data }) => data);
    if (!orders.length) return `${scopeName(context)} không có đơn nào bị hủy trong ${periodText(range)}.`;
    const { checked, ranked } = await cancelledTally(context, orders, await catalogue(context));
    const top = ranked.slice(0, 5);
    if (!top.length) return `Có ${num(orders.length)} đơn bị hủy trong ${periodText(range)} nhưng không có dòng sản phẩm nào.`;
    const scope = orders.length > checked.length ? `${num(checked.length)} đơn hủy gần nhất trên tổng ${num(orders.length)}` : `${num(orders.length)} đơn bị hủy`;
    return `Sản phẩm bị hủy nhiều nhất, xét ${scope} (${periodText(range)}): ${top.map(([name, row], i) => `${i + 1}. ${name} (${num(row.orders)} đơn, số lượng ${num(row.quantity)})`).join(", ")}.`;
  },

  async relative_compare(step, context) {
    const latest = await latestDataDate(context);
    if (!latest) return "Chưa có dữ liệu đơn hàng để so sánh.";
    const anchor = anchorDate(latest);
    const [now, before] = step.unit === "day" ? ["today", "yesterday"] : [`this_${step.unit}`, `last_${step.unit}`];
    const current = relativeRange({ relative: now }, anchor), previous = relativeRange({ relative: before }, anchor);
    const value = async (range) => {
      if (step.metric === "customers") return buyers(context, range);
      const total = await totals(context, range);
      if (step.metric === "aov") return total.orders ? Math.round(total.revenue / total.orders) : 0;
      return step.metric === "orders" ? total.orders : total.revenue;
    };
    const [a, b] = await Promise.all([value(previous), value(current)]);
    const label = { customers: "Số khách mua hàng", orders: "Số đơn hàng", revenue: "Doanh thu", aov: "Giá trị đơn trung bình" }[step.metric];
    const delta = b - a;
    const rate = a ? ` (${num(Math.round((Math.abs(delta) / a) * 1000) / 10)}%)` : "";
    const change = delta === 0 ? "không đổi" : `${delta > 0 ? "tăng" : "giảm"} ${num(Math.abs(delta))}${rate}`;
    const partial = step.unit !== "day" ? " Kỳ hiện tại chưa kết thúc nên đang so với trọn kỳ trước." : "";
    return `${label} ${current.label} là ${num(b)}, ${previous.label} là ${num(a)}: ${change}.${partial}`;
  },

  // Fixed rules over the last 30 days of sales; every suggestion names the figure behind it.
  async action_plan(step, context) {
    const plan = await CAPABILITIES.advice(step, context);
    const answer = step.dispose ? `Khoan v\u1ee9t, v\u1ee9t l\u00e0 m\u1ea5t tr\u1eafng v\u1ed1n. Th\u1eed x\u1ea3 h\u00e0ng, gh\u00e9p combo ho\u1eb7c tr\u01b0ng ch\u1ed7 d\u1ec5 th\u1ea5y tr\u01b0\u1edbc; m\u00f3n n\u00e0o v\u1eabn kh\u00f4ng ai mua th\u00ec chuy\u1ec3n sang ng\u1eebng b\u00e1n.\n${plan}` : plan;
    return /^Ch\u01b0a c\u00f3 d\u1eef li\u1ec7u/.test(plan) ? answer : `D\u1eef li\u1ec7u quan s\u00e1t v\u00e0 \u0111\u1ec1 xu\u1ea5t tham kh\u1ea3o (kh\u00f4ng ph\u1ea3i d\u1ef1 b\u00e1o):\n${answer}`;
  },
  async advice(step, context) {
    const range = await resolveRange({ relative: "last_days", days: PLAN_WINDOW }, context);
    if (!range) return "Chưa có dữ liệu bán hàng để đề xuất.";
    const [total, allTime, sold, products, cancelled] = await Promise.all([
      totals(context, range),
      totals(context, null),
      productSales(context, range),
      catalogue(context),
      perStore(context, (id) => getCancelledOrders(id, context.token, context.signal, range)),
    ]);
    const stock = new Map();
    for (const product of products.filter(isActive)) {
      const key = normalize(product.name), quantity = stockOf(product);
      const entry = stock.get(key) || { name: product.name, quantity: null };
      if (quantity !== null) entry.quantity = (entry.quantity || 0) + quantity;
      stock.set(key, entry);
    }
    const horizon = step.horizon === 7 ? "tuần tới" : "tháng tới";
    const cancelledOrders = cancelled.flatMap(({ data }) => data);
    const ranked = cancelledOrders.length ? (await cancelledTally(context, cancelledOrders, products)).ranked : [];
    const cancelledBy = new Map(ranked.map(([name, row]) => [normalize(name), row.orders]));

    const best = sold.filter((item) => item.quantity > 0 && stock.has(normalize(item.name))).sort((a, b) => b.quantity - a.quantity).slice(0, 3)
      .map((item) => ({ ...item, left: stock.get(normalize(item.name)).quantity, dropped: cancelledBy.get(normalize(item.name)) || 0 }));
    const unsold = sold.filter((item) => item.quantity === 0 && stock.has(normalize(item.name)))
      .map((item) => stock.get(normalize(item.name))).sort((a, b) => (b.quantity || 0) - (a.quantity || 0));
    const approval = allTime.status.pending_approval || 0, pending = allTime.status.pending || 0;
    const note = total.orders < SMALL_SAMPLE ? `\n\nLưu ý: chỉ có ${num(total.orders)} đơn trong kỳ nên chỉ mang tính tham khảo.` : "";
    const basis = `dựa trên ${range.label}`;

    // Only fetched for the questions that need them.
    const counts = step.focus.includes("acquire") ? await customerCounts(context) : null;
    const buying = step.focus.includes("acquire") ? await buyers(context, range) : 0;
    let staffTotal = null;
    if (step.focus.includes("staff")) {
      try {
        const rows = await getStaffCounts(context.token, context.signal);
        const ids = storesOf(context).map(Number);
        staffTotal = (Array.isArray(rows) ? rows : []).filter((row) => ids.includes(Number(row.store_id))).reduce((s, row) => s + Number(row.staff_count || 0), 0);
      } catch (error) {
        if (context.signal?.aborted) throw error;
      }
    }

    const parts = {
      best() {
        if (!best.length) return "Ch\u01b0a c\u00f3 m\u1eb7t h\u00e0ng n\u00e0o b\u00e1n trong k\u1ef3 n\u00e0y.";
        const lines = best.map((item) => {
          const stockFact = item.left === null ? "ch\u01b0a c\u00f3 d\u1eef li\u1ec7u t\u1ed3n kho" : `t\u1ed3n hi\u1ec7n t\u1ea1i ${num(item.left)}`;
          const recommendation = item.left === null ? "ki\u1ec3m kho tr\u01b0\u1edbc khi quy\u1ebft \u0111\u1ecbnh nh\u1eadp" : "\u0111\u1ed1i chi\u1ebfu v\u1edbi k\u1ebf ho\u1ea1ch b\u1ed5 sung \u0111\u00e3 \u0111\u01b0\u1ee3c duy\u1ec7t tr\u01b0\u1edbc khi \u0111\u1eb7t th\u00eam";
          return `- ${item.name}: \u0111\u00e3 b\u00e1n ${num(item.quantity)} trong k\u1ef3; ${stockFact}. \u0110\u1ec1 xu\u1ea5t: ${recommendation}.${item.dropped ? ` S\u1ea3n ph\u1ea9m c\u0169ng xu\u1ea5t hi\u1ec7n trong ${num(item.dropped)} \u0111\u01a1n h\u1ee7y; ki\u1ec3m tra l\u00fd do ghi nh\u1eadn tr\u01b0\u1edbc khi quy\u1ebft \u0111\u1ecbnh.` : ""}`;
        });
        return `D\u1eef li\u1ec7u s\u1ea3n ph\u1ea9m trong ${periodText(range)}:\n${lines.join("\n")}`;
      },
      cancelled() {
        if (!ranked.length) return "Không có đơn hủy trong kỳ.";
        const lines = ranked.slice(0, 3).map(([name, row]) => `- ${name}: ${num(row.orders)} đơn hủy.`);
        return `Hàng bị hủy nhiều (${num(cancelledOrders.length)} đơn hủy):\n${lines.join("\n")}\n→ Kiểm tra tồn kho và giá trước khi duyệt, xác nhận lại với khách, và ghi lại lý do hủy (hệ thống chưa lưu lý do).`;
      },
      unsold() {
        if (!unsold.length) return "Mọi mặt hàng đang bán đều có đơn trong kỳ.";
        const stocked = unsold.filter((item) => item.quantity > 0);
        const untracked = unsold.filter((item) => item.quantity === null).length;
        const detail = stocked.length ? ` Đang đọng hàng nhiều nhất: ${stocked.slice(0, 5).map((item) => `${item.name} (tồn ${num(item.quantity)})`).join(", ")}.` : "";
        const missing = untracked ? ` ${num(untracked)} mặt hàng chưa có số liệu tồn kho, cần kiểm kho trước.` : "";
        return `${num(unsold.length)}/${num(stock.size)} mặt hàng đang bán không có đơn nào.${detail}${missing}\n→ Tạm ngừng nhập thêm, khuyến mãi hoặc bán kèm với hàng bán chạy; nếu nhiều kỳ liền không có đơn thì cân nhắc ngừng bán.`;
      },
      promo() {
        const anchor = best.find((item) => !item.dropped) || best[0];
        const stocked = unsold.filter((item) => item.quantity > 0);
        const targets = (stocked.length ? stocked : unsold).slice(0, 3).map((item) => item.name);
        const lines = [];
        if (anchor) lines.push(`- Lấy ${anchor.name} (đang bán chạy) làm mặt hàng kéo khách${targets.length ? `, bán kèm với ${targets.join(", ")}` : ""}.`);
        else if (targets.length) lines.push(`- Giảm giá thử trong thời gian ngắn cho ${targets.join(", ")}.`);
        const risky = best.find((item) => item.dropped);
        if (risky) lines.push(`- Chưa đẩy mạnh ${risky.name} cho tới khi rõ vì sao có ${num(risky.dropped)} đơn hủy.`);
        const untracked = unsold.filter((item) => item.quantity === null).length;
        if (untracked) lines.push(`- Kiểm kho trước khi quảng bá: ${num(untracked)} mặt hàng chưa có số liệu tồn.`);
        lines.push("- Chạy thử 1 tuần rồi hỏi \"doanh thu tuần này so với tuần trước\" để đo hiệu quả.");
        return `Gợi ý quảng bá cho ${horizon}:\n${lines.join("\n")}`;
      },
      aov() {
        const average = total.orders ? total.revenue / total.orders : 0;
        if (!average) return "Ch\u01b0a c\u00f3 \u0111\u01a1n trong k\u1ef3 \u0111\u1ec3 t\u00ednh gi\u00e1 tr\u1ecb \u0111\u01a1n trung b\u00ecnh.";
        return `Gi\u00e1 tr\u1ecb \u0111\u01a1n trung b\u00ecnh quan s\u00e1t \u0111\u01b0\u1ee3c l\u00e0 ${num(Math.round(average * 100) / 100)}.\n- \u0110\u1ec1 xu\u1ea5t tham kh\u1ea3o: th\u1eed m\u1ed9t c\u00e1ch mua k\u00e8m ho\u1eb7c combo r\u00f5 r\u00e0ng, sau \u0111\u00f3 \u0111o l\u1ea1i AOV; kh\u00f4ng c\u00f3 m\u1ee5c ti\u00eau hi\u1ec7u qu\u1ea3 \u0111\u01b0\u1ee3c suy ra t\u1eeb evidence hi\u1ec7n c\u00f3.`;
      },
      acquire() {
        return `Trong kỳ có ${num(buying)} khách mua trên tổng ${num(counts.all)} khách đã lưu.\n- Mời lại khách cũ trước, vì đã có sẵn trong hệ thống.\n- Ưu đãi cho đơn đầu của khách mới.\n- Trưng bày hàng bán chạy${best[0] ? ` như ${best[0].name}` : ""} ở vị trí dễ thấy.`;
      },
      staff() {
        const people = staffTotal === null ? "Ch\u01b0a c\u00f3 s\u1ed1 li\u1ec7u nh\u00e2n vi\u00ean, " : `C\u1eeda h\u00e0ng c\u00f3 ${num(staffTotal)} nh\u00e2n vi\u00ean, `;
        return `${people}${num(approval + pending)} \u0111\u01a1n \u0111ang ch\u1edd.\n\u0110\u1ec1 xu\u1ea5t tham kh\u1ea3o: r\u00e0 so\u00e1t h\u00e0ng \u0111\u01a1n ch\u1edd. H\u1ec7 th\u1ed1ng ch\u01b0a c\u00f3 d\u1eef li\u1ec7u ca l\u00e0m ho\u1eb7c c\u00f4ng su\u1ea5t \u0111\u1ec3 k\u1ebft lu\u1eadn v\u1ec1 ph\u00e2n c\u00f4ng hay tuy\u1ec3n th\u00eam.`;
      },
      season() {
        const top = best.length ? best.map((item) => item.name).join(", ") : "chưa xác định được";
        return `Chuẩn bị mùa cao điểm:\n- Kiểm kho và đặt sớm hàng đang bán chạy: ${top}.\n- Ghép combo quà từ hàng bán chạy và hàng còn tồn.\n- Theo dõi bằng câu "doanh thu tuần này so với tuần trước".`;
      },
      pricing() {
        const keep = best[0] ? `\n- Chưa nên giảm giá ${best[0].name} vì đang bán được.` : "";
        return `Hệ thống không lưu giá vốn nên không biết giảm đến đâu thì lỗ; hãy đối chiếu giá nhập trước.${keep}\n- Thử giảm nhẹ trong 1 tuần cho hàng không có đơn (${num(unsold.length)} mặt hàng) rồi so doanh thu.`;
      },
      waiting() {
        if (!approval && !pending) return "Không có đơn nào đang tồn đọng.";
        return `Đơn tồn đọng: ${num(approval)} chờ duyệt, ${num(pending)} chờ xử lý → xử lý trước để tránh bị hủy.`;
      },
    };

    if (step.focus.length) return `Đề xuất ${basis}.\n\n${step.focus.map((name) => parts[name]()).join("\n\n")}${note}`;

    const priorities = [];
    if (approval || pending) priorities.push(`Xử lý ${num(approval + pending)} đơn đang chờ.`);
    if (ranked.length) priorities.push(`\u0110\u1ec1 xu\u1ea5t: r\u00e0 so\u00e1t l\u00fd do ghi nh\u1eadn c\u1ee7a ${ranked[0][0]} (${num(ranked[0][1].orders)} \u0111\u01a1n h\u1ee7y).`);
    if (unsold.length) priorities.push(`Khuyến mãi hoặc bán kèm cho hàng không có đơn (${num(unsold.length)} mặt hàng).`);
    if (!priorities.length) return `Chưa thấy việc gì cần ưu tiên cho ${horizon}, ${basis}.`;
    const lines = priorities.slice(0, 3).map((line, i) => `${i + 1}. ${line}`);
    return `Việc nên ưu tiên cho ${horizon}, ${basis}:\n${lines.join("\n")}\n\nMuốn xem chi tiết, hãy hỏi ví dụ "giải pháp cho hàng bị hủy" hoặc "giải pháp cho hàng bán chậm".${note}`;
  },

  async customer_share(step, context) {
    const counts = await customerCounts(context);
    if (!counts.all) return "Chưa có khách hàng nào.";
    const line = (key, label) => `khách ${label}: ${num(counts[key])}/${num(counts.all)}, chiếm ${percent(counts[key], counts.all)}`;
    const parts = step.type ? [line(step.type, step.type === "vip" ? "VIP" : "thường")] : [line("vip", "VIP"), line("regular", "thường")];
    return `${scopeName(context)} có ${parts.join("; ")}.`;
  },

  async customer_policy(step, context) {
    const [counts, vips, total, top] = await Promise.all([
      customerCounts(context),
      vipSpending(context),
      totals(context, null),
      perStore(context, (id) => getTopCustomers(id, context.token, context.signal, 5)),
    ]);
    const vipSpent = vips.reduce((s, row) => s + row.spent, 0);
    const vipKeys = new Set(vips.map((row) => row.key));
    const leaders = top.flatMap(({ storeId, data }) => (data?.top_customers || []).map((row) => ({ key: `${storeId}:${row.customer_id}`, spent: Number(row.total_spent) })))
      .sort((a, b) => b.spent - a.spent).slice(0, 3);
    const outside = leaders.filter((row) => !vipKeys.has(row.key)).length;
    const lines = [`Nên có. Hiện ${num(counts.vip)} khách VIP (${percent(counts.vip, counts.all)} số khách) đã chi ${num(vipSpent)}, bằng ${percent(vipSpent, total.revenue)} doanh thu.`];
    if (outside) lines.push(`- ${num(outside)}/${num(leaders.length)} khách chi nhiều nhất chưa là VIP → xét nâng hạng trước.`);
    lines.push("- Đặt tiêu chí lên VIP rõ ràng theo tổng chi hoặc số đơn.");
    lines.push("- Quyền lợi gợi ý: ưu tiên giữ hàng bán chạy, ưu đãi theo mức chi, liên hệ lại khi lâu không mua.");
    lines.push("Hệ thống hiện chỉ lưu loại khách thường/VIP, chưa có tích điểm.");
    return lines.join("\n");
  },

  async waiting_orders(step, context) {
    const results = await perStore(context, async (id) => {
      const lists = await Promise.all(step.statuses.map((status) => readJson(`${ORDER_SERVICE_URL}/orders?store_id=${id}&status=${status}`, context.token, context.signal)));
      return lists.flat();
    });
    const orders = results.flatMap(({ data }) => data).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    const waitingFor = step.statuses.map((status) => STATUS_LABEL[status]).join(" hoặc ");
    if (!orders.length) return `Không có đơn nào ${waitingFor}.`;
    const lines = orders.slice(0, 7).map((order) => `- Đơn #${order.id}: ${STATUS_LABEL[order.status] || order.status}, tạo ngày ${dayOf(order.created_at)}, giá trị ${num(order.total_price)}.`);
    return `${scopeName(context)} có ${num(orders.length)} đơn ${waitingFor}, cũ nhất xếp trước:\n${lines.join("\n")}${orders.length > 7 ? `\n… và ${num(orders.length - 7)} đơn khác.` : ""}`;
  },

  async order_lookup(step, context) {
    const missing = `Không tìm thấy đơn số ${step.orderId} trong phạm vi cửa hàng này.`;
    let detail;
    try {
      detail = await getOrderDetails(step.orderId, context.token, context.signal);
    } catch (error) {
      if ([403, 404].includes(error.response?.status)) return missing;
      throw error;
    }
    const order = detail?.order;
    if (!order || !storesOf(context).map(Number).includes(Number(order.store_id))) return missing;
    const products = await catalogue(context);
    const names = new Map(products.map((product) => [`${product.storeId}:${product.id}`, product.name]));
    const items = (detail.items || []).map((item) => `${names.get(`${order.store_id}:${item.product_id}`) || `Sản phẩm #${item.product_id}`} x${num(item.quantity)}`);
    return `Đơn #${step.orderId}: ${STATUS_LABEL[order.status] || order.status}, tạo ngày ${dayOf(order.created_at)}, giá trị ${num(order.total_price)}. Gồm: ${listing(items, 8) || "không có dòng sản phẩm"}.`;
  },

  async stock_value(step, context) {
    const products = (await catalogue(context)).filter(isActive);
    const tracked = products.filter((product) => stockOf(product) !== null);
    if (!tracked.length) return "Chưa có số liệu tồn kho để tính giá trị.";
    const value = tracked.reduce((s, product) => s + stockOf(product) * Number(product.price || 0), 0);
    const missing = products.length - tracked.length;
    return `Giá trị hàng tồn tính theo giá bán là ${num(Math.round(value * 100) / 100)}, trên ${num(tracked.length)} mặt hàng có số liệu tồn kho${missing ? ` (còn ${num(missing)} mặt hàng chưa có số liệu)` : ""}.`;
  },

  async best_day(step, context) {
    const range = await resolveRange(step.range, context);
    const results = await perStore(context, (id) => getSummary(id, context.token, context.signal, range ? { from: range.from, to: range.to } : undefined));
    const days = new Map();
    for (const { data } of results) for (const row of data.daily_revenue || []) {
      const date = String(row.date).slice(0, 10);
      const day = days.get(date) || { date, revenue: 0, orders: 0 };
      day.revenue += Number(row.revenue ?? row.total_revenue ?? 0);
      day.orders += Number(row.order_count ?? row.total_orders ?? 0);
      days.set(date, day);
    }
    if (!days.size) return `Không có đơn hàng nào trong ${periodText(range)}.`;
    const key = step.countOrders ? "orders" : "revenue";
    const picked = [...days.values()].sort((a, b) => (step.direction === "max" ? b[key] - a[key] : a[key] - b[key]))[0];
    const what = `${step.countOrders ? "số đơn" : "doanh thu"} ${step.direction === "max" ? "cao" : "thấp"} nhất`;
    return `Ngày ${what} là ${vn(picked.date)}: doanh thu ${num(picked.revenue)} với ${num(picked.orders)} đơn (xét các ngày có đơn, ${periodText(range)}).`;
  },

  // A plain moving average, said to be an estimate: there is no forecasting model.
  async forecast(step, context) {
    const range = await resolveRange({ relative: "last_days", days: FORECAST_WINDOW }, context);
    if (!range) return "Chưa có dữ liệu bán hàng để ước tính.";
    const total = await totals(context, range);
    if (!total.orders) return `Không có đơn nào trong ${range.label} nên chưa ước tính được.`;
    const value = (step.countOrders ? total.orders : total.revenue) / FORECAST_WINDOW * step.horizon;
    const what = step.countOrders ? "số đơn" : "doanh thu";
    const when = step.horizon === 1 ? "ngày mai" : `${step.horizon} ngày tới`;
    const note = total.orders < SMALL_SAMPLE ? ` Kỳ tính chỉ có ${num(total.orders)} đơn nên sai số rất lớn.` : "";
    return `Ước tính ${what} ${when} khoảng ${num(Math.round(value * 10) / 10)}, tính theo trung bình ${range.label}. Đây là phép chia đều, chưa tính mùa vụ hay khuyến mãi.${note}`;
  },

  async monthly(step, context) {
    const range = await resolveRange(step.range, context);
    const months = new Map();
    for (const day of await dailyRows(context, range)) {
      const key = day.date.slice(0, 7);
      const month = months.get(key) || { key, revenue: 0, orders: 0 };
      month.revenue += day.revenue;
      month.orders += day.orders;
      months.set(key, month);
    }
    if (!months.size) return `Không có đơn hàng nào trong ${periodText(range)}.`;
    const label = (month) => `${month.key.slice(5)}/${month.key.slice(0, 4)}`;
    const line = (month) => `${label(month)}: doanh thu ${num(month.revenue)}, ${num(month.orders)} đơn`;
    const key = step.countOrders ? "orders" : "revenue";
    if (step.pick) {
      const best = [...months.values()].sort((a, b) => (step.pick === "max" ? b[key] - a[key] : a[key] - b[key]))[0];
      return `Tháng ${step.countOrders ? "số đơn" : "doanh thu"} ${step.pick === "max" ? "cao" : "thấp"} nhất là ${line(best)} (${periodText(range)}).`;
    }
    const recent = [...months.values()].sort((a, b) => a.key.localeCompare(b.key)).slice(-6);
    return `${recent.length} tháng gần nhất có đơn:\n${recent.map((month) => `- ${line(month)}`).join("\n")}\nTháng mới nhất có thể chưa trọn.`;
  },

  async weekday(step, context) {
    const range = await resolveRange(step.range, context);
    const days = await dailyRows(context, range);
    if (!days.length) return `Không có đơn hàng nào trong ${periodText(range)}.`;
    const key = step.countOrders ? "orders" : "revenue";
    const what = step.countOrders ? "số đơn" : "doanh thu";
    const average = (list) => (list.length ? list.reduce((s, day) => s + day[key], 0) / list.length : 0);
    const weekdayOf = (day) => new Date(`${day.date}T00:00:00Z`).getUTCDay();
    const round = (value) => num(Math.round(value * 10) / 10);
    if (step.weekend) {
      const weekend = days.filter((day) => [0, 6].includes(weekdayOf(day))), others = days.filter((day) => ![0, 6].includes(weekdayOf(day)));
      return `Trung bình mỗi ngày có bán, ${what} cuối tuần là ${round(average(weekend))} (${num(weekend.length)} ngày), ngày thường là ${round(average(others))} (${num(others.length)} ngày), tính trên ${periodText(range)}.`;
    }
    const names = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"];
    const ranked = names.map((name, index) => ({ name, value: average(days.filter((day) => weekdayOf(day) === index)) })).filter((item) => item.value > 0).sort((a, b) => b.value - a.value);
    return `Trung bình ${what} theo thứ (${periodText(range)}), cao đến thấp: ${ranked.map((item) => `${item.name}: ${round(item.value)}`).join(", ")}.`;
  },

  async units(step, context) {
    const range = await resolveRange(step.range, context);
    const results = await perStore(context, (id) => getProductSales(id, context.token, context.signal, range ? { from: range.from, to: range.to } : undefined));
    const quantity = results.flatMap(({ data }) => data).reduce((s, row) => s + Number(row.total_quantity || 0), 0);
    if (!step.perOrder) return `${scopeName(context)} đã bán ${num(quantity)} sản phẩm, tính trên ${periodText(range)}.`;
    const total = await totals(context, range);
    if (!total.orders) return `Không có đơn hàng nào trong ${periodText(range)}.`;
    return `Trung bình mỗi đơn có ${num(Math.round((quantity / total.orders) * 10) / 10)} sản phẩm (${num(quantity)} sản phẩm trên ${num(total.orders)} đơn, ${periodText(range)}).`;
  },

  async product_sold(step, context) {
    const range = await resolveRange(step.range, context);
    const found = findProducts(await productSales(context, range), step.question);
    if (!found.length) return "Bạn muốn xem số lượng bán của sản phẩm nào? Vui lòng ghi đúng tên sản phẩm.";
    return found.map((item) => `${item.name} đã bán ${num(item.quantity)}, doanh thu ${num(item.revenue)} (${periodText(range)}).`).join(" ");
  },

  async product_category(step, context) {
    const [categories, products] = await Promise.all([getCategories(context.token, context.signal), catalogue(context)]);
    const found = findProducts(products, step.question);
    if (!found.length) return "Bạn muốn hỏi danh mục của sản phẩm nào? Vui lòng ghi đúng tên sản phẩm.";
    const category = categories.find((c) => String(c.id) === String(found[0].category_id));
    return category ? `${found[0].name} thuộc danh mục ${category.name}.` : `${found[0].name} chưa được gán danh mục.`;
  },

  async period_compare(step, context) {
    const [first, second] = [...step.ranges].sort((a, b) => a.from.localeCompare(b.from));
    const [a, b] = await Promise.all([totals(context, first), totals(context, second)]);
    const [before, after] = step.countOrders ? [a.orders, b.orders] : [a.revenue, b.revenue];
    const label = step.countOrders ? "Số đơn" : "Doanh thu";
    const delta = after - before;
    const rate = before ? ` (${num(Math.round((Math.abs(delta) / before) * 1000) / 10)}%)` : "";
    if (!before && !after) return `${label} ${first.label} và ${second.label} đều bằng 0: không có đơn nào để so sánh.`;
    return `${label} ${first.label} là ${num(before)}, ${second.label} là ${num(after)}: ${delta > 0 ? "tăng" : delta < 0 ? "giảm" : "không đổi"}${delta ? ` ${num(Math.abs(delta))}${rate}` : ""}.`;
  },

  async order_status(step, context) {
    const range = await resolveRange(step.range, context);
    const total = await totals(context, range);
    const sum = Object.values(total.status).reduce((s, count) => s + count, 0);
    if (!sum) return `Không có đơn hàng nào trong ${periodText(range)}.`;
    const parts = Object.entries(total.status).map(([status, count]) => `${STATUS_LABEL[status] || status}: ${num(count)} (${num(Math.round((count / sum) * 1000) / 10)}%)`);
    return `Phân bố trạng thái trên ${num(sum)} đơn (${periodText(range)}): ${parts.join(", ")}.`;
  },

  async aov(step, context) {
    const range = await resolveRange(step.range, context);
    const total = await totals(context, range);
    if (!total.orders) return `Không có đơn hàng nào trong ${periodText(range)}.`;
    return `Giá trị đơn trung bình là ${num(Math.round(total.revenue / total.orders))} (doanh thu ${num(total.revenue)} chia ${num(total.orders)} đơn, ${periodText(range)}).`;
  },

  async latest_order(step, context) {
    const results = await perStore(context, (id) => getRecentOrders(id, context.token, context.signal, 1));
    const latest = results.flatMap(({ data }) => data).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
    if (!latest) return "Chưa có đơn hàng nào.";
    const created = new Intl.DateTimeFormat("vi-VN", { timeZone: process.env.REPORT_TIME_ZONE || "Asia/Bangkok", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(latest.created_at));
    return `Đơn mới nhất tạo ngày ${created}, giá trị ${num(latest.total_price)}, trạng thái ${STATUS_LABEL[String(latest.status).toLowerCase()] || latest.status}.`;
  },

  async product_ranking(step, context) {
    const range = await resolveRange(step.range, context);
    const key = step.rankBy === "revenue" ? "revenue" : "quantity";
    let rows = await productSales(context, range);
    if (step.direction === "top") rows = rows.filter((row) => row[key] > 0);
    rows.sort((a, b) => (step.direction === "top" ? b[key] - a[key] : a[key] - b[key]) || a.name.localeCompare(b.name));
    if (!rows.length) return `Chưa có dữ liệu bán hàng trong ${periodText(range)}.`;
    const items = rows.slice(0, step.limit).map((row, i) => `${i + 1}. ${row.name} (${key === "revenue" ? `doanh thu ${num(row.revenue)}` : `đã bán ${num(row.quantity)}`})`);
    return `Sản phẩm ${step.direction === "top" ? "bán chạy" : "bán chậm"} theo ${key === "revenue" ? "doanh thu" : "số lượng"}, ${periodText(range)}: ${items.join(", ")}.`;
  },

  async product_count(step, context) {
    const products = await catalogue(context);
    const inactive = products.filter((product) => !isActive(product));
    if (step.inactive) return inactive.length ? `Có ${inactive.length} sản phẩm đang ngừng bán: ${listing(inactive.map((p) => productName(context, p)))}.` : "Không có sản phẩm nào đang ngừng bán.";
    return `${scopeName(context)} có ${products.length} sản phẩm: ${products.length - inactive.length} đang bán, ${inactive.length} ngừng bán.`;
  },

  async stock(step, context) {
    const products = await catalogue(context);
    const label = (p) => `${productName(context, p)} (còn ${num(stockOf(p))})`;
    const known = products.filter((p) => isActive(p) && stockOf(p) !== null).sort((a, b) => stockOf(a) - stockOf(b));
    if (step.mode === "missing") {
      const missing = products.filter((p) => stockOf(p) === null);
      return missing.length ? `${missing.length} sản phẩm chưa có dữ liệu tồn kho: ${listing(missing.map((p) => productName(context, p)))}.` : "Mọi sản phẩm đều đã có dữ liệu tồn kho.";
    }
    if (step.mode === "out") {
      const out = known.filter((p) => stockOf(p) === 0);
      return out.length ? `${out.length} sản phẩm đã hết hàng: ${listing(out.map((p) => productName(context, p)))}.` : "Không có sản phẩm đang bán nào hết hàng.";
    }
    if (step.mode === "below") {
      const low = known.filter((p) => stockOf(p) < step.threshold);
      return low.length ? `${low.length} sản phẩm còn dưới ${num(step.threshold)}: ${listing(low.map(label))}.` : `Không có sản phẩm nào còn dưới ${num(step.threshold)}.`;
    }
    const named = findProducts(products, step.question);
    if (!named.length && step.subject) return `Mình không tìm thấy sản phẩm "${step.subject}" trong danh sách của cửa hàng. Bạn kiểm tra lại tên giúp mình nhé.`;
    if (named.length) return named.map((p) => (stockOf(p) === null ? `${productName(context, p)} chưa có dữ liệu tồn kho.` : `${productName(context, p)} còn ${num(stockOf(p))} trong kho.`)).join(" ");
    if (!known.length) return "Chưa có dữ liệu tồn kho.";
    return `Các sản phẩm còn ít nhất: ${known.slice(0, 5).map(label).join(", ")}. Bạn có thể hỏi theo ngưỡng cụ thể, ví dụ "tồn dưới 10".`;
  },

  async price(step, context) {
    const products = (await catalogue(context)).filter((p) => Number.isFinite(Number(p.price)));
    if (step.mode === "product") {
      const named = findProducts(products, step.question);
      return named.length ? named.map((p) => `${productName(context, p)} có giá ${num(p.price)}.`).join(" ") : "Bạn muốn xem giá sản phẩm nào? Vui lòng ghi đúng tên sản phẩm.";
    }
    const sorted = products.filter(isActive).sort((a, b) => (step.mode === "max" ? Number(b.price) - Number(a.price) : Number(a.price) - Number(b.price)));
    return sorted.length ? `Sản phẩm giá ${step.mode === "max" ? "cao" : "thấp"} nhất là ${productName(context, sorted[0])}: ${num(sorted[0].price)}.` : "Chưa có dữ liệu giá sản phẩm.";
  },

  async categories(step, context) {
    const categories = await getCategories(context.token, context.signal);
    if (!categories.length) return "Chưa có danh mục sản phẩm nào.";
    const named = namedCategory(categories, step.question);
    if (named) {
      const inside = (await catalogue(context)).filter((p) => String(p.category_id) === String(named.id));
      return inside.length ? `Danh mục ${named.name} có ${num(inside.length)} sản phẩm: ${listing(inside.map((p) => p.name))}.` : `Danh mục ${named.name} chưa có sản phẩm nào.`;
    }
    if (!step.withCounts) return `Có ${categories.length} danh mục: ${categories.map((c) => c.name).join(", ")}.`;
    const products = await catalogue(context);
    const counts = categories.map((c) => `${c.name}: ${products.filter((p) => String(p.category_id) === String(c.id)).length}`);
    const unassigned = products.filter((p) => !categories.some((c) => String(c.id) === String(p.category_id))).length;
    return `Số sản phẩm theo danh mục: ${counts.join(", ")}${unassigned ? `, chưa phân loại: ${unassigned}` : ""}.`;
  },

  async category_revenue(step, context) {
    const range = await resolveRange(step.range, context);
    const [categories, rows] = await Promise.all([getCategories(context.token, context.signal), productSales(context, range)]);
    const totalsById = new Map();
    for (const row of rows) totalsById.set(String(row.category_id), (totalsById.get(String(row.category_id)) || 0) + row.revenue);
    const items = categories.map((c) => [c.name, totalsById.get(String(c.id)) || 0]).sort((a, b) => b[1] - a[1]);
    const named = namedCategory(categories, step.question);
    if (named) return `Doanh thu danh mục ${named.name}, ${periodText(range)}: ${num(totalsById.get(String(named.id)) || 0)}.`;
    const loose = uncategorised(rows, categories);
    const warning = loose > rows.length / 2 ? ` Lưu ý: ${num(loose)}/${num(rows.length)} sản phẩm chưa gán danh mục nên số liệu này chưa phản ánh đúng.` : "";
    return items.length ? `Doanh thu theo danh mục, ${periodText(range)}: ${items.map(([name, value]) => `${name}: ${num(value)}`).join(", ")}.${warning}` : "Chưa có danh mục sản phẩm nào.";
  },

  async customer_count(step, context) {
    if (step.buying && step.range && !step.type) {
      const range = await resolveRange(step.range, context);
      return `${scopeName(context)} có ${num(await buyers(context, range))} khách mua hàng, tính trên ${periodText(range)}.`;
    }
    const results = await perStore(context, (id) => getCustomerTypeCounts(id, context.token, context.signal));
    const sum = (pick) => results.reduce((s, { data }) => s + Number(pick(data) || 0), 0);
    if (step.type) return `${scopeName(context)} hiện có ${num(sum((d) => d.customer_type_counts?.[step.type]))} khách hàng ${step.type === "vip" ? "VIP" : "thường"}.`;
    return `${scopeName(context)} hiện có ${num(sum((d) => d.customer_count))} khách hàng.`;
  },

  // Customer identities are never included in the answer.
  async top_customers(step, context) {
    if (step.type === "vip") {
      const rows = (await vipSpending(context)).filter((row) => row.orders).sort((a, b) => b.spent - a.spent).slice(0, 3);
      if (!rows.length) return "Chưa có khách VIP nào có đơn hoàn tất.";
      return `Khách VIP chi tiêu cao nhất, toàn bộ dữ liệu (đã ẩn định danh): ${rows.map((row, i) => `hạng ${i + 1}: ${num(row.spent)} qua ${num(row.orders)} đơn`).join("; ")}.`;
    }
    const range = await resolveRange(step.range, context);
    const results = await perStore(context, (id) => getTopCustomers(id, context.token, context.signal, 5, range ? { from: range.from, to: range.to } : undefined));
    const rows = results.flatMap(({ data }) => data?.top_customers || []).sort((a, b) => Number(b.total_spent) - Number(a.total_spent)).slice(0, 3);
    if (!rows.length) return `Chưa có dữ liệu khách mua hàng trong ${periodText(range)}.`;
    return `Khách chi tiêu cao nhất, ${periodText(range)} (đã ẩn định danh): ${rows.map((row, i) => `hạng ${i + 1}: ${num(row.total_spent)} qua ${num(row.completed_orders)} đơn`).join("; ")}.`;
  },

  async staff_count(step, context) {
    const rows = await getStaffCounts(context.token, context.signal);
    const ids = storesOf(context).map(String);
    const count = rows.filter((row) => ids.includes(String(row.store_id))).reduce((s, row) => s + Number(row.staff_count || 0), 0);
    return `${scopeName(context)} hiện có ${num(count)} nhân viên đang hoạt động (không tính quản lý).`;
  },

  async employee_performance(step, context) {
    const range = await resolveRange(step.range, context);
    const results = await perStore(context, (id) => getEmployeeCompletions(id, context.token, context.signal, range ? { from: range.from, to: range.to } : undefined));
    const count = results.reduce((sum, row) => sum + aggregateEmployeeCompletionCount(row.data), 0);
    context.metrics.employee_completed_order_count = count;
    const when = range ? periodText(range) : "to\u00e0n th\u1eddi gian";
    return `${scopeName(context)} c\u00f3 ${num(count)} \u0111\u01a1n \u0111\u00e3 ho\u00e0n t\u1ea5t v\u00e0 c\u00f3 ghi nh\u1eadn nh\u00e2n vi\u00ean x\u1eed l\u00fd trong ${when}; s\u1ed1 li\u1ec7u n\u00e0y kh\u00f4ng x\u1ebfp h\u1ea1ng t\u1eebng nh\u00e2n vi\u00ean.`;
  },

  async employee_completion_count(step, context) {
    return CAPABILITIES.employee_performance(step, context);
  },
  async store_info(step, context) {
    const rows = await Promise.all(storesOf(context).slice(0, 15).map((id) => getStore(id, context.token, context.signal)));
    const describe = (store) => {
      const name = store.name || `Cửa hàng ${store.id}`;
      if (step.field === "phone") return store.phone ? `Số điện thoại của ${name}: ${store.phone}.` : `${name} chưa khai báo số điện thoại.`;
      if (step.field === "address") return store.address ? `${name} ở địa chỉ: ${store.address}.` : `${name} chưa khai báo địa chỉ.`;
      return `${name}${store.address ? `, địa chỉ ${store.address}` : ""}${store.phone ? `, điện thoại ${store.phone}` : ""}.`;
    };
    return rows.map(describe).join("\n");
  },

  async store_ranking(step, context) {
    if (context.role !== "admin") return DENIED_OTHER_STORES;
    const payload = await getStores(context.token, context.signal);
    const stores = Array.isArray(payload) ? payload : payload?.stores || payload?.data || [];
    const nameOf = (store) => store.name || `Cửa hàng ${store.id}`;
    const chosen = step.only
      ? stores.filter((store) => /^store \d+$/.test(step.only) ? `store ${store.id}` === step.only : normalize(`${store.name} ${store.address || ""}`).includes(step.only))
      : stores;
    if (!chosen.length) return `Tôi không tìm thấy chi nhánh bạn nhắc đến. Chuỗi hiện có: ${listing(stores.map(nameOf), 20)}.`;
    const range = await resolveRange(step.range, { ...context, storeId: "all", storeIds: stores.map((store) => store.id) });
    const period = range ? { from: range.from, to: range.to } : undefined;
    const staff = step.metric === "staff" ? await getStaffCounts(context.token, context.signal) : null;
    const value = async (id) => {
      if (step.metric === "staff") return Number(staff.find((row) => String(row.store_id) === String(id))?.staff_count || 0);
      if (step.metric === "products") return (await getProducts(id, context.token, context.signal)).length;
      if (step.metric === "customers" || step.metric === "vip") {
        const data = await getCustomerTypeCounts(id, context.token, context.signal);
        return Number((step.metric === "vip" ? data.customer_type_counts?.vip : data.customer_count) || 0);
      }
      const data = await getSummary(id, context.token, context.signal, period);
      return Number((step.metric === "orders" ? data.total_orders : data.total_revenue) || 0);
    };
    const rows = await Promise.all(chosen.map(async (store) => ({ name: nameOf(store), value: await value(store.id) })));
    const label = { revenue: "doanh thu", orders: "số đơn", customers: "số khách hàng", vip: "số khách VIP", staff: "số nhân viên", products: "số sản phẩm" }[step.metric];
    const when = ["revenue", "orders"].includes(step.metric) ? `, ${periodText(range)}` : "";
    if (step.only) return rows.map((row) => `${row.name}: ${label} ${num(row.value)}${when}.`).join(" ");
    rows.sort((a, b) => (step.ascending ? a.value - b.value : b.value - a.value));
    const total = rows.reduce((sum, row) => sum + row.value, 0);
    if (!total) return `Chưa chi nhánh nào có ${label}${when}.`;
    const shown = rows.slice(0, 5).map((row, i) => `${i + 1}. ${row.name}: ${num(row.value)}`);
    return `Chi nhánh có ${label} ${step.ascending ? "thấp" : "cao"} nhất là ${rows[0].name}${when}.\n${shown.join("\n")}\nToàn chuỗi (${rows.length} chi nhánh): ${num(total)}.`;
  },

  async stores(step, context) {
    if (context.role !== "admin") return "Chỉ tài khoản quản trị được xem danh sách chi nhánh của toàn chuỗi.";
    const payload = await getStores(context.token, context.signal);
    const rows = Array.isArray(payload) ? payload : payload?.stores || payload?.data || [];
    return `Chuỗi có ${rows.length} chi nhánh: ${listing(rows.map((row) => row.name || `Cửa hàng ${row.id}`), 30)}.`;
  },
};

async function collectCapability(queryProfile, { storeId, storeIds, token, signal }) {
  const step = queryProfile.capability;
  const context = { storeId, storeIds, token, signal, role: queryProfile.access?.role, metrics: {} };
  let text;
  try {
    text = storesOf(context).length ? await CAPABILITIES[step.id](step, context) : "Vui lòng chọn ít nhất một cửa hàng.";
    // Báo cáo bán hàng có thể cần thêm tổng số khách hiện tại.
    // Chỉ truy vấn số lượng, không lấy hồ sơ từng khách hàng.
    if (step.id === "sales" && queryProfile.intent === "summary" && queryProfile.metrics?.includes("customer_count")) {
      try {
        const counts = await Promise.all(storesOf(context).map((id) => getCustomerTypeCounts(id, token, signal)));
        const customerCount = counts.reduce((sum, item) => sum + Number(item?.customer_count || 0), 0);
        context.metrics.customer_count = customerCount;
        text += ` Hiện có ${num(customerCount)} khách hàng.`;
      } catch (error) {
        if (signal?.aborted) throw error;
        text += " Chưa lấy được aggregate số khách hàng hiện tại.";
      }
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    console.error(JSON.stringify({ event: "capability_error", capability: step.id, status: error.response?.status ?? null, code: error.code ?? null }));
    text = error.response?.status === 403 ? "Tài khoản của bạn không có quyền xem dữ liệu này." : "Hiện chưa lấy được dữ liệu từ hệ thống. Vui lòng thử lại sau.";
  }
  const data = { capability: step.id, answer: text };
  return { status: "ok", data, evidence: { source: `capability:${step.id}`, period: step.range?.label || "all", filters: { store_id: storeId }, metrics: context.metrics, records: [] }, metadata: { capability: step.id } };
}

// Facts for an open question: figures for the user, directions only for the model.
const sign = (now, then) => (then ? Math.sign(now - then) : null);
const moved = (name, direction) => (direction === null ? null : `${name} ${direction > 0 ? "tăng" : direction < 0 ? "giảm" : "không đổi"} so với kỳ trước.`);
async function insightFacts(insight, context, question) {
  const facts = [], directions = {};
  let text, remark, observations = {}, inventorySnapshot = null;
  if (insight.topic === "products") {
    const range = await resolveRange(insight.range || { relative: "last_days", days: 30 }, context);
    const previousRange = precedingEqualLengthRange(range);
    const products = await catalogue(context);
    const [sold, previousSold] = await Promise.all([productSales(context, range, products), previousRange ? productSales(context, previousRange, products) : Promise.resolve(null)]);
    const selling = sold.filter((item) => item.quantity > 0);
    const idle = Math.max(0, products.filter(isActive).length - selling.length);
    const top = [...selling].sort((a, b) => b.quantity - a.quantity).slice(0, 3);
    if (previousRange && previousSold) {
      const currentUnits = sold.reduce((total, item) => total + Number(item.quantity || 0), 0);
      const comparisonUnits = previousSold.reduce((total, item) => total + Number(item.quantity || 0), 0);
      observations.product_units_direction = { currentValue: currentUnits, comparisonValue: comparisonUnits,
        direction: currentUnits > comparisonUnits ? "increase" : currentUnits < comparisonUnits ? "decrease" : "stable",
        period: `${range.from}/${range.to}`, comparisonPeriod: `${previousRange.from}/${previousRange.to}` };
    }
    text = `${periodText(range)}: ${num(selling.length)} mặt hàng có bán, ${num(idle)} mặt hàng đang bán nhưng không có đơn.${top.length ? ` Bán chạy nhất: ${top.map((item) => `${item.name} (${num(item.quantity)})`).join(", ")}.` : ""}`;
    facts.push(selling.length ? "Có một vài mặt hàng bán chạy." : "Trong kỳ không có mặt hàng nào bán được.");
    if (idle > selling.length) facts.push("Phần lớn mặt hàng không có đơn nào.");
    remark = idle > selling.length ? "giữ đủ hàng bán chạy, xả hoặc ngừng nhập những món không có đơn." : "giữ đủ tồn cho các mặt hàng bán chạy.";
  } else if (insight.topic === "stock") {
    const products = (await catalogue(context)).filter((product) => isActive(product) && Number(product.is_deleted || 0) === 0);
    const known = products.filter((p) => stockOf(p) !== null);
    const out = known.filter((p) => stockOf(p) === 0).length, negative = known.filter((p) => stockOf(p) < 0).length, unknown = products.length - known.length;
    const positive = known.filter((p) => stockOf(p) > 0).length;
    inventorySnapshot = { active_product_count: products.length, zero_stock_product_count: out,
      unknown_stock_product_count: unknown, positive_stock_product_count: positive, negative_stock_product_count: negative };
    text = `Kho hiện có ${num(products.length)} mặt hàng đang kinh doanh: ${num(out)} có tồn bằng 0, ${num(unknown)} chưa có số liệu tồn (NULL), ${num(positive)} có tồn lớn hơn 0, ${num(negative)} có tồn âm cần xác minh.`;
    facts.push(out ? "Có mặt hàng có số tồn bằng 0." : "Không có mặt hàng nào có số tồn bằng 0.");
    if (unknown > 0) facts.push("NULL là chưa có số liệu tồn, không đồng nghĩa hết hàng.");
    if (negative > 0) facts.push("Có số tồn âm cần xác minh dữ liệu.");
    remark = "Không kết luận tồn thấp/cao hoặc đề xuất nhập hàng khi chưa có ngưỡng nghiệp vụ.";
  } else if (insight.topic === "staff") {
    text = `${await CAPABILITIES.staff_count({}, context)} ${await CAPABILITIES.employee_performance({ range: insight.range }, context)}`;
    facts.push("Store-level count of completed orders with completed_by attribution is available; individual employee identifiers are not included.");
    remark = "The data does not include shift schedules or workload targets, so individual performance and staffing conclusions are unsupported.";
  } else {
    const breakdown = await causeBreakdown(context, insight.range);
    if (!breakdown) return { text: "Chưa có dữ liệu bán hàng để phân tích.", facts, directions, remark: null };
    const { now, then } = breakdown;
    observations = commentaryObservations(breakdown, insight.topic);
    Object.assign(directions, { orders: sign(now.orders, then.orders), revenue: sign(now.revenue, then.revenue), buyers: sign(now.buyers, then.buyers), average: sign(now.average, then.average), cancelled: then.orders ? Math.sign(now.cancelled - then.cancelled) : null });
    text = causeText(breakdown, insight.why ? question : "");
    if (!insight.why) text = text.replace("\nĐây là đối chiếu số liệu, chưa khẳng định được nguyên nhân.", "").replace(/\n(Điểm đáng chú ý|Các chỉ số đo được)[^\n]*/, "");
    const customers = insight.topic === "customers";
    if (customers) {
      const types = await perStore(context, (id) => getCustomerTypeCounts(id, context.token, context.signal));
      const total = types.reduce((s, { data }) => s + Number(data.customer_count || 0), 0), vip = types.reduce((s, { data }) => s + Number(data.customer_type_counts?.vip || 0), 0);
      text += `\nTổng ${num(total)} khách, trong đó ${num(vip)} khách VIP.`;
      if (total && vip / total < 0.05) facts.push("Khách VIP chiếm rất ít, phần lớn là khách thường.");
    }
    if (!then.orders) facts.push("Kỳ trước không có đơn nào, vì vậy không được nói tăng hay giảm.");
    for (const line of [moved("Số đơn", directions.orders), moved("Doanh thu", directions.revenue), moved("Số khách mua", directions.buyers), moved("Giá trị mỗi đơn", directions.average)]) if (line) facts.push(line);
    if (now.orders && now.cancelled / now.orders > 0.2) facts.push("Tỷ lệ đơn bị hủy đang cao.");
    if (now.orders && now.orders < SMALL_SAMPLE) facts.push("Số đơn trong kỳ rất ít.");
    remark = now.orders && now.cancelled / now.orders > 0.2 ? "xem lại lý do hủy đơn trước, vì tỷ lệ hủy đang cao."
      : customers ? "chăm sóc khách đã từng mua và mời họ quay lại."
        : directions.average < 0 ? "gợi ý mua kèm hoặc combo để tăng giá trị mỗi đơn."
          : directions.orders < 0 ? "mời khách cũ quay lại và đẩy các mặt hàng bán chạy."
            : "giữ đủ hàng bán chạy và theo dõi tỷ lệ đơn hủy.";
  }
  return { text, facts, directions, remark, observations, inventorySnapshot };
}
async function collectInsight(queryProfile, { storeId, storeIds, token, signal }) {
  const context = { storeId, storeIds, token, signal, role: queryProfile.access?.role, metrics: {} };
  let insight;
  try {
    insight = storesOf(context).length ? await insightFacts(queryProfile.insight, context, queryProfile.question || "") : { text: "Vui lòng chọn ít nhất một cửa hàng.", facts: [], directions: {}, remark: null };
  } catch (error) {
    if (signal?.aborted) throw error;
    console.error(JSON.stringify({ event: "insight_error", status: error.response?.status ?? null, code: error.code ?? null }));
    return { status: "error", reason: "EVIDENCE_RETRIEVAL_ERROR", error, data: null, evidence: null };
  }
  return { status: "ok", data: { insight }, evidence: { source: `insight:${queryProfile.insight.topic}`, period: insight.inventorySnapshot ? "current_snapshot" : (queryProfile.insight.range?.label || "recent"), filters: { store_id: storeId }, metrics: { ...(insight.inventorySnapshot || {}), commentaryObservations: insight.observations || {}, ...(insight.inventorySnapshot ? { inventorySnapshot: insight.inventorySnapshot } : {}) }, records: [] }, metadata: { insight: queryProfile.insight.topic } };
}

async function collectEvidence({ queryProfile = {}, routePlan = {}, storeId, storeIds, token, evidenceInput, runtime = "production", signal }) {
  if (evidenceInput !== undefined && evidenceInput !== null) {
    return { status: "ok", data: evidenceInput, evidence: evidenceInput, metadata: { mode: "fixture" } };
  }
  if (queryProfile.unsupportedCapability === "ORDER_OLDEST_NOT_AVAILABLE") {
    return { status: "unsupported", reason: "ORDER_EXTREMA_API_UNAVAILABLE", data: null, evidence: null };
  }
  if (queryProfile.insight) return collectInsight(queryProfile, { storeId, storeIds, token, signal });
  if (queryProfile.capability) return collectCapability(queryProfile, { storeId, storeIds, token, signal });
  try {
    const resolved = await resolveDefaultPeriods(queryProfile, storeId, token, signal, storeIds);
    let effectiveStoreIds = storeIds;
    if (queryProfile.perStoreComparison && queryProfile.access?.role === "admin") {
      const payload = await getStores(token, signal);
      const rows = Array.isArray(payload) ? payload : (payload?.stores || payload?.data || []);
      effectiveStoreIds = rows.map((row) => Number(row.id ?? row.store_id)).filter(Number.isInteger);
      if (effectiveStoreIds.length) return collect({ intent: "revenue", storeId: "all", storeIds: effectiveStoreIds, token, signal, period: resolved.period, periods: [], rankBy: queryProfile.ranking?.rankBy, aggregation: queryProfile.aggregation, route: routePlan.route, perStoreComparison: true, runtime });
    }
    return collect({ withCustomerCount: queryProfile.intent === "summary" && (queryProfile.metrics || []).includes("customer_count"), intent: queryProfile.intent, storeId, storeIds: effectiveStoreIds, token, signal, period: resolved.period, periods: resolved.periods, rankBy: queryProfile.ranking?.rankBy, aggregation: queryProfile.aggregation, customerType: queryProfile.filters?.customer_type, customerHistory: queryProfile.customerHistory, route: routePlan.route, runtime });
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
  return `Tổng quan: ${data.total_orders || 0} đơn hàng, doanh thu ${Number(data.total_revenue || 0).toLocaleString("vi-VN")} VNĐ. Hôm nay ${data.today_orders || 0} đơn, doanh thu ${Number(data.today_revenue || 0).toLocaleString("vi-VN")} VNĐ. Tổng ${data.total_products || 0} sản phẩm.${data.customer_count === undefined ? "" : ` Hiện có ${Number(data.customer_count).toLocaleString("vi-VN")} khách hàng.`}`;
}

const baseAnswer = answer;
function summaryPeriodLabel(period) {
  if (typeof period === "string" && /^\d{4}-\d{2}$/.test(period)) return `tháng ${period.slice(5, 7)}/${period.slice(0, 4)}`;
  if (period === "current" || period == null) return "toàn bộ dữ liệu";
  if (period && typeof period === "object") {
    if (typeof period.label === "string" && period.label.trim()) return period.label;
    const render = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || "")) ? vn(String(value)) : String(value || "");
    if (period.from && period.to) return period.from === period.to ? `ngày ${render(period.from)}` : `từ ${render(period.from)} đến ${render(period.to)}`;
  }
  return String(period);
}
function summaryAnswer(data = {}) {
  const period = summaryPeriodLabel(data.report_period);
  const orderCount = data.total_orders == null ? null : Number(data.total_orders);
  const revenue = data.total_revenue == null ? null : Number(data.total_revenue);
  const daily = Array.isArray(data.daily_revenue) ? data.daily_revenue : [];
  const noTransactions = orderCount === 0 && revenue === 0 && daily.length === 0;
  let text;
  if (noTransactions) {
    text = `Không có dữ liệu giao dịch trong ${period}; doanh thu ${num(revenue)} và số đơn hàng ${num(orderCount)}.`;
  } else {
    const sales = [];
    if (Number.isFinite(revenue)) sales.push(`doanh thu ${num(revenue)}`);
    if (Number.isFinite(orderCount)) sales.push(`${num(orderCount)} đơn hàng`);
    if (!sales.length) sales.push("chưa có evidence doanh thu hoặc số đơn hàng");
    text = `Báo cáo tổng quan trong ${period}: ${sales.join("; ")}.`;
  }
  const snapshots = [];
  if (data.total_products != null && Number.isFinite(Number(data.total_products))) snapshots.push(`${num(data.total_products)} sản phẩm hiện có`);
  if (data.customer_count != null && Number.isFinite(Number(data.customer_count))) snapshots.push(`${num(data.customer_count)} khách hàng hiện có`);
  return snapshots.length ? `${text} Số liệu hiện tại: ${snapshots.join("; ")}.` : text;
}
function answerWithPrivacy(intent, data, profile = {}) {
  if (data?.capability) return data.answer;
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
  if (intent === "customers" && profile.operation === "type_distribution") {
    const counts = metricData.customer_type_counts;
    if (!counts || typeof counts !== "object" || Array.isArray(counts) || !Object.keys(counts).length) return "Evidence hi\u1ec7n ch\u01b0a c\u00f3 ph\u00e2n b\u1ed1 s\u1ed1 kh\u00e1ch h\u00e0ng theo lo\u1ea1i trong Store \u0111\u01b0\u1ee3c ch\u1ecdn.";
    const requested = Array.isArray(profile.distributionTypes) && profile.distributionTypes.length
      ? profile.distributionTypes
      : Object.keys(counts);
    const labels = { vip: "VIP", regular: "kh\u00e1ch h\u00e0ng th\u01b0\u1eddng", unknown: "ch\u01b0a ph\u00e2n lo\u1ea1i" };
    const parts = [];
    for (const type of requested) {
      const raw = counts[type];
      // A successful grouped aggregate omits categories with zero rows.
      const value = raw === undefined && ["vip", "regular"].includes(type) ? 0 : Number(raw);
      if (!Number.isFinite(value) || value < 0) return "Evidence ph\u00e2n b\u1ed1 lo\u1ea1i kh\u00e1ch h\u00e0ng kh\u00f4ng h\u1ee3p l\u1ec7; ch\u01b0a th\u1ec3 tr\u1ea3 s\u1ed1 li\u1ec7u.";
      parts.push((labels[type] || type) + " " + value.toLocaleString("vi-VN"));
    }
    return "Ph\u00e2n b\u1ed1 kh\u00e1ch h\u00e0ng theo lo\u1ea1i trong Store \u0111\u01b0\u1ee3c ch\u1ecdn: " + parts.join(", ") + ".";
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
  if (intent === "summary") return summaryAnswer(metricData);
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
module.exports = { DENIED_OTHER_STORES, getStore, getProductSales, getRecentOrders, getCategories, getStaffCounts, getEmployeePerformance, getEmployeeCompletions, aggregateEmployeeCompletionCount, collect, collectEvidence, resolveDefaultPeriods, getChainData, combineStoreData, mergeTopProducts, toEvidenceBundle, dailyRevenueSeries, addPeriodScopedClaimMetrics, getEvidence, getSummary, getRevenue, getDailyRevenue, getTopProducts, getOrders, getCustomers, getCustomerTypeCounts, getTopCustomers, getNewCustomers, getStores, getProducts, answer: answerWithPrivacy, buildRuleAnswer: answerWithPrivacy, load: loadMall, getMallEvidence, getEvidenceMall: getMallEvidence, answerFor: mallAnswerFor };
