CREATE DATABASE IF NOT EXISTS customer_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE customer_db;

CREATE TABLE IF NOT EXISTS customers (
  id INT NOT NULL,
  name VARCHAR(255) NULL,
  phone VARCHAR(32) NULL,
  email VARCHAR(255) NULL,
  store_id INT NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_customer_store (id, store_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO customers (id, name, phone, email, store_id) VALUES
  (101, 'Demo Customer 101', NULL, NULL, 1),
  (102, 'Demo Customer 102', NULL, NULL, 1),
  (201, 'Demo Customer 201', NULL, NULL, 2),
  (301, 'Demo Customer 301', NULL, NULL, 3),
  (401, 'Demo Customer 401', NULL, NULL, 4),
  (501, 'Demo Customer 501', NULL, NULL, 5),
  (601, 'Demo Customer 601', NULL, NULL, 6)
ON DUPLICATE KEY UPDATE name=VALUES(name), store_id=VALUES(store_id);
