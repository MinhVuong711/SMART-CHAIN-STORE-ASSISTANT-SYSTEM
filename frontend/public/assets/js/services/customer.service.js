import api from "../core/api-client.js";

const id = (value) => {
  if (!Number.isInteger(Number(value)) || Number(value) <= 0) {
    throw new Error("Mã khách hàng không hợp lệ");
  }
  return Number(value);
};

const validDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

export const getCustomers = (storeId) => api.get(
  storeId ? `/customers?store_id=${id(storeId)}` : "/customers",
).then((response) => response.data);

export const getCustomerPurchaseQuantities = (storeId, period = {}) => {
  const { from, to } = period;
  if ((from && !validDate(from))
    || (to && !validDate(to))
    || (from && to && from > to)) {
    throw new Error("Khoảng ngày không hợp lệ");
  }
  return api.get("/orders/aggregate/customer-purchases", {
    params: {
      ...(storeId ? { store_id: id(storeId) } : {}),
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
    },
    timeout: 15000,
  }).then((response) => response.data.purchase_quantities);
};

export const getCustomerById = (customerId) => api.get(`/customers/${id(customerId)}`)
  .then((response) => response.data);

export const createCustomer = (payload) => api.post("/customers", payload)
  .then((response) => response.data);

export const updateCustomer = (customerId, payload) => api.put(
  `/customers/${id(customerId)}`,
  payload,
).then((response) => response.data);

export const deleteCustomer = (customerId) => api.delete(`/customers/${id(customerId)}`)
  .then((response) => response.data);

export const getCustomerHistory = (customerId, storeId) => api.get(
  `/orders/customers/${id(customerId)}/history`,
  { params: storeId ? { store_id: id(storeId) } : {} },
).then((response) => response.data.history);
