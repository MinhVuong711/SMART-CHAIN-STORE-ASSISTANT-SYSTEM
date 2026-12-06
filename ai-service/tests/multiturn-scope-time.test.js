const assert = require("assert");
const sisd = require("../services/sisd.service");

const date = sisd.analyze({ question: "Doanh thu tháng 11 năm 2011", storeId: 1, user: {} }).profile;
assert.strictEqual(date.intent, "revenue");
assert.strictEqual(date.timeRange, "2011-11");

const followUp = sisd.analyze({ question: "Doanh thu tuần", storeId: 1, user: {} }).profile;
assert.strictEqual(followUp.intent, "revenue");

console.log("multi-turn scope/time SISD tests passed");
