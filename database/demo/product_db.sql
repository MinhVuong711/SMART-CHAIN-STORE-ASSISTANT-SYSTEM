CREATE DATABASE IF NOT EXISTS product_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE product_db;

CREATE TABLE IF NOT EXISTS products (
  id INT NOT NULL AUTO_INCREMENT,
  store_id INT NOT NULL,
  name VARCHAR(255) NOT NULL,
  price DECIMAL(12,2) NOT NULL,
  description TEXT NULL,
  PRIMARY KEY (id),
  KEY idx_products_store_id (store_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO products (id, store_id, name, price, description) VALUES
  (1001, 1, 'Demo Coffee Beans', 12.50, 'Synthetic demo product'),
  (1002, 1, 'Demo Tea Pack', 8.90, 'Synthetic demo product'),
  (1003, 1, 'Demo Mug', 6.50, 'Synthetic demo product'),
  (2001, 2, 'Demo Notebook', 4.20, 'Synthetic demo product'),
  (2002, 2, 'Demo Pen Set', 3.80, 'Synthetic demo product'),
  (3001, 3, 'Demo Soap', 5.10, 'Synthetic demo product'),
  (3002, 3, 'Demo Candle', 11.00, 'Synthetic demo product'),
  (4001, 4, 'Demo Biscuit Box', 7.40, 'Synthetic demo product'),
  (5001, 5, 'Demo Cheese Pack', 9.60, 'Synthetic demo product'),
  (6001, 6, 'Demo Gift Card', 25.00, 'Synthetic demo product')
ON DUPLICATE KEY UPDATE name=VALUES(name), price=VALUES(price), description=VALUES(description), store_id=VALUES(store_id);
