USE customer_db;

SET @customer_id_is_auto_increment = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'customers'
    AND COLUMN_NAME = 'id'
    AND EXTRA LIKE '%auto_increment%'
);
SET @customer_id_type = (
  SELECT COLUMN_TYPE
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'customers'
    AND COLUMN_NAME = 'id'
);
SET @fix_customer_id_auto_increment = IF(
  @customer_id_is_auto_increment = 0,
  CONCAT('ALTER TABLE customers MODIFY COLUMN id ', @customer_id_type, ' NOT NULL AUTO_INCREMENT'),
  'SELECT 1'
);
PREPARE fix_customer_id_auto_increment FROM @fix_customer_id_auto_increment;
EXECUTE fix_customer_id_auto_increment;
DEALLOCATE PREPARE fix_customer_id_auto_increment;
