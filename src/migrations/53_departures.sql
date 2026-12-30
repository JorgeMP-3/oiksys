-- A departure is the existing user_disabled event. Nothing else has to be written to disable somebody.
ALTER TABLE oiksys_identity_audit ADD COLUMN departure text;

-- A new list applies only to later events. Saving and disabling already share the same administration lock.
CREATE TABLE departure_programs (
  version integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  after_event bigint NOT NULL, programs text NOT NULL, actor text NOT NULL, at bigint NOT NULL
);
CREATE TABLE departure_checks (
  event bigint NOT NULL REFERENCES oiksys_identity_audit(id), program text NOT NULL,
  checked_at bigint NOT NULL, failed_since bigint, finished_by text, finished_name text,
  PRIMARY KEY (event, program)
);
