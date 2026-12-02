const express = require("express");
const router = express.Router();

const authController = require("../controllers/auth.controller");
const { verifyToken, checkRole } = require("../../shared/auth.middleware");

// TEST ROUTE (public)
router.get("/test", (req, res) => {
  res.send("AUTH OK");
});

// REGISTER STAFF (admin only)
router.post(
  "/register",
  verifyToken,
  checkRole(["admin"]),
  authController.register,
);

// LOGIN (public)
router.post("/login", authController.login);

// 🔥 ROUTE PROTECTED (cần token)
router.get("/me", verifyToken, (req, res) => {
  res.json({
    message: "Protected route success",
    user: req.user,
  });
});

router.get(
  "/staff-counts",
  verifyToken,
  checkRole(["admin"]),
  authController.getStaffCounts,
);

router.get(
  "/stores/:store_id/staff",
  verifyToken,
  checkRole(["admin"]),
  authController.getStoreStaff,
);

router.get(
  "/stores/:store_id/order-creators",
  verifyToken,
  checkRole(["admin", "staff"]),
  authController.getStoreOrderCreators,
);

module.exports = router;
