const assert = require("node:assert/strict");

process.env.JWT_SECRET = "gateway-authorize-tests-secret";

const jwt = require("jsonwebtoken");
const authorize = require("../middleware/authorize");

function invokeAuthGuard(role, service = "auth", method = "GET", path = "/stores/1/managers", withToken = true) {
  const headers = withToken
    ? { authorization: `Bearer ${jwt.sign({ role }, process.env.JWT_SECRET)}` }
    : {};
  const req = {
    method,
    path,
    headers,
  };
  const res = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  let nextCalled = false;

  authorize(service)(req, res, () => {
    nextCalled = true;
  });

  return { nextCalled, statusCode: res.statusCode };
}

assert.deepStrictEqual(invokeAuthGuard("staff"), { nextCalled: true, statusCode: 200 });
assert.deepStrictEqual(invokeAuthGuard("manager"), { nextCalled: true, statusCode: 200 });
assert.deepStrictEqual(invokeAuthGuard("admin"), { nextCalled: true, statusCode: 200 });
assert.deepStrictEqual(invokeAuthGuard("customer"), { nextCalled: false, statusCode: 403 });
assert.deepStrictEqual(
  invokeAuthGuard(null, "auth", "GET", "/support-contact", false),
  { nextCalled: true, statusCode: 200 },
);
assert.deepStrictEqual(
  invokeAuthGuard("admin", "auth", "POST", "/support-contact"),
  { nextCalled: false, statusCode: 403 },
);
assert.deepStrictEqual(
  invokeAuthGuard("staff", "analytics", "GET", "/top-products"),
  { nextCalled: true, statusCode: 200 },
);
assert.deepStrictEqual(
  invokeAuthGuard("staff", "analytics", "GET", "/summary"),
  { nextCalled: false, statusCode: 403 },
);
assert.deepStrictEqual(
  invokeAuthGuard("staff", "orders", "GET", "/aggregate/product-sales"),
  { nextCalled: true, statusCode: 200 },
);
assert.deepStrictEqual(
  invokeAuthGuard("staff", "orders", "GET", "/aggregate/summary"),
  { nextCalled: false, statusCode: 403 },
);

// Luồng bán tại quầy: nhân viên hoàn thành đơn, xin duyệt đơn ngoại lệ bằng PIN quản lý.
const expectRoute = (role, service, method, path, allowed) => assert.deepStrictEqual(
  invokeAuthGuard(role, service, method, path),
  allowed ? { nextCalled: true, statusCode: 200 } : { nextCalled: false, statusCode: 403 },
  `${role} ${method} /${service}${path}`,
);
for (const role of ["staff", "manager", "admin"]) expectRoute(role, "orders", "PATCH", "/12/complete", true);
expectRoute("staff", "orders", "PATCH", "/12/approve-pin", true);
expectRoute("manager", "orders", "PATCH", "/12/approve-pin", false);
expectRoute("admin", "orders", "PATCH", "/12/approve-pin", false);
expectRoute("staff", "orders", "PATCH", "/12/approve", false);
expectRoute("staff", "orders", "PUT", "/12", false);
expectRoute("staff", "orders", "DELETE", "/12", false);

// Báo cáo chốt ca: nhân viên không truy cập; quản lý lập/gửi; Admin duyệt/đánh giá/từ chối.
for (const path of ["/daily-reports", "/daily-reports/5", "/daily-reports/preview", "/daily-reports/notifications"]) {
  expectRoute("staff", "orders", "GET", path, false);
  expectRoute("manager", "orders", "GET", path, true);
  expectRoute("admin", "orders", "GET", path, true);
}
expectRoute("manager", "orders", "POST", "/daily-reports", true);
expectRoute("admin", "orders", "POST", "/daily-reports", false);
expectRoute("staff", "orders", "POST", "/daily-reports", false);
for (const action of ["approve", "reject", "rate"]) {
  expectRoute("admin", "orders", "PATCH", `/daily-reports/5/${action}`, true);
  expectRoute("manager", "orders", "PATCH", `/daily-reports/5/${action}`, false);
  expectRoute("staff", "orders", "PATCH", `/daily-reports/5/${action}`, false);
}
expectRoute("manager", "orders", "PATCH", "/daily-reports/notifications/3/read", true);
expectRoute("manager", "orders", "PATCH", "/daily-reports/notifications/read-all", true);
expectRoute("admin", "orders", "PATCH", "/daily-reports/notifications/read-all", false);
expectRoute("manager", "orders", "DELETE", "/daily-reports/5", false);

// Mã PIN: quản lý/Admin xem và đổi qua gateway; đường xác minh nội bộ không mở ra ngoài.
for (const method of ["GET", "PUT"]) {
  expectRoute("admin", "auth", method, "/employees/8/approval-pin", true);
  expectRoute("manager", "auth", method, "/employees/8/approval-pin", true);
  expectRoute("staff", "auth", method, "/employees/8/approval-pin", false);
}
expectRoute("admin", "auth", "POST", "/employees/8/approval-pin/reveal", true);
expectRoute("manager", "auth", "POST", "/employees/8/approval-pin/reveal", true);
expectRoute("staff", "auth", "POST", "/employees/8/approval-pin/reveal", false);
expectRoute("manager", "auth", "GET", "/employees/8/approval-pin/reveal", false);
for (const role of ["staff", "manager", "admin"]) {
  expectRoute(role, "auth", "POST", "/internal/approval-pin/verify", false);
}

console.log("gateway auth authorization tests passed");
