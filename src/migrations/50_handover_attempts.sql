-- Reserve a place before matching a name. Success releases it. No names or task data enter this counter.
CREATE TABLE oiksys_handover_attempts (
  id uuid PRIMARY KEY,
  person_id text NOT NULL,
  connection_id uuid NOT NULL,
  at bigint NOT NULL
);
CREATE INDEX handover_attempts_for_connection ON oiksys_handover_attempts(person_id, connection_id, at);
