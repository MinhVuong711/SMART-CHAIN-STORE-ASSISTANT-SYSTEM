USE order_db;

SET @has_approved_at = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'approved_at'
);
SET @add_approved_at = IF(
  @has_approved_at = 0,
  'ALTER TABLE orders ADD COLUMN approved_at DATETIME NULL AFTER completed_at',
  'SELECT 1'
);
PREPARE add_approved_at FROM @add_approved_at;
EXECUTE add_approved_at;
DEALLOCATE PREPARE add_approved_at;

SET @has_employee_approval_index = (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'orders'
    AND INDEX_NAME = 'idx_orders_employee_approval'
);
SET @add_employee_approval_index = IF(
  @has_employee_approval_index = 0,
  'ALTER TABLE orders ADD INDEX idx_orders_employee_approval (store_id, status, is_deleted, approved_at, created_by)',
  'SELECT 1'
);
PREPARE add_employee_approval_index FROM @add_employee_approval_index;
EXECUTE add_employee_approval_index;
DEALLOCATE PREPARE add_employee_approval_index;
