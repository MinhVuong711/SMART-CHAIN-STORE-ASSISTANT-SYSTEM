const express = require("express");
const router = express.Router();

const controller = require("../controllers/daily-report.controller");
const { verifyToken, checkRole } = require("../../shared/auth.middleware");

// Quản lý chi nhánh lập và gửi phiếu chốt ca; Admin duyệt, đánh giá hoặc từ chối.
router.get("/notifications", verifyToken, checkRole(["admin", "manager"]), controller.notifications);
router.patch("/notifications/read-all", verifyToken, checkRole(["manager"]), controller.markAllRead);
router.patch("/notifications/:notification_id/read", verifyToken, checkRole(["manager"]), controller.markRead);
router.get("/preview", verifyToken, checkRole(["manager"]), controller.preview);
router.get("/", verifyToken, checkRole(["admin", "manager"]), controller.list);
// KPI quản lý theo tháng và lịch sử theo tháng (khai báo trước "/:report_id").
router.get("/kpi", verifyToken, checkRole(["admin", "manager"]), controller.managerKpi);
router.get("/kpi/history", verifyToken, checkRole(["admin", "manager"]), controller.managerKpiHistory);
router.post("/", verifyToken, checkRole(["manager"]), controller.submit);
router.get("/:report_id", verifyToken, checkRole(["admin", "manager"]), controller.detail);
router.patch("/:report_id/approve", verifyToken, checkRole(["admin"]), controller.approve);
router.patch("/:report_id/reject", verifyToken, checkRole(["admin"]), controller.reject);
router.patch("/:report_id/rate", verifyToken, checkRole(["admin"]), controller.rate);

module.exports = router;
