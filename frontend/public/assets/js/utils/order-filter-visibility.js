export function canFilterCancelledOrders(role) {
  return ["admin", "manager", "staff"].includes(String(role || "").toLowerCase());
}

export function shouldShowCompleterFilter(role) {
  return String(role || "").toLowerCase() !== "staff";
}

export function shouldShowStaffCreatorFilter(role) {
  return String(role || "").toLowerCase() === "staff";
}

export function matchesStaffCreatorFilter(order, userId, filter) {
  return filter !== "mine" || String(order.created_by) === String(userId);
}
