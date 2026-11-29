-- Author: yunnuo <ymz@ebox.vip>
-- Purpose: Record the inbox dedup-key encoding compatibility version; PostgreSQL keeps the exact partial unique index (recipient_id, type, source_id) WHERE source_id <> '' and needs no schema change.
-- Profiles: web-platform and web-standalone; desktop uses the SQLite counterpart.
-- Compatibility: Append to platform@2 and preserve all data and delivery semantics.
-- Recovery: Restore the matching pre-upgrade snapshot with its binary to a new empty target; no down SQL.
SELECT 1;
