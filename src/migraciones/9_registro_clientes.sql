-- Registro de clientes de OikSys (oiksys.client-registry.v1, #261). Solo añade: el binario anterior sigue
-- aceptando la base. Un cliente no se borra nunca (su ID no se reutiliza); el vínculo con Plane se versiona y
-- cada versión es una fila que no se borra: la vigente tiene valid_to nulo, y project_id nulo es «sin proyecto».
CREATE TABLE oiksys_clients (
  id text PRIMARY KEY CHECK (id ~ '^cl_[0-9a-hjkmnp-tv-z]{26}$'),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 200 AND position('@' IN name) = 0),
  state text NOT NULL CHECK (state IN ('active', 'archived')),
  version integer NOT NULL CHECK (version >= 1),
  created_at bigint NOT NULL, updated_at bigint NOT NULL
);

CREATE TABLE oiksys_client_plane_links (
  id bigserial PRIMARY KEY,
  client_id text NOT NULL REFERENCES oiksys_clients (id),
  link_version integer NOT NULL CHECK (link_version >= 1),
  project_id uuid,
  valid_from bigint NOT NULL, valid_to bigint,
  actor text NOT NULL, reason text CHECK (length(reason) <= 500),
  UNIQUE (client_id, link_version)
);
-- Una versión vigente por cliente.
CREATE UNIQUE INDEX oiksys_client_plane_links_vigente ON oiksys_client_plane_links (client_id) WHERE valid_to IS NULL;
-- La propiedad de un proyecto es para siempre: el primer cliente al que se vincula es su dueño, aunque luego cambie
-- de proyecto o se desvincule. Así los datos que un módulo guardó bajo ese UUID nunca pasan a otro cliente.
CREATE TABLE oiksys_plane_owners (
  project_id uuid PRIMARY KEY, client_id text NOT NULL REFERENCES oiksys_clients (id), since bigint NOT NULL
);

-- Lo que entra en oiksys.audit.v1 con kind «cliente».
CREATE TABLE oiksys_client_audit (
  id bigserial PRIMARY KEY, at bigint NOT NULL, actor text NOT NULL, client_id text NOT NULL REFERENCES oiksys_clients (id),
  action text NOT NULL CHECK (action IN ('client_created', 'client_renamed', 'client_archived', 'client_restored', 'plane_linked', 'plane_unlinked')),
  before text, after text
);

-- Revisión de todo el registro: sube con cualquier cambio. Su fila también serializa las escrituras.
CREATE TABLE oiksys_client_registry (singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton), revision bigint NOT NULL);
INSERT INTO oiksys_client_registry VALUES (true, 0);
