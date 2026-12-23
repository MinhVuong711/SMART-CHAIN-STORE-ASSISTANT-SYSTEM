const express = require("express");
const router = express.Router();

const controller = require("../controllers/order.controller");
const dailyReportRoutes = require("./daily-report.routes");
const { verifyToken, checkRole } = require("../../shared/auth.middleware");

// Báo cáo chốt ca 17:00 (quản lý gửi, Admin duyệt) — khai báo trước các route /:order_id.
router.use("/daily-reports", dailyReportRoutes);

router.post("/", verifyToken, checkRole(["admin", "manager", "staff"]), controller.create);

router.get("/approval-settings", verifyToken, checkRole(["admin", "manager", "staff"]), controller.getApprovalSettings);
router.get("/recent", verifyToken, checkRole(["admin", "manager", "staff"]), controller.getRecent);
router.get("/", verifyToken, checkRole(["admin", "manager", "staff"]), controller.getAll);
router.get("/aggregate/customer-purchases", verifyToken, checkRole(["admin", "manager", "staff"]), controller.getCustomerPurchaseAggregate);
router.get("/aggregate/product-sales", verifyToken, checkRole(["admin", "manager", "staff"]), controller.getProductSalesAggregate);
router.get("/aggregate/summary", verifyToken, checkRole(["admin", "manager"]), controller.getSummaryAggregate);
router.get("/aggregate/top-customers", verifyToken, checkRole(["admin", "manager"]), controller.getTopCustomersAggregate);
router.get("/aggregate/new-customers", verifyToken, checkRole(["admin", "manager"]), controller.getNewCustomerAggregate);
router.get("/aggregate/employee-completions", verifyToken, checkRole(["admin", "manager"]), controller.getEmployeeCompletions);
router.get("/aggregate/employee-approvals", verifyToken, checkRole(["admin", "manager"]), controller.getEmployeeApprovals);
router.patch("/:order_id/approve", verifyToken, checkRole(["admin", "manager"]), controller.approveOrder);
router.patch("/:order_id/approve-pin", verifyToken, checkRole(["staff"]), controller.approveOrderWithPin);
router.patch("/:order_id/complete", verifyToken, checkRole(["admin", "manager", "staff"]), controller.completeOrder);
router.put("/:order_id", verifyToken, checkRole(["admin", "manager"]), controller.updateOrder);
router.delete("/:order_id", verifyToken, checkRole(["admin", "manager"]), controller.cancelOrder);
router.get("/customers/:customer_id/history", verifyToken, checkRole(["admin", "manager", "staff"]), controller.getCustomerHistory);

// Staff and managers can read orders only within their assigned store.
router.get(
  "/:order_id/details",
  verifyToken,
  checkRole(["admin", "manager", "staff"]),
  controller.getDetails,
);

module.exports = router;
