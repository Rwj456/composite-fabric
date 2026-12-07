-- =============================================================================
-- 013 · 机台字典 (MySQL)
-- 与 013_machine.sqlite.sql 口径一致，仅做方言适配。
-- =============================================================================

CREATE TABLE IF NOT EXISTS machine (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  name       VARCHAR(64)  NOT NULL,
  sort       INT          NOT NULL DEFAULT 0,
  status     TINYINT      NOT NULL DEFAULT 1,
  remark     VARCHAR(255),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_machine_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE grey_fabric_batch ADD COLUMN machine_id INT NULL;
