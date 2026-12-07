-- =============================================================================
-- 014 · 成品细码单 (MySQL)
-- 与 014_finished_sheet.sqlite.sql 口径一致，仅做方言适配。
--
-- 成品细码单 = 当天产出的卷号级明细（卷号/米数/公斤），用于出库校核与定稿版导出。
-- 结构：finished_sheet（单头）→ finished_sheet_section（栏段/品类）
--        → finished_sheet_roll（卷行，可挂发货组） + finished_ship_group（发货组，指定收货客户）。
-- 现阶段为独立单据；customer_color_id 预留后续关联生产单元（可空，不设级联）。
-- =============================================================================

-- 1. 细码单头
CREATE TABLE IF NOT EXISTS `finished_sheet` (
  `id`                BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  `title`             VARCHAR(128) NOT NULL COMMENT '单据标题',
  `sheet_date`        DATE         NOT NULL COMMENT '单据日期',
  `note`              VARCHAR(500) DEFAULT NULL COMMENT '汇总页说明文字（每行一条）',
  `density`           DECIMAL(6,3) NOT NULL DEFAULT 1.02 COMMENT '米→公斤参考系数（离群判据用）',
  `customer_color_id` BIGINT       DEFAULT NULL COMMENT '预留：生产单元关联（现阶段不使用）',
  `created_by`        VARCHAR(64)  DEFAULT NULL COMMENT '创建人',
  `created_at`        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_fs_sheet_date` (`sheet_date`),
  KEY `idx_fs_title` (`title`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='成品细码单头';

-- 2. 发货组（一张单内按收货客户分组；customer_id 可空 = 未指定）
CREATE TABLE IF NOT EXISTS `finished_ship_group` (
  `id`          BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  `sheet_id`    BIGINT       NOT NULL COMMENT '所属细码单',
  `name`        VARCHAR(64)  NOT NULL COMMENT '组名',
  `customer_id` BIGINT       DEFAULT NULL COMMENT '收货客户（NULL=未指定）',
  `remark`      VARCHAR(255) DEFAULT NULL COMMENT '备注',
  `sort`        INT          NOT NULL DEFAULT 0 COMMENT '排序',
  `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_fsg_sheet` (`sheet_id`),
  CONSTRAINT `fk_fsg_sheet` FOREIGN KEY (`sheet_id`) REFERENCES `finished_sheet` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='细码单发货组';

-- 3. 栏段（品类；一段连续卷号）
CREATE TABLE IF NOT EXISTS `finished_sheet_section` (
  `id`           BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  `sheet_id`     BIGINT       NOT NULL COMMENT '所属细码单',
  `name`         VARCHAR(64)  NOT NULL COMMENT '品类/栏段名',
  `section_date` DATE         DEFAULT NULL COMMENT '批次日期',
  `sort`         INT          NOT NULL DEFAULT 0 COMMENT '排序',
  `created_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_fss_sheet` (`sheet_id`),
  CONSTRAINT `fk_fss_sheet` FOREIGN KEY (`sheet_id`) REFERENCES `finished_sheet` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='细码单栏段';

-- 4. 卷行（卷号/米数/公斤；is_void 作废不计合计；ship_group_id 归属发货组）
CREATE TABLE IF NOT EXISTS `finished_sheet_roll` (
  `id`            BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  `section_id`    BIGINT       NOT NULL COMMENT '所属栏段',
  `roll_no`       VARCHAR(32)  NOT NULL COMMENT '卷号（保留原值，可非数字）',
  `meters`        DECIMAL(10,2) DEFAULT NULL COMMENT '米数(M)',
  `kilograms`     DECIMAL(10,2) DEFAULT NULL COMMENT '公斤(KG)',
  `is_void`       TINYINT      NOT NULL DEFAULT 0 COMMENT '作废标记（1=整行划掉不计入）',
  `ship_group_id` BIGINT       DEFAULT NULL COMMENT '归属发货组（NULL=未指定）',
  `sort`          INT          NOT NULL DEFAULT 0 COMMENT '排序',
  `created_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_fsr_section` (`section_id`),
  KEY `idx_fsr_ship_group` (`ship_group_id`),
  CONSTRAINT `fk_fsr_section` FOREIGN KEY (`section_id`) REFERENCES `finished_sheet_section` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='细码单卷行';
