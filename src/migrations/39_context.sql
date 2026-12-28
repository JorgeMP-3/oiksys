-- What the company knows of a client (oiksys.context.v1): short texts, each with its versions. A version never changes, and
-- a confirmation is a row beside it, so confirming again leaves the earlier one. It only adds: the version of the program
-- before does not look at these tables.
CREATE TABLE oiksys_context (
  id uuid PRIMARY KEY,
  client_id text NOT NULL REFERENCES oiksys_clients (id),
  author text NOT NULL, created_at bigint NOT NULL
);
CREATE INDEX oiksys_context_client ON oiksys_context (client_id, created_at, id);
CREATE TABLE oiksys_context_versions (
  context_id uuid NOT NULL REFERENCES oiksys_context (id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version >= 1),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  author text NOT NULL, at bigint NOT NULL,
  PRIMARY KEY (context_id, version)
);
CREATE TABLE oiksys_context_confirmations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  context_id uuid NOT NULL, version integer NOT NULL,
  person text NOT NULL, at bigint NOT NULL,
  FOREIGN KEY (context_id, version) REFERENCES oiksys_context_versions (context_id, version) ON DELETE CASCADE
);
CREATE INDEX oiksys_context_confirmations_text ON oiksys_context_confirmations (context_id, version, id);
-- They go away whole, with their text. Until then nobody rewrites what was said or who confirmed it.
CREATE TRIGGER oiksys_context_versions_fixed BEFORE UPDATE ON oiksys_context_versions FOR EACH ROW EXECUTE FUNCTION bff_append_only();
CREATE TRIGGER oiksys_context_confirmations_fixed BEFORE UPDATE ON oiksys_context_confirmations FOR EACH ROW EXECUTE FUNCTION bff_append_only();

-- What stays of a deleted text: that there was one, who deleted it and when. Neither its title nor its text.
CREATE TABLE oiksys_context_deletions (
  id uuid PRIMARY KEY, client_id text NOT NULL REFERENCES oiksys_clients (id),
  person text NOT NULL, at bigint NOT NULL
);
CREATE INDEX oiksys_context_deletions_client ON oiksys_context_deletions (client_id, at);
CREATE TRIGGER oiksys_context_deletions_append_only BEFORE UPDATE OR DELETE ON oiksys_context_deletions FOR EACH ROW EXECUTE FUNCTION bff_append_only();

-- Each answer given to the agent of a person, with the versions it carried: [["<id>", 3]]. Without a client, it was the
-- list of the clients. The text and the question are never here.
CREATE TABLE oiksys_context_reads (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  person_id text NOT NULL, connection_id uuid NOT NULL, program text NOT NULL,
  client_id text REFERENCES oiksys_clients (id),
  versions text NOT NULL CHECK (jsonb_typeof(versions::jsonb) = 'array'), at bigint NOT NULL
);
CREATE TRIGGER oiksys_context_reads_append_only BEFORE UPDATE OR DELETE ON oiksys_context_reads FOR EACH ROW EXECUTE FUNCTION bff_append_only();
