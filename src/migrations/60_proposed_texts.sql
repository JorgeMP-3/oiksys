-- A text about a client that an agent proposes, for its person alone (oiksys.proposed-texts.v1). Each row is one proposal and what became
-- of it. It only adds: the version of the program before does not look at the table, and writes a version of a text without the two new columns.
CREATE TABLE oiksys_proposed_texts (
  id uuid PRIMARY KEY, client_id text NOT NULL REFERENCES oiksys_clients (id),
  person text NOT NULL, connection uuid NOT NULL, program text NOT NULL,
  -- When it was proposed and, among those of the same call, which one it was.
  at bigint NOT NULL, place integer NOT NULL,
  -- The words are erased with the decision, whatever it is.
  title text CHECK (length(title) BETWEEN 1 AND 80), body text CHECK (length(body) BETWEEN 1 AND 2000),
  said_by text CHECK (length(said_by) BETWEEN 1 AND 80), said_on text CHECK (said_on ~ '^\d{4}-\d{2}-\d{2}$'),
  -- The text of that client in whose place it would go. It may be deleted since, so it is not a reference.
  over_id uuid,
  decided_at bigint, outcome text CHECK (outcome IN ('kept', 'corrected', 'thrown', 'expired')), text_id uuid, text_version integer,
  CHECK ((title IS NULL) = (decided_at IS NOT NULL) AND (body IS NULL) = (decided_at IS NOT NULL) AND (outcome IS NULL) = (decided_at IS NULL)),
  CHECK (decided_at IS NULL OR (said_by IS NULL AND said_on IS NULL)),
  CHECK (num_nonnulls(text_id, text_version) = CASE WHEN outcome IN ('kept', 'corrected') THEN 2 ELSE 0 END)
);
CREATE INDEX oiksys_proposed_texts_waiting ON oiksys_proposed_texts (person, client_id, at, place) WHERE decided_at IS NULL;

-- Who said what a text says, and which day, when somebody knows it.
ALTER TABLE oiksys_context_versions
  ADD COLUMN said_by text CHECK (length(said_by) BETWEEN 1 AND 80),
  ADD COLUMN said_on text CHECK (said_on ~ '^\d{4}-\d{2}-\d{2}$');
