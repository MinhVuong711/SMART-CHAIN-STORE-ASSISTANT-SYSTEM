const assert = require("assert");

process.env.JWT_SECRET = "approval-pin-cipher-tests-secret";
delete process.env.APPROVAL_PIN_ENCRYPTION_KEY;

const service = require("../services/approval-pin.service");

// Mã hóa hai chiều: giải mã trả đúng PIN, mỗi lần mã hóa ra chuỗi khác (IV ngẫu nhiên).
const first = service.encryptPin("012345");
const second = service.encryptPin("012345");
assert.notStrictEqual(first, second);
assert.ok(first.startsWith("v1:"));
assert.ok(!first.includes("012345"));
assert.strictEqual(service.decryptPin(first), "012345");
assert.strictEqual(service.decryptPin(second), "012345");

// Bản mã bị sửa hoặc sai định dạng thì không giải mã được.
const parts = first.split(":");
const tampered = [parts[0], parts[1], parts[2], Buffer.from("999999").toString("base64")].join(":");
assert.throws(() => service.decryptPin(tampered));
assert.throws(() => service.decryptPin("v0:abc"));

// Đổi khóa thì bản mã cũ không còn giải mã được (giao diện yêu cầu đặt lại PIN).
process.env.APPROVAL_PIN_ENCRYPTION_KEY = "another-key";
assert.throws(() => service.decryptPin(first));

console.log("approval pin cipher tests passed");
