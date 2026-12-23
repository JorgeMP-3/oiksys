-- Versión del alcance efectivo de oiksys.permisos.v1 (`permisos_version` de /internal/permisos/v1/clientes, #664).
-- Una fila por cada escritura que puede cambiar lo que una persona puede hacer: plantillas de rol, excepciones,
-- asignación de rol y estado de la persona (alta, baja, invitada, vínculo de Plane). La ponen triggers en la misma
-- transacción que la escritura, sea cual sea quien escriba. La versión es el número de filas que ve la foto: sube con
-- cada cambio confirmado y dos fotos con la misma versión han visto los mismos cambios. Solo añade: sin datos de nadie.
CREATE TABLE permisos_cambios (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tabla text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER permisos_cambios_append_only BEFORE UPDATE OR DELETE ON permisos_cambios FOR EACH ROW EXECUTE FUNCTION bff_append_only();

CREATE FUNCTION permisos_cambio() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO permisos_cambios (tabla) VALUES (TG_TABLE_NAME);
  RETURN NULL;
END $$;

-- Por fila y solo si cambia lo que cuenta: un upsert que no cambia nada (roles.seen en cada entrada) no sube la versión.
CREATE TRIGGER permisos_rol_cambio AFTER INSERT OR DELETE ON permisos_rol FOR EACH ROW EXECUTE FUNCTION permisos_cambio();
CREATE TRIGGER permisos_rol_cambio_upd AFTER UPDATE ON permisos_rol FOR EACH ROW
  WHEN ((OLD.role, OLD.app, OLD.action, OLD.clients) IS DISTINCT FROM (NEW.role, NEW.app, NEW.action, NEW.clients)) EXECUTE FUNCTION permisos_cambio();
CREATE TRIGGER permisos_persona_cambio AFTER INSERT OR DELETE ON permisos_persona FOR EACH ROW EXECUTE FUNCTION permisos_cambio();
CREATE TRIGGER permisos_persona_cambio_upd AFTER UPDATE ON permisos_persona FOR EACH ROW
  WHEN ((OLD.user_id, OLD.app, OLD.action, OLD.clients) IS DISTINCT FROM (NEW.user_id, NEW.app, NEW.action, NEW.clients)) EXECUTE FUNCTION permisos_cambio();
CREATE TRIGGER role_assignments_cambio AFTER INSERT OR DELETE ON role_assignments FOR EACH ROW EXECUTE FUNCTION permisos_cambio();
CREATE TRIGGER role_assignments_cambio_upd AFTER UPDATE ON role_assignments FOR EACH ROW
  WHEN ((OLD.user_id, OLD.role) IS DISTINCT FROM (NEW.user_id, NEW.role)) EXECUTE FUNCTION permisos_cambio();
CREATE TRIGGER identities_cambio AFTER INSERT OR DELETE ON identities FOR EACH ROW EXECUTE FUNCTION permisos_cambio();
CREATE TRIGGER identities_cambio_upd AFTER UPDATE ON identities FOR EACH ROW
  WHEN ((OLD.user_id, OLD.is_guest) IS DISTINCT FROM (NEW.user_id, NEW.is_guest)) EXECUTE FUNCTION permisos_cambio();
CREATE TRIGGER oiksys_users_cambio AFTER INSERT OR DELETE ON oiksys_users FOR EACH ROW EXECUTE FUNCTION permisos_cambio();
CREATE TRIGGER oiksys_users_cambio_upd AFTER UPDATE ON oiksys_users FOR EACH ROW
  WHEN ((OLD.id, OLD.plane_user_id, OLD.status) IS DISTINCT FROM (NEW.id, NEW.plane_user_id, NEW.status)) EXECUTE FUNCTION permisos_cambio();
