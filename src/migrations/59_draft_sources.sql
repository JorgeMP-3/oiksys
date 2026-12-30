-- A draft points to the version its author used. Deleting the text leaves the draft alone.
-- A previous release can replace a draft without knowing these columns. Only the matching draft can use the link.
ALTER TABLE oiksys_requests
  ADD COLUMN source_draft uuid,
  ADD COLUMN source_id uuid,
  ADD COLUMN source_version integer,
  ADD FOREIGN KEY (source_id, source_version) REFERENCES oiksys_context_versions (context_id, version) MATCH FULL ON DELETE SET NULL;
CREATE INDEX oiksys_requests_source ON oiksys_requests (source_id) WHERE source_id IS NOT NULL;
