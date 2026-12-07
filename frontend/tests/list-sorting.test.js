import assert from "node:assert/strict";
import { test } from "node:test";
import { sortCustomers } from "../public/assets/js/utils/customer-sort.js";
import { sortOrders } from "../public/assets/js/utils/order-sort.js";
import { orderCompleterDisplay } from "../public/assets/js/utils/order-completer-display.js";
import { orderCreatorFilterLabel } from "../public/assets/js/utils/order-creator-label.js";
import { orderStatusClass, orderStatusLabel } from "../public/assets/js/utils/order-status.js";
import {
  canFilterCancelledOrders,
  matchesStaffCreatorFilter,
  shouldShowCompleterFilter,
  shouldShowStaffCreatorFilter,
} from "../public/assets/js/utils/order-filter-visibility.js";

const customers = [
  { id: 3, name: "Trần An" },
  { id: 2, name: "Bình" },
  { id: 1, name: "An" },
];

test("customer sorting supports Vietnamese name order and completed purchase quantity", () => {
  assert.deepEqual(sortCustomers(customers, "name-asc").map(({ id }) => id), [1, 2, 3]);
  assert.deepEqual(sortCustomers(customers, "name-desc").map(({ id }) => id), [3, 2, 1]);
  assert.deepEqual(
    sortCustomers(customers, "purchases", new Map([["1", 2], ["2", 7]])).map(({ id }) => id),
    [2, 1, 3],
  );
  assert.deepEqual(
    sortCustomers(customers, "purchases-asc", new Map([["1", 2], ["2", 7]])).map(({ id }) => id),
    [3, 1, 2],
  );
  assert.deepEqual(sortCustomers(customers, "default"), customers);
});

test("order sorting orders completed timestamps and keeps pending orders last", () => {
  const orders = [
    { id: 1, completed_at: null, created_at: "2026-03-03T10:00:00" },
    { id: 2, completed_at: "2026-03-02T10:00:00", created_at: "2026-03-01T10:00:00" },
    { id: 3, completed_at: "2026-03-03T10:00:00", created_at: "2026-03-02T10:00:00" },
  ];
  assert.deepEqual(sortOrders(orders, "completed-desc").map(({ id }) => id), [3, 2, 1]);
  assert.deepEqual(sortOrders(orders, "completed-asc").map(({ id }) => id), [2, 3, 1]);
  assert.deepEqual(sortOrders(orders, "").map(({ id }) => id), [1, 3, 2]);
});

test("order completer display uses the audited role when the viewer cannot resolve the identity", () => {
  assert.deepEqual(
    orderCompleterDisplay({ completed_by: 1, completed_by_role: "admin" }, null),
    { name: "Quản trị viên", role: "Admin", employeeCode: "Chưa xác định" },
  );
  assert.deepEqual(
    orderCompleterDisplay(
      { completed_by: 41, completed_by_role: "manager" },
      { id: 41, role: "manager", full_name: "Trần Đức Anh", employee_code: "M-41" },
    ),
    { name: "Trần Đức Anh", role: "Manager", employeeCode: "M-41" },
  );
});

test("order statuses display consistent Vietnamese labels and completed color class", () => {
  assert.equal(orderStatusLabel("pending_approval"), "Chờ Duyệt");
  assert.equal(orderStatusLabel("completed"), "Hoàn thành");
  assert.equal(orderStatusLabel("pending"), "Chờ xử lý");
  assert.equal(orderStatusLabel("cancelled"), "Đã hủy");
  assert.equal(orderStatusLabel("canceled"), "Đã hủy");
  assert.equal(orderStatusClass("completed"), "completed");
  assert.equal(orderStatusClass("pending_approval"), "status-awaiting-approval");
  assert.equal(orderStatusClass("pending"), "status-pending");
  assert.equal(orderStatusClass("cancelled"), "");
});

test("completion filter labels Admin and Manager roles while leaving Staff unqualified", () => {
  assert.equal(orderCreatorFilterLabel({
    role: "manager",
    username: "manager-login",
    full_name: "Trần Đức Anh",
  }), "Trần Đức Anh - Manager");
  assert.equal(orderCreatorFilterLabel({
    role: "staff",
    username: "staff-login",
    full_name: "Lê Huy Hoàng",
  }), "Lê Huy Hoàng");
  assert.equal(orderCreatorFilterLabel({
    role: "admin",
    username: "admin-login",
    full_name: "Quản trị viên",
  }), "Quản trị viên - Admin");
});

test("order filters retain role visibility and let Staff filter orders by creator", () => {
  assert.equal(canFilterCancelledOrders("admin"), true);
  assert.equal(canFilterCancelledOrders("MANAGER"), true);
  assert.equal(canFilterCancelledOrders("staff"), true);
  assert.equal(shouldShowCompleterFilter("staff"), false);
  assert.equal(shouldShowCompleterFilter("manager"), true);
  assert.equal(shouldShowStaffCreatorFilter("staff"), true);
  assert.equal(shouldShowStaffCreatorFilter("manager"), false);
  const order = { created_by: 7 };
  assert.equal(matchesStaffCreatorFilter(order, 8, ""), true);
  assert.equal(matchesStaffCreatorFilter(order, 7, "mine"), true);
  assert.equal(matchesStaffCreatorFilter(order, 8, "mine"), false);
  assert.equal(matchesStaffCreatorFilter(order, 8, "all"), true);
});
