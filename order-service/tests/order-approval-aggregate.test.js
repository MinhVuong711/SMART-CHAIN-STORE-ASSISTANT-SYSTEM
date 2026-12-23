const assert = require("node:assert/strict");

const calls = [];
let kpiRuleStart = null;
const dbPath = require.resolve("../db");
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    async query(sql, params) {
      if (sql.includes("FROM kpi_rule_settings")) {
        if (kpiRuleStart === "missing") {
          const error = new Error("Table doesn't exist");
          error.code = "ER_NO_SUCH_TABLE";
          throw error;
        }
        return [kpiRuleStart ? [{ kpi_rule_started_at: kpiRuleStart }] : []];
      }
      calls.push({ sql, params });
      if (sql.includes("UNION ALL")) {
        return [[
          { employee_id: "17", approved_orders: "5" },
          { employee_id: 23, approved_orders: 1 },
        ]];
      }
      return [[
        { created_by: "17", approved_orders: "4" },
        { created_by: 23, approved_orders: 2 },
      ]];
    },
  },
};

const service = require("../services/order.service");

async function run() {
  // Chưa chạy migration báo cáo chốt ca: giữ nguyên cách tính cũ.
  kpiRuleStart = "missing";
  const monthly = await service.getEmployeeApprovals(5, "2026-03");
  assert.deepEqual(monthly, [
    { employee_id: 17, approved_orders: 4 },
    { employee_id: 23, approved_orders: 2 },
  ]);
  assert.deepEqual(calls[0].params, [5, "2026-03-01 00:00:00", "2026-03-01 00:00:00"]);
  assert.match(calls[0].sql, /status IN \('pending', 'completed'\)/);
  assert.match(calls[0].sql, /is_deleted = 0/);
  assert.match(calls[0].sql, /COALESCE\(approved_at, completed_at, created_at\)/);
  assert.match(calls[0].sql, /GROUP BY created_by/);

  await service.getEmployeeApprovals(5, { from: "2026-03-01", to: "2026-03-31" });
  assert.deepEqual(calls[1].params, [
    5,
    "2026-03-01 00:00:00",
    "2026-03-31 00:00:00",
  ]);
  assert.match(calls[1].sql, /COALESCE\(approved_at, completed_at, created_at\) < DATE_ADD\(\?, INTERVAL 1 DAY\)/);

  // Đã có mốc áp dụng: đơn cũ tính như trước, đơn mới chỉ tính khi nằm trong
  // phiếu chốt ca được Admin duyệt và không bị bỏ tick.
  kpiRuleStart = "2026-12-22 11:00:00";
  const ranked = await service.getEmployeeApprovals(5, "2026-12");
  assert.deepEqual(ranked, [
    { employee_id: 17, approved_orders: 5 },
    { employee_id: 23, approved_orders: 1 },
  ]);
  const combined = calls[2];
  assert.match(combined.sql, /created_at < \?/);
  assert.match(combined.sql, /COALESCE\(approved_at, completed_at, created_at\)/);
  assert.match(combined.sql, /report_order\.included = 1/);
  assert.match(combined.sql, /report\.status = 'approved'/);
  assert.match(combined.sql, /o\.status = 'completed'/);
  assert.match(combined.sql, /o\.created_at >= \?/);
  assert.match(combined.sql, /o\.completed_at >= \?/);
  assert.match(combined.sql, /SELECT COALESCE\(report_order\.credited_to, o\.completed_by\) AS employee_id/);
  assert.match(combined.sql, /report_order\.legacy_rule = 0/);
  assert.deepEqual(combined.params, [
    5, "2026-12-01 00:00:00", "2026-12-01 00:00:00", "2026-12-22 11:00:00",
    5, "2026-12-22 11:00:00", "2026-12-01 00:00:00", "2026-12-01 00:00:00",
  ]);
  console.log("order approval aggregate tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
