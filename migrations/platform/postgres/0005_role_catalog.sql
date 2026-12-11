-- Author: yunnuo <ymz@ebox.vip>
-- Purpose: Add the role catalog profile (code, description, sort, status and timestamps); backfill stable codes and enable existing roles.
-- Profiles: web-platform, web-standalone and desktop.
-- Compatibility: Append to platform@4; existing roles keep their grants and version, receive ROLE-<id prefix> codes (builtins keep their ids as codes) and enabled=1.
-- Recovery: Restore the matching pre-upgrade snapshot with its binary to a new data directory; no down SQL.
ALTER TABLE public."unicore_roles" ADD COLUMN code VARCHAR(64) NOT NULL DEFAULT '';
ALTER TABLE public."unicore_roles" ADD COLUMN description VARCHAR(500) NOT NULL DEFAULT '';
ALTER TABLE public."unicore_roles" ADD COLUMN sort INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public."unicore_roles" ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public."unicore_roles" ADD COLUMN created_at BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public."unicore_roles" ADD COLUMN updated_at BIGINT NOT NULL DEFAULT 0;
UPDATE public."unicore_roles" SET code = CASE WHEN id IN ('super_admin','user') THEN upper(id) ELSE 'ROLE-' || upper(substr(id, 1, 20)) END WHERE code = '';
UPDATE public."unicore_roles" SET created_at = EXTRACT(EPOCH FROM NOW())::bigint, updated_at = EXTRACT(EPOCH FROM NOW())::bigint WHERE created_at = 0;
CREATE UNIQUE INDEX IF NOT EXISTS unicore_roles_code ON public."unicore_roles"(code);
