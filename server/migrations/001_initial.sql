CREATE TABLE schema_migrations (
  version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE CHECK (username = lower(btrim(username)) AND length(username) BETWEEN 3 AND 80),
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE auth_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_hash text NOT NULL UNIQUE, refresh_hash text NOT NULL UNIQUE,
  access_expires_at timestamptz NOT NULL, refresh_expires_at timestamptz NOT NULL,
  revoked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE auth_throttles (
  login_key text PRIMARY KEY, attempts integer NOT NULL CHECK (attempts > 0),
  expires_at timestamptz NOT NULL
);

CREATE TABLE profiles (
  owner_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT '', revision bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE preferences (
  owner_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  settings jsonb NOT NULL DEFAULT '{}', revision bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE lists (
  owner_id uuid REFERENCES users(id) ON DELETE CASCADE, id uuid DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  color text NOT NULL, position integer NOT NULL DEFAULT 0,
  revision bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz, PRIMARY KEY (owner_id, id)
);
CREATE TABLE tasks (
  owner_id uuid REFERENCES users(id) ON DELETE CASCADE, id uuid DEFAULT gen_random_uuid(),
  list_id uuid, title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  description text NOT NULL DEFAULT '', estimate_minutes integer NOT NULL CHECK (estimate_minutes BETWEEN 1 AND 1440),
  priority smallint NOT NULL DEFAULT 0 CHECK (priority BETWEEN 0 AND 3),
  recurrence jsonb, available_at timestamptz, timezone text NOT NULL,
  revision bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz, PRIMARY KEY (owner_id, id),
  FOREIGN KEY (owner_id, list_id) REFERENCES lists(owner_id, id)
);
CREATE TABLE task_occurrences (
  owner_id uuid, id uuid DEFAULT gen_random_uuid(), task_id uuid NOT NULL,
  occurrence_key text NOT NULL, original_local_start timestamp, work_start timestamptz, work_end timestamptz,
  due_date date, due_at timestamptz, timezone text NOT NULL,
  remaining_minutes integer CHECK (remaining_minutes BETWEEN 1 AND 1440),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','completed','skipped')),
  completed_at timestamptz, revision bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz,
  PRIMARY KEY (owner_id, id), UNIQUE (owner_id, task_id, occurrence_key),
  FOREIGN KEY (owner_id, task_id) REFERENCES tasks(owner_id, id),
  CHECK ((work_start IS NULL AND work_end IS NULL) OR (work_start IS NOT NULL AND work_end IS NOT NULL AND work_end > work_start)),
  CHECK (due_date IS NULL OR due_at IS NULL)
);
CREATE INDEX occurrence_work_lookup ON task_occurrences(owner_id, work_start) WHERE deleted_at IS NULL;
CREATE TABLE checklist_templates (
  owner_id uuid, id uuid DEFAULT gen_random_uuid(), task_id uuid NOT NULL,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160), position integer NOT NULL,
  revision bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz,
  PRIMARY KEY (owner_id, id), FOREIGN KEY (owner_id, task_id) REFERENCES tasks(owner_id, id)
);
CREATE TABLE occurrence_checklist_items (
  owner_id uuid, id uuid DEFAULT gen_random_uuid(), occurrence_id uuid NOT NULL,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160), position integer NOT NULL,
  checked_at timestamptz, revision bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz, PRIMARY KEY (owner_id, id),
  FOREIGN KEY (owner_id, occurrence_id) REFERENCES task_occurrences(owner_id, id)
);
CREATE TABLE time_blocks (
  owner_id uuid REFERENCES users(id) ON DELETE CASCADE, id uuid DEFAULT gen_random_uuid(),
  title text NOT NULL, kind text NOT NULL CHECK (kind IN ('personal','busy','rest')),
  starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  timezone text NOT NULL, locked boolean NOT NULL DEFAULT false, revision bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, PRIMARY KEY (owner_id, id)
);
CREATE INDEX time_blocks_lookup ON time_blocks(owner_id, starts_at);
CREATE TABLE devices (
  owner_id uuid REFERENCES users(id) ON DELETE CASCADE, id uuid,
  platform text NOT NULL, last_seen_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz, PRIMARY KEY (owner_id, id)
);
CREATE TABLE focus_sessions (
  owner_id uuid, id uuid DEFAULT gen_random_uuid(), occurrence_id uuid NOT NULL, device_id uuid,
  state text NOT NULL CHECK (state IN ('running','paused','finished','ended')),
  started_at timestamptz NOT NULL, ends_at timestamptz, finished_at timestamptz,
  planned_seconds integer NOT NULL CHECK (planned_seconds BETWEEN 1 AND 86400),
  elapsed_seconds integer NOT NULL DEFAULT 0 CHECK (elapsed_seconds >= 0),
  paused_seconds integer CHECK (paused_seconds >= 0), revision bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (owner_id, id),
  FOREIGN KEY (owner_id, occurrence_id) REFERENCES task_occurrences(owner_id, id),
  FOREIGN KEY (owner_id, device_id) REFERENCES devices(owner_id, id)
);
CREATE UNIQUE INDEX focus_one_active_per_owner ON focus_sessions(owner_id) WHERE state IN ('running','paused');
CREATE TABLE reminder_rules (
  owner_id uuid, id uuid DEFAULT gen_random_uuid(), occurrence_id uuid NOT NULL,
  anchor text NOT NULL CHECK (anchor IN ('work','due','fixed')),
  offset_minutes integer, fixed_at timestamptz,
  revision bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz,
  PRIMARY KEY (owner_id, id), FOREIGN KEY (owner_id, occurrence_id) REFERENCES task_occurrences(owner_id, id),
  CHECK ((anchor = 'fixed' AND fixed_at IS NOT NULL AND offset_minutes IS NULL)
      OR (anchor IN ('work','due') AND fixed_at IS NULL AND offset_minutes BETWEEN 0 AND 10080))
);
CREATE TABLE reminder_deliveries (
  owner_id uuid, id uuid DEFAULT gen_random_uuid(), rule_id uuid NOT NULL, device_id uuid,
  delivery_key text NOT NULL, scheduled_at timestamptz NOT NULL, delivered_at timestamptz,
  canceled_at timestamptz, snoozed_until timestamptz, rule_revision bigint NOT NULL,
  PRIMARY KEY (owner_id, id), UNIQUE (owner_id, delivery_key),
  FOREIGN KEY (owner_id, rule_id) REFERENCES reminder_rules(owner_id, id),
  FOREIGN KEY (owner_id, device_id) REFERENCES devices(owner_id, id)
);
CREATE INDEX pending_reminder_lookup ON reminder_deliveries(scheduled_at) WHERE delivered_at IS NULL AND canceled_at IS NULL;
CREATE TABLE notes (
  owner_id uuid REFERENCES users(id) ON DELETE CASCADE, id uuid DEFAULT gen_random_uuid(),
  title text NOT NULL DEFAULT '', body text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(),
  revision bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz, PRIMARY KEY (owner_id, id)
);
CREATE TABLE note_attachments (
  owner_id uuid, id uuid DEFAULT gen_random_uuid(), note_id uuid NOT NULL,
  object_key text NOT NULL UNIQUE, mime_type text NOT NULL, size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'), uploaded_at timestamptz,
  revision bigint NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz,
  PRIMARY KEY (owner_id, id), FOREIGN KEY (owner_id, note_id) REFERENCES notes(owner_id, id)
);
CREATE TABLE sync_cursors (
  owner_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  high_water bigint NOT NULL DEFAULT 0
);
CREATE TABLE sync_changes (
  owner_id uuid REFERENCES users(id) ON DELETE CASCADE, sequence bigint,
  entity text NOT NULL, record_id uuid NOT NULL, revision bigint NOT NULL, value jsonb,
  changed_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (owner_id, sequence)
);
CREATE TABLE applied_mutations (
  owner_id uuid REFERENCES users(id) ON DELETE CASCADE, operation_id uuid,
  request_hash text NOT NULL, result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, operation_id)
);
