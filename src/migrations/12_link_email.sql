-- Address of the native link (oiksys.directorio.v1, oiksys-app#446): the verified `email` claim of the last own
-- sign-in, tied to (issuer, subject) and not to the person. If the link is withdrawn or created again, the row is
-- deleted, and the address with it. Columns at the end and NULL by default: an older BFF goes on inserting its five
-- values.
ALTER TABLE oiksys_identities ADD COLUMN email text, ADD COLUMN email_verified_at bigint,
  ADD CONSTRAINT oiksys_identities_email_pair CHECK ((email IS NULL) = (email_verified_at IS NULL)),
  ADD CONSTRAINT oiksys_identities_email_shape CHECK (email IS NULL OR (length(email) <= 320 AND email = lower(email)));
