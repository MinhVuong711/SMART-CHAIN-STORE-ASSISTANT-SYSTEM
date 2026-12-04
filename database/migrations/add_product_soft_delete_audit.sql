USE product_db;

SET @has_products_is_deleted = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'is_deleted'
);
SET @add_products_is_deleted = IF(
  @has_products_is_deleted = 0,
  'ALTER TABLE products ADD COLUMN is_deleted TINYINT(1) NOT NULL DEFAULT 0',
  'SELECT 1'
);
PREPARE add_products_is_deleted FROM @add_products_is_deleted;
EXECUTE add_products_is_deleted;
DEALLOCATE PREPARE add_products_is_deleted;

SET @has_products_deleted_at = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'deleted_at'
);
SET @add_products_deleted_at = IF(
  @has_products_deleted_at = 0,
  'ALTER TABLE products ADD COLUMN deleted_at DATETIME NULL',
  'SELECT 1'
);
PREPARE add_products_deleted_at FROM @add_products_deleted_at;
EXECUTE add_products_deleted_at;
DEALLOCATE PREPARE add_products_deleted_at;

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
