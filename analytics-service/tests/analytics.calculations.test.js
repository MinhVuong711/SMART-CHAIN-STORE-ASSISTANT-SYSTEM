const assert = require("assert");
const {
  calculateRevenueComparison,
  buildSummaryMetrics,
  buildTopProducts,
  buildEmployeePerformance,
  buildTopCustomers,
  monthDateRange,
} = require("../services/analytics.service");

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

const summary = buildSummaryMetrics({
  status_counts: { completed: 3, Completed: 1, cancelled: 1, pending: 2 },
  daily_revenue: [
    { date: "2026-01-03", order_count: 2, revenue: 150 },
    { date: "2026-01-02", order_count: 3, revenue: 200 },
    { date: "2026-01-01", order_count: 1, revenue: 50 },
  ],
}, [
  { id: 1, is_active: 1 },
  { id: 2, is_active: 0 },
  { id: 3 },
], [
  { product_id: 1 },
], new Date("2026-01-03T12:00:00Z"));
assert.strictEqual(summary.today_date, "2026-01-03");
assert.strictEqual(summary.yesterday_orders, 3);
assert.strictEqual(summary.yesterday_revenue, 200);
assert.strictEqual(summary.first_order_date, "2026-01-01");
assert.strictEqual(summary.latest_data_date, "2026-01-03");
assert.strictEqual(summary.period_days, 3);
assert.strictEqual(summary.products_active, 2);
assert.strictEqual(summary.products_inactive, 1);
assert.strictEqual(summary.products_with_orders, 1);
assert.strictEqual(summary.products_without_orders, 2);
assert.deepStrictEqual(summary.status_counts, { completed: 4, cancelled: 1, pending: 2 });
assert.deepStrictEqual(buildTopProducts(
  [{ id: 1, name: "Product One" }],
  [
    { product_id: 1, total_quantity: 3, total_revenue: 30 },
    { product_id: 2, total_quantity: 8, total_revenue: 80 },
  ],
  5,
), [
  { product_id: 2, name: "Unknown", total_quantity: 8, total_revenue: 80 },
  { product_id: 1, name: "Product One", total_quantity: 3, total_revenue: 30 },
]);
assert.deepStrictEqual(buildEmployeePerformance([
  { employee_id: 12, approved_orders: 4 },
  { employee_id: 11, approved_orders: 4 },
  { employee_id: 13, approved_orders: 9 },
  { employee_id: 99, approved_orders: 2 },
], [
  { id: 11, username: "ha-login", full_name: "Hà", role: "staff", employee_code: "staff_5_11" },
  { id: 12, username: "vuong-login", full_name: "Vương", role: "staff", employee_code: "staff_5_12" },
  { id: 13, username: "Admin", role: "admin", employee_code: "admin_global_13" },
]), {
  employees: [
    { employee_id: 11, employee_code: "staff_5_11", name: "Hà", role: "staff", approved_orders: 4 },
    { employee_id: 12, employee_code: "staff_5_12", name: "Vương", role: "staff", approved_orders: 4 },
  ],
  unmatched_approvals: 2,
});
assert.deepStrictEqual(monthDateRange("2024-02"), { from: "2024-02-01", to: "2024-02-29" });
assert.deepStrictEqual(monthDateRange("2026-04"), { from: "2026-04-01", to: "2026-04-30" });
assert.deepStrictEqual(monthDateRange(undefined), {});
assert.deepStrictEqual(buildTopCustomers([
  { id: 21, name: "Khách hàng Một" },
], [
  { customer_id: 21, completed_orders: 3, total_spent: 900 },
  { customer_id: 22, completed_orders: 1, total_spent: 250 },
]), [
  { rank: 1, customer_id: 21, name: "Khách hàng Một", completed_orders: 3, total_spent: 900 },
  { rank: 2, customer_id: 22, name: "Khách hàng #22", completed_orders: 1, total_spent: 250 },
]);
console.log("analytics calculation tests passed");
