// Tiện ích thuần cho màn Báo cáo chốt ca (chốt lúc 17:00).
export const SHIFT_CLOSE_HOUR = 17;

export const REPORT_STATUSES = {
  submitted: { label: "Chờ Admin duyệt", className: "report-status-submitted" },
  approved: { label: "Đã duyệt", className: "report-status-approved" },
  rejected: { label: "Bị từ chối", className: "report-status-rejected" },
  missing: { label: "Chưa gửi", className: "report-status-missing" },
};

// Hạn gửi phiếu ngày D: 12:00 ngày D+1 (khớp REPORT_DEADLINE_TIME của order-service).
export const REPORT_DEADLINE_HOUR = 12;

export function reportStatus(status) {
  return REPORT_STATUSES[status] || { label: status || "—", className: "" };
}

export function localDate(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  const pad = (number) => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function localMonth(value = new Date()) {
  return localDate(value).slice(0, 7);
}

// Trước 17:00 thì ca gần nhất đã chốt là của hôm qua; từ 17:00 là của hôm nay.
export function defaultReportDate(now = new Date()) {
  const date = new Date(now);
  if (date.getHours() < SHIFT_CLOSE_HOUR) date.setDate(date.getDate() - 1);
  return localDate(date);
}

export function reportDateLabel(value) {
  const [year, month, day] = String(value || "").slice(0, 10).split("-");
  return year && month && day ? `${day}/${month}/${year}` : "—";
}

export function dateTimeLabel(value) {
  if (!value) return "—";
  const date = new Date(String(value).replace(" ", "T"));
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("vi-VN");
}

export function shiftLabel(start, end) {
  const part = (value) => {
    const [datePart, timePart = ""] = String(value || "").split(" ");
    const [, month, day] = datePart.split("-");
    return `${timePart.slice(0, 5)} ${day}/${month}`;
  };
  return start && end ? `${part(start)} → ${part(end)}` : "—";
}

// Đơn Admin bỏ tick = đơn không được tính KPI (doanh thu vẫn tính).
// Đơn theo quy tắc cũ (legacy_rule) không bỏ tick được nên không bao giờ nằm trong danh sách.
export function excludedOrderIds(items, checkedIds) {
  const checked = new Set([...checkedIds].map(String));
  return items
    .filter((item) => !item.legacy_rule)
    .map((item) => Number(item.order_id))
    .filter((orderId) => !checked.has(String(orderId)));
}

// "2026-12-23 12:00:00" -> "12:00 23/12/2026"
export function deadlineLabel(value) {
  const [datePart, timePart = ""] = String(value || "").split(" ");
  const date = reportDateLabel(datePart);
  return date === "—" ? "—" : `${timePart.slice(0, 5)} ${date}`;
}

// "2026-12" -> "12/2026"
export function monthLabel(value) {
  const [year, month] = String(value || "").split("-");
  return year && month ? `${month}/${year}` : "—";
}

export function ratingStars(rating) {
  const value = Math.max(0, Math.min(5, Number(rating) || 0));
  return "★".repeat(value) + "☆".repeat(5 - value);
}
