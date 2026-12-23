-- Avisos de Eventos para el Inicio (oiksys.eventos.v1, oiksys-app#672, F2): el BFF como suscriptor. Una fila por
-- evento recibido, con su `id` como clave de idempotencia (§8.5). Aviso fino: tipo, cliente y su oiksys.ref, y del
-- `datos` solo lo que se pinta; nunca el cuerpo ni datos de personas. `mostrar` es false para lo atrasado por
-- `secuencia` y lo que el Inicio no sabe enseñar: se guarda igual para reconocer un reintento. Se conserva 30 días (lo
-- borra la propia recepción) y el Inicio enseña 7. Aditiva: el binario anterior (esquema mínimo 15) acepta la base.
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
