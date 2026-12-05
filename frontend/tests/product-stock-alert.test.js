import assert from "node:assert/strict";
import { test } from "node:test";
import { renderProductStockAlert } from "../public/assets/js/utils/product-stock-alert.js";

test("shows a low-stock warning below ten units", () => {
  const alert = renderProductStockAlert({ stock_quantity: 9 });

  assert.match(alert, /product-stock-alert/);
  assert.match(alert, /Sắp hết/);
  assert.match(alert, /còn 9 sản phẩm/);
});

test("does not duplicate the out-of-stock status or warn at the threshold", () => {
  assert.equal(renderProductStockAlert({ stock_quantity: 0 }), "");
  assert.equal(renderProductStockAlert({ stock_quantity: 10 }), "");
});

test("does not warn when stock is missing or invalid", () => {
  assert.equal(renderProductStockAlert({ stock_quantity: null }), "");
  assert.equal(renderProductStockAlert({ stock_quantity: "unknown" }), "");
  assert.equal(renderProductStockAlert({ stock_quantity: -1 }), "");
});
