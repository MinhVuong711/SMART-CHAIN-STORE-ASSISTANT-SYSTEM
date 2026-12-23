import api from "../core/api-client.js";

const id = (value) => {
  if (!Number.isInteger(Number(value)) || Number(value) <= 0) throw new Error("Mã không hợp lệ");
  return Number(value);
};

const validDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

export const getOrders = (storeId, period = {}, status = "") => {
  const { from, to } = period;
  if ((from && !validDate(from)) || (to && !validDate(to)) || (from && to && from > to)) {
    throw new Error("Khoảng ngày không hợp lệ");
  }
  if (status && !["pending_approval", "pending", "completed", "cancelled"].includes(status)) {
    throw new Error("Trạng thái đơn hàng không hợp lệ");
  }
  const params = { store_id: id(storeId) };
  if (from) params.from = from;
  if (to) params.to = to;
  if (status) params.status = status;
  return api.get("/orders", { params }).then((response) => response.data);
};
export const getRecentOrders = (storeId, limit = 5) => {
  if (!Number.isInteger(Number(limit)) || Number(limit) < 1 || Number(limit) > 50) {
    throw new Error("limit không hợp lệ");
  }
  return api.get(`/orders/recent?store_id=${id(storeId)}&limit=${Number(limit)}`).then((response) => response.data);
};
export const getOrderDetails = (orderId) => api.get(`/orders/${id(orderId)}/details`).then((response) => response.data);
export const createOrder = (payload) => api.post("/orders", payload).then((response) => response.data);
export const completeOrder = (orderId) => api.patch(`/orders/${id(orderId)}/complete`).then((response) => response.data);
export const approveOrder = (orderId) => api.patch(`/orders/${id(orderId)}/approve`).then((response) => response.data);
export const updateOrder = (orderId, payload) => api.put(`/orders/${id(orderId)}`, payload).then((response) => response.data);
export const cancelOrder = (orderId) => api.delete(`/orders/${id(orderId)}`).then((response) => response.data);
export const getApprovalSettings = () => api.get("/orders/approval-settings").then((response) => response.data);
export const approveOrderWithPin = (orderId, managerId, pin) => api
  .patch(`/orders/${id(orderId)}/approve-pin`, { manager_id: id(managerId), pin })
  .then((response) => response.data);
