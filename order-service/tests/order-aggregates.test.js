const assert = require("assert");

const statements = [];
const database = {
  async query(sql, params) {
    statements.push({ sql, params });
    if (sql.includes("AS total_orders")) {
      return [[{ total_orders: 7 }]];
    }
    if (sql.includes("AS total_revenue") && !sql.includes("GROUP BY od.product_id")) {
      return [[{ total_revenue: 1250 }]];
    }
    if (sql.includes("GROUP BY status")) {
      return [[
        { status: "completed", count: 4 },
        { status: "pending", count: 3 },
        { status: "cancelled", count: 1 },
      ]];
    }
    if (sql.includes("GROUP BY DATE(created_at)")) {
      return [[{ date: "2026-03-12", order_count: 2 }, { date: "2026-03-11", order_count: 1 }]];
    }
    if (sql.includes("GROUP BY DATE(COALESCE(completed_at, created_at))")) {
      // Đơn tạo ngày 11 nhưng hoàn thành ngày 13: doanh thu nằm ở ngày 13.
      return [[{ date: "2026-03-12", revenue: 300 }, { date: "2026-03-13", revenue: 150 }]];
    }
    if (sql.includes("AS order_count")) {
      return [[{ order_count: 2 }]];
    }
    if (sql.includes("AS revenue")) {
      return [[{ revenue: 450 }]];
    }
    if (sql.includes("AS purchase_quantity")) {
      return [[{ customer_id: 21, purchase_quantity: 8 }]];
    }
    if (sql.includes("GROUP BY customer_id")) {
      return [[
        { customer_id: 21, completed_orders: 3, total_spent: 900 },
        { customer_id: 22, completed_orders: 1, total_spent: 350 },
      ]];
    }
    if (sql.includes("GROUP BY completed_by")) {
      return [[{ completed_by: 17, completed_orders: 5 }]];
    }
    if (sql.includes("GROUP BY od.product_id")) return [[]];
    throw new Error(`Unexpected SQL in aggregate test: ${sql}`);
  },
};

const dbPath = require.resolve("../db");
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: database,
};
const orderService = require("../services/order.service");

