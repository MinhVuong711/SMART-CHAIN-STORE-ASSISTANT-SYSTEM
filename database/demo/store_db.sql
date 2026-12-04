CREATE DATABASE IF NOT EXISTS store_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE store_db;

CREATE TABLE IF NOT EXISTS stores (
  id INT NOT NULL AUTO_INCREMENT,
  name VARCHAR(255) NOT NULL,
  address VARCHAR(255) NULL,
  phone VARCHAR(32) NULL,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_stores_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO stores (id, name, address) VALUES
  (1, 'Store 1 - United Kingdom', 'London'),
  (2, 'Store 2 - Germany', 'Berlin'),
  (3, 'Store 3 - France', 'Paris'),
  (4, 'Store 4 - EIRE', 'Dublin'),
  (5, 'Store 5 - Netherlands', 'Amsterdam'),
  (6, 'Store 6 - Other Countries', 'International')
ON DUPLICATE KEY UPDATE name=VALUES(name), address=VALUES(address), is_deleted=0;
