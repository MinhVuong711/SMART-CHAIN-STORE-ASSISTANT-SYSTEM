import { getCurrentUser } from "../core/auth.js";
import api from "../core/api-client.js";

export { getCurrentUser };
export const getLoginSupportEmail = () => api
  .get("/auth/support-contact")
  .then((response) => response.data.email);
const id = (value) => {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) throw new Error("ID không hợp lệ");
  return parsed;
};

export const getStaffCounts = () => api.get("/auth/staff-counts").then((response) => response.data);
export const getStoreStaff = (storeId) => {
  const id = Number(storeId);
  if (!Number.isInteger(id) || id <= 0) throw new Error("Mã cửa hàng không hợp lệ");
  return api.get(`/auth/stores/${id}/staff`).then((response) => response.data);
};
export const getStoreManagers = (storeId) => {
  const id = Number(storeId);
  if (!Number.isInteger(id) || id <= 0) throw new Error("Mã cửa hàng không hợp lệ");
  return api.get(`/auth/stores/${id}/managers`).then((response) => response.data);
};
export const getStoreOrderCreators = (storeId) => {
  const id = Number(storeId);
  if (!Number.isInteger(id) || id <= 0) throw new Error("Mã cửa hàng không hợp lệ");
  return api.get(`/auth/stores/${id}/order-creators`).then((response) => response.data);
};
export const getEmployees = (storeId) => {
  const query = storeId ? `?store_id=${encodeURIComponent(id(storeId))}` : "";
  return api.get(`/auth/employees${query}`).then((response) => response.data.employees);
};
export const getEmployee = (employeeId) => api
  .get(`/auth/employees/${id(employeeId)}`)
  .then((response) => response.data.employee);
export const getMyProfile = () => api.get("/auth/profile").then((response) => response.data.profile);
export const changePassword = (currentPassword, newPassword) => api
  .patch("/auth/change-password", {
    current_password: currentPassword,
    new_password: newPassword,
  })
  .then((response) => response.data);
export const updateMyProfile = (payload) => api.patch("/auth/profile", payload).then((response) => response.data);
export const updateEmployee = (employeeId, payload) => api
  .patch(`/auth/employees/${id(employeeId)}`, payload)
  .then((response) => response.data);
export const createAccount = (payload) => api.post("/auth/accounts", payload).then((response) => response.data);
export const updateAccount = (accountId, payload) => api
  .patch(`/auth/accounts/${id(accountId)}`, payload)
  .then((response) => response.data);
export const deleteAccount = (accountId) => api
  .delete(`/auth/accounts/${id(accountId)}`)
  .then((response) => response.data);
export const getApprovalPinStatus = (employeeId) => api
  .get(`/auth/employees/${id(employeeId)}/approval-pin`)
  .then((response) => response.data);
// Xem lại mã PIN: bắt buộc gửi kèm mật khẩu đăng nhập của người xem.
export const revealApprovalPin = (employeeId, password) => api
  .post(`/auth/employees/${id(employeeId)}/approval-pin/reveal`, { password })
  .then((response) => response.data);
export const setApprovalPin = (employeeId, pin) => api
  .put(`/auth/employees/${id(employeeId)}/approval-pin`, { pin })
  .then((response) => response.data);
