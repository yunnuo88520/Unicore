-- Author: yunnuo <ymz@ebox.vip>
-- Purpose: Add the role catalog profile (code, description, sort, status and timestamps); backfill stable codes and enable existing roles.
-- Profiles: web-platform, web-standalone and desktop.
-- Compatibility: Append to platform@4; existing roles keep their grants and version, receive ROLE-<id prefix> codes (builtins keep their ids as codes) and enabled=1.
-- Recovery: Restore the matching pre-upgrade snapshot with its binary to a new data directory; no down SQL.
ALTER TABLE `unicore_roles`
  ADD COLUMN `code` varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT '',
  ADD COLUMN `description` varchar(500) NOT NULL DEFAULT '',
  ADD COLUMN `sort` int NOT NULL DEFAULT 0,
  ADD COLUMN `enabled` int NOT NULL DEFAULT 1,
  ADD COLUMN `created_at` bigint NOT NULL DEFAULT 0,
  ADD COLUMN `updated_at` bigint NOT NULL DEFAULT 0;
UPDATE `unicore_roles` SET `code` = CASE WHEN `id` IN ('super_admin','user') THEN UPPER(`id`) ELSE CONCAT('ROLE-', UPPER(SUBSTRING(`id`, 1, 20))) END WHERE `code` = '';
UPDATE `unicore_roles` SET `created_at` = UNIX_TIMESTAMP(), `updated_at` = UNIX_TIMESTAMP() WHERE `created_at` = 0;
ALTER TABLE `unicore_roles`
  ADD UNIQUE KEY `unicore_roles_code` (`code`);
