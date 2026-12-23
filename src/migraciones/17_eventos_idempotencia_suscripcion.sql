-- Each delivery is unique by event and subscription; it keeps the notices already received.
ALTER TABLE eventos_avisos DROP CONSTRAINT eventos_avisos_pkey;
ALTER TABLE eventos_avisos ADD PRIMARY KEY (id, suscripcion);
