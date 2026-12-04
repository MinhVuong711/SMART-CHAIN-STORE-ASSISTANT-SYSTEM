const express = require("express");
const router = express.Router();

const controller = require("../controllers/product.controller");
const { verifyToken, checkRole } = require("../../shared/auth.middleware");

router.get("/categories", verifyToken, checkRole(["admin", "manager", "staff"]), controller.getCategories);
router.post("/categories", verifyToken, checkRole(["admin"]), controller.createCategory);
router.put("/categories/:id", verifyToken, checkRole(["admin"]), controller.updateCategory);
router.delete("/categories/:id", verifyToken, checkRole(["admin"]), controller.deleteCategory);

// Product data is store-scoped.  Require the same auth boundary as the
// other store APIs so a staff token cannot read another simulated branch.
router.get("/:store_id/products", verifyToken, checkRole(["admin", "manager", "staff"]), controller.getAll);
router.get("/:store_id/products/:id", verifyToken, checkRole(["admin", "manager", "staff"]), controller.getById);

router.patch(
  "/:store_id/products/:id/stock",
  verifyToken,
  checkRole(["admin", "manager", "staff"]),
  controller.adjustStock,
);

// Staff can view products but only managers and admins can change them.
router.post(
  "/:store_id/products",
  verifyToken,
  checkRole(["admin", "manager"]),
  controller.create,
);

router.put(
  "/:store_id/products/:id",
  verifyToken,
  checkRole(["admin", "manager"]),
  controller.update,
);

router.delete(
  "/:store_id/products/:id",
  verifyToken,
  checkRole(["admin", "manager"]),
  controller.remove,
);

module.exports = router;
