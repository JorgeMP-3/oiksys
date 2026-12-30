-- What whoever administers gives back to whoever made a tool, with the reason: one row for each version handed in. It gives no
-- permission. `reader` is the person of the company who may read it, or NULL when nobody could be told apart.
CREATE TABLE oiksys_tool_returns (
  repository bigint NOT NULL,
  digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
  version text NOT NULL,
  title text NOT NULL,
  reason text NOT NULL,
  reader text,
  returned_by text NOT NULL,
  returned_at bigint NOT NULL,
  PRIMARY KEY (repository, digest)
);
CREATE INDEX oiksys_tool_returns_reader ON oiksys_tool_returns (reader) WHERE reader IS NOT NULL;
-- A tool taken away from everybody and kept whole. Its state is `retired`, which every version of the program reads as not
-- published; these two say that it can come back as it was, with its identity and its permissions.
ALTER TABLE tool_registry ADD COLUMN withdrawn_at bigint;
ALTER TABLE tool_registry ADD COLUMN withdrawn_by text;
