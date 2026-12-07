-- =============================================================================
-- 012 · 供应商类型字典 (MySQL)
-- 与 012_supplier_type.sqlite.sql 口径一致，仅做方言适配。
-- =============================================================================

CREATE TABLE IF NOT EXISTS supplier_type (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  code       VARCHAR(32)  NOT NULL,
  name       VARCHAR(64)  NOT NULL,
  sort       INT          NOT NULL DEFAULT 0,
  status     TINYINT      NOT NULL DEFAULT 1,
  remark     VARCHAR(255),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_supplier_type_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO supplier_type (code, name, sort) VALUES
  ('grey',      '白胚厂', 1),
  ('dyeing',    '印染厂', 2),
  ('brushing',  '摇粒厂', 3),
  ('tiedye',    '扎染厂', 4),
  ('composite', '复合厂', 5);

ALTER TABLE supplier ADD COLUMN supplier_type_id INT NULL;
