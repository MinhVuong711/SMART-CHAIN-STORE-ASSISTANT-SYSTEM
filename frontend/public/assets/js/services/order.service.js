import api from "../core/api-client.js";

const id = (value) => {
  if (!Number.isInteger(Number(value)) || Number(value) <= 0) throw new Error("Mã không hợp lệ");
  return Number(value);
};

export const getOrders = (storeId) => api.get(`/orders?store_id=${id(storeId)}`).then((response) => response.data);
export const getRecentOrders = (storeId, limit = 5) => {
  if (!Number.isInteger(Number(limit)) || Number(limit) < 1 || Number(limit) > 50) {
    throw new Error("limit không hợp lệ");
  }
  return api.get(`/orders?store_id=${id(storeId)}&limit=${Number(limit)}`).then((response) => response.data);
};
export const getOrderDetails = (orderId) => api.get(`/orders/${id(orderId)}/details`).then((response) => response.data);
export const createOrder = (payload) => api.post("/orders", payload).then((response) => response.data);
export const completeOrder = (orderId) => api.patch(`/orders/${id(orderId)}/complete`).then((response) => response.data);
