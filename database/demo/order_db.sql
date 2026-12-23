CREATE DATABASE IF NOT EXISTS order_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE order_db;

-- Audit trail written by the service (account, inventory and order changes).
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

CREATE TABLE IF NOT EXISTS orders (
  id INT NOT NULL AUTO_INCREMENT,
  created_by INT NOT NULL,
  customer_id INT NULL,
  store_id INT NOT NULL,
  total_price DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  status VARCHAR(50) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  approved_at DATETIME NULL,
  completed_by INT NULL,
  completed_at DATETIME NULL,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  deleted_at DATETIME NULL,
  deleted_by INT NULL,
  PRIMARY KEY (id),
  KEY idx_orders_store_deleted_created (store_id, is_deleted, created_at),
  KEY idx_orders_employee_approval (store_id, status, is_deleted, approved_at, created_by),
  KEY idx_orders_employee_completion (store_id, status, completed_at, completed_by),
  KEY idx_orders_store_deleted_status_customer (store_id, is_deleted, status, customer_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET @has_orders_created_at = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'orders'
    AND COLUMN_NAME = 'created_at'
);
SET @add_orders_created_at = IF(
  @has_orders_created_at = 0,
  'ALTER TABLE orders ADD COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP',
  'SELECT 1'
);
PREPARE add_orders_created_at FROM @add_orders_created_at;
EXECUTE add_orders_created_at;
DEALLOCATE PREPARE add_orders_created_at;

CREATE TABLE IF NOT EXISTS order_details (
  order_id INT NOT NULL,
  product_id INT NOT NULL,
  price DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  quantity INT NOT NULL DEFAULT 1,
  KEY idx_order_details_sales_covering (order_id, product_id, quantity, price),
  KEY idx_order_id (order_id),
  KEY idx_product_id (product_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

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

INSERT INTO orders (id, created_by, customer_id, store_id, total_price, status, created_at) VALUES
  (9001, 1, 101, 1, 25.00, 'completed', '2026-01-05 10:00:00'),
  (9002, 1, 102, 1, 15.40, 'completed', '2026-01-06 11:30:00'),
  (9003, 1, 201, 2, 12.20, 'completed', '2026-01-07 09:15:00'),
  (9004, 1, 301, 3, 16.10, 'completed', '2026-01-08 14:20:00'),
  (9005, 1, 401, 4, 14.80, 'completed', '2026-01-09 16:45:00'),
  (9006, 1, 501, 5, 19.20, 'completed', '2026-01-10 12:00:00'),
  (9007, 1, 601, 6, 25.00, 'completed', '2026-01-11 13:10:00')
ON DUPLICATE KEY UPDATE total_price=VALUES(total_price), status=VALUES(status), created_at=VALUES(created_at);

INSERT INTO order_details (order_id, product_id, price, quantity) VALUES
  (9001, 1001, 12.50, 2),
  (9002, 1002, 8.90, 1),
  (9002, 1003, 6.50, 1),
  (9003, 2001, 4.20, 2),
  (9003, 2002, 3.80, 1),
  (9004, 3001, 5.10, 1),
  (9004, 3002, 11.00, 1),
  (9005, 4001, 7.40, 2),
  (9006, 5001, 9.60, 2),
  (9007, 6001, 25.00, 1);
