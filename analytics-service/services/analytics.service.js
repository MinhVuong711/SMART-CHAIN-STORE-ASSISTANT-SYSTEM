const axios = require("axios");

const ORDER_SERVICE_URL = process.env.ORDER_SERVICE_URL;
const PRODUCT_SERVICE_URL = process.env.PRODUCT_SERVICE_URL;
const CUSTOMER_SERVICE_URL = process.env.CUSTOMER_SERVICE_URL || "http://localhost:3004";
const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || "http://localhost:3001";
const REPORT_TIME_ZONE = process.env.REPORT_TIME_ZONE || "Asia/Bangkok";

function formatReportDate(dateValue) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: REPORT_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(dateValue));
}

// Doanh thu chỉ tính đơn đã hoàn thành; số đơn vẫn đếm mọi đơn đã tạo.
function isCompleted(order) {
  return String(order.status || "").toLowerCase() === "completed";
}

function completedRevenue(orders) {
  return orders.reduce((sum, order) => (isCompleted(order) ? sum + Number(order.total_price) : sum), 0);
}

// Ngày ghi nhận doanh thu là ngày hoàn thành (khớp phiếu chốt ca); đơn cũ chưa có completed_at lấy ngày tạo.
function revenueDate(order) {
  return order.completed_at || order.created_at;
}

function calculateRevenueComparison(orders, currentFrom, currentTo, previousFrom, previousTo) {
  const inRange = (value, from, to) => {
    const date = formatReportDate(value);
    return (!from || date >= from) && (!to || date <= to);
  };
  const summarize = (from, to) => ({
    order_count: orders.filter((o) => inRange(o.created_at, from, to)).length,
    revenue: completedRevenue(orders.filter((o) => isCompleted(o) && inRange(revenueDate(o), from, to))),
  });
  const current = summarize(currentFrom, currentTo);
  const previous = summarize(previousFrom, previousTo);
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

function monthDateRange(month) {
  if (!month) return {};
  const [year, monthNumber] = month.split("-").map(Number);
  const finalDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(finalDay).padStart(2, "0")}` };
}

function periodDateRange(period) {
  if (typeof period === "string") return monthDateRange(period);
  if (!period || typeof period !== "object") return {};
  return {
    ...(period.from ? { from: period.from } : {}),
    ...(period.to ? { to: period.to } : {}),
  };
}

async function fetchProductSalesAggregate(store_id, token, period) {
  const res = await axios.get(`${ORDER_SERVICE_URL}/orders/aggregate/product-sales`, {
    params: { store_id, ...periodDateRange(period) },
    headers: { Authorization: `Bearer ${token}` },
    timeout: 15000,
  });
  return res.data.product_sales || [];
}

async function fetchSummaryAggregate(store_id, token, period) {
  const today = formatReportDate(new Date());
  const res = await axios.get(`${ORDER_SERVICE_URL}/orders/aggregate/summary`, {
    params: { store_id, today, yesterday: previousDate(today), ...periodDateRange(period) },
    headers: { Authorization: `Bearer ${token}` },
    timeout: 5000,
  });
  return res.data;
}

async function fetchTopCustomersAggregate(store_id, token, period) {
  const res = await axios.get(`${ORDER_SERVICE_URL}/orders/aggregate/top-customers`, {
    params: { store_id, ...periodDateRange(period) },
    headers: { Authorization: `Bearer ${token}` },
    timeout: 5000,
  });
  return res.data.top_customers || [];
}

async function fetchCustomer(customerId, token) {
  const res = await axios.get(`${CUSTOMER_SERVICE_URL}/customers/${customerId}`, {
    headers: { Authorization: `Bearer ${token}` },
    timeout: 5000,
  });
  return res.data;
}

async function fetchTopCustomers(purchases, token) {
  return Promise.all(purchases.map(async ({ customer_id: customerId }) => {
    try {
      return await fetchCustomer(customerId, token);
    } catch (error) {
      if (error.response?.status === 404) return null;
      throw error;
    }
  }));
}

async function fetchEmployeeApprovals(store_id, period, token) {
  const res = await axios.get(`${ORDER_SERVICE_URL}/orders/aggregate/employee-approvals`, {
    params: { store_id, ...periodDateRange(period) },
    headers: { Authorization: `Bearer ${token}` },
    timeout: 5000,
  });
  return res.data.approvals || [];
}

async function fetchStoreEmployees(store_id, token) {
  const res = await axios.get(`${AUTH_SERVICE_URL}/auth/stores/${store_id}/order-creators`, {
    headers: { Authorization: `Bearer ${token}` },
    timeout: 5000,
  });
  return Array.isArray(res.data) ? res.data : [];
}

function buildEmployeePerformance(approvals, identities) {
  const identityById = new Map(identities.map((identity) => [String(identity.id), identity]));
  let unmatchedApprovals = 0;
  const employees = [];

  for (const approval of approvals) {
    const employee = identityById.get(String(approval.employee_id));
    const approvedOrders = Number(approval.approved_orders) || 0;
    if (!employee) {
      unmatchedApprovals += approvedOrders;
      continue;
    }
    if (String(employee.role).toLowerCase() !== "staff") continue;
    employees.push({
      employee_id: Number(employee.id),
      employee_code: employee.employee_code || null,
      name: employee.full_name?.trim() || employee.username,
      role: employee.role,
      approved_orders: approvedOrders,
    });
  }

  employees.sort((a, b) => b.approved_orders - a.approved_orders || a.employee_id - b.employee_id);
  return { employees, unmatched_approvals: unmatchedApprovals };
}

exports.getEmployeePerformance = async (storeId, period, token) => {
  const [approvals, identities] = await Promise.all([
    fetchEmployeeApprovals(storeId, period, token),
    fetchStoreEmployees(storeId, token),
  ]);
  return {
    store_id: storeId,
    ...(typeof period === "string" ? { month: period } : periodDateRange(period)),
    ...buildEmployeePerformance(approvals, identities),
  };
};

exports.buildEmployeePerformance = buildEmployeePerformance;

function buildTopCustomers(customers, purchases) {
  const customerById = new Map(customers.map((customer) => [String(customer.id), customer]));
  return purchases.map((purchase, index) => {
    const customer = customerById.get(String(purchase.customer_id));
    return {
      rank: index + 1,
      customer_id: Number(purchase.customer_id),
      name: customer?.name || `Khách hàng #${purchase.customer_id}`,
      completed_orders: Number(purchase.completed_orders) || 0,
      total_spent: Number(purchase.total_spent) || 0,
    };
  });
}

