const assert = require("assert");
const db = require("../db");
const productService = require("../services/product.service");

const calls = [];
const transactionCalls = [];
const inventory = { stock_quantity: 5, stock_capacity: 100 };
let categoryProductCount = 0;
const connection = {
  async beginTransaction() {
    transactionCalls.push({ sql: "BEGIN" });
  },
  async query(sql, params) {
    transactionCalls.push({ sql, params });
    if (sql.startsWith("SELECT")) {
      return [[{ ...inventory }], undefined];
    }
    if (sql.startsWith("UPDATE products SET")) {
      const whereIndex = sql.indexOf(" WHERE");
      const assignments = sql
        .slice("UPDATE products SET ".length, whereIndex)
        .split(", ");
      assignments.forEach((assignment, index) => {
        inventory[assignment.split("=")[0]] = params[index];
      });
      return [{ affectedRows: 1 }, undefined];
    }
    throw new Error(`Unexpected transaction query: ${sql}`);
  },
  async commit() {
    transactionCalls.push({ sql: "COMMIT" });
  },
  async rollback() {
    transactionCalls.push({ sql: "ROLLBACK" });
  },
  release() {},
};

db.getConnection = async () => connection;
db.query = async (sql, params) => {
  calls.push({ sql, params });
  if (sql.startsWith("INSERT INTO products")) return [{ insertId: 123 }, undefined];
  if (sql.startsWith("INSERT INTO product_categories")) return [{ insertId: 456 }, undefined];
  if (sql.startsWith("SELECT id FROM product_categories")) return [[{ id: params[0] }], undefined];
  if (sql.startsWith("SELECT COUNT(*) AS product_count")) {
    return [[{ product_count: categoryProductCount }], undefined];
  }
  if (sql.startsWith("UPDATE product_categories")) return [{ affectedRows: 0 }, undefined];
  if (sql.startsWith("DELETE FROM product_categories")) return [{ affectedRows: 1 }, undefined];
  throw new Error(`Unexpected query: ${sql}`);
};

async function run() {
  const created = await productService.create({
    name: "  Sample item  ",
    price: 12.5,
    store_id: 3,
    stock_quantity: 5,
    stock_capacity: 100,
    is_active: true,
  });
  assert.strictEqual(created.id, 123);
  assert.match(calls[0].sql, /stock_quantity, stock_capacity, is_active, category_id/);
  assert.deepStrictEqual(calls[0].params, ["Sample item", 12.5, null, 3, 5, 100, 1, null]);

  await assert.rejects(
    productService.create({
      name: "Over capacity",
      price: 12.5,
      store_id: 3,
      stock_quantity: 101,
      stock_capacity: 100,
    }),
    (error) => error.statusCode === 400 && /sức chứa tối đa/.test(error.message),
  );
  assert.strictEqual(calls.length, 1);

  await assert.rejects(
    productService.create({
      name: "Invalid item",
      price: 12.5,
      store_id: 3,
      stock_quantity: -1,
    }),
    /Invalid stock quantity or capacity/,
  );
  assert.strictEqual(calls.length, 1);

  const capacityUpdate = await productService.update(123, {
    store_id: 3,
    stock_capacity: 120,
  });
  assert.strictEqual(capacityUpdate.found, true);
  assert.match(transactionCalls[2].sql, /stock_capacity=\?/);
  assert.deepStrictEqual(transactionCalls[2].params, [120, 123, 3]);
  assert.strictEqual(inventory.stock_capacity, 120);

  const rollbackCount = transactionCalls.filter((call) => call.sql === "ROLLBACK").length;
  await assert.rejects(
    productService.update(123, {
      store_id: 3,
      stock_quantity: 121,
    }),
    (error) => error.statusCode === 400 && /sức chứa tối đa/.test(error.message),
  );
  assert.strictEqual(inventory.stock_quantity, 5);
  assert.strictEqual(
    transactionCalls.filter((call) => call.sql === "ROLLBACK").length,
    rollbackCount + 1,
  );

  await assert.rejects(
    productService.update(123, {
      store_id: 3,
      stock_quantity: -1,
    }),
    /Invalid stock quantity/,
  );

  await productService.adjustStock(123, 3, -2);
  assert.strictEqual(inventory.stock_quantity, 3);
  assert(transactionCalls.some((call) => /FOR UPDATE/.test(call.sql)));

  await assert.rejects(
    productService.adjustStock(123, 3, -4),
    (error) => error.statusCode === 409 && /Không đủ tồn kho/.test(error.message),
  );
  await assert.rejects(
    productService.adjustStock(123, 3, 118),
    (error) => error.statusCode === 409 && /sức chứa tối đa/.test(error.message),
  );
  assert.strictEqual(inventory.stock_quantity, 3);

  inventory.stock_quantity = null;
  await assert.rejects(
    productService.adjustStock(123, 3, -1),
    (error) => error.statusCode === 409 && /Chưa cập nhật tồn kho/.test(error.message),
  );

  const category = await productService.createCategory(" Đồ uống ");
  assert.deepStrictEqual(category, { id: 456, name: "Đồ uống" });
  const unchangedCategory = await productService.updateCategory(456, "Đồ uống");
  assert.strictEqual(unchangedCategory.found, true);
  assert.strictEqual(unchangedCategory.affectedRows, 0);
  await assert.rejects(
    productService.createCategory("  "),
    (error) => error.statusCode === 400,
  );
  categoryProductCount = 1;
  await assert.rejects(
    productService.deleteCategory(456),
    (error) => error.statusCode === 409,
  );
  categoryProductCount = 0;
  const deletedCategory = await productService.deleteCategory(456);
  assert.strictEqual(deletedCategory.affectedRows, 1);
}

run()
  .then(() => console.log("product inventory tests passed"))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
