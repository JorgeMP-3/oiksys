-- The registry's own output; compatible with the earlier image (it only adds tables).
CREATE TABLE eventos_salida (
  seq bigserial PRIMARY KEY, id text NOT NULL UNIQUE, tipo text NOT NULL, version_tipo integer NOT NULL,
  entidad_id text NOT NULL, secuencia bigint NOT NULL, sobre jsonb NOT NULL,
  txid xid8 NOT NULL DEFAULT pg_current_xact_id(), creado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tipo, entidad_id, secuencia)
);
CREATE INDEX eventos_salida_orden ON eventos_salida (txid, seq);
CREATE INDEX eventos_salida_creado ON eventos_salida (creado_en);
CREATE TABLE eventos_salida_poda (unica boolean PRIMARY KEY DEFAULT true CHECK (unica), txid xid8 NOT NULL, seq bigint NOT NULL);
