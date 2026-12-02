USE order_db;

SET @has_completed_by = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'completed_by'
);
SET @add_completed_by = IF(
  @has_completed_by = 0,
  'ALTER TABLE orders ADD COLUMN completed_by INT NULL',
  'SELECT 1'
);
PREPARE add_completed_by FROM @add_completed_by;
EXECUTE add_completed_by;
DEALLOCATE PREPARE add_completed_by;

SET @has_completed_at = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'completed_at'
);
SET @add_completed_at = IF(
  @has_completed_at = 0,
  'ALTER TABLE orders ADD COLUMN completed_at DATETIME NULL',
  'SELECT 1'
);
PREPARE add_completed_at FROM @add_completed_at;
EXECUTE add_completed_at;
DEALLOCATE PREPARE add_completed_at;

SET @has_employee_completion_index = (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'orders'
    AND INDEX_NAME = 'idx_orders_employee_completion'
);
SET @add_employee_completion_index = IF(
  @has_employee_completion_index = 0,
  'ALTER TABLE orders ADD INDEX idx_orders_employee_completion (store_id, status, completed_at, completed_by)',
  'SELECT 1'
);
PREPARE add_employee_completion_index FROM @add_employee_completion_index;
EXECUTE add_employee_completion_index;
DEALLOCATE PREPARE add_employee_completion_index;
