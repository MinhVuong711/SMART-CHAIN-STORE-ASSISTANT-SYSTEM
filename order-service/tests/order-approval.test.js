const assert = require("node:assert/strict");
const express = require("express");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = "order-approval-test-secret";

let order = {
  id: 21,
  store_id: 5,
  status: "pending_approval",
  approved_at: null,
  completed_by: null,
  completed_at: null,
};
const auditActions = [];
let approvalUpdates = 0;
let completionUpdates = 0;
let rollbackCount = 0;

const connection = {
  async beginTransaction() {},
  async commit() {},
  async rollback() {
    rollbackCount += 1;
  },
  release() {},
  async query(sql, params) {
    if (sql.includes("FOR UPDATE")) return [order ? [{ ...order }] : []];
    if (sql.startsWith("UPDATE orders SET status = 'pending'")) {
      approvalUpdates += 1;
      order = { ...order, status: "pending", approved_at: "2026-12-05 10:00:00" };
      return [{ affectedRows: 1 }];
    }
    if (sql.startsWith("UPDATE orders SET status = 'completed'")) {
      completionUpdates += 1;
      order = {
        ...order,
        status: "completed",
        completed_by: params[0],
        completed_at: "2026-12-05 11:00:00",
      };
      return [{ affectedRows: 1 }];
    }
    if (sql.startsWith("SELECT id, store_id, status, approved_at FROM orders")) {
      return [[{ ...order }]];
    }
    if (sql.startsWith("SELECT id, store_id, status, completed_by, completed_at FROM orders")) {
      return [[{ ...order }]];
    }
    if (sql.startsWith("INSERT INTO audit_logs")) {
      auditActions.push(sql.match(/'order\.(approve|complete)'/)[1]);
      return [{ affectedRows: 1 }];
    }
    throw new Error(`Unexpected SQL in order approval test: ${sql}`);
  },
};

const dbPath = require.resolve("../db");
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: { getConnection: async () => connection },
};
const routes = require("../routes/order.routes");

function authHeader(user) {
  return `Bearer ${jwt.sign(user, process.env.JWT_SECRET)}`;
}

async function request(baseUrl, method, path, user) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: { Authorization: authHeader(user) },
  });
}

async function run() {
  const app = express();
  app.use("/orders", routes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const staff = { id: 17, role: "staff", store_id: 5 };
    const manager = { id: 41, role: "manager", store_id: 5 };
    const otherStoreManager = { id: 42, role: "manager", store_id: 6 };
    const admin = { id: 1, role: "admin", store_id: null };

    const staffApproval = await request(baseUrl, "PATCH", "/orders/21/approve", staff);
    assert.equal(staffApproval.status, 403);

    const crossStoreApproval = await request(baseUrl, "PATCH", "/orders/21/approve", otherStoreManager);
    assert.equal(crossStoreApproval.status, 403);

    const approvalResponse = await request(baseUrl, "PATCH", "/orders/21/approve", manager);
    assert.equal(approvalResponse.status, 200);
    const approved = (await approvalResponse.json()).order;
    assert.equal(approved.status, "pending");
    assert.equal(approved.approved_at, "2026-12-05 10:00:00");
    assert.equal(approvalUpdates, 1);
    assert.deepEqual(auditActions, ["approve"]);

    const repeatedApproval = await request(baseUrl, "PATCH", "/orders/21/approve", manager);
    assert.equal(repeatedApproval.status, 200);
    assert.equal((await repeatedApproval.json()).order.already_approved, true);
    assert.equal(approvalUpdates, 1);

    const staffCompletion = await request(baseUrl, "PATCH", "/orders/21/complete", staff);
    assert.equal(staffCompletion.status, 403);
    const completionResponse = await request(baseUrl, "PATCH", "/orders/21/complete", manager);
    assert.equal(completionResponse.status, 200);
    assert.equal((await completionResponse.json()).order.status, "completed");
    assert.equal(completionUpdates, 1);
    assert.deepEqual(auditActions, ["approve", "complete"]);

    order = { id: 22, store_id: 6, status: "pending_approval", approved_at: null };
    const adminApproval = await request(baseUrl, "PATCH", "/orders/22/approve", admin);
    assert.equal(adminApproval.status, 200);
    assert.equal((await adminApproval.json()).order.status, "pending");

    order = null;
    const missingOrder = await request(baseUrl, "PATCH", "/orders/99/approve", manager);
    assert.equal(missingOrder.status, 404);
    assert(rollbackCount >= 2);
    console.log("order approval tests passed");
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
