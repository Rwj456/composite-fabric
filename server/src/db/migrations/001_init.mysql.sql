-- =============================================================================
-- 复合面料生产管理系统 · 初始化迁移 (MySQL 8.x)
-- 与设计稿 db/schema.sql 保持一致，并补充认证表（app_user / refresh_token）。
-- 库名建议 composite_fabric，字符集 utf8mb4。
-- =============================================================================

-- 1. 客户
CREATE TABLE IF NOT EXISTS `customer` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  `code`        VARCHAR(32)  NOT NULL COMMENT '客户编码',
  `name`        VARCHAR(128) NOT NULL COMMENT '客户名称',
  `short_name`  VARCHAR(64)  DEFAULT NULL COMMENT '简称',
  `contact`     VARCHAR(64)  DEFAULT NULL COMMENT '联系人',
  `phone`       VARCHAR(32)  DEFAULT NULL COMMENT '联系电话',
  `status`      TINYINT      NOT NULL DEFAULT 1 COMMENT '状态 1启用 0停用',
  `remark`      VARCHAR(255) DEFAULT NULL COMMENT '备注',
  `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_customer_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='客户表';

-- 2. 色号
CREATE TABLE IF NOT EXISTS `color_code` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  `code`        VARCHAR(64)  NOT NULL COMMENT '色号',
  `name`        VARCHAR(128) DEFAULT NULL COMMENT '色名',
  `category`    VARCHAR(64)  DEFAULT NULL COMMENT '色系',
  `source_file` VARCHAR(255) DEFAULT NULL COMMENT '来源系统文件（色号卡）',
  `status`      TINYINT      NOT NULL DEFAULT 1 COMMENT '状态 1启用 0停用',
  `remark`      VARCHAR(255) DEFAULT NULL COMMENT '备注',
  `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_color_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='色号表（全局标准色号）';

