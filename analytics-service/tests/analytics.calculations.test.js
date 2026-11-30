const assert = require("assert");
const { calculateRevenueComparison } = require("../services/analytics.service");

const orders = [
  { created_at: "2026-01-02T10:00:00Z", total_price: 100, status: "completed" },
  { created_at: "2026-01-03T10:00:00Z", total_price: 50, status: "pending" },
  { created_at: "2025-12-02T10:00:00Z", total_price: 80, status: "completed" },
];
const result = calculateRevenueComparison(orders, "2026-01-01", "2026-01-31", "2025-12-01", "2025-12-31");
assert.deepStrictEqual(result.current, { order_count: 2, revenue: 150, from: "2026-01-01", to: "2026-01-31" });
assert.deepStrictEqual(result.previous, { order_count: 1, revenue: 80, from: "2025-12-01", to: "2025-12-31" });
assert.strictEqual(result.revenue_delta, 70);
assert.strictEqual(result.order_delta, 1);
console.log("analytics calculation tests passed");
