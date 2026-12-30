-- One list of changes that an agent prepared in any program, with one yes of its person (oiksys.proposals.v1).
-- The grant id keeps a later consent from reviving it. The words are cleared once nobody needs to read them.
CREATE TABLE oiksys_proposals (
  id uuid PRIMARY KEY,
  person_id text NOT NULL,
  connection_id uuid NOT NULL,
  generation uuid NOT NULL,
  program text NOT NULL,
  grant_id bigint NOT NULL,
  operation text NOT NULL,
  digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
  named text NOT NULL,
  subject text,
  made bigint NOT NULL,
  decided bigint,
  ended bigint,
  result text NOT NULL CHECK (result IN ('prepared', 'approved', 'discarded', 'expired', 'ended'))
);
CREATE INDEX proposals_for_person ON oiksys_proposals(person_id, made);
CREATE UNIQUE INDEX proposals_once ON oiksys_proposals(person_id, digest) WHERE result IN ('prepared', 'approved');

-- What is done in one go, in one client. Its id is the one that the program knows it by, so that asking again is going on.
CREATE TABLE oiksys_proposal_parts (
  id uuid PRIMARY KEY,
  proposal_id uuid NOT NULL REFERENCES oiksys_proposals(id),
  n int NOT NULL,
  client_id text NOT NULL,
  needs text NOT NULL,
  things int NOT NULL,
  body text,
  shown text,
  seals text,
  state text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'stopping', 'done', 'stopped')),
  outcome text,
  reason text,
  tries int NOT NULL DEFAULT 0,
  next bigint,
  UNIQUE (proposal_id, n)
);
CREATE INDEX proposal_parts_due ON oiksys_proposal_parts(next) WHERE state IN ('waiting', 'stopping');

-- Who, with which connection, what, in which client, how many things and what became of them. Never a word of them.
CREATE TABLE oiksys_proposal_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  proposal_id uuid NOT NULL,
  part_id uuid,
  person_id text NOT NULL,
  connection_id uuid NOT NULL,
  program text NOT NULL,
  operation text NOT NULL,
  client_id text,
  things int NOT NULL,
  event text NOT NULL,
  reason text,
  at bigint NOT NULL
);
CREATE TRIGGER proposal_log_append_only BEFORE UPDATE OR DELETE ON oiksys_proposal_log FOR EACH ROW EXECUTE FUNCTION bff_append_only();
