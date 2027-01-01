-- An exception may include inherited clients, or be removed to restore a role.
-- Record exactly which clients the handover added to each action at the time.
ALTER TABLE permisos_audit
  ADD COLUMN handover_from text,
  ADD COLUMN added_clients text[];
