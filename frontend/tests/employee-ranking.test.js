import assert from "node:assert/strict";
import { test } from "node:test";
import { topApprovedEmployees } from "../public/assets/js/utils/employee-ranking.js";

test("top approved employees are ranked by approvals and limited to three without mutating input", () => {
  const employees = [
    { employee_id: 4, name: "Fourth", approved_orders: 3 },
    { employee_id: 9, name: "First", approved_orders: 12 },
    { employee_id: 6, name: "Third", approved_orders: 7 },
    { employee_id: 2, name: "Second", approved_orders: 9 },
  ];

  assert.deepEqual(topApprovedEmployees(employees).map(({ name }) => name), [
    "First",
    "Second",
    "Third",
  ]);
  assert.deepEqual(employees.map(({ name }) => name), ["Fourth", "First", "Third", "Second"]);
});
