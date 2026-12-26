-- Legacy grants stay visible but cannot authorize until an operator verifies their correspondence.
CREATE TABLE legacy_tool_role_grants (LIKE permisos_herramientas_rol INCLUDING ALL);
CREATE TABLE legacy_tool_person_grants (LIKE permisos_herramientas_persona INCLUDING ALL);
INSERT INTO legacy_tool_role_grants SELECT * FROM permisos_herramientas_rol;
INSERT INTO legacy_tool_person_grants SELECT * FROM permisos_herramientas_persona;
DELETE FROM permisos_herramientas_rol;
DELETE FROM permisos_herramientas_persona;
CREATE TABLE tool_registry (
  id uuid PRIMARY KEY, name text NOT NULL, title text NOT NULL,
  state text NOT NULL CHECK (state IN ('active', 'retired'))
);
CREATE UNIQUE INDEX tool_registry_active_name ON tool_registry (name) WHERE state = 'active';
CREATE TABLE tool_bundles (
  tool_id uuid NOT NULL REFERENCES tool_registry(id), name text NOT NULL, version text NOT NULL,
  digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'), PRIMARY KEY (tool_id, name, version)
);
DROP TRIGGER permisos_herramientas_rol_cambio_upd ON permisos_herramientas_rol;
DROP TRIGGER permisos_herramientas_persona_cambio_upd ON permisos_herramientas_persona;
ALTER TABLE permisos_herramientas_rol ALTER COLUMN herramienta TYPE uuid USING herramienta::uuid;
ALTER TABLE permisos_herramientas_persona ALTER COLUMN herramienta TYPE uuid USING herramienta::uuid;
ALTER TABLE permisos_herramientas_rol ADD FOREIGN KEY (herramienta) REFERENCES tool_registry(id);
ALTER TABLE permisos_herramientas_persona ADD FOREIGN KEY (herramienta) REFERENCES tool_registry(id);
CREATE TRIGGER permisos_herramientas_rol_cambio_upd AFTER UPDATE ON permisos_herramientas_rol FOR EACH ROW
  WHEN ((OLD.role, OLD.herramienta, OLD.permitido) IS DISTINCT FROM (NEW.role, NEW.herramienta, NEW.permitido)) EXECUTE FUNCTION permisos_cambio();
CREATE TRIGGER permisos_herramientas_persona_cambio_upd AFTER UPDATE ON permisos_herramientas_persona FOR EACH ROW
  WHEN ((OLD.user_id, OLD.herramienta, OLD.permitido) IS DISTINCT FROM (NEW.user_id, NEW.herramienta, NEW.permitido)) EXECUTE FUNCTION permisos_cambio();