exports.getTopCustomers = async (storeId, period, token) => {
  const purchases = await fetchTopCustomersAggregate(storeId, token, period);
  const customers = await fetchTopCustomers(purchases, token);
  return {
    store_id: storeId,
    ...(typeof period === "string" ? { month: period } : periodDateRange(period)),
    top_customers: buildTopCustomers(customers.filter(Boolean), purchases),
  };
};

exports.buildTopCustomers = buildTopCustomers;
exports.monthDateRange = monthDateRange;

// Helper: lấy tất cả products của store
async function fetchProducts(store_id, token) {
  const res = await axios.get(`${PRODUCT_SERVICE_URL}/${store_id}/products`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    timeout: 5000,
  });
  return res.data;
}

function buildTopProducts(products, productSales, limit) {
  const productMap = new Map(products.map((product) => [String(product.id), product.name]));
  return [...productSales]
    .sort((a, b) => Number(b.total_quantity) - Number(a.total_quantity))
    .slice(0, limit)
    .map((product) => ({
      product_id: product.product_id,
      name: productMap.get(String(product.product_id)) || "Unknown",
      total_quantity: product.total_quantity,
      total_revenue: product.total_revenue,
    }));
}

// GET REVENUE — tổng doanh thu + đếm đơn hàng
exports.getRevenue = async (store_id, token) => {
  const orders = await fetchOrders(store_id, token);

  const totalRevenue = completedRevenue(orders);

  return {
    store_id,
    total_orders: orders.length,
    total_revenue: totalRevenue,
  };
};

// GET DAILY REVENUE — doanh thu theo từng ngày
exports.getDailyRevenue = async (store_id, token, period) => {
  const aggregate = await fetchSummaryAggregate(store_id, token, period);
  return (aggregate.daily_revenue || []).map((row) => ({
    date: formatReportDate(row.date),
    order_count: Number(row.order_count),
    total_orders: Number(row.order_count),
    revenue: Number(row.revenue),
    total_revenue: Number(row.revenue),
  }));
};

