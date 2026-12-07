const LOW_STOCK_THRESHOLD = 10;
const numberFormat = new Intl.NumberFormat("vi-VN");

export function renderProductStockAlert(product) {
  if (product?.stock_quantity === null || product?.stock_quantity === undefined) {
    return "";
  }

  const quantity = Number(product.stock_quantity);
  if (!Number.isInteger(quantity) || quantity <= 0 || quantity >= LOW_STOCK_THRESHOLD) {
    return "";
  }

  const description = `Sản phẩm sắp hết hàng, còn ${numberFormat.format(quantity)} sản phẩm`;
  return `<span class="product-stock-alert" title="${description}"><i class="bi bi-exclamation-triangle-fill" aria-hidden="true"></i>Sắp hết</span>`;
}
