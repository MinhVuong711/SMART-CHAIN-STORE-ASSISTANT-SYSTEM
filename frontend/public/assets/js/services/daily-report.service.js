import api from "../core/api-client.js";

const id = (value) => {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) throw new Error("Mã không hợp lệ");
  return parsed;
};

export const getDailyReportNotifications = () => api
  .get("/orders/daily-reports/notifications")
  .then((response) => response.data);
export const markDailyReportNotificationRead = (notificationId) => api
  .patch(`/orders/daily-reports/notifications/${id(notificationId)}/read`)
  .then((response) => response.data);
export const markAllDailyReportNotificationsRead = () => api
  .patch("/orders/daily-reports/notifications/read-all")
  .then((response) => response.data);
export const previewDailyReport = (date) => api
  .get("/orders/daily-reports/preview", { params: { date }, timeout: 20000 })
  .then((response) => response.data);
export const submitDailyReport = (reportDate, managerNote) => api
  .post("/orders/daily-reports", { report_date: reportDate, manager_note: managerNote }, { timeout: 20000 })
  .then((response) => response.data.report);
export const getDailyReports = ({ storeId, status, month } = {}) => {
  const params = {};
  if (storeId) params.store_id = id(storeId);
  if (status) params.status = status;
  if (month) params.month = month;
  return api.get("/orders/daily-reports", { params }).then((response) => response.data);
};
// KPI quản lý theo tháng và lịch sử theo tháng (storeId trống = mọi cửa hàng, chỉ Admin).
export const getManagerKpi = ({ storeId, month }) => {
  const params = { month };
  if (storeId) params.store_id = id(storeId);
  return api.get("/orders/daily-reports/kpi", { params }).then((response) => response.data);
};
export const getManagerKpiHistory = ({ storeId, months = 6, toMonth } = {}) => {
  const params = { months };
  if (storeId) params.store_id = id(storeId);
  if (toMonth) params.to_month = toMonth;
  return api.get("/orders/daily-reports/kpi/history", { params }).then((response) => response.data);
};
export const getDailyReport = (reportId) => api
  .get(`/orders/daily-reports/${id(reportId)}`)
  .then((response) => response.data.report);
export const approveDailyReport = (reportId, excludedOrderIds) => api
  .patch(`/orders/daily-reports/${id(reportId)}/approve`, { excluded_order_ids: excludedOrderIds })
  .then((response) => response.data.report);
export const rejectDailyReport = (reportId, reason) => api
  .patch(`/orders/daily-reports/${id(reportId)}/reject`, { reason })
  .then((response) => response.data.report);
export const rateDailyReport = (reportId, rating, comment) => api
  .patch(`/orders/daily-reports/${id(reportId)}/rate`, { rating, comment })
  .then((response) => response.data.report);

export function notifyDailyReportChanged() {
  window.dispatchEvent(new CustomEvent("daily-report:changed"));
}
