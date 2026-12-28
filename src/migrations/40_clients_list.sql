-- The list «Clientes» (`clientes · leer`) is the limit of every application by client (oiksys.permisos.v1). A company that
-- already gave permissions needs its lists written once, so that nobody loses anything: the portal does it when it starts
-- (PermissionsStore.prepareList), because only it knows which applications are by client and which roles each one admits.
-- `done_at` says that it is done. It never runs twice: it would give back what was taken away in between.
CREATE TABLE oiksys_clients_list (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  done_at bigint
);
-- Where nobody has a permission yet there is nothing to write.
INSERT INTO oiksys_clients_list (done_at)
  SELECT CASE WHEN EXISTS (SELECT 1 FROM permisos_rol) OR EXISTS (SELECT 1 FROM permisos_persona) THEN NULL ELSE 0 END;
