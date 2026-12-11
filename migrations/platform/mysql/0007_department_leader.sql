-- Author: yunnuo <ymz@ebox.vip>
-- Purpose: Link an optional department leader to a stable account; keep legacy names unbound.
-- Profiles: web-platform, web-standalone, desktop (catalog dialect support applies).
-- Compatibility: Upgrade platform@6; NULL preserves every existing name and department.
-- Recovery: Stop on failure; restore a matching pre-upgrade snapshot to a new target.
-- MySQL DDL may commit before ledger registration; do not blindly retry or patch the ledger.
ALTER TABLE unicore_departments ADD COLUMN leader_user_id VARCHAR(64) NULL,
 ADD INDEX unicore_departments_leader_user (leader_user_id),
 ADD CONSTRAINT unicore_departments_leader_fk FOREIGN KEY (leader_user_id) REFERENCES unicore_users(id) ON DELETE SET NULL;
