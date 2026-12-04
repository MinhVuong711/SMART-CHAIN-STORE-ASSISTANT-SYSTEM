const assert = require("node:assert/strict");

process.env.JWT_SECRET = "analytics-permissions-tests-secret";

const service = require("../services/analytics.service");
const calls = [];
service.getTopProducts = async (storeId, limit, token, period) => {
  calls.push({ storeId, limit, token, period });
  return {
    store_id: storeId,
    top_products: [{ product_id: 3, name: "Product Three", total_quantity: 4, total_revenue: 80 }],
  };
};

const express = require("express");
const jwt = require("jsonwebtoken");
const routes = require("../routes/analytics.routes");

function authHeader(user) {
  return `Bearer ${jwt.sign(user, process.env.JWT_SECRET)}`;
}

async function run() {
  const app = express();
  app.use("/analytics", routes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/analytics`;
  const staff = { id: 17, role: "staff", store_id: 5 };

  try {
    const topProducts = await fetch(`${baseUrl}/top-products?limit=5`, {
      headers: { Authorization: authHeader(staff) },
    });
    assert.strictEqual(topProducts.status, 200);
    assert.deepStrictEqual(await topProducts.json(), {
      store_id: 5,
      top_products: [{ product_id: 3, name: "Product Three", total_quantity: 4, total_revenue: 80 }],
    });
    assert.deepStrictEqual({
      storeId: calls[0].storeId,
      limit: calls[0].limit,
      period: calls[0].period,
    }, {
      storeId: 5,
      limit: 5,
      period: {},
    });
    assert.strictEqual(typeof calls[0].token, "string");

    const crossStore = await fetch(`${baseUrl}/top-products?store_id=6`, {
      headers: { Authorization: authHeader(staff) },
    });
    assert.strictEqual(crossStore.status, 403);

    const summary = await fetch(`${baseUrl}/summary?store_id=5`, {
      headers: { Authorization: authHeader(staff) },
    });
    assert.strictEqual(summary.status, 403);
    console.log("analytics permissions tests passed");
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
