const roleLabels = {
  admin: "Admin",
  manager: "Manager",
  staff: "Staff",
};

export function orderCompleterDisplay(order, completer) {
  const completedById = order.completed_by;
  const role = String(completer?.role || order.completed_by_role || "").toLowerCase();
  const fallbackName = role === "admin"
    ? "Quản trị viên"
    : role === "manager" ? "Quản lý cửa hàng"
    : completedById == null ? "Chưa xác định" : `Người dùng #${completedById}`;

  return {
    name: completer?.full_name?.trim() || completer?.username || fallbackName,
    role: roleLabels[role] || (completedById == null ? "Chưa ghi nhận" : "Không xác định"),
    employeeCode: completer?.employee_code || "Chưa xác định",
  };
}
