-- Cada entrega es única por evento y suscripción; conserva los avisos ya recibidos.
ALTER TABLE eventos_avisos DROP CONSTRAINT eventos_avisos_pkey;
ALTER TABLE eventos_avisos ADD PRIMARY KEY (id, suscripcion);
