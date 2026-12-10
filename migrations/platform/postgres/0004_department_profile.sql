-- Author: yunnuo <ymz@ebox.vip>
-- Purpose: Add the department code, leader, remark and status profile; backfill stable codes for existing rows and enforce sibling-code uniqueness.
-- Profiles: web-platform, web-standalone and desktop.
-- Compatibility: Append to platform@3; existing departments keep their hierarchy and receive DEPT-<id prefix> codes with enabled=1.
-- Recovery: Restore the matching pre-upgrade snapshot with its binary to a new data directory; no down SQL.
ALTER TABLE public."unicore_departments" ADD COLUMN code VARCHAR(64) NOT NULL DEFAULT '';
ALTER TABLE public."unicore_departments" ADD COLUMN leader_name VARCHAR(64) NOT NULL DEFAULT '';
ALTER TABLE public."unicore_departments" ADD COLUMN description VARCHAR(500) NOT NULL DEFAULT '';
ALTER TABLE public."unicore_departments" ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1;
UPDATE public."unicore_departments" SET code = 'DEPT-' || upper(substr(id, 1, 20)) WHERE code = '';
CREATE UNIQUE INDEX IF NOT EXISTS unicore_departments_sibling_code ON public."unicore_departments"(code, COALESCE(parent_id, '')) WHERE code <> '';
