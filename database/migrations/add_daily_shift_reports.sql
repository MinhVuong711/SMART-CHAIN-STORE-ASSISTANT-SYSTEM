USE order_db;

-- Mốc áp dụng quy tắc KPI mới: đơn tạo từ thời điểm này chỉ được cộng vào
-- "Top nhân viên xuất sắc" khi nằm trong báo cáo chốt ca đã được Admin duyệt.
-- Đơn tạo trước mốc giữ nguyên cách tính cũ.
CREATE TABLE IF NOT EXISTS kpi_rule_settings (
  id TINYINT NOT NULL,
  kpi_rule_started_at DATETIME NOT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO kpi_rule_settings (id, kpi_rule_started_at) VALUES (1, NOW());

-- Phiếu báo cáo chốt ca (17:00) của quản lý chi nhánh, gửi Admin duyệt.
-- Ca của ngày D gồm các đơn hoàn thành trong [D-1 17:00, D 17:00).
CREATE TABLE IF NOT EXISTS daily_reports (
  id INT NOT NULL AUTO_INCREMENT,
  store_id INT NOT NULL,
  report_date DATE NOT NULL,
  period_start DATETIME NOT NULL,
  period_end DATETIME NOT NULL,
  status ENUM('submitted', 'approved', 'rejected') NOT NULL DEFAULT 'submitted',
  order_count INT NOT NULL DEFAULT 0,
  total_revenue DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  exception_count INT NOT NULL DEFAULT 0,
  cancelled_count INT NOT NULL DEFAULT 0,
  open_count INT NOT NULL DEFAULT 0,
  manager_note TEXT NOT NULL,
  submitted_by INT NOT NULL,
  submitted_at DATETIME NOT NULL,
  first_submitted_at DATETIME NULL,
  reviewed_by INT NULL,
  reviewed_at DATETIME NULL,
  reject_reason VARCHAR(500) NULL,
  rating TINYINT NULL,
  rating_comment VARCHAR(500) NULL,
  rated_by INT NULL,
  rated_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_daily_reports_store_date (store_id, report_date),
  KEY idx_daily_reports_status (status, submitted_at),
  KEY idx_daily_reports_store_status (store_id, status, report_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Danh sách đơn trong phiếu; included = 0 khi Admin bỏ tick (đơn không được tính KPI,
-- doanh thu vẫn tính bình thường).
CREATE TABLE IF NOT EXISTS daily_report_orders (
  report_id INT NOT NULL,
  order_id INT NOT NULL,
  store_id INT NOT NULL,
  created_by INT NULL,
  completed_by INT NULL,
  total_price DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  completed_at DATETIME NULL,
  requires_approval TINYINT(1) NOT NULL DEFAULT 0,
  included TINYINT(1) NOT NULL DEFAULT 1,
  credited_to INT NULL,
  legacy_rule TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (report_id, order_id),
  UNIQUE KEY uq_daily_report_orders_order (order_id),
  KEY idx_daily_report_orders_kpi (store_id, included, completed_by)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- credited_to: nhân viên được ghi KPI = người tạo đơn nếu là nhân viên (người bán trực tiếp),
-- ngược lại là người hoàn thành. legacy_rule = 1: đơn tạo trước mốc áp dụng, KPI tính theo
-- quy tắc cũ nên Admin không bỏ tick được. Bổ sung cột cho CSDL đã tạo bảng trước đó.
SET @has_credited_to = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'daily_report_orders' AND COLUMN_NAME = 'credited_to'
);
SET @add_credit_columns = IF(
  @has_credited_to = 0,
  'ALTER TABLE daily_report_orders
     ADD COLUMN credited_to INT NULL AFTER included,
     ADD COLUMN legacy_rule TINYINT(1) NOT NULL DEFAULT 0 AFTER credited_to',
  'SELECT 1'
);
PREPARE add_credit_columns FROM @add_credit_columns;
EXECUTE add_credit_columns;
DEALLOCATE PREPARE add_credit_columns;

-- first_submitted_at: thời điểm gửi phiếu lần đầu (gửi lại sau khi bị từ chối không đổi).
-- Hạn gửi phiếu ngày D là 12:00 ngày D+1; gửi lần đầu sau hạn thì phiếu bị gắn nhãn "Gửi muộn"
-- và ngày đó không được tính KPI quản lý. Bổ sung cột cho CSDL đã tạo bảng trước đó.
SET @has_first_submitted = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'daily_reports' AND COLUMN_NAME = 'first_submitted_at'
);
SET @add_first_submitted = IF(
  @has_first_submitted = 0,
  'ALTER TABLE daily_reports ADD COLUMN first_submitted_at DATETIME NULL AFTER submitted_at',
  'SELECT 1'
);
PREPARE add_first_submitted FROM @add_first_submitted;
EXECUTE add_first_submitted;
DEALLOCATE PREPARE add_first_submitted;
UPDATE daily_reports SET first_submitted_at = submitted_at WHERE first_submitted_at IS NULL;

-- Thông báo gửi quản lý khi Admin duyệt, từ chối hoặc đánh giá phiếu.
CREATE TABLE IF NOT EXISTS daily_report_notifications (
  id INT NOT NULL AUTO_INCREMENT,
  report_id INT NOT NULL,
  store_id INT NOT NULL,
  event ENUM('approved', 'rejected', 'rated') NOT NULL,
  actor_id INT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at DATETIME NULL,
  PRIMARY KEY (id),
  KEY idx_daily_report_notifications_store (store_id, read_at, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
