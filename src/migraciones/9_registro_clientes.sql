-- OikSys's registry of clients (oiksys.client-registry.v1, #261). It only adds: the earlier binary still accepts the
-- database. A client is never deleted (its ID is not reused); the link with Plane is versioned and each version is a
-- row that is not deleted: the current one has a null valid_to, and a null project_id is «no project».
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
-- One current version per client.
CREATE UNIQUE INDEX oiksys_client_plane_links_vigente ON oiksys_client_plane_links (client_id) WHERE valid_to IS NULL;
-- The ownership of a project is for ever: the first client it is linked to owns it, even if that client later changes
-- project or is unlinked. So the data that a module stored under that UUID never pass to another client.
CREATE TABLE oiksys_plane_owners (
  project_id uuid PRIMARY KEY, client_id text NOT NULL REFERENCES oiksys_clients (id), since bigint NOT NULL
);

-- What enters oiksys.audit.v1 with kind «cliente».
CREATE TABLE oiksys_client_audit (
  id bigserial PRIMARY KEY, at bigint NOT NULL, actor text NOT NULL, client_id text NOT NULL REFERENCES oiksys_clients (id),
  action text NOT NULL CHECK (action IN ('client_created', 'client_renamed', 'client_archived', 'client_restored', 'plane_linked', 'plane_unlinked')),
  before text, after text
);

-- Revision of the whole registry: it goes up with any change. Its row also serializes the writes.
CREATE TABLE oiksys_client_registry (singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton), revision bigint NOT NULL);
INSERT INTO oiksys_client_registry VALUES (true, 0);
