-- Auditoría del mapa de identidad (#217): el evento que enlaza una persona con Plane guarda también el UUID
-- de Plane elegido, para reconstruir qué cuenta se vinculó aunque cambie después.
ALTER TABLE oiksys_identity_audit ADD COLUMN plane_user_id text;
