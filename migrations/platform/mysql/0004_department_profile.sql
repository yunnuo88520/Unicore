-- Author: yunnuo <ymz@ebox.vip>
-- Purpose: Add the department code, leader, remark and status profile; backfill stable codes for existing rows and enforce sibling-code uniqueness.
-- Profiles: web-platform, web-standalone and desktop.
-- Compatibility: Append to platform@3; existing departments keep their hierarchy and receive DEPT-<id prefix> codes with enabled=1.
-- Recovery: Restore the matching pre-upgrade snapshot with its binary to a new data directory; no down SQL.
ALTER TABLE `unicore_departments`
  ADD COLUMN `code` varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT '',
  ADD COLUMN `leader_name` varchar(64) NOT NULL DEFAULT '',
  ADD COLUMN `description` varchar(500) NOT NULL DEFAULT '',
  ADD COLUMN `enabled` int NOT NULL DEFAULT 1;
UPDATE `unicore_departments` SET `code` = CONCAT('DEPT-', UPPER(SUBSTRING(`id`, 1, 20))) WHERE `code` = '';
ALTER TABLE `unicore_departments`
  ADD COLUMN `sibling_code_key` varchar(130) GENERATED ALWAYS AS (IF(`code` = '', NULL, CONCAT(IFNULL(`parent_id`, ''), '|', `code`))) STORED,
  ADD UNIQUE KEY `unicore_departments_sibling_code` (`sibling_code_key`);
