const assert = require("assert");
const axios = require("axios");
process.env.ORDER_SERVICE_URL = "http://127.0.0.1:3003";
const sisd = require("../services/sisd.service");
const router = require("../services/pareto-router.service");
const evidence = require("../services/evidence-orchestration.service");
const ai = require("../services/ai.service");

const run = async () => {
  assert.strictEqual(evidence.aggregateEmployeeCompletionCount({ completions: [
    { employee_id: 71, completed_orders: 5 },
    { employee_id: 92, completed_orders: 2 },
  ] }), 7, "the contract sums completed_by groups without carrying employee identifiers forward");
  assert.strictEqual(evidence.aggregateEmployeeCompletionCount({ completions: [] }), 0);
  assert.throws(() => evidence.aggregateEmployeeCompletionCount({ completions: [{ completed_orders: -1 }] }), /EMPLOYEE_COMPLETIONS_COUNT_INVALID/);
  assert.throws(() => evidence.aggregateEmployeeCompletionCount({ completions: [{ completed_orders: "unknown" }] }), /EMPLOYEE_COMPLETIONS_COUNT_INVALID/);
  assert.throws(() => evidence.aggregateEmployeeCompletionCount({}), /EMPLOYEE_COMPLETIONS_SCHEMA_INVALID/);

  const question = "Có bao nhiêu đơn nhân viên hoàn tất?";
  const user = { role: "admin", access: { role: "admin", allowAI: true, allowCrossStore: true, allowedStoreIds: [1] } };
  const profile = sisd.analyze({ question, user, storeId: 1 }).profile;
  assert.strictEqual(profile.capability?.id, "employee_completion_count");
  assert.strictEqual(profile.intent, "orders");

  const originalGet = axios.get;
  const requests = [];
  axios.get = async (url) => {
    requests.push(String(url));
    const storeId = new URL(String(url)).searchParams.get("store_id");
    return { data: { store_id: Number(storeId), completions: storeId === "2"
      ? [{ employee_id: 103, completed_orders: 1 }]
      : [{ employee_id: 71, completed_orders: 5 }, { employee_id: 92, completed_orders: 2 }] } };
  };
  try {
    const result = await ai.runPipeline({ question, user, storeId: 1, token: "fixture-only" });
    assert.strictEqual(result.routePlan.route, "RULE");
    assert.strictEqual(result.queryProfile.capability.id, "employee_completion_count");
    assert.strictEqual(result.evidenceBundle.metrics.employee_completed_order_count, 7);
    assert.ok(result.answer.includes("7"));
    assert.ok(result.answer.includes("completed_by") === false);
    assert.ok(!/71|92/.test(result.answer), "employee identifiers must not appear in the answer");
    assert.strictEqual(result.draftResponse, null, "this deterministic count must not invoke the model");
    assert.strictEqual(result.verifiedResponse.status, "NOT_APPLICABLE", "RULE responses do not claim Module 6 ran");
    assert.strictEqual(requests.length, 1);
    assert.ok(requests[0].includes("/orders/aggregate/employee-completions?store_id=1"));

    const store2User = { role: "manager", access: { role: "manager", allowAI: true, allowCrossStore: false, allowedStoreIds: [2] } };
    const periodResult = await ai.runPipeline({ question: "Có bao nhiêu đơn nhân viên hoàn tất trong tháng 11/2011?", user: store2User, storeId: 2, token: "fixture-only" });
    assert.strictEqual(periodResult.routePlan.route, "RULE");
    assert.strictEqual(periodResult.evidenceBundle.metrics.employee_completed_order_count, 1);
    assert.ok(periodResult.answer.includes("1"));
    assert.ok(requests[1].includes("store_id=2") && requests[1].includes("from=2011-11-01") && requests[1].includes("to=2011-11-30"), "requested Store and period must reach the scoped aggregate API");
  } finally {
    axios.get = originalGet;
  }

  const ranked = sisd.analyze({ question: "Nhân viên nào hoàn tất nhiều đơn nhất?", user, storeId: 1 }).profile;
  assert.strictEqual(ranked.capability, undefined, "the aggregate count must not be substituted for an individual ranking");
  assert.match(ranked.controlAnswer || "", /xếp hạng nhân viên/);

  const plan = sisd.analyze({ question: "Gợi ý kế hoạch kinh doanh tuần tới", user, storeId: 1 }).profile;
  assert.strictEqual(plan.capability?.id, "action_plan");
  assert.strictEqual(plan.requiresPlanning, false, "supported action plans stay on the deterministic capability path");
  assert.strictEqual(router.plan({ queryProfile: plan }).route, "RULE", "do not force deterministic planning into the LLM dataset");

  const originalPlanGet = axios.get;
  const planRequests = [];
  axios.get = async (url) => {
    const path = String(url);
    planRequests.push(path);
    if (path.includes("/analytics/summary")) return { data: { latest_data_date: "2024-06-30", total_orders: 20, total_revenue: 1000, status_counts: {} } };
    if (path.endsWith("/1/products")) return { data: [{ id: 10, name: "Product A", is_active: 1, stock_quantity: 2 }] };
    if (path.includes("/orders/aggregate/product-sales")) return { data: { product_sales: [{ product_id: 10, total_quantity: 30, total_revenue: 500 }] } };
    if (path.includes("/orders?") && path.includes("status=cancelled")) return { data: [] };
    throw new Error("Unexpected fixture endpoint");
  };
  try {
    const planQuestion = "Đề xuất bổ sung hàng bán chạy tuần tới";
    const planResult = await ai.runPipeline({ question: planQuestion, user, storeId: 1, token: "fixture-only" });
    assert.strictEqual(planResult.routePlan.route, "RULE");
    assert.strictEqual(planResult.draftResponse, null);
    assert.ok(planResult.answer.includes("30") && planResult.answer.includes("2"), `planning should cite observed sales and current stock; answer=${planResult.answer}; endpoints=${planRequests.join(" | ")}`);
    assert.ok(planResult.answer.includes("không phải dự báo"));
    assert.ok(!/dự kiến cần|nhập thêm khoảng|20%/.test(planResult.answer), "do not invent projected demand or a KPI target");
    assert.ok(planRequests.some((url) => url.includes("/orders/aggregate/product-sales")));
  } finally {
    axios.get = originalPlanGet;
  }

  const outOfScopeUser = { role: "manager", access: { role: "manager", allowAI: true, allowCrossStore: false, allowedStoreIds: [1] } };
  const requestCountBeforeDenied = requests.length;
  const denied = await ai.runPipeline({ question, user: outOfScopeUser, storeId: 2, token: "fixture-only" });
  assert.strictEqual(denied.routePlan.route, "AUTH_DENIED");
  assert.strictEqual(requests.length, requestCountBeforeDenied, "unauthorized Store scope must be denied before aggregate retrieval");

  console.log("Employee completion contract: PASS");
};

run().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });
