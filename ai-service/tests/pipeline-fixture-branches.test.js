const assert = require("assert");
const ai = require("../services/ai.service");

(async () => {
  const evidence = { source: "fixture", period: "current", metrics: { total_revenue: 100, total_orders: 2 }, records: [] };
  const reroute = await ai.runPipeline({
    question: "Tóm tắt và phân tích cửa hàng",
    user: { lookup: false, requiredFields: ["customer_email"] },
    storeId: 1,
    evidenceInput: evidence,
    draftInput: { answer: "should not be called", claims: [] },
  });
  assert.strictEqual(reroute.routePlan.route, "HYBRID");
  assert.strictEqual(reroute.verifiedResponse.status, "REROUTE");
  assert.strictEqual(reroute.draftResponse, undefined);
  assert.ok(!reroute.answer.includes("should not be called"));

  const denied = await ai.runPipeline({
    question: "Tổng doanh thu cửa hàng",
    user: { allowedStoreIds: [999] },
    storeId: 1,
    evidenceInput: evidence,
    draftInput: { answer: "must not be called", claims: [] },
  });
  assert.strictEqual(denied.routePlan.route, "AUTH_DENIED");
  assert.strictEqual(denied.evidenceBundle, null);
  assert.strictEqual(denied.safeEvidence, null);
  assert.strictEqual(denied.draftResponse, null);
  assert.strictEqual(denied.verifiedResponse, null);
  assert.strictEqual(denied.answer, "AUTH_DENIED");
  console.log("pipeline fixture branch tests passed (REROUTE, AUTH_DENIED)");
})().catch((error) => { console.error(error); process.exit(1); });
