const assert = require("assert");
const sensitivity = require("../services/sensitivity.service");

assert.strictEqual(sensitivity.detect("Cho tôi email của khách hàng X"), "S3");
assert.strictEqual(sensitivity.detect("Hiển thị số điện thoại khách hàng"), "S3");
assert.strictEqual(sensitivity.detect("Tên và email của khách hàng"), "S3");
assert.strictEqual(sensitivity.detect("Tổng doanh thu tháng này"), null);
assert.strictEqual(sensitivity.detect("Top 5 sản phẩm"), null);
assert.strictEqual(sensitivity.detect("thông tin khách hàng", { requested_fields: ["email"] }), "S3");
assert.strictEqual(sensitivity.detect("thông tin khách hàng", { requested_fields: ["customerName"] }), "S3");
assert.strictEqual(sensitivity.detect("thông tin khách hàng", { requested_fields: ["contact.email"] }), "S3");
assert.strictEqual(sensitivity.detect("thông tin khách hàng", { sensitivity: "S1", requested_fields: ["phone"] }), "S3");
assert.strictEqual(sensitivity.detect("thông tin khách hàng", { sensitivity: "S2" }), "S2");
console.log("sensitivity service tests passed");
