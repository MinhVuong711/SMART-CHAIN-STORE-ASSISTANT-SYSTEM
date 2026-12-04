const express = require("express");
const router = express.Router();

const controller = require("../controllers/analytics.controller");
const { verifyToken, checkRole } = require("../../shared/auth.middleware");

// Reports remain restricted to admins and managers; staff may access their store's top products only.

// Tổng doanh thu
router.get(
  "/revenue",
  verifyToken,
  checkRole(["admin", "manager"]),
  controller.getRevenue,
);

// Doanh thu theo ngày
router.get(
  "/revenue/daily",
  verifyToken,
  checkRole(["admin", "manager"]),
  controller.getDailyRevenue,
);

router.get(
  "/revenue/compare",
  verifyToken,
  checkRole(["admin", "manager"]),
  controller.getRevenueComparison,
);

// Top sản phẩm bán chạy
router.get(
  "/top-products",
  verifyToken,
  checkRole(["admin", "manager", "staff"]),
  controller.getTopProducts,
);

// Tổng hợp tất cả
router.get(
  "/summary",
  verifyToken,
  checkRole(["admin", "manager"]),
  controller.getSummary,
);

router.get(
  "/employee-performance",
  verifyToken,
  checkRole(["admin", "manager"]),
  controller.getEmployeePerformance,
);

router.get(
  "/top-customers",
  verifyToken,
  checkRole(["admin", "manager"]),
  controller.getTopCustomers,
);

module.exports = router;
