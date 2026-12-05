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

console.log("gateway auth authorization tests passed");
