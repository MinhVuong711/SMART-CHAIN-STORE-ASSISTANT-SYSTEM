USE store_db;

SET @has_stores_phone = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'stores' AND COLUMN_NAME = 'phone'
);
SET @add_stores_phone = IF(
  @has_stores_phone = 0,
  'ALTER TABLE stores ADD COLUMN phone VARCHAR(32) NULL',
  'SELECT 1'
);
PREPARE add_stores_phone FROM @add_stores_phone;
EXECUTE add_stores_phone;
DEALLOCATE PREPARE add_stores_phone;
