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

// Public by design: the login screen displays only the configured admin contact email.
router.get("/support-contact", authController.getSupportContact);

// 🔥 ROUTE PROTECTED (cần token)
router.get("/me", verifyToken, authController.getCurrentUser);

router.get(
  "/employees",
  verifyToken,
  checkRole(["admin", "manager"]),
  authController.getEmployees,
);

router.get(
  "/employees/:employee_id",
  verifyToken,
  checkRole(["admin", "manager", "staff"]),
  authController.getEmployeeProfile,
);

router.patch(
  "/employees/:employee_id",
  verifyToken,
  checkRole(["admin", "manager"]),
  authController.updateEmployeeProfile,
);

router.get(
  "/staff-counts",
  verifyToken,
  checkRole(["admin", "manager"]),
  authController.getStaffCounts,
);

router.get(
  "/stores/:store_id/staff",
  verifyToken,
  checkRole(["admin", "manager"]),
  authController.getStoreStaff,
);

router.get(
  "/stores/:store_id/managers",
  verifyToken,
  checkRole(["admin", "manager", "staff"]),
  authController.getStoreManagers,
);

router.get(
  "/stores/:store_id/order-creators",
  verifyToken,
  checkRole(["admin", "manager", "staff"]),
  authController.getStoreOrderCreators,
);

router.get("/profile", verifyToken, checkRole(["admin", "manager", "staff"]), authController.getMyProfile);
router.patch("/profile", verifyToken, checkRole(["admin", "manager", "staff"]), authController.updateMyProfile);
router.patch("/change-password", verifyToken, checkRole(["admin", "manager", "staff"]), authController.changePassword);

router.post(
  "/accounts",
  verifyToken,
  checkRole(["admin", "manager"]),
  authController.createAccount,
);
router.patch(
  "/accounts/:account_id",
  verifyToken,
  checkRole(["admin", "manager"]),
  authController.updateAccount,
);
router.delete(
  "/accounts/:account_id",
  verifyToken,
  checkRole(["admin", "manager"]),
  authController.deleteAccount,
);

module.exports = router;
