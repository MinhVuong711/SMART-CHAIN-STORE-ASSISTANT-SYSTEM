function time(value) {
  const parsed = value ? Date.parse(value) : Number.NaN;
  return Number.isNaN(parsed) ? null : parsed;
}

export function sortOrders(orders, sortOrder = "created-desc") {
  const parsed = new Map(orders.map((order) => [order, {
    createdAt: time(order.created_at),
    completedAt: time(order.completed_at),
    id: Number(order.id),
  }]));
  const compareCreatedAt = (left, right) => {
    const leftOrder = parsed.get(left);
    const rightOrder = parsed.get(right);
    return (rightOrder.createdAt ?? 0) - (leftOrder.createdAt ?? 0)
      || rightOrder.id - leftOrder.id;
  };

  return [...orders].sort((left, right) => {
    if (!sortOrder || sortOrder === "created-desc") return compareCreatedAt(left, right);

    const leftTime = parsed.get(left).completedAt;
    const rightTime = parsed.get(right).completedAt;
    if (leftTime === null && rightTime !== null) return 1;
    if (leftTime !== null && rightTime === null) return -1;
    if (leftTime !== null && rightTime !== null && leftTime !== rightTime) {
      return sortOrder === "completed-asc" ? leftTime - rightTime : rightTime - leftTime;
    }
    return compareCreatedAt(left, right);
  });
}
