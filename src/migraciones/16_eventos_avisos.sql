-- Notices of Eventos for Inicio (oiksys.eventos.v1, oiksys-app#672): the BFF as a subscriber. One row per event
-- received, with its `id` as the idempotency key (§8.5). A thin notice: type, client and its oiksys.ref, and from
-- `datos` only what is painted; never the body or personal data. `mostrar` is false for what is late by `secuencia` and
-- for what Inicio does not know how to show: it is stored all the same, to recognize a retry. It is kept 30 days (the
-- reception itself deletes it) and Inicio shows 7. Additive: the earlier binary (minimum schema 15) accepts the
-- database.
CREATE TABLE eventos_avisos (
  id text PRIMARY KEY CHECK (id ~ '^ev_[0-9a-hjkmnp-tv-z]{26}$'),
  suscripcion text NOT NULL,
  tipo text NOT NULL,
  version_tipo integer NOT NULL CHECK (version_tipo >= 1),
  cliente text CHECK (cliente IS NULL OR cliente ~ '^cl_[0-9a-hjkmnp-tv-z]{26}$'),
  ref text NOT NULL,
  entidad_id text NOT NULL,
  secuencia bigint,
  detalle text NOT NULL,
  mostrar boolean NOT NULL,
  ocurrido_en bigint NOT NULL,
  recibido_en bigint NOT NULL
);
CREATE INDEX eventos_avisos_entidad ON eventos_avisos (tipo, entidad_id, secuencia);
CREATE INDEX eventos_avisos_inicio ON eventos_avisos (cliente, ocurrido_en) WHERE mostrar;
CREATE INDEX eventos_avisos_retencion ON eventos_avisos (recibido_en);
