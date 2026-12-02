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

const reportParams = (storeId, month) => ({
  store_id: validStoreId(storeId),
  ...(month ? { month: validMonth(month) } : {}),
});

export const getRevenue = (storeId) => api.get("/analytics/revenue", {
  params: { store_id: validStoreId(storeId) },
}).then((response) => response.data);

export const getSummary = (storeId, month) => api.get("/analytics/summary", {
  params: reportParams(storeId, month),
}).then((response) => response.data);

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
