CREATE DATABASE IF NOT EXISTS auth_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE auth_db;

CREATE TABLE IF NOT EXISTS users (
  id INT NOT NULL AUTO_INCREMENT,
  username VARCHAR(255) NOT NULL,
  password VARCHAR(255) NOT NULL,
  role VARCHAR(32) NOT NULL DEFAULT 'staff',
  store_id INT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  employee_code VARCHAR(64) NULL,
  full_name VARCHAR(255) NULL,
  date_of_birth DATE NULL,
  hometown VARCHAR(255) NULL,
  gender VARCHAR(16) NULL,
  phone VARCHAR(32) NULL,
  email VARCHAR(255) NULL,
  national_id_encrypted VARCHAR(512) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username),
  UNIQUE KEY uq_users_employee_code (employee_code),
  KEY idx_users_role_store (role, store_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
