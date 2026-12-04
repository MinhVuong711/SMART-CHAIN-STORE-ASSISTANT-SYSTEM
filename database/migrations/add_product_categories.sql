USE product_db;

CREATE TABLE IF NOT EXISTS product_categories (
  id INT NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_product_categories_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET @has_products_category_id = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'category_id'
);
SET @add_products_category_id = IF(
  @has_products_category_id = 0,
  'ALTER TABLE products ADD COLUMN category_id INT NULL',
  'SELECT 1'
);
PREPARE add_products_category_id FROM @add_products_category_id;
EXECUTE add_products_category_id;
DEALLOCATE PREPARE add_products_category_id;

SET @has_products_category_fk = (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'products'
    AND CONSTRAINT_NAME = 'fk_products_category'
    AND CONSTRAINT_TYPE = 'FOREIGN KEY'
);
SET @add_products_category_fk = IF(
  @has_products_category_fk = 0,
  'ALTER TABLE products ADD CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES product_categories (id) ON DELETE RESTRICT',
  'SELECT 1'
);
PREPARE add_products_category_fk FROM @add_products_category_fk;
EXECUTE add_products_category_fk;
DEALLOCATE PREPARE add_products_category_fk;
