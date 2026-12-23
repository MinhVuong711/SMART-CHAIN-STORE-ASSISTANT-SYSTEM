CREATE DATABASE IF NOT EXISTS auth_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE auth_db;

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
  approval_pin_hash VARCHAR(255) NULL,
  approval_pin_encrypted VARCHAR(255) NULL,
  approval_pin_updated_at DATETIME NULL,
  approval_pin_failed_attempts INT NOT NULL DEFAULT 0,
  approval_pin_locked_until DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username),
  UNIQUE KEY uq_users_employee_code (employee_code),
  KEY idx_users_role_store (role, store_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
