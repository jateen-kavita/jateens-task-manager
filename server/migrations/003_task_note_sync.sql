CREATE INDEX sync_changes_entity_history
  ON sync_changes(owner_id, entity, record_id, sequence DESC);

ALTER TABLE tasks ADD COLUMN daymark_area text NOT NULL DEFAULT 'Personal'
  CHECK (daymark_area IN ('Work', 'Study', 'Personal'));
ALTER TABLE task_occurrences ADD COLUMN focused_seconds bigint NOT NULL DEFAULT 0
  CHECK (focused_seconds >= 0);
