USE auth_db;

SET @has_employee_code = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'employee_code'
);
SET @add_employee_code = IF(
  @has_employee_code = 0,
  'ALTER TABLE users ADD COLUMN employee_code VARCHAR(64) NULL',
  'SELECT 1'
);
PREPARE add_employee_code FROM @add_employee_code;
EXECUTE add_employee_code;
DEALLOCATE PREPARE add_employee_code;

UPDATE users
SET employee_code = CONCAT(role, '_', COALESCE(CAST(store_id AS CHAR), 'global'), '_', id)
WHERE employee_code IS NULL OR employee_code = '';

ALTER TABLE users MODIFY employee_code VARCHAR(64) NULL;

SET @has_employee_code_index = (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'users'
    AND INDEX_NAME = 'uq_users_employee_code'
);
SET @add_employee_code_index = IF(
  @has_employee_code_index = 0,
  'ALTER TABLE users ADD UNIQUE INDEX uq_users_employee_code (employee_code)',
  'SELECT 1'
);
PREPARE add_employee_code_index FROM @add_employee_code_index;
EXECUTE add_employee_code_index;
DEALLOCATE PREPARE add_employee_code_index;
