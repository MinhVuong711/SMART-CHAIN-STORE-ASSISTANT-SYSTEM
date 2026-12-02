const express = require("express");
const router = express.Router();

const controller = require("../controllers/order.controller");
const { verifyToken, checkRole } = require("../../shared/auth.middleware");

// CREATE ORDER → admin + staff
router.post("/", verifyToken, checkRole(["admin", "staff"]), controller.create);

// GET ALL → admin + staff
router.get("/", verifyToken, checkRole(["admin", "staff"]), controller.getAll);
router.get("/aggregate/product-sales", verifyToken, checkRole(["admin", "staff"]), controller.getProductSalesAggregate);
router.get("/aggregate/summary", verifyToken, checkRole(["admin", "staff"]), controller.getSummaryAggregate);
router.get("/aggregate/top-customers", verifyToken, checkRole(["admin", "staff"]), controller.getTopCustomersAggregate);
router.get("/aggregate/employee-completions", verifyToken, checkRole(["admin", "staff"]), controller.getEmployeeCompletions);
router.patch("/:order_id/complete", verifyToken, checkRole(["admin", "staff"]), controller.completeOrder);

// GET ORDER DETAILS → admin + staff ✅ thêm mới
router.get(
  "/:order_id/details",
  verifyToken,
  checkRole(["admin", "staff"]),
  controller.getDetails,
);

module.exports = router;
