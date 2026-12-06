const assert = require("assert");
const ai = require("../services/ai.service");
const controller = require("../controllers/ai.controller");

const evidence = { source: "fixture", metrics: { total_revenue: 100 }, records: [] };

async function run() {
  const admin = { role: "admin", access: { role: "admin", allowAI: true, allowedStoreIds: [], allowCrossStore: true } };
  const adminAll = await ai.runPipeline({ question: "Doanh thu toàn hệ thống", user: admin, storeId: "all", evidenceInput: evidence, draftInput: { answer: "100", claims: [] } });
  assert.notStrictEqual(adminAll.routePlan.route, "AUTH_DENIED");

  const comparison = await ai.runPipeline({ question: "So sánh doanh thu các chi nhánh", user: admin, storeId: "all", evidenceInput: evidence, draftInput: { answer: "100", claims: [] } });
  assert.notStrictEqual(comparison.routePlan.route, "AUTH_DENIED");

  const manager = { role: "manager", access: { role: "manager", allowAI: true, allowedStoreIds: [7], allowCrossStore: false } };
  const assigned = await ai.runPipeline({ question: "Tóm tắt doanh thu cửa hàng", user: manager, storeId: 7, evidenceInput: evidence, draftInput: { answer: "100", claims: [] } });
  assert.notStrictEqual(assigned.routePlan.route, "AUTH_DENIED");

  const allDenied = await ai.runPipeline({ question: "Tổng doanh thu toàn hệ thống", user: manager, storeId: "all", evidenceInput: evidence, draftInput: { answer: "leak", claims: [] } });
  assert.strictEqual(allDenied.routePlan.route, "AUTH_DENIED");
  assert.strictEqual(allDenied.evidenceBundle, null);
  assert.strictEqual(allDenied.answer, "AUTH_DENIED");

  const otherDenied = await ai.runPipeline({ question: "Doanh thu cửa hàng", user: manager, storeId: 8, evidenceInput: evidence, draftInput: { answer: "leak", claims: [] } });
  assert.strictEqual(otherDenied.routePlan.route, "AUTH_DENIED");
  assert.strictEqual(otherDenied.evidenceBundle, null);

  const staff = await ai.runPipeline({ question: "Doanh thu cửa hàng", user: { role: "staff", access: { role: "staff", allowAI: false, allowedStoreIds: [7], allowCrossStore: false } }, storeId: 7, evidenceInput: evidence, draftInput: { answer: "leak", claims: [] } });
  assert.strictEqual(staff.routePlan.route, "AUTH_DENIED");
  assert.strictEqual(staff.evidenceBundle, null);

  let statusCode = null;
  let body = null;
  await controller.ask({ user: { role: "staff", store_id: 7 }, body: { question: "hello", store_id: 7 }, headers: {} }, { status(code) { statusCode = code; return this; }, json(value) { body = value; return this; }, on() {} });
  assert.strictEqual(statusCode, 403);
  assert.ok(body && body.error);
  console.log("authorization fixture tests passed");
}

run().catch((error) => { console.error(error); process.exit(1); });
