import api from "../core/api-client.js";

const validStoreId = (value) => {
  if (!Number.isInteger(Number(value)) || Number(value) <= 0) {
    throw new Error("Cửa hàng không hợp lệ");
  }
  return Number(value);
};

const validMonth = (month) => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new Error("Tháng không hợp lệ");
  }
  return month;
};

const validDate = (date) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
};

const reportParams = (storeId, period) => {
  const params = { store_id: validStoreId(storeId) };
  if (typeof period === "string" && period) {
    params.month = validMonth(period);
  } else if (period && typeof period === "object") {
    const { from, to } = period;
    if ((from && !validDate(from)) || (to && !validDate(to)) || (from && to && from > to)) {
      throw new Error("Khoảng ngày không hợp lệ");
    }
    if (from) params.from = from;
    if (to) params.to = to;
  }
  return params;
};

export const getRevenue = (storeId) => api.get("/analytics/revenue", {
  params: { store_id: validStoreId(storeId) },
}).then((response) => response.data);

export const getSummary = (storeId, period, topLimit = 5) => {
  if (!Number.isInteger(Number(topLimit)) || Number(topLimit) < 1 || Number(topLimit) > 50) {
    throw new Error("Số sản phẩm không hợp lệ");
  }
  return api.get("/analytics/summary", {
    params: { ...reportParams(storeId, period), top_limit: Number(topLimit) },
    timeout: 20000,
  }).then((response) => response.data);
};

export const getDailyRevenue = (storeId, month) => api.get("/analytics/revenue/daily", {
  params: reportParams(storeId, month),
}).then((response) => response.data);

export const getTopProducts = (storeId, limit = 5, month) => {
  if (!Number.isInteger(Number(limit)) || Number(limit) < 1 || Number(limit) > 50) {
    throw new Error("limit không hợp lệ");
  }
  return api.get("/analytics/top-products", {
    params: { ...reportParams(storeId, month), limit: Number(limit) },
  }).then((response) => response.data);
};

export const getEmployeePerformance = (storeId, month) => api.get("/analytics/employee-performance", {
  params: reportParams(storeId, month),
}).then((response) => response.data);

export const getTopCustomers = (storeId, month) => api.get("/analytics/top-customers", {
  params: reportParams(storeId, month),
}).then((response) => response.data);
