import assert from "node:assert/strict";
import { aggregateBranchData } from "../public/assets/js/utils/dashboard-aggregation.js";

const summary = (overrides = {}) => ({
  today_date: "2026-12-03",
  total_revenue: 100,
  total_orders: 2,
  today_revenue: 25,
  today_orders: 1,
  total_products: 4,
  top_products: [{ product_id: 1, name: "Product", total_quantity: 2, total_revenue: 25 }],
  cause_analysis_evidence: {
    daily_revenue: [
      { date: "2026-12-03", order_count: 1, revenue: 25 },
      { date: "2026-12-01", order_count: 1, revenue: 75 },
      { date: "2011-12-01", order_count: 9, revenue: 999 },
    ],
  },
  ...overrides,
});

const complete = aggregateBranchData([
  {
    storeId: 1,
    summaryResult: { status: "fulfilled", value: summary() },
    ordersResult: { status: "fulfilled", value: [{ id: 1, created_at: "2026-12-03" }] },
  },
  {
    storeId: 2,
    summaryResult: { status: "fulfilled", value: summary({ total_revenue: 50 }) },
    ordersResult: { status: "fulfilled", value: [] },
  },
]);

assert.equal(complete.summary.total_revenue, 150);
assert.equal(complete.summaryComplete, true);
assert.deepEqual(complete.daily.map((row) => row.date), [
  "2026-11-27",
  "2026-11-28",
  "2026-11-29",
  "2026-11-30",
  "2026-12-01",
  "2026-12-02",
  "2026-12-03",
]);
assert.equal(complete.daily[4].total_revenue, 150);
assert.equal(complete.daily[0].total_revenue, 0);

const partial = aggregateBranchData([
  {
    storeId: 1,
    summaryResult: { status: "fulfilled", value: summary() },
    ordersResult: { status: "fulfilled", value: [] },
  },
  {
    storeId: 2,
    summaryResult: { status: "rejected", reason: new Error("request failed") },
    ordersResult: { status: "fulfilled", value: [] },
  },
]);

assert.equal(partial.summary, null);
assert.equal(partial.summaryComplete, false);
assert.deepEqual(partial.daily, []);
assert.deepEqual(partial.top.top_products, []);
assert.deepEqual(partial.failedStoreIds, [2]);

const staffDashboard = aggregateBranchData([
  {
    storeId: 1,
    summaryResult: null,
    topProductsResult: {
      status: "fulfilled",
      value: {
        top_products: [{ product_id: 4, name: "Staff Store Product", total_quantity: "6", total_revenue: "90" }],
      },
    },
    ordersResult: { status: "fulfilled", value: [{ id: 3, created_at: "2026-12-03" }] },
  },
], { includeSummary: false });

assert.equal(staffDashboard.summary, null);
assert.equal(staffDashboard.summaryComplete, false);
assert.equal(staffDashboard.topProductsComplete, true);
assert.deepEqual(staffDashboard.top.top_products, [
  { product_id: 4, name: "Staff Store Product", total_quantity: 6, total_revenue: 90 },
]);
assert.deepEqual(staffDashboard.orders.map((order) => order.id), [3]);
assert.deepEqual(staffDashboard.failedStoreIds, []);

const staffTopProductsUnavailable = aggregateBranchData([
  {
    storeId: 1,
    summaryResult: null,
    topProductsResult: { status: "rejected", reason: new Error("request failed") },
    ordersResult: { status: "fulfilled", value: [] },
  },
], { includeSummary: false });
assert.equal(staffTopProductsUnavailable.topProductsComplete, false);
assert.deepEqual(staffTopProductsUnavailable.top.top_products, []);
assert.deepEqual(staffTopProductsUnavailable.topProductsFailedStoreIds, [1]);

const staffOrdersUnavailable = aggregateBranchData([
  {
    storeId: 1,
    summaryResult: null,
    ordersResult: { status: "rejected", reason: new Error("request failed") },
  },
], { includeSummary: false });

assert.deepEqual(staffOrdersUnavailable.failedStoreIds, [1]);
console.log("dashboard aggregation tests passed");
