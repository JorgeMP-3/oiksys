-- Only a newly compiled revision can name its writer. An older portal may replace
-- the display on a newer schema, so check the revision as well as the grant.
ALTER TABLE oiksys_private_pages
  ADD COLUMN source_revision uuid,
  ADD COLUMN source_grant bigint REFERENCES oiksys_app_read_grants(id) ON DELETE SET NULL,
  ADD COLUMN writer_revision uuid,
  ADD COLUMN writer_grant bigint REFERENCES oiksys_app_read_grants(id) ON DELETE SET NULL;
