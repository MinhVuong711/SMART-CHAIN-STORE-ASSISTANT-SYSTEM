USE customer_db;

SET @has_customers_is_deleted = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'customers' AND COLUMN_NAME = 'is_deleted'
);
SET @add_customers_is_deleted = IF(
  @has_customers_is_deleted = 0,
  'ALTER TABLE customers ADD COLUMN is_deleted TINYINT(1) NOT NULL DEFAULT 0',
  'SELECT 1'
);
PREPARE add_customers_is_deleted FROM @add_customers_is_deleted;
EXECUTE add_customers_is_deleted;
DEALLOCATE PREPARE add_customers_is_deleted;

SET @has_customers_customer_type = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'customers' AND COLUMN_NAME = 'customer_type'
);
SET @add_customers_customer_type = IF(
  @has_customers_customer_type = 0,
  'ALTER TABLE customers ADD COLUMN customer_type VARCHAR(16) NOT NULL DEFAULT ''regular''',
  'SELECT 1'
);
PREPARE add_customers_customer_type FROM @add_customers_customer_type;
EXECUTE add_customers_customer_type;
DEALLOCATE PREPARE add_customers_customer_type;
