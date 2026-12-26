-- Store the latest hand-off, not an activity history. A new one supersedes it.
ALTER TABLE work_todos ADD COLUMN assigned_by text REFERENCES oiksys_users (id);
UPDATE work_todos SET assigned_by=created_by WHERE assignee_id IS NOT NULL;
CREATE INDEX work_todos_sender ON work_todos (assigned_by) WHERE assignee_id IS NOT NULL;
CREATE INDEX work_todos_creator ON work_todos (created_by) WHERE assignee_id IS NOT NULL;

-- The caller chooses the ID of an attempt. A retry after deletion must never recreate
-- the work. Neither the title nor the original note belongs in a retry record.
CREATE TABLE work_todo_requests (
  user_id text NOT NULL REFERENCES oiksys_users (id),
  request_id uuid NOT NULL,
  fingerprint text NOT NULL,
  todo_id text REFERENCES work_todos (id) ON DELETE SET NULL,
  PRIMARY KEY (user_id, request_id)
);
CREATE INDEX work_todo_requests_item ON work_todo_requests (todo_id);

-- At most one current notice per item and person: finished work is told to whoever asked
-- for it and to whoever passed it on. Seen is personal. A replacement gets a new ID so a
-- late acknowledgement can never hide the next person's notification.
CREATE TABLE work_todo_notices (
  id text PRIMARY KEY,
  todo_id text NOT NULL REFERENCES work_todos (id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES oiksys_users (id),
  actor_id text NOT NULL REFERENCES oiksys_users (id),
  kind text NOT NULL CHECK (kind IN ('assigned','completed')),
  seen boolean NOT NULL DEFAULT false,
  UNIQUE (todo_id, user_id)
);
CREATE INDEX work_todo_notices_person ON work_todo_notices (user_id);
