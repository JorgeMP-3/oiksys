-- Ajustes de la plataforma por oiksys.config.v1 (#205, C1a): un valor por clave, en JSON, y quién lo cambió.
-- Sin fila, vale el de fábrica de src/ajustes.mjs: la migración no decide ningún valor.
CREATE TABLE settings (key text PRIMARY KEY, value text NOT NULL, updated_by text NOT NULL, updated_at bigint NOT NULL);
CREATE TABLE settings_audit (
  id bigserial PRIMARY KEY, actor_id text NOT NULL, key text NOT NULL,
  previous_value text, new_value text NOT NULL, changed_at bigint NOT NULL);
