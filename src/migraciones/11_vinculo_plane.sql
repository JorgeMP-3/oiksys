-- Generation of the link Plane→person: it changes if it is withdrawn or replaced, also with an older BFF.
ALTER TABLE oiksys_users ADD COLUMN plane_link_generation uuid;
UPDATE oiksys_users SET plane_link_generation = gen_random_uuid() WHERE plane_user_id IS NOT NULL;
CREATE FUNCTION oiksys_plane_link_generation() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.plane_link_generation := CASE WHEN NEW.plane_user_id IS NULL THEN NULL ELSE gen_random_uuid() END;
  ELSIF NEW.plane_user_id IS DISTINCT FROM OLD.plane_user_id THEN
    NEW.plane_link_generation := CASE WHEN NEW.plane_user_id IS NULL THEN NULL ELSE gen_random_uuid() END;
  ELSE
    NEW.plane_link_generation := OLD.plane_link_generation;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER oiksys_plane_link_generation_trigger BEFORE INSERT OR UPDATE ON oiksys_users
  FOR EACH ROW EXECUTE FUNCTION oiksys_plane_link_generation();