exports.getRevenueComparison = async (store_id, token, ranges) => {
  const orders = await fetchOrders(store_id, token);
  return {
    store_id,
    ...calculateRevenueComparison(orders, ranges.current_from, ranges.current_to, ranges.previous_from, ranges.previous_to),
  };
};

// GET TOP PRODUCTS — dùng order details thật ✅
exports.getTopProducts = async (store_id, limit = 5, token, period) => {
  if (!Number.isInteger(limit) || limit <= 0 || limit > 50) {
    throw new Error("limit must be between 1 and 50");
  }

  const productSales = await fetchProductSalesAggregate(store_id, token, period);

  const products = await fetchProducts(store_id, token);

  return {
    store_id,
    top_products: buildTopProducts(products, productSales, limit),
  };
};

function dateOnly(value) {
  return formatReportDate(value);
}

function previousDate(value) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function buildSummaryMetrics(aggregate, products, productSales, now = new Date()) {
  const today = dateOnly(now);
  const yesterday = previousDate(today);
  const statusCounts = Object.entries(aggregate.status_counts || {}).reduce((counts, [status, count]) => {
    const key = String(status || "unknown").trim().toLowerCase() || "unknown";
    counts[key] = (counts[key] || 0) + (Number(count) || 0);
    return counts;
  }, {});
  const daily = (aggregate.daily_revenue || [])
    .map((row) => ({ ...row, date: dateOnly(row.date) }))
    .sort((a, b) => b.date.localeCompare(a.date));
  const dailyByDate = new Map(daily.map((row) => [row.date, row]));
  const latest = daily[0] || null;
  const first = daily.at(-1) || null;
  const knownProducts = new Set(products.map((product) => String(product.id)));
  const soldProducts = new Set(
    productSales
      .map((row) => String(row.product_id))
      .filter((id) => knownProducts.has(id)),
  );
  const activeProducts = products.filter((product) => product.is_active == null || Number(product.is_active) !== 0).length;
  const rangeDays = first && latest
    ? Math.floor((Date.parse(`${latest.date}T00:00:00Z`) - Date.parse(`${first.date}T00:00:00Z`)) / 86400000) + 1
    : 0;

  return {
    today_date: today,
    yesterday_date: yesterday,
    yesterday_orders: Number(aggregate.yesterday_orders ?? dailyByDate.get(yesterday)?.order_count) || 0,
    yesterday_revenue: Number(aggregate.yesterday_revenue ?? dailyByDate.get(yesterday)?.revenue) || 0,
    first_order_date: first?.date || null,
    latest_data_date: latest?.date || null,
    latest_data_orders: latest?.order_count || 0,
    latest_data_revenue: latest?.revenue || 0,
    period_days: rangeDays,
    products_active: activeProducts,
    products_inactive: products.length - activeProducts,
    products_with_orders: soldProducts.size,
    products_without_orders: products.length - soldProducts.size,
    status_counts: statusCounts,
    daily_revenue: daily,
  };
}

// GET SUMMARY — tổng hợp tất cả
exports.getSummary = async (store_id, token, period, topLimit = 5) => {
  const [aggregate, products, productSales] = await Promise.all([
    fetchSummaryAggregate(store_id, token, period),
    fetchProducts(store_id, token),
    fetchProductSalesAggregate(store_id, token, period),
  ]);

  const details = buildSummaryMetrics(aggregate, products, productSales);
  const todayRow = details.daily_revenue.find((row) => row.date === details.today_date);

  return {
    store_id,
    total_orders: aggregate.total_orders,
    total_revenue: aggregate.total_revenue,
    today_orders: Number(aggregate.today_orders ?? todayRow?.order_count) || 0,
    today_revenue: Number(aggregate.today_revenue ?? todayRow?.revenue) || 0,
    total_products: products.length,
    top_products: buildTopProducts(products, productSales, topLimit),
    ...details,
    cause_analysis_evidence: {
      status_counts: details.status_counts,
      daily_revenue: aggregate.daily_revenue,
    },
  };
};

exports.buildSummaryMetrics = buildSummaryMetrics;
exports.buildTopProducts = buildTopProducts;
