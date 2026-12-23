-- Principales efímeros reservados a la sonda; no son personas ni tienen vínculo de login.
CREATE TABLE sonda_principales (
  id text PRIMARY KEY, cliente text NOT NULL REFERENCES oiksys_clients(id),
  concedido boolean NOT NULL, expires bigint NOT NULL
);
CREATE TABLE sonda_sesiones (
  id text PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
  principal text NOT NULL REFERENCES sonda_principales(id) ON DELETE CASCADE
);
-- Un principal reservado nunca se puede convertir en persona ni recibir un rol por otro camino.
CREATE FUNCTION sonda_impedir_persona() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE persona text;
BEGIN
  persona := CASE WHEN TG_TABLE_NAME = 'oiksys_users' THEN to_jsonb(NEW)->>'id' ELSE to_jsonb(NEW)->>'user_id' END;
  IF EXISTS (SELECT 1 FROM sonda_principales WHERE id=persona
    OR (TG_TABLE_NAME = 'oiksys_users' AND id=to_jsonb(NEW)->>'plane_user_id')) THEN
    RAISE EXCEPTION 'principal de sonda reservado';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER sonda_no_usuario BEFORE INSERT OR UPDATE ON oiksys_users FOR EACH ROW EXECUTE FUNCTION sonda_impedir_persona();
CREATE TRIGGER sonda_no_identidad BEFORE INSERT OR UPDATE ON identities FOR EACH ROW EXECUTE FUNCTION sonda_impedir_persona();
CREATE TRIGGER sonda_no_rol BEFORE INSERT OR UPDATE ON role_assignments FOR EACH ROW EXECUTE FUNCTION sonda_impedir_persona();
CREATE FUNCTION sonda_no_persona_existente() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM oiksys_users WHERE id=NEW.id OR plane_user_id=NEW.id)
    OR EXISTS (SELECT 1 FROM identities WHERE user_id=NEW.id)
    OR EXISTS (SELECT 1 FROM role_assignments WHERE user_id=NEW.id) THEN
    RAISE EXCEPTION 'identificador de persona ocupado';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER sonda_no_persona_existente BEFORE INSERT OR UPDATE ON sonda_principales FOR EACH ROW EXECUTE FUNCTION sonda_no_persona_existente();