async function run() {
  const summary = await orderService.getSummaryAggregate(5, {
    from: "2026-03-01",
    to: "2026-03-31",
    today: "2026-04-04",
    yesterday: "2026-04-03",
  });
  assert.strictEqual(summary.total_orders, 7);
  assert.strictEqual(summary.total_revenue, 1250);
  assert.strictEqual(summary.status_counts.cancelled, 1);
  assert.strictEqual(summary.today_orders, 2);
  assert.strictEqual(summary.yesterday_revenue, 450);
  // Số đơn đếm theo ngày tạo; doanh thu chỉ tính đơn completed theo ngày hoàn thành (đơn cũ lấy ngày tạo).
  const summaryStatements = statements.slice(0, 9);
  const countQuery = summaryStatements.find(({ sql }) => sql.includes("AS total_orders"));
  const revenueQuery = summaryStatements.find(({ sql }) => sql.includes("AS total_revenue"));
  const statusQuery = summaryStatements.find(({ sql }) => sql.includes("GROUP BY status"));
  assert(statusQuery.sql.includes("is_deleted = 0 OR LOWER(status) IN ('cancelled', 'canceled')"));
  assert(countQuery.sql.includes("created_at >= ?") && !countQuery.sql.includes("completed_at"));
  assert(countQuery.params.includes("2026-03-01 00:00:00"));
  assert(countQuery.params.includes("2026-03-31 00:00:00"));
  assert(revenueQuery.sql.includes("status = 'completed'"));
  assert(revenueQuery.sql.includes("COALESCE(completed_at, created_at) >= ?"));
  assert(revenueQuery.sql.includes("COALESCE(completed_at, created_at) < DATE_ADD(?, INTERVAL 1 DAY)"));
  assert.deepStrictEqual(revenueQuery.params, [5, "2026-03-01 00:00:00", "2026-03-31 00:00:00"]);
  const todayRevenueQuery = summaryStatements.find(({ sql, params }) => sql.includes("AS revenue")
    && !sql.includes("GROUP BY") && params.includes("2026-04-04 00:00:00"));
  assert(todayRevenueQuery.sql.includes("status = 'completed'"));
  assert(todayRevenueQuery.sql.includes("COALESCE(completed_at, created_at) >= ?"));
  assert.deepStrictEqual(summary.daily_revenue, [
    { date: "2026-03-13", order_count: 0, revenue: 150 },
    { date: "2026-03-12", order_count: 2, revenue: 300 },
    { date: "2026-03-11", order_count: 1, revenue: 0 },
  ]);

  const customers = await orderService.getTopCustomersAggregate(5, "2026-03-01", "2026-03-31");
  assert.deepStrictEqual(customers, [
    { customer_id: 21, completed_orders: 3, total_spent: 900 },
    { customer_id: 22, completed_orders: 1, total_spent: 350 },
  ]);
  const customerQuery = statements[9];
  assert(customerQuery.sql.includes("status = 'completed'"));
  assert(customerQuery.sql.includes("completed_at >= ?"));
  assert(customerQuery.sql.includes("completed_at < DATE_ADD(?, INTERVAL 1 DAY)"));
  assert.deepStrictEqual(customerQuery.params, [
    5,
    "2026-03-01 00:00:00",
    "2026-03-31 00:00:00",
  ]);

  const allTimeCustomers = await orderService.getTopCustomersAggregate(5);
  assert.deepStrictEqual(allTimeCustomers, customers);
  const allTimeCustomerQuery = statements[10];
  assert(!allTimeCustomerQuery.sql.includes("completed_at >="));
  assert(!allTimeCustomerQuery.sql.includes("completed_at <"));
  assert.deepStrictEqual(allTimeCustomerQuery.params, [5]);

  const monthlyEmployees = await orderService.getEmployeeCompletions(5, "2026-03");
  assert.deepStrictEqual(monthlyEmployees, [{ employee_id: 17, completed_orders: 5 }]);
  const monthlyEmployeeQuery = statements[11];
  assert(monthlyEmployeeQuery.sql.includes("completed_at >= ?"));
  assert(monthlyEmployeeQuery.sql.includes("completed_at < DATE_ADD(?, INTERVAL 1 MONTH)"));
  assert.deepStrictEqual(monthlyEmployeeQuery.params, [5, "2026-03-01 00:00:00", "2026-03-01 00:00:00"]);

  const allTimeEmployees = await orderService.getEmployeeCompletions(5);
  assert.deepStrictEqual(allTimeEmployees, [{ employee_id: 17, completed_orders: 5 }]);
  const allTimeEmployeeQuery = statements[12];
  assert(allTimeEmployeeQuery.sql.includes("status = 'completed'"));
  assert(allTimeEmployeeQuery.sql.includes("completed_by IS NOT NULL"));
  assert(!allTimeEmployeeQuery.sql.includes("completed_at"));
  assert.deepStrictEqual(allTimeEmployeeQuery.params, [5]);

  await orderService.getProductSalesAggregate(5, "2026-03-15", "2026-03-16");
  const productSalesQuery = statements[13];
  // Sản phẩm bán chạy tính theo ngày hoàn thành đơn, giống doanh thu.
  assert(productSalesQuery.sql.includes("o.status = 'completed'"));
  assert(productSalesQuery.sql.includes("COALESCE(o.completed_at, o.created_at) >= ?"));
  assert(productSalesQuery.sql.includes("COALESCE(o.completed_at, o.created_at) < DATE_ADD(?, INTERVAL 1 DAY)"));
  assert.deepStrictEqual(productSalesQuery.params, [
    5,
    "2026-03-15 00:00:00",
    "2026-03-16 00:00:00",
  ]);

  await orderService.getEmployeeCompletions(5, { from: "2026-03-15", to: "2026-03-16" });
  const dateRangeEmployees = statements[14];
  assert(dateRangeEmployees.sql.includes("completed_at >= ?"));
  assert(dateRangeEmployees.sql.includes("completed_at < DATE_ADD(?, INTERVAL 1 DAY)"));
  assert.deepStrictEqual(dateRangeEmployees.params, [
    5,
    "2026-03-15 00:00:00",
    "2026-03-16 00:00:00",
  ]);

  const purchaseQuantities = await orderService.getCustomerPurchaseAggregate(5);
  assert.deepStrictEqual(purchaseQuantities, [{ customer_id: 21, purchase_quantity: 8 }]);
  assert.deepStrictEqual(statements[15].params, [5]);
  assert(statements[15].sql.includes("o.status = 'completed'"));
  assert(statements[15].sql.includes("USE INDEX (idx_orders_store_deleted_status_customer)"));
  assert(statements[15].sql.includes("o.is_deleted = 0"));
  await orderService.getCustomerPurchaseAggregate();
  assert.deepStrictEqual(statements[16].params, []);
  await orderService.getCustomerPurchaseAggregate(5, "2026-03-15", "2026-03-16");
  assert(statements[17].sql.includes("o.completed_at >= ?"));
  assert(statements[17].sql.includes("o.completed_at < DATE_ADD(?, INTERVAL 1 DAY)"));
  assert.deepStrictEqual(statements[17].params, [
    5,
    "2026-03-15 00:00:00",
    "2026-03-16 00:00:00",
  ]);

  const controller = require("../controllers/order.controller");
  async function invokePurchaseAggregate(user, query = {}) {
    const response = {
      statusCode: 200,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };
    await controller.getCustomerPurchaseAggregate({ user, query }, response);
    return response;
  }
  const scopedPurchases = await invokePurchaseAggregate({ role: "manager", store_id: 5 });
  assert.strictEqual(scopedPurchases.statusCode, 200);
  assert.strictEqual(scopedPurchases.body.store_id, 5);
  const rangedPurchases = await invokePurchaseAggregate(
    { role: "staff", store_id: 5 },
    { from: "2026-03-15", to: "2026-03-16" },
  );
  assert.strictEqual(rangedPurchases.statusCode, 200);
  assert.deepStrictEqual(statements[19].params, [
    5,
    "2026-03-15 00:00:00",
    "2026-03-16 00:00:00",
  ]);
  const managerRangedPurchases = await invokePurchaseAggregate(
    { role: "manager", store_id: 5 },
    { from: "2026-03-15", to: "2026-03-16" },
  );
  assert.strictEqual(managerRangedPurchases.statusCode, 200);
  assert.deepStrictEqual(statements[20].params, [
    5,
    "2026-03-15 00:00:00",
    "2026-03-16 00:00:00",
  ]);
  const adminRangedPurchases = await invokePurchaseAggregate(
    { role: "admin" },
    { store_id: "5", from: "2026-03-15", to: "2026-03-16" },
  );
  assert.strictEqual(adminRangedPurchases.statusCode, 200);
  assert.deepStrictEqual(statements[21].params, [
    5,
    "2026-03-15 00:00:00",
    "2026-03-16 00:00:00",
  ]);
  const invalidDatePurchases = await invokePurchaseAggregate(
    { role: "staff", store_id: 5 },
    { from: "2026-03-32" },
  );
  assert.strictEqual(invalidDatePurchases.statusCode, 400);
  const crossStorePurchases = await invokePurchaseAggregate(
    { role: "staff", store_id: 5 },
    { store_id: "6" },
  );
  assert.strictEqual(crossStorePurchases.statusCode, 403);

  async function invokeProductSalesAggregate(user, query = {}) {
    const response = {
      statusCode: 200,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };
    await controller.getProductSalesAggregate({
      user,
      query,
      headers: { authorization: "Bearer test-token" },
    }, response);
    return response;
  }
  const staffProductSales = await invokeProductSalesAggregate({ id: 17, role: "staff", store_id: 5 });
  assert.strictEqual(staffProductSales.statusCode, 200);
  assert.strictEqual(staffProductSales.body.store_id, 5);
  assert.deepStrictEqual(staffProductSales.body.product_sales, []);
  const crossStoreProductSales = await invokeProductSalesAggregate(
    { id: 17, role: "staff", store_id: 5 },
    { store_id: "6" },
  );
  assert.strictEqual(crossStoreProductSales.statusCode, 403);

  console.log("order aggregate tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
