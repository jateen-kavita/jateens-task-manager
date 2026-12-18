DO $role$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'daymark_runtime') THEN
    CREATE ROLE daymark_runtime NOLOGIN;
  END IF;
END
$role$;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO daymark_runtime;
GRANT SELECT ON schema_migrations, users TO daymark_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  auth_sessions, auth_throttles, profiles, preferences, lists, tasks, task_occurrences,
  checklist_templates, occurrence_checklist_items, time_blocks, devices, focus_sessions,
  reminder_rules, reminder_deliveries, notes, note_attachments, sync_cursors,
  sync_changes, applied_mutations TO daymark_runtime;
