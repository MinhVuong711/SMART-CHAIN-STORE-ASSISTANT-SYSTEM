import assert from "node:assert/strict";
import { test } from "node:test";

const { ORDER_APPROVAL_THRESHOLD, staffOrderActions, staffOrderNeedsApproval } = await import(
  "../public/assets/js/utils/order-approval.js"
);

test("chỉ đơn của nhân viên vượt 10 triệu mới là đơn ngoại lệ", () => {
  assert.equal(ORDER_APPROVAL_THRESHOLD, 10000000);
  assert.equal(staffOrderNeedsApproval("staff", 10000000), false);
  assert.equal(staffOrderNeedsApproval("staff", 10000001), true);
  assert.equal(staffOrderNeedsApproval("manager", 99000000), false);
  assert.equal(staffOrderNeedsApproval("admin", 99000000), false);
});

test("nhân viên chỉ thao tác trên đơn do chính mình tạo", () => {
  const staff = { id: 5, role: "staff" };
  assert.deepEqual(staffOrderActions({ created_by: 5, status: "pending" }, staff), { canComplete: true, canRequestPinApproval: false });
  assert.deepEqual(staffOrderActions({ created_by: 5, status: "pending_approval" }, staff), { canComplete: false, canRequestPinApproval: true });
  assert.deepEqual(staffOrderActions({ created_by: 6, status: "pending" }, staff), { canComplete: false, canRequestPinApproval: false });
  assert.deepEqual(staffOrderActions({ created_by: 5, status: "completed" }, staff), { canComplete: false, canRequestPinApproval: false });
  assert.deepEqual(staffOrderActions({ created_by: 8, status: "pending" }, { id: 8, role: "manager" }), { canComplete: false, canRequestPinApproval: false });
});
