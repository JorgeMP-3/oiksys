-- Personal marks need no local user or item row. Plane-only sessions and future sources
-- have stable IDs too. No source data or client names are copied into a mark.
CREATE TABLE work_later (
  user_id text NOT NULL,
  source text NOT NULL CHECK (source ~ '^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$'),
  item_id text NOT NULL CHECK (length(item_id) BETWEEN 1 AND 512),
  until_day date NOT NULL,
  PRIMARY KEY (user_id, source, item_id)
);

-- Local work belongs to the client for its whole lifetime. Archiving the client archives
-- the work with it. No copy of a title ever becomes a clientless task.
CREATE TABLE work_todos (
  id text PRIMARY KEY,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  note text NOT NULL DEFAULT '',
  client_id text REFERENCES oiksys_clients (id),
  created_by text NOT NULL REFERENCES oiksys_users (id),
  assignee_id text REFERENCES oiksys_users (id),
  due date,
  done boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  changed_by text REFERENCES oiksys_users (id)
);
CREATE INDEX work_todos_client ON work_todos (client_id);
CREATE INDEX work_todos_open ON work_todos (assignee_id) WHERE NOT done;

-- Invalidate forms left open through an archive and restore, and never hand open work
-- back to a deactivated account just because it is enabled again. Finished work keeps
-- who had it, and the server releases it if somebody reopens it (src/work.mjs).
CREATE FUNCTION work_client_state() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE work_todos SET revision = revision + 1, changed_by = NULL WHERE client_id = NEW.id;
  RETURN NULL;
END $$;
CREATE TRIGGER work_client_state AFTER UPDATE OF state ON oiksys_clients FOR EACH ROW
  WHEN (OLD.state IS DISTINCT FROM NEW.state) EXECUTE FUNCTION work_client_state();

CREATE FUNCTION work_release() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE work_todos SET assignee_id = NULL, revision = revision + 1, changed_by = NULL
    WHERE assignee_id = NEW.id AND NOT done;
  RETURN NULL;
END $$;
CREATE TRIGGER work_release AFTER UPDATE OF status ON oiksys_users FOR EACH ROW
  WHEN (OLD.status = 'active' AND NEW.status = 'disabled') EXECUTE FUNCTION work_release();
