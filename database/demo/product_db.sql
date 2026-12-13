CREATE DATABASE IF NOT EXISTS product_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE product_db;

-- Audit trail written by the service (account, inventory and order changes).
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT NOT NULL AUTO_INCREMENT,
  actor_id INT NOT NULL,
  actor_role VARCHAR(32) NOT NULL,
  action VARCHAR(64) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id VARCHAR(64) NULL,
  store_id INT NULL,
  metadata JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_audit_actor_created (actor_id, created_at),
  KEY idx_audit_entity_created (entity_type, entity_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS product_categories (
  id INT NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_product_categories_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS products (
  id INT NOT NULL AUTO_INCREMENT,
  store_id INT NOT NULL,
  name VARCHAR(255) NOT NULL,
  price DECIMAL(12,2) NOT NULL,
  description TEXT NULL,
  stock_quantity INT UNSIGNED NULL DEFAULT NULL,
  stock_capacity INT UNSIGNED NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  deleted_at DATETIME NULL,
  category_id INT NULL,
  PRIMARY KEY (id),
  KEY idx_products_store_id (store_id),
  CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES product_categories (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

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

INSERT INTO products (id, store_id, name, price, description) VALUES
  (1001, 1, 'Demo Coffee Beans', 12.50, 'Synthetic demo product'),
  (1002, 1, 'Demo Tea Pack', 8.90, 'Synthetic demo product'),
  (1003, 1, 'Demo Mug', 6.50, 'Synthetic demo product'),
  (2001, 2, 'Demo Notebook', 4.20, 'Synthetic demo product'),
  (2002, 2, 'Demo Pen Set', 3.80, 'Synthetic demo product'),
  (3001, 3, 'Demo Soap', 5.10, 'Synthetic demo product'),
  (3002, 3, 'Demo Candle', 11.00, 'Synthetic demo product'),
  (4001, 4, 'Demo Biscuit Box', 7.40, 'Synthetic demo product'),
  (5001, 5, 'Demo Cheese Pack', 9.60, 'Synthetic demo product'),
  (6001, 6, 'Demo Gift Card', 25.00, 'Synthetic demo product')
ON DUPLICATE KEY UPDATE name=VALUES(name), price=VALUES(price), description=VALUES(description), store_id=VALUES(store_id);
