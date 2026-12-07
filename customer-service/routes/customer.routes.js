const express = require("express");
const router = express.Router();

const controller = require("../controllers/customer.controller");
const { verifyToken, checkRole } = require("../../shared/auth.middleware");

// Staff can create customers; managers can also manage customers in their store.
router.post("/", verifyToken, checkRole(["admin", "manager", "staff"]), controller.create);

router.get("/", verifyToken, checkRole(["admin", "manager", "staff"]), controller.getAll);
router.get("/aggregate/counts", verifyToken, checkRole(["admin", "manager", "staff"]), controller.getAggregateCounts);

// GET BY ID -> admin + staff
router.get(
  "/:id",
  verifyToken,
  checkRole(["admin", "manager", "staff"]),
  controller.getById,
);

// Staff can create and view customers, but only managers/admins can edit.
router.put(
  "/:id",
  verifyToken,
  checkRole(["admin", "manager"]),
  controller.update,
);

router.delete("/:id", verifyToken, checkRole(["admin", "manager"]), controller.remove);

module.exports = router;
