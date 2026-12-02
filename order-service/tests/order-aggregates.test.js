const assert = require("assert");

const statements = [];
const database = {
  async query(sql, params) {
    statements.push({ sql, params });
    if (sql.includes("AS total_orders")) {
      return [[{ total_orders: 7, total_revenue: 1250 }]];
    }
    if (sql.includes("GROUP BY status")) {
      return [[{ status: "completed", count: 4 }, { status: "pending", count: 3 }]];
    }
    if (sql.includes("GROUP BY DATE(created_at)")) {
      return [[{ date: "2026-03-12", order_count: 2, revenue: 450 }]];
    }
    if (sql.includes("AS order_count")) {
      return [[{ order_count: 2, revenue: 450 }]];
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
  assert.strictEqual(summary.today_orders, 2);
  assert.strictEqual(summary.yesterday_revenue, 450);
  assert(statements.slice(0, 3).every(({ sql }) => sql.includes("created_at")));
  assert(statements.slice(0, 3).every(({ sql }) => !sql.includes("completed_at")));
  assert(statements[0].params.includes("2026-03-01 00:00:00"));
  assert(statements[0].params.includes("2026-03-31 00:00:00"));

  const customers = await orderService.getTopCustomersAggregate(5, "2026-03-01", "2026-03-31");
  assert.deepStrictEqual(customers, [
    { customer_id: 21, completed_orders: 3, total_spent: 900 },
    { customer_id: 22, completed_orders: 1, total_spent: 350 },
  ]);
  const customerQuery = statements[5];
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
  const allTimeCustomerQuery = statements[6];
  assert(!allTimeCustomerQuery.sql.includes("completed_at >="));
  assert(!allTimeCustomerQuery.sql.includes("completed_at <"));
  assert.deepStrictEqual(allTimeCustomerQuery.params, [5]);

  const monthlyEmployees = await orderService.getEmployeeCompletions(5, "2026-03");
  assert.deepStrictEqual(monthlyEmployees, [{ employee_id: 17, completed_orders: 5 }]);
  const monthlyEmployeeQuery = statements[7];
  assert(monthlyEmployeeQuery.sql.includes("completed_at >= ?"));
  assert(monthlyEmployeeQuery.sql.includes("completed_at < DATE_ADD(?, INTERVAL 1 MONTH)"));
  assert.deepStrictEqual(monthlyEmployeeQuery.params, [5, "2026-03-01 00:00:00", "2026-03-01 00:00:00"]);

  const allTimeEmployees = await orderService.getEmployeeCompletions(5);
  assert.deepStrictEqual(allTimeEmployees, [{ employee_id: 17, completed_orders: 5 }]);
  const allTimeEmployeeQuery = statements[8];
  assert(allTimeEmployeeQuery.sql.includes("status = 'completed'"));
  assert(allTimeEmployeeQuery.sql.includes("completed_by IS NOT NULL"));
  assert(!allTimeEmployeeQuery.sql.includes("completed_at"));
  assert.deepStrictEqual(allTimeEmployeeQuery.params, [5]);
  console.log("order aggregate tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
