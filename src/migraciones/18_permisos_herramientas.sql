-- El permiso de uso de cada herramienta es independiente de los permisos de datos.
-- Solo añade tablas; un binario anterior ignora las filas y no debe servir herramientas sin la guarda nueva.
CREATE TABLE permisos_herramientas_rol (
  role text NOT NULL, herramienta text NOT NULL, permitido boolean NOT NULL,
  updated_by text NOT NULL, updated_at bigint NOT NULL, PRIMARY KEY (role, herramienta)
);
CREATE TABLE permisos_herramientas_persona (
  user_id text NOT NULL, herramienta text NOT NULL, permitido boolean NOT NULL,
  updated_by text NOT NULL, updated_at bigint NOT NULL, PRIMARY KEY (user_id, herramienta)
);
CREATE TRIGGER permisos_herramientas_rol_cambio AFTER INSERT OR DELETE ON permisos_herramientas_rol
  FOR EACH ROW EXECUTE FUNCTION permisos_cambio();
CREATE TRIGGER permisos_herramientas_rol_cambio_upd AFTER UPDATE ON permisos_herramientas_rol FOR EACH ROW
  WHEN ((OLD.role, OLD.herramienta, OLD.permitido) IS DISTINCT FROM (NEW.role, NEW.herramienta, NEW.permitido)) EXECUTE FUNCTION permisos_cambio();
CREATE TRIGGER permisos_herramientas_persona_cambio AFTER INSERT OR DELETE ON permisos_herramientas_persona
  FOR EACH ROW EXECUTE FUNCTION permisos_cambio();
CREATE TRIGGER permisos_herramientas_persona_cambio_upd AFTER UPDATE ON permisos_herramientas_persona FOR EACH ROW
  WHEN ((OLD.user_id, OLD.herramienta, OLD.permitido) IS DISTINCT FROM (NEW.user_id, NEW.herramienta, NEW.permitido)) EXECUTE FUNCTION permisos_cambio();
