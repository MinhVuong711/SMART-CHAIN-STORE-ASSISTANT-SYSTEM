CREATE DATABASE IF NOT EXISTS customer_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE customer_db;

CREATE TABLE IF NOT EXISTS customers (
  id INT NOT NULL AUTO_INCREMENT,
  name VARCHAR(255) NULL,
  phone VARCHAR(32) NULL,
  email VARCHAR(255) NULL,
  store_id INT NOT NULL,
  customer_type VARCHAR(16) NOT NULL DEFAULT 'regular',
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_customer_store (id, store_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO customers (id, name, phone, email, store_id) VALUES
  (101, 'Demo Customer 101', '0000000101', NULL, 1),
  (102, 'Demo Customer 102', '0000000102', NULL, 1),
  (201, 'Demo Customer 201', '0000000201', NULL, 2),
  (301, 'Demo Customer 301', '0000000301', NULL, 3),
  (401, 'Demo Customer 401', '0000000401', NULL, 4),
  (501, 'Demo Customer 501', '0000000501', NULL, 5),
  (601, 'Demo Customer 601', '0000000601', NULL, 6)
ON DUPLICATE KEY UPDATE name=VALUES(name), phone=VALUES(phone), email=VALUES(email), store_id=VALUES(store_id);
