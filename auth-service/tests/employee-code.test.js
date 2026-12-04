const assert = require("assert");

process.env.JWT_SECRET = process.env.JWT_SECRET || "employee-code-test-secret";

const calls = [];
const connection = {
  async beginTransaction() {
    calls.push("begin");
  },
  async query(sql, params) {
    calls.push({ sql, params });
    if (sql.startsWith("INSERT INTO users")) return [{ insertId: 42 }];
    return [{ affectedRows: 1 }];
  },
  async commit() {
    calls.push("commit");
  },
  async rollback() {
    calls.push("rollback");
  },
  release() {
    calls.push("release");
  },
};
const dbPath = require.resolve("../db");
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: { getConnection: async () => connection },
};
const authService = require("../services/auth.service");

async function run() {
  assert.strictEqual(authService.buildEmployeeCode("staff", 5, 42), "staff_5_42");
  assert.strictEqual(authService.buildEmployeeCode("admin", null, 1), "admin_global_1");

  const result = await authService.register({
    actor: { id: 1, role: "admin", store_id: null },
    username: "test-staff",
    password: "test-password",
    store_id: 5,
  });
  assert.strictEqual(result.employee_code, "staff_5_42");
  assert.deepStrictEqual(calls.map((call) => typeof call === "string"
    ? call
    : call.sql.startsWith("INSERT INTO audit_logs") ? "INSERT INTO audit_logs" : call.sql), [
    "begin",
    "INSERT INTO users (username, password, role, store_id) VALUES (?, ?, ?, ?)",
    "UPDATE users SET employee_code = ? WHERE id = ?",
    "INSERT INTO audit_logs",
    "commit",
    "release",
  ]);
  assert.deepStrictEqual(calls[2].params, ["staff_5_42", 42]);
  console.log("employee code tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
