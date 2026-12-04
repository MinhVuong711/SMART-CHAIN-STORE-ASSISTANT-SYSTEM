export function orderStatusLabel(status) {
  const normalized = String(status || "").toLowerCase();
  if (normalized === "pending") return "Chờ xử lý";
  if (normalized === "completed") return "Hoàn thành";
  if (normalized === "cancelled" || normalized === "canceled") return "Đã hủy";
  return status || "—";
}

export function orderStatusClass(status) {
  const normalized = String(status || "").toLowerCase();
  if (normalized === "completed") return "completed";
  if (normalized === "pending") return "status-pending";
  return "";
}
