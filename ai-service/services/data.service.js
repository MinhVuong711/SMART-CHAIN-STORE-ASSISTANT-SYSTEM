const axios = require("axios");

const ORDER_SERVICE_URL = process.env.ORDER_SERVICE_URL;
const PRODUCT_SERVICE_URL = process.env.PRODUCT_SERVICE_URL;
const CUSTOMER_SERVICE_URL = process.env.CUSTOMER_SERVICE_URL;
const ANALYTICS_SERVICE_URL = process.env.ANALYTICS_SERVICE_URL;

function toEvidenceBundle(source, period, filters, payload) {
  const records = Array.isArray(payload) ? payload : (payload?.records || payload?.top_products || []);
  const metrics = {};
  if (Array.isArray(payload)) {
    if (payload.every((row) => row && row.total_revenue !== undefined)) {
      metrics.total_revenue = payload.reduce((sum, row) => sum + Number(row.total_revenue || 0), 0);
      metrics.total_orders = payload.reduce((sum, row) => sum + Number(row.total_orders || row.order_count || 0), 0);
      if (payload.length > 1) {
        const first = Number(payload[0].total_revenue || 0);
        const last = Number(payload[payload.length - 1].total_revenue || 0);
        metrics.revenue_growth = first === 0 ? null : (last - first) / Math.abs(first);
      }
    } else if (payload.every((row) => row && row.customer_id !== undefined)) {
      metrics.customer_count = new Set(payload.map((row) => row.customer_id)).size;
    } else {
      metrics.total_orders = payload.length;
      metrics.status_counts = payload.reduce((counts, row) => {
        const status = row.status || "unknown";
        counts[status] = (counts[status] || 0) + 1;
        return counts;
      }, {});
    }
  } else if (payload && typeof payload === "object") {
    if (payload.total_revenue !== undefined) metrics.total_revenue = Number(payload.total_revenue);
    if (payload.total_orders !== undefined) metrics.total_orders = Number(payload.total_orders);
    if (payload.total_products !== undefined) metrics.total_products = Number(payload.total_products);
    if (payload.top_products !== undefined) metrics.top_products = payload.top_products;
    if (payload.customer_count !== undefined) metrics.customer_count = Number(payload.customer_count);
    if (payload.current && payload.previous && payload.current.revenue !== undefined && payload.previous.revenue !== undefined) {
      metrics.revenue_growth = payload.previous.revenue === 0 ? null : (payload.current.revenue - payload.previous.revenue) / Math.abs(payload.previous.revenue);
    }
    if (payload.cause_analysis_evidence) metrics.cause_analysis_evidence = payload.cause_analysis_evidence;
  }
  return { source, period, filters, metrics, records };
}

exports.toEvidenceBundle = toEvidenceBundle;

exports.getEvidence = async (intent, store_id, token, signal) => {
  let payload;
  if (intent === "revenue") payload = await exports.getRevenue(store_id, token, signal);
  else if (intent === "revenue_daily") payload = await exports.getDailyRevenue(store_id, token, signal);
  else if (intent === "top_products") payload = await exports.getTopProducts(store_id, token, signal);
  else if (intent === "orders") payload = await exports.getOrders(store_id, token, signal);
  else if (intent === "customers") payload = await exports.getCustomers(store_id, token, signal);
  else payload = await exports.getSummary(store_id, token, signal);
  return toEvidenceBundle(intent === "orders" || intent === "customers" ? intent : "analytics", "current", { store_id }, payload);
};

// Lấy summary từ analytics service
exports.getSummary = async (store_id, token, signal) => {
  const res = await axios.get(
    `${ANALYTICS_SERVICE_URL}/analytics/summary?store_id=${store_id}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 15000,
      signal,
    },
  );
  return res.data;
};

// Lấy doanh thu
exports.getRevenue = async (store_id, token, signal) => {
  const res = await axios.get(
    `${ANALYTICS_SERVICE_URL}/analytics/revenue?store_id=${store_id}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 5000,
      signal,
    },
  );
  return res.data;
};

// Lấy doanh thu theo ngày
exports.getDailyRevenue = async (store_id, token, signal) => {
  const res = await axios.get(
    `${ANALYTICS_SERVICE_URL}/analytics/revenue/daily?store_id=${store_id}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 5000,
      signal,
    },
  );
  return res.data;
};

// Lấy top sản phẩm
exports.getTopProducts = async (store_id, token, signal, limit = 5) => {
  const res = await axios.get(
    `${ANALYTICS_SERVICE_URL}/analytics/top-products?store_id=${store_id}&limit=${limit}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 5000,
      signal,
    },
  );
  return res.data;
};

// Lấy danh sách orders
exports.getOrders = async (store_id, token, signal) => {
  const res = await axios.get(
    `${ORDER_SERVICE_URL}/orders?store_id=${store_id}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 5000,
      signal,
    },
  );
  return res.data;
};

// Lấy danh sách customers
exports.getCustomers = async (store_id, token, signal) => {
  const res = await axios.get(
    `${CUSTOMER_SERVICE_URL}/customers?store_id=${store_id}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 5000,
      signal,
    },
  );
  return res.data;
};

// Lấy danh sách products
exports.getProducts = async (store_id, token, signal) => {
  const res = await axios.get(`${PRODUCT_SERVICE_URL}/${store_id}/products`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    timeout: 5000,
    signal,
  });
  return res.data;
};
