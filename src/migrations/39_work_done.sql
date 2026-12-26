-- When a to-do was finished and by whom: for «Ver lo hecho», and for whoever opens a link to something already resolved.
-- What was finished before this step keeps both unknown, and is in neither.
ALTER TABLE work_todos ADD COLUMN done_at bigint;
ALTER TABLE work_todos ADD COLUMN done_by text REFERENCES oiksys_users (id);
CREATE INDEX work_todos_finished ON work_todos (done_by, done_at) WHERE done;
-- A notice says since when it is there. One from before this step does not know it.
ALTER TABLE work_todo_notices ADD COLUMN created_at bigint;
