USE product_db;

SET @has_products_stock_quantity = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'stock_quantity'
);
SET @add_products_stock_quantity = IF(
  @has_products_stock_quantity = 0,
  'ALTER TABLE products ADD COLUMN stock_quantity INT UNSIGNED NULL DEFAULT NULL',
  'SELECT 1'
);
PREPARE add_products_stock_quantity FROM @add_products_stock_quantity;
EXECUTE add_products_stock_quantity;
DEALLOCATE PREPARE add_products_stock_quantity;

SET @has_products_stock_capacity = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'stock_capacity'
);
SET @add_products_stock_capacity = IF(
  @has_products_stock_capacity = 0,
  'ALTER TABLE products ADD COLUMN stock_capacity INT UNSIGNED NULL',
  'SELECT 1'
);
PREPARE add_products_stock_capacity FROM @add_products_stock_capacity;
EXECUTE add_products_stock_capacity;
DEALLOCATE PREPARE add_products_stock_capacity;

SET @has_products_is_active = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'is_active'
);
SET @add_products_is_active = IF(
  @has_products_is_active = 0,
  'ALTER TABLE products ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1',
  'SELECT 1'
);
PREPARE add_products_is_active FROM @add_products_is_active;
EXECUTE add_products_is_active;
DEALLOCATE PREPARE add_products_is_active;
