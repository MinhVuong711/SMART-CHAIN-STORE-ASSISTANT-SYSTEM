const assert = require("assert");
const { countryToStore, DEFAULT_MAPPING, FALLBACK_STORE_ID } = require("./scripts/build-multistore-dataset");
const { canAccessStore, effectiveStore } = require("../shared/store-scope");

assert.strictEqual(countryToStore("United Kingdom"), 1);
assert.strictEqual(countryToStore("Germany"), 2);
assert.strictEqual(countryToStore("Unspecified"), FALLBACK_STORE_ID);
assert.strictEqual(Object.keys(DEFAULT_MAPPING).length, 5);

const staff = { role: "staff", store_id: 2 };
assert.strictEqual(canAccessStore(staff, 2), true);
assert.strictEqual(canAccessStore(staff, 3), false);
assert.strictEqual(effectiveStore(staff), 2);
assert.strictEqual(effectiveStore(staff, 3), 2);
const admin = { role: "ADMIN", store_id: null };
assert.strictEqual(canAccessStore(admin, 3), true);
assert.strictEqual(effectiveStore(admin, 3), 3);
console.log("multistore mapping/storeScope tests passed");
