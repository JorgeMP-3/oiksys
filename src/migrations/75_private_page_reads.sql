-- Keep optional reads with the displayed build. An older portal can still
-- replace that build, so never trust a list for a different revision.
ALTER TABLE oiksys_private_pages
  ADD COLUMN reads_revision uuid,
  ADD COLUMN page_reads text[] NOT NULL DEFAULT '{}';
