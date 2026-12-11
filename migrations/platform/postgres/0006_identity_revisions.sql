-- Author: yunnuo <ymz@ebox.vip>
-- Account assignments and organization profiles reject stale administrative drafts.
ALTER TABLE unicore_users ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE unicore_departments ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE unicore_posts ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
