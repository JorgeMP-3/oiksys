-- Estado de la lectura de Jev (oiksys.jev-lectura.v1, #634): la última foto que deja el productor del host al acabar
-- cada pasada. Una sola fila, sustituida entera en cada PUT. Es telemetría: no se audita. Solo agregados, ya validados.
-- Aditiva: el binario anterior (esquema mínimo 13) sigue aceptando la base.
CREATE TABLE jev_estado (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  documento text NOT NULL,
  recibido_en bigint NOT NULL
);
