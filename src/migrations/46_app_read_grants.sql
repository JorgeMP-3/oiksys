-- One person's consent to an exact installed declaration on one live connection.
-- A new grant after withdrawal gets a new id so an interrupted call cannot resume.
CREATE TABLE oiksys_app_read_grants (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  person_id text NOT NULL,
  connection_id uuid NOT NULL,
  generation uuid NOT NULL,
  operation text NOT NULL,
  stamp text NOT NULL CHECK (stamp ~ '^[0-9a-f]{64}$'),
  at bigint NOT NULL,
  UNIQUE (person_id, connection_id, operation)
);
