const express = require("express");
const router = express.Router();

const controller = require("../controllers/ai.controller");
const { verifyToken, checkRole } = require("../../shared/auth.middleware");

// AI answers and diagnostics follow the admin/manager permission matrix.
router.post("/ask", verifyToken, checkRole(["admin", "manager"]), controller.ask);
router.get("/experiment/health", verifyToken, checkRole(["admin", "manager"]), controller.experimentHealth);
router.post("/experiment/generate", verifyToken, checkRole(["admin"]), controller.experimentGenerate);

module.exports = router;