-- 3. 客户-色号（生产单元）
CREATE TABLE IF NOT EXISTS `customer_color` (
  `id`             BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  `customer_id`    BIGINT       NOT NULL COMMENT '客户ID',
  `color_code_id`  BIGINT       NOT NULL COMMENT '色号ID',
  `demand_remark`  VARCHAR(255) DEFAULT NULL COMMENT '需求备注（色差/门幅要求等）',
  `status`         TINYINT      NOT NULL DEFAULT 0 COMMENT '0待生产 1生产中 2已完成',
  `created_at`     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_customer_color` (`customer_id`, `color_code_id`),
  KEY `idx_cc_color` (`color_code_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='客户-色号关联（生产单元）';

-- 4. 白胚采购批次
CREATE TABLE IF NOT EXISTS `grey_fabric_batch` (
  `id`            BIGINT        NOT NULL AUTO_INCREMENT COMMENT '主键',
  `batch_no`      VARCHAR(64)   NOT NULL COMMENT '批次号',
  `supplier`      VARCHAR(128)  DEFAULT NULL COMMENT '供应商',
  `unit_price`    DECIMAL(12,4) DEFAULT NULL COMMENT '单价(元/kg)',
  `width`         DECIMAL(10,2) DEFAULT NULL COMMENT '门幅(cm)',
  `gram_weight`   DECIMAL(10,2) DEFAULT NULL COMMENT '克重(g/m²)',
  `roll_count`    INT           NOT NULL DEFAULT 0 COMMENT '匹数',
  `total_weight`  DECIMAL(14,3) NOT NULL DEFAULT 0 COMMENT '总重量(kg)',
  `total_amount`  DECIMAL(16,2) DEFAULT NULL COMMENT '总价(元)',
  `purchase_date` DATE          DEFAULT NULL COMMENT '采购日期',
  `status`        TINYINT       NOT NULL DEFAULT 0 COMMENT '0已采购 1部分分配 2已分配完',
  `remark`        VARCHAR(255)  DEFAULT NULL COMMENT '备注',
  `created_at`    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_batch_no` (`batch_no`),
  KEY `idx_purchase_date` (`purchase_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='白胚采购批次';

-- 5. 白胚分配明细
CREATE TABLE IF NOT EXISTS `grey_allocation` (
  `id`                BIGINT        NOT NULL AUTO_INCREMENT COMMENT '主键',
  `grey_batch_id`     BIGINT        NOT NULL COMMENT '白胚批次ID',
  `customer_color_id` BIGINT        NOT NULL COMMENT '生产单元(客户+色号)ID',
  `roll_count`        INT           NOT NULL COMMENT '分配匹数(人工输入)',
  `unit_weight`       DECIMAL(12,4) NOT NULL DEFAULT 0 COMMENT '单匹重量快照(kg)',
  `allocated_weight`  DECIMAL(14,3) NOT NULL DEFAULT 0 COMMENT '分配重量(kg)',
  `operator`          VARCHAR(64)   DEFAULT NULL COMMENT '操作人',
  `created_at`        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_alloc_batch` (`grey_batch_id`),
  KEY `idx_alloc_cc` (`customer_color_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='白胚分配明细';

-- 6. 印染工单
CREATE TABLE IF NOT EXISTS `dyeing_order` (
  `id`                BIGINT        NOT NULL AUTO_INCREMENT COMMENT '主键',
  `order_no`          VARCHAR(64)   NOT NULL COMMENT '工单号',
  `customer_color_id` BIGINT        NOT NULL COMMENT '生产单元(客户+色号)ID',
  `supplier`          VARCHAR(128)  DEFAULT NULL COMMENT '印染厂',
  `unit_price`        DECIMAL(12,4) DEFAULT NULL COMMENT '印染单价',
  `width`             DECIMAL(10,2) DEFAULT NULL COMMENT '门幅(cm)',
  `input_weight`      DECIMAL(14,3) NOT NULL DEFAULT 0 COMMENT '投入白胚重量(kg，自动归集)，即印染总重量',
  `dyeing_date`       DATE          DEFAULT NULL COMMENT '印染日期',
  `status`            TINYINT       NOT NULL DEFAULT 0 COMMENT '0待印染 1印染中 2已印染',
  `remark`            VARCHAR(255)  DEFAULT NULL COMMENT '备注',
  `created_at`        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_dyeing_order_no` (`order_no`),
  UNIQUE KEY `uk_dyeing_cc` (`customer_color_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='印染工单';

-- 7. 摇绒工单
CREATE TABLE IF NOT EXISTS `brushing_order` (
  `id`                BIGINT        NOT NULL AUTO_INCREMENT COMMENT '主键',
  `order_no`          VARCHAR(64)   NOT NULL COMMENT '工单号',
  `dyeing_order_id`   BIGINT        DEFAULT NULL COMMENT '关联印染工单ID',
  `customer_color_id` BIGINT        NOT NULL COMMENT '生产单元(客户+色号)ID',
  `supplier`          VARCHAR(128)  DEFAULT NULL COMMENT '摇绒厂',
  `width`             DECIMAL(10,2) DEFAULT NULL COMMENT '门幅(cm)',
  `gram_weight`       DECIMAL(10,2) DEFAULT NULL COMMENT '克重(g/m²)',
  `roll_count`        INT           NOT NULL DEFAULT 0 COMMENT '匹数',
  `output_weight`     DECIMAL(14,3) NOT NULL DEFAULT 0 COMMENT '摇绒后总重量(kg)',
  `unit_price`        DECIMAL(12,4) DEFAULT NULL COMMENT '摇绒单价(元/kg)',
  `processing_fee`    DECIMAL(16,2) DEFAULT NULL COMMENT '摇绒加工费(元)',
  `loss_weight`       DECIMAL(14,3) DEFAULT NULL COMMENT '损耗重量(kg)',
  `loss_rate`         DECIMAL(8,4)  DEFAULT NULL COMMENT '损耗率(如0.0850=8.5%)',
  `brushing_date`     DATE          DEFAULT NULL COMMENT '摇绒日期',
  `status`            TINYINT       NOT NULL DEFAULT 0 COMMENT '0待摇绒 1摇绒中 2已完成',
  `remark`            VARCHAR(255)  DEFAULT NULL COMMENT '备注',
  `created_at`        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_brushing_order_no` (`order_no`),
  UNIQUE KEY `uk_brushing_cc` (`customer_color_id`),
  KEY `idx_brushing_dyeing` (`dyeing_order_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='摇绒工单';

-- 8. 认证
CREATE TABLE IF NOT EXISTS `app_user` (
  `id`            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  `username`      VARCHAR(64)  NOT NULL COMMENT '登录名',
  `password_hash` VARCHAR(128) NOT NULL COMMENT '密码哈希(bcrypt)',
  `display_name`  VARCHAR(64)  DEFAULT NULL COMMENT '显示名',
  `role`          VARCHAR(32)  NOT NULL DEFAULT 'viewer' COMMENT '角色 admin/operator/viewer',
  `status`        TINYINT      NOT NULL DEFAULT 1 COMMENT '1启用 0停用',
  `created_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_app_user` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='应用用户';

CREATE TABLE IF NOT EXISTS `refresh_token` (
  `id`         BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  `user_id`    BIGINT       NOT NULL COMMENT '用户ID',
  `token_hash` VARCHAR(128) NOT NULL COMMENT '刷新令牌哈希',
  `expires_at` DATETIME     NOT NULL COMMENT '过期时间',
  `revoked`    TINYINT      NOT NULL DEFAULT 0 COMMENT '是否已吊销',
  `created_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_refresh_hash` (`token_hash`),
  KEY `idx_refresh_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='刷新令牌（服务端存储）';

-- 9. 损耗汇总视图
CREATE OR REPLACE VIEW `v_production_loss` AS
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
