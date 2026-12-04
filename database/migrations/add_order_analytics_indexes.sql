USE order_db;

SET @has_orders_analytics_index = (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'orders'
    AND INDEX_NAME = 'idx_orders_store_deleted_created'
);
SET @add_orders_analytics_index = IF(
  @has_orders_analytics_index = 0,
  'ALTER TABLE orders ADD INDEX idx_orders_store_deleted_created (store_id, is_deleted, created_at)',
  'SELECT 1'
);
PREPARE add_orders_analytics_index FROM @add_orders_analytics_index;
EXECUTE add_orders_analytics_index;
DEALLOCATE PREPARE add_orders_analytics_index;

SET @has_order_details_sales_index = (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'order_details'
    AND INDEX_NAME = 'idx_order_details_sales_covering'
);
SET @add_order_details_sales_index = IF(
  @has_order_details_sales_index = 0,
  'ALTER TABLE order_details ADD INDEX idx_order_details_sales_covering (order_id, product_id, quantity, price)',
  'SELECT 1'
);
PREPARE add_order_details_sales_index FROM @add_order_details_sales_index;
EXECUTE add_order_details_sales_index;
DEALLOCATE PREPARE add_order_details_sales_index;

SET @has_orders_customer_purchase_index = (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'orders'
    AND INDEX_NAME = 'idx_orders_store_deleted_status_customer'
);
SET @add_orders_customer_purchase_index = IF(
  @has_orders_customer_purchase_index = 0,
  'ALTER TABLE orders ADD INDEX idx_orders_store_deleted_status_customer (store_id, is_deleted, status, customer_id)',
  'SELECT 1'
);
PREPARE add_orders_customer_purchase_index FROM @add_orders_customer_purchase_index;
EXECUTE add_orders_customer_purchase_index;
DEALLOCATE PREPARE add_orders_customer_purchase_index;
