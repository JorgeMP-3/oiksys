-- State of Jev's reading (oiksys.jev-lectura.v1, #634): the last snapshot left by the host's producer when each pass
-- ends. A single row, replaced whole on each PUT. It is telemetry: it is not audited. Only totals, already validated.
-- Additive: the earlier binary (minimum schema 13) still accepts the database.
CREATE TABLE jev_estado (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  documento text NOT NULL,
  recibido_en bigint NOT NULL
);
