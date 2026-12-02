import { getCurrentUser } from "../core/auth.js";
import api from "../core/api-client.js";

export { getCurrentUser };
export const getStaffCounts = () => api.get("/auth/staff-counts").then((response) => response.data);
export const getStoreStaff = (storeId) => {
  const id = Number(storeId);
  if (!Number.isInteger(id) || id <= 0) throw new Error("Mã cửa hàng không hợp lệ");
  return api.get(`/auth/stores/${id}/staff`).then((response) => response.data);
};
export const getStoreOrderCreators = (storeId) => {
  const id = Number(storeId);
  if (!Number.isInteger(id) || id <= 0) throw new Error("Mã cửa hàng không hợp lệ");
  return api.get(`/auth/stores/${id}/order-creators`).then((response) => response.data);
};
