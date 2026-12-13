const assert = require("node:assert/strict");
const path = require("node:path");

// Replace the MySQL pool with an in-memory fake before the service loads it.
const customers = [
  { id: 1, store_id: 1, phone: "0911111111", is_deleted: 0 },
  { id: 2, store_id: 1, phone: "0922222222", is_deleted: 0 },
  { id: 3, store_id: 2, phone: "0933333333", is_deleted: 0 },
  { id: 4, store_id: 1, phone: "0944444444", is_deleted: 1 },
];
const executed = [];
const fakeDb = {
  async query(sql, params = []) {
    executed.push(sql);
    if (sql.startsWith("SELECT id FROM customers WHERE store_id = ? AND phone = ?")) {
      const [storeId, phone, excludeId] = params;
      return [customers.filter((row) => row.store_id === storeId && row.phone === phone
        && row.is_deleted === 0 && (excludeId === undefined || row.id !== excludeId))];
    }
    if (sql.startsWith("SELECT store_id FROM customers WHERE id = ?")) {
      const [id, storeId] = params;
      return [customers.filter((row) => row.id === Number(id) && row.is_deleted === 0
        && (storeId === undefined || row.store_id === storeId))];
    }
    if (sql.startsWith("INSERT INTO customers")) return [{ insertId: 99 }];
    if (sql.startsWith("UPDATE customers SET")) return [{ affectedRows: 1 }];
    throw new Error(`Unexpected query: ${sql}`);
  },
};
require.cache[path.join(__dirname, "..", "db.js")] = {
  id: path.join(__dirname, "..", "db.js"),
  filename: path.join(__dirname, "..", "db.js"),
  loaded: true,
  exports: fakeDb,
};

const service = require("../services/customer.service");

async function expectDuplicate(promise) {
  await assert.rejects(promise, (error) => {
    assert.strictEqual(error.statusCode, 400);
    assert.strictEqual(error.message, "Phone already exists in this store");
    return true;
  });
}

async function run() {
  // Create: same phone in the same store is rejected before INSERT.
  executed.length = 0;
  await expectDuplicate(service.create({ name: "Trùng", phone: "0911111111", store_id: 1 }));
  assert.ok(!executed.some((sql) => sql.startsWith("INSERT")));

  // Create: same phone in another store, or matching only a deleted customer, is allowed.
  assert.deepStrictEqual(await service.create({ name: "Khác cửa hàng", phone: "0911111111", store_id: 2 }), { id: 99 });
  assert.deepStrictEqual(await service.create({ name: "Khách đã xóa", phone: "0944444444", store_id: 1 }), { id: 99 });

  // Update: changing to another active customer's phone in the same store is rejected.
  await expectDuplicate(service.update(1, { phone: "0922222222" }, 1));
  await expectDuplicate(service.update(1, { phone: "0922222222" }, null));

  // Update: keeping the customer's own phone is allowed.
  assert.strictEqual((await service.update(1, { phone: "0911111111" }, 1)).affectedRows, 1);

  // Update: a manager cannot probe a customer from another store.
  assert.strictEqual((await service.update(3, { phone: "0911111111" }, 1)).affectedRows, 0);

  // Update without a phone change does not run the duplicate check.
  executed.length = 0;
  await service.update(1, { name: "Tên mới" }, 1);
  assert.ok(!executed.some((sql) => sql.includes("phone = ?")));

  console.log("customer duplicate phone tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
