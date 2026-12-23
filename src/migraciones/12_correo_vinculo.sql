-- Correo del vínculo nativo (oiksys.directorio.v1, oiksys-app#446): el claim `email` verificado del último login
-- propio, atado a (issuer, subject) y no a la persona. Si el vínculo se retira o se recrea, la fila se borra y el
-- correo con ella. Columnas al final y con NULL por defecto: un BFF anterior sigue insertando sus cinco valores.
ALTER TABLE oiksys_identities ADD COLUMN email text, ADD COLUMN email_verified_at bigint,
  ADD CONSTRAINT oiksys_identities_email_pair CHECK ((email IS NULL) = (email_verified_at IS NULL)),
  ADD CONSTRAINT oiksys_identities_email_shape CHECK (email IS NULL OR (length(email) <= 320 AND email = lower(email)));
