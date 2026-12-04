const assert = require("assert");

const calls = [];
const servicePath = require.resolve("../services/analytics.service");
require.cache[servicePath] = {
  id: servicePath,
  filename: servicePath,
  loaded: true,
  exports: {
    async getSummary(...args) {
      calls.push(args);
      return { total_orders: 1 };
    },
  },
};
const controller = require("../controllers/analytics.controller");

async function invoke(query) {
  const response = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  await controller.getSummary({
    user: { id: 1, role: "admin", store_id: null },
    query: { store_id: "5", ...query },
    headers: {},
  }, response);
  return response;
}

async function run() {
  const dateRange = await invoke({ from: "2026-03-04", to: "2026-03-12", top_limit: "10" });
  assert.strictEqual(dateRange.statusCode, 200);
  assert.deepStrictEqual(calls[0], [5, undefined, { from: "2026-03-04", to: "2026-03-12" }, 10]);

  const allTime = await invoke({});
  assert.strictEqual(allTime.statusCode, 200);
  assert.deepStrictEqual(calls[1], [5, undefined, {}, 5]);

  const legacyMonth = await invoke({ month: "2026-03" });
  assert.strictEqual(legacyMonth.statusCode, 200);
  assert.deepStrictEqual(calls[2], [5, undefined, "2026-03", 5]);

  const invalidRange = await invoke({ from: "2026-03-13", to: "2026-03-12" });
  assert.strictEqual(invalidRange.statusCode, 400);
  assert.strictEqual(calls.length, 3);

  const conflictingFilters = await invoke({ month: "2026-03", from: "2026-03-01" });
  assert.strictEqual(conflictingFilters.statusCode, 400);
  assert.strictEqual(calls.length, 3);

  const invalidTopLimit = await invoke({ top_limit: "51" });
  assert.strictEqual(invalidTopLimit.statusCode, 400);
  assert.strictEqual(calls.length, 3);
  console.log("analytics period tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
