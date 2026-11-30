const axios = require("axios");

const ORDER_SERVICE_URL = process.env.ORDER_SERVICE_URL;
const PRODUCT_SERVICE_URL = process.env.PRODUCT_SERVICE_URL;
const REPORT_TIME_ZONE = process.env.REPORT_TIME_ZONE || "Asia/Bangkok";

function formatReportDate(dateValue) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: REPORT_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(dateValue));
}

function summarizeOrders(orders) {
  return {
    order_count: orders.length,
    revenue: orders.reduce((sum, order) => sum + Number(order.total_price), 0),
  };
}

function calculateRevenueComparison(orders, currentFrom, currentTo, previousFrom, previousTo) {
  const inRange = (order, from, to) => {
    const date = formatReportDate(order.created_at);
    return (!from || date >= from) && (!to || date <= to);
  };
  const current = summarizeOrders(orders.filter((o) => inRange(o, currentFrom, currentTo)));
  const previous = summarizeOrders(orders.filter((o) => inRange(o, previousFrom, previousTo)));
  return {
    current: { ...current, from: currentFrom || null, to: currentTo || null },
    previous: { ...previous, from: previousFrom || null, to: previousTo || null },
    revenue_delta: current.revenue - previous.revenue,
    order_delta: current.order_count - previous.order_count,
  };
}

exports.calculateRevenueComparison = calculateRevenueComparison;

// Helper: lấy tất cả orders của store
async function fetchOrders(store_id, token) {
  const res = await axios.get(
    `${ORDER_SERVICE_URL}/orders?store_id=${store_id}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 5000,
    },
  );
  return res.data;
}

// Helper: lấy chi tiết 1 order
async function fetchOrderDetails(order_id, token) {
  const res = await axios.get(
    `${ORDER_SERVICE_URL}/orders/${order_id}/details`,
    {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 5000,
    },
  );
  return res.data;
}

async function fetchProductSalesAggregate(store_id, token) {
  const res = await axios.get(`${ORDER_SERVICE_URL}/orders/aggregate/product-sales`, {
    params: { store_id },
    headers: { Authorization: `Bearer ${token}` },
    timeout: 5000,
  });
  return res.data.product_sales || [];
}

async function fetchSummaryAggregate(store_id, token) {
  const res = await axios.get(`${ORDER_SERVICE_URL}/orders/aggregate/summary`, { params: { store_id }, headers: { Authorization: `Bearer ${token}` }, timeout: 5000 });
  return res.data;
}

// Helper: lấy tất cả products của store
async function fetchProducts(store_id, token) {
  const res = await axios.get(`${PRODUCT_SERVICE_URL}/${store_id}/products`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    timeout: 5000,
  });
  return res.data;
}

// GET REVENUE — tổng doanh thu + đếm đơn hàng
exports.getRevenue = async (store_id, token) => {
  const orders = await fetchOrders(store_id, token);

  const totalRevenue = orders.reduce((sum, order) => {
    return sum + Number(order.total_price);
  }, 0);

  return {
    store_id,
    total_orders: orders.length,
    total_revenue: totalRevenue,
  };
};

// GET DAILY REVENUE — doanh thu theo từng ngày
exports.getDailyRevenue = async (store_id, token) => {
  const orders = await fetchOrders(store_id, token);

  // Group theo ngày
  const dailyMap = {};

  for (const order of orders) {
    // Lấy ngày từ created_at
    const date = formatReportDate(order.created_at);

    if (!dailyMap[date]) {
      dailyMap[date] = {
        date,
        total_orders: 0,
        total_revenue: 0,
      };
    }

    dailyMap[date].total_orders += 1;
    dailyMap[date].total_revenue += Number(order.total_price);
  }

  // Sort theo ngày mới nhất
  const result = Object.values(dailyMap).sort(
    (a, b) => new Date(b.date) - new Date(a.date),
  );

  return result;
};

exports.getRevenueComparison = async (store_id, token, ranges) => {
  const orders = await fetchOrders(store_id, token);
  return {
    store_id,
    ...calculateRevenueComparison(orders, ranges.current_from, ranges.current_to, ranges.previous_from, ranges.previous_to),
  };
};

// GET TOP PRODUCTS — dùng order details thật ✅
exports.getTopProducts = async (store_id, limit = 5, token) => {
  if (!Number.isInteger(limit) || limit <= 0 || limit > 50) {
    throw new Error("limit must be between 1 and 50");
  }

  const productSales = await fetchProductSalesAggregate(store_id, token);

  // Lấy tên product từ product-service
  const products = await fetchProducts(store_id, token);
  const productMap = {};
  for (const p of products) {
    productMap[p.id] = p.name;
  }

  // Sort theo số lượng bán, lấy top N
  const result = productSales
    .sort((a, b) => b.total_quantity - a.total_quantity)
    .slice(0, limit)
    .map((p) => ({
      product_id: p.product_id,
      name: productMap[p.product_id] || "Unknown",
      total_quantity: p.total_quantity,
      total_revenue: p.total_revenue,
    }));

  return {
    store_id,
    top_products: result,
  };
};

// GET SUMMARY — tổng hợp tất cả
exports.getSummary = async (store_id, token) => {
  // Gọi song song để nhanh hơn
  const [aggregate, products] = await Promise.all([
    fetchSummaryAggregate(store_id, token),
    fetchProducts(store_id, token),
  ]);

  const totalRevenue = aggregate.total_revenue;

  // Doanh thu hôm nay
  const today = formatReportDate(new Date());
  const todayRow = aggregate.daily_revenue.find((row) => formatReportDate(row.date) === today);

  const todayRevenue = todayRow?.revenue || 0;

  return {
    store_id,
    total_orders: aggregate.total_orders,
    total_revenue: totalRevenue,
    today_orders: todayRow?.order_count || 0,
    today_revenue: todayRevenue,
    total_products: products.length,
    cause_analysis_evidence: {
      status_counts: aggregate.status_counts,
      daily_revenue: aggregate.daily_revenue,
    },
  };
};
