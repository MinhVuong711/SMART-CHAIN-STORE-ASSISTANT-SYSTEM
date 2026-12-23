import assert from "node:assert/strict";
import { test } from "node:test";

const {
  deadlineLabel,
  defaultReportDate,
  monthLabel,
  excludedOrderIds,
  ratingStars,
  reportDateLabel,
  reportStatus,
  shiftLabel,
} = await import("../public/assets/js/utils/daily-report.js");

test("trước 17:00 gợi ý phiếu hôm qua, từ 17:00 gợi ý phiếu hôm nay", () => {
  assert.equal(defaultReportDate(new Date(2026, 11, 22, 16, 59)), "2026-12-21");
  assert.equal(defaultReportDate(new Date(2026, 11, 22, 17, 0)), "2026-12-22");
  assert.equal(defaultReportDate(new Date(2027, 0, 1, 9, 0)), "2026-12-31");
});

test("đơn bỏ tick là đơn không được tính KPI", () => {
  const items = [{ order_id: 11 }, { order_id: 12 }, { order_id: 13 }];
  assert.deepEqual(excludedOrderIds(items, ["11", "13"]), [12]);
  assert.deepEqual(excludedOrderIds(items, [11, 12, 13]), []);
  assert.deepEqual(excludedOrderIds(items, []), [11, 12, 13]);
});

test("đơn theo quy tắc cũ không bao giờ bị tính là bỏ tick", () => {
  const items = [{ order_id: 21, legacy_rule: true }, { order_id: 22 }, { order_id: 23, legacy_rule: false }];
  assert.deepEqual(excludedOrderIds(items, []), [22, 23]);
  assert.deepEqual(excludedOrderIds(items, ["22"]), [23]);
});

test("nhãn hiển thị báo cáo chốt ca", () => {
  assert.equal(reportDateLabel("2026-12-22"), "22/12/2026");
  assert.equal(shiftLabel("2026-12-21 17:00:00", "2026-12-22 17:00:00"), "17:00 21/12 → 17:00 22/12");
  assert.equal(reportStatus("submitted").label, "Chờ Admin duyệt");
  assert.equal(reportStatus("approved").label, "Đã duyệt");
  assert.equal(reportStatus("rejected").label, "Bị từ chối");
  assert.equal(ratingStars(4), "★★★★☆");
});

test("nhãn hạn gửi, tháng và trạng thái chưa gửi", () => {
  assert.equal(deadlineLabel("2026-12-23 12:00:00"), "12:00 23/12/2026");
  assert.equal(deadlineLabel(""), "—");
  assert.equal(monthLabel("2026-12"), "12/2026");
  assert.equal(reportStatus("missing").label, "Chưa gửi");
});
