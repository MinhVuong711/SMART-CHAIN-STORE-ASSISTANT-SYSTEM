const express = require("express");
const router = express.Router();

const controller = require("../controllers/store.controller");
const { verifyToken, checkRole } = require("../../shared/auth.middleware");

router.get("/", verifyToken, checkRole(["admin"]), controller.getAll);
router.get("/:id", verifyToken, checkRole(["admin", "manager", "staff"]), controller.getById);

// CREATE → admin only
router.post("/", verifyToken, checkRole(["admin"]), controller.create);

router.put("/:id", verifyToken, checkRole(["admin", "manager"]), controller.update);

// DELETE → admin only (soft delete)
router.delete("/:id", verifyToken, checkRole(["admin"]), controller.remove);

module.exports = router;
