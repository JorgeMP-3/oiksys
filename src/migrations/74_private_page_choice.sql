-- A choice applies to exactly one display and grant. Later edits and withdrawal
-- keep the longer lifetime without allowing that choice on another version.
ALTER TABLE oiksys_private_pages
  ADD COLUMN personal_revision uuid,
  ADD COLUMN personal_grant bigint REFERENCES oiksys_app_read_grants(id) ON DELETE SET NULL,
  ADD COLUMN expires bigint GENERATED ALWAYS AS
    (opened + CASE WHEN personal_revision IS NULL THEN 604800000 ELSE 5184000000 END) STORED;
CREATE INDEX private_pages_expiry ON oiksys_private_pages(expires);
