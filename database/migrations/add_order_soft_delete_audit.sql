USE order_db;

SET @has_orders_is_deleted = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'is_deleted'
);
SET @add_orders_is_deleted = IF(
  @has_orders_is_deleted = 0,
  'ALTER TABLE orders ADD COLUMN is_deleted TINYINT(1) NOT NULL DEFAULT 0',
  'SELECT 1'
);
PREPARE add_orders_is_deleted FROM @add_orders_is_deleted;
EXECUTE add_orders_is_deleted;
DEALLOCATE PREPARE add_orders_is_deleted;

SET @has_orders_deleted_at = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'deleted_at'
);
SET @add_orders_deleted_at = IF(
  @has_orders_deleted_at = 0,
  'ALTER TABLE orders ADD COLUMN deleted_at DATETIME NULL',
  'SELECT 1'
);
PREPARE add_orders_deleted_at FROM @add_orders_deleted_at;
EXECUTE add_orders_deleted_at;
DEALLOCATE PREPARE add_orders_deleted_at;

SET @has_orders_deleted_by = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'deleted_by'
);
SET @add_orders_deleted_by = IF(
  @has_orders_deleted_by = 0,
  'ALTER TABLE orders ADD COLUMN deleted_by INT NULL',
  'SELECT 1'
);
PREPARE add_orders_deleted_by FROM @add_orders_deleted_by;
EXECUTE add_orders_deleted_by;
DEALLOCATE PREPARE add_orders_deleted_by;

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
