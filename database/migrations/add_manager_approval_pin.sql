USE auth_db;

-- Mã PIN duyệt đơn của quản lý (chỉ lưu bcrypt hash) và bộ đếm nhập sai để chống dò PIN.
SET @has_approval_pin_hash = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'approval_pin_hash'
);
SET @add_approval_pin_columns = IF(
  @has_approval_pin_hash = 0,
  'ALTER TABLE users
     ADD COLUMN approval_pin_hash VARCHAR(255) NULL,
     ADD COLUMN approval_pin_updated_at DATETIME NULL,
     ADD COLUMN approval_pin_failed_attempts INT NOT NULL DEFAULT 0,
     ADD COLUMN approval_pin_locked_until DATETIME NULL',
  'SELECT 1'
);
PREPARE add_approval_pin_columns FROM @add_approval_pin_columns;
EXECUTE add_approval_pin_columns;
DEALLOCATE PREPARE add_approval_pin_columns;

-- Bản mã hóa hai chiều (AES-256-GCM) của PIN để quản lý/Admin xem lại sau khi xác thực mật khẩu.
-- Khóa mã hóa nằm ở auth-service (APPROVAL_PIN_ENCRYPTION_KEY, mặc định dẫn xuất từ JWT_SECRET).
SET @has_approval_pin_encrypted = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'approval_pin_encrypted'
);
SET @add_approval_pin_encrypted = IF(
  @has_approval_pin_encrypted = 0,
  'ALTER TABLE users ADD COLUMN approval_pin_encrypted VARCHAR(255) NULL AFTER approval_pin_hash',
  'SELECT 1'
);
PREPARE add_approval_pin_encrypted FROM @add_approval_pin_encrypted;
EXECUTE add_approval_pin_encrypted;
DEALLOCATE PREPARE add_approval_pin_encrypted;
