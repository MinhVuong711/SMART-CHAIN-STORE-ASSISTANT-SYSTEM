const assert = require("assert");
const { EventEmitter } = require("events");
const aiService = require("../services/ai.service");
const controller = require("../controllers/ai.controller");
const service = require("../services/ai.service");

async function run() {
  const revenue = aiService.combineStoreData("revenue", [1, 2], [
    { total_orders: 3, total_revenue: 125 },
    { total_orders: 4, total_revenue: 275 },
  ]);
  assert.deepStrictEqual(revenue, { total_orders: 7, total_revenue: 400 });

  const daily = aiService.combineStoreData("revenue_daily", [1, 2], [
    [{ date: "2026-04-01", total_revenue: 10, total_orders: 1 }],
    [{ date: "2026-04-01", total_revenue: 20, total_orders: 2 }, { date: "2026-03-31", total_revenue: 5, total_orders: 1 }],
  ]);
  assert.deepStrictEqual(daily, [
    { date: "2026-04-01", total_revenue: 30, total_orders: 3 },
    { date: "2026-03-31", total_revenue: 5, total_orders: 1 },
  ]);

  const previousAsk = service.ask;
  let received;
  service.ask = async (input) => {
    received = input;
    return "chain answer";
  };
  try {
    const request = new EventEmitter();
    request.user = { id: 1, role: "admin", store_id: null };
    request.body = { question: "Tổng doanh thu?", store_id: "all", store_ids: [1, 2] };
    request.headers = { authorization: "Bearer admin-token" };
    const response = {
      statusCode: 200,
      on() {},
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
      writableEnded: false,
    };
    await controller.ask(request, response);
    assert.strictEqual(response.statusCode, 200);
    assert.deepStrictEqual(received.store_ids, [1, 2]);
    assert.strictEqual(received.store_id, "all");

    const forbiddenRequest = new EventEmitter();
    forbiddenRequest.user = { id: 7, role: "manager", store_id: 1 };
    forbiddenRequest.body = { question: "Tổng doanh thu?", store_id: "all", store_ids: [1, 2] };
    forbiddenRequest.headers = { authorization: "Bearer manager-token" };
    const forbiddenResponse = {
      statusCode: 200,
      on() {},
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
      writableEnded: false,
    };
    await controller.ask(forbiddenRequest, forbiddenResponse);
    assert.strictEqual(forbiddenResponse.statusCode, 403);
  } finally {
    service.ask = previousAsk;
  }
  console.log("chain-wide AI tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
