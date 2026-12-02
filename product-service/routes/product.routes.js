const express = require("express");
const router = express.Router();

const controller = require("../controllers/product.controller");
const { verifyToken, checkRole } = require("../../shared/auth.middleware");

// Product data is store-scoped.  Require the same auth boundary as the
// other store APIs so a staff token cannot read another simulated branch.
router.get("/:store_id/products", verifyToken, checkRole(["admin", "staff"]), controller.getAll);
router.get("/:store_id/products/:id", verifyToken, checkRole(["admin", "staff"]), controller.getById);

router.patch(
  "/:store_id/products/:id/stock",
  verifyToken,
  checkRole(["admin", "staff"]),
  controller.adjustStock,
);

// CREATE -> admin + staff
router.post(
  "/:store_id/products",
  verifyToken,
  checkRole(["admin", "staff"]),
  controller.create,
);

// UPDATE -> admin + staff
router.put(
  "/:store_id/products/:id",
  verifyToken,
  checkRole(["admin", "staff"]),
  controller.update,
);

// DELETE -> admin + staff
router.delete(
  "/:store_id/products/:id",
  verifyToken,
  checkRole(["admin", "staff"]),
  controller.remove,
);

module.exports = router;
