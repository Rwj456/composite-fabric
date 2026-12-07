-- =============================================================================
-- 复合面料生产管理系统 · 初始化迁移 (SQLite)
-- 口径严格对齐设计稿 db/schema.sql（MySQL），仅做类型方言适配：
--   BIGINT AUTO_INCREMENT → INTEGER PRIMARY KEY AUTOINCREMENT
--   DATETIME/DATE → TEXT   DECIMAL(x,y) → NUMERIC
-- 生产单元 = 客户 + 色号；一个生产单元最多一张印染单 + 一张摇绒单
-- =============================================================================

-- 1. 客户
CREATE TABLE IF NOT EXISTS customer (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT    NOT NULL,
  name        TEXT    NOT NULL,
  short_name  TEXT,
  contact     TEXT,
  phone       TEXT,
  status      INTEGER NOT NULL DEFAULT 1,
  remark      TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_customer_code ON customer (code);

-- 2. 色号（全局，可多客户共用）
CREATE TABLE IF NOT EXISTS color_code (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT    NOT NULL,
  name        TEXT,
  category    TEXT,
  source_file TEXT,
  status      INTEGER NOT NULL DEFAULT 1,
  remark      TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_color_code ON color_code (code);

-- 3. 客户-色号（生产单元）
CREATE TABLE IF NOT EXISTS customer_color (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id    INTEGER NOT NULL,
  color_code_id  INTEGER NOT NULL,
  demand_remark  TEXT,
  status         INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (customer_id) REFERENCES customer(id),
  FOREIGN KEY (color_code_id) REFERENCES color_code(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_customer_color ON customer_color (customer_id, color_code_id);
CREATE INDEX IF NOT EXISTS idx_cc_color ON customer_color (color_code_id);

-- 4. 白胚采购批次
CREATE TABLE IF NOT EXISTS grey_fabric_batch (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_no      TEXT    NOT NULL,
  supplier      TEXT,
  unit_price    NUMERIC,
  width         NUMERIC,
  gram_weight   NUMERIC,
  roll_count    INTEGER NOT NULL DEFAULT 0,
  total_weight  NUMERIC NOT NULL DEFAULT 0,
  total_amount  NUMERIC,
  purchase_date TEXT,
  status        INTEGER NOT NULL DEFAULT 0,
  remark        TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_batch_no ON grey_fabric_batch (batch_no);
CREATE INDEX IF NOT EXISTS idx_purchase_date ON grey_fabric_batch (purchase_date);

-- 5. 白胚分配明细（按匹数分配到生产单元）
CREATE TABLE IF NOT EXISTS grey_allocation (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  grey_batch_id     INTEGER NOT NULL,
  customer_color_id INTEGER NOT NULL,
  roll_count        INTEGER NOT NULL,
  unit_weight       NUMERIC NOT NULL DEFAULT 0,
  allocated_weight  NUMERIC NOT NULL DEFAULT 0,
  operator          TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (grey_batch_id) REFERENCES grey_fabric_batch(id),
  FOREIGN KEY (customer_color_id) REFERENCES customer_color(id)
);
CREATE INDEX IF NOT EXISTS idx_alloc_batch ON grey_allocation (grey_batch_id);
CREATE INDEX IF NOT EXISTS idx_alloc_cc ON grey_allocation (customer_color_id);

-- 6. 印染工单（每生产单元唯一）
CREATE TABLE IF NOT EXISTS dyeing_order (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no          TEXT    NOT NULL,
  customer_color_id INTEGER NOT NULL,
  supplier          TEXT,
  unit_price        NUMERIC,
  width             NUMERIC,
  input_weight      NUMERIC NOT NULL DEFAULT 0,
  dyeing_date       TEXT,
  status            INTEGER NOT NULL DEFAULT 0,
  remark            TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (customer_color_id) REFERENCES customer_color(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_dyeing_order_no ON dyeing_order (order_no);
CREATE UNIQUE INDEX IF NOT EXISTS uk_dyeing_cc ON dyeing_order (customer_color_id);

-- 7. 摇绒工单（每生产单元唯一，含损耗计算快照）
CREATE TABLE IF NOT EXISTS brushing_order (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no          TEXT    NOT NULL,
  dyeing_order_id   INTEGER,
  customer_color_id INTEGER NOT NULL,
  supplier          TEXT,
  width             NUMERIC,
  gram_weight       NUMERIC,
  roll_count        INTEGER NOT NULL DEFAULT 0,
  output_weight     NUMERIC NOT NULL DEFAULT 0,
  unit_price        NUMERIC,
  processing_fee    NUMERIC,
  loss_weight       NUMERIC,
  loss_rate         NUMERIC,
  brushing_date     TEXT,
  status            INTEGER NOT NULL DEFAULT 0,
  remark            TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (customer_color_id) REFERENCES customer_color(id),
  FOREIGN KEY (dyeing_order_id) REFERENCES dyeing_order(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_brushing_order_no ON brushing_order (order_no);
CREATE UNIQUE INDEX IF NOT EXISTS uk_brushing_cc ON brushing_order (customer_color_id);
CREATE INDEX IF NOT EXISTS idx_brushing_dyeing ON brushing_order (dyeing_order_id);

-- 8. 认证：应用用户 + 刷新令牌（服务端存储，支持吊销）
CREATE TABLE IF NOT EXISTS app_user (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT    NOT NULL,
  password_hash TEXT    NOT NULL,
  display_name  TEXT,
  role          TEXT    NOT NULL DEFAULT 'viewer',
  status        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_app_user ON app_user (username);

CREATE TABLE IF NOT EXISTS refresh_token (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL,
  token_hash TEXT    NOT NULL,
  expires_at TEXT    NOT NULL,
  revoked    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES app_user(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_refresh_hash ON refresh_token (token_hash);
CREATE INDEX IF NOT EXISTS idx_refresh_user ON refresh_token (user_id);

-- 9. 损耗汇总视图（按生产单元）
CREATE VIEW IF NOT EXISTS v_production_loss AS
SELECT
  cc.id                                   AS customer_color_id,
  c.id                                    AS customer_id,
  c.name                                  AS customer_name,
  c.short_name                            AS customer_short_name,
  col.id                                  AS color_code_id,
  col.code                                AS color_code,
  col.name                                AS color_name,
  cc.status                               AS unit_status,
  cc.demand_remark                        AS demand_remark,
  COALESCE(ga.grey_weight, 0)             AS grey_weight,
  COALESCE(bo.output_weight, 0)           AS brush_weight,
  COALESCE(ga.grey_weight, 0) - COALESCE(bo.output_weight, 0) AS loss_weight,
  CASE
    WHEN COALESCE(ga.grey_weight, 0) = 0 THEN NULL
    ELSE (COALESCE(ga.grey_weight, 0) - COALESCE(bo.output_weight, 0)) / ga.grey_weight
  END                                     AS loss_rate,
  COALESCE(ga.grey_rolls, 0)              AS grey_roll_count,
  do2.id                                  AS dyeing_order_id,
  do2.order_no                            AS dyeing_order_no,
  do2.status                              AS dyeing_status,
  bo.id                                   AS brushing_order_id,
  bo.order_no                             AS brushing_order_no,
  bo.status                               AS brushing_status
FROM customer_color cc
JOIN customer   c   ON c.id = cc.customer_id
JOIN color_code col ON col.id = cc.color_code_id
LEFT JOIN (
  SELECT customer_color_id, SUM(allocated_weight) AS grey_weight, SUM(roll_count) AS grey_rolls
  FROM grey_allocation GROUP BY customer_color_id
) ga ON ga.customer_color_id = cc.id
LEFT JOIN brushing_order bo ON bo.customer_color_id = cc.id
LEFT JOIN dyeing_order do2 ON do2.customer_color_id = cc.id;
