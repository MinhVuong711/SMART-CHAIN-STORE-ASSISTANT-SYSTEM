// Ngưỡng đơn ngoại lệ (khớp ORDER_APPROVAL_THRESHOLD mặc định của order-service).
export const ORDER_APPROVAL_THRESHOLD = 10000000;

export function staffOrderNeedsApproval(role, total, threshold = ORDER_APPROVAL_THRESHOLD) {
  return String(role || "").toLowerCase() === "staff" && Number(total) > Number(threshold);
}

// Thao tác nhân viên được làm trên một đơn: chỉ với đơn do chính mình tạo.
export function staffOrderActions(order, user) {
  const status = String(order?.status || "").toLowerCase();
  const isOwnStaffOrder = String(user?.role || "").toLowerCase() === "staff"
    && String(order?.created_by) === String(user?.id);
  return {
    canComplete: isOwnStaffOrder && status === "pending",
    canRequestPinApproval: isOwnStaffOrder && status === "pending_approval",
  };
}
