USE auth_db;

SET @has_users_created_at = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'created_at'
);
SET @add_users_created_at = IF(
  @has_users_created_at = 0,
  'ALTER TABLE users ADD COLUMN created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP',
  'SELECT 1'
);
PREPARE add_users_created_at FROM @add_users_created_at;
EXECUTE add_users_created_at;
DEALLOCATE PREPARE add_users_created_at;

SET @has_users_full_name = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'full_name'
);
SET @add_users_full_name = IF(
  @has_users_full_name = 0,
  'ALTER TABLE users ADD COLUMN full_name VARCHAR(255) NULL',
  'SELECT 1'
);
PREPARE add_users_full_name FROM @add_users_full_name;
EXECUTE add_users_full_name;
DEALLOCATE PREPARE add_users_full_name;

SET @has_users_date_of_birth = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'date_of_birth'
);
SET @add_users_date_of_birth = IF(
  @has_users_date_of_birth = 0,
  'ALTER TABLE users ADD COLUMN date_of_birth DATE NULL',
  'SELECT 1'
);
PREPARE add_users_date_of_birth FROM @add_users_date_of_birth;
EXECUTE add_users_date_of_birth;
DEALLOCATE PREPARE add_users_date_of_birth;

SET @has_users_hometown = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'hometown'
);
SET @add_users_hometown = IF(
  @has_users_hometown = 0,
  'ALTER TABLE users ADD COLUMN hometown VARCHAR(255) NULL',
  'SELECT 1'
);
PREPARE add_users_hometown FROM @add_users_hometown;
EXECUTE add_users_hometown;
DEALLOCATE PREPARE add_users_hometown;

SET @has_users_gender = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'gender'
);
SET @add_users_gender = IF(
  @has_users_gender = 0,
  'ALTER TABLE users ADD COLUMN gender VARCHAR(16) NULL',
  'SELECT 1'
);
PREPARE add_users_gender FROM @add_users_gender;
EXECUTE add_users_gender;
DEALLOCATE PREPARE add_users_gender;

SET @has_users_phone = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'phone'
);
SET @add_users_phone = IF(
  @has_users_phone = 0,
  'ALTER TABLE users ADD COLUMN phone VARCHAR(32) NULL',
  'SELECT 1'
);
PREPARE add_users_phone FROM @add_users_phone;
EXECUTE add_users_phone;
DEALLOCATE PREPARE add_users_phone;

SET @has_users_email = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'email'
);
SET @add_users_email = IF(
  @has_users_email = 0,
  'ALTER TABLE users ADD COLUMN email VARCHAR(255) NULL',
  'SELECT 1'
);
PREPARE add_users_email FROM @add_users_email;
EXECUTE add_users_email;
DEALLOCATE PREPARE add_users_email;

SET @has_users_national_id_encrypted = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'national_id_encrypted'
);
SET @add_users_national_id_encrypted = IF(
  @has_users_national_id_encrypted = 0,
  'ALTER TABLE users ADD COLUMN national_id_encrypted VARCHAR(512) NULL',
  'SELECT 1'
);
PREPARE add_users_national_id_encrypted FROM @add_users_national_id_encrypted;
EXECUTE add_users_national_id_encrypted;
DEALLOCATE PREPARE add_users_national_id_encrypted;

SET @has_users_role_store_index = (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'users'
    AND INDEX_NAME = 'idx_users_role_store'
);
SET @add_users_role_store_index = IF(
  @has_users_role_store_index = 0,
  'ALTER TABLE users ADD INDEX idx_users_role_store (role, store_id)',
  'SELECT 1'
);
PREPARE add_users_role_store_index FROM @add_users_role_store_index;
EXECUTE add_users_role_store_index;
DEALLOCATE PREPARE add_users_role_store_index;
