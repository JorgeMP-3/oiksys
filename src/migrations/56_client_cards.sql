-- What a client looks like, what it is and who to talk to there (oiksys.client-card.v1), and the photo of a person of the
-- team (oiksys.photos.v1). It only adds: the version of the program before does not look at these tables.
CREATE TABLE oiksys_client_cards (
  client_id text PRIMARY KEY REFERENCES oiksys_clients (id),
  version integer NOT NULL CHECK (version >= 1),
  line text CHECK (length(line) BETWEEN 1 AND 100),
  colour text CHECK (colour ~ '^#[0-9a-f]{6}$'),
  logo_id uuid UNIQUE, logo bytea, logo_width integer, logo_height integer, logo_on text CHECK (logo_on IN ('any', 'light', 'dark')),
  person text NOT NULL, at bigint NOT NULL,
  CHECK (num_nulls(logo_id, logo, logo_width, logo_height, logo_on) IN (0, 5))
);

-- People outside, with their data. Only the last version is kept, and removing one deletes its row.
CREATE TABLE oiksys_client_contacts (
  id uuid PRIMARY KEY, client_id text NOT NULL REFERENCES oiksys_clients (id),
  version integer NOT NULL CHECK (version >= 1),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80), role text CHECK (length(role) BETWEEN 1 AND 80),
  phone text CHECK (length(phone) BETWEEN 3 AND 40), email text CHECK (length(email) BETWEEN 3 AND 254),
  created_at bigint NOT NULL, person text NOT NULL, at bigint NOT NULL
);
CREATE INDEX oiksys_client_contacts_client ON oiksys_client_contacts (client_id, created_at, id);
-- The identifier alone, so that a late retry of the page that wrote one does not bring it back.
CREATE TABLE oiksys_client_contacts_removed (id uuid PRIMARY KEY);

CREATE TABLE oiksys_photos (
  user_id text PRIMARY KEY, id uuid NOT NULL UNIQUE,
  png bytea NOT NULL, width integer NOT NULL, height integer NOT NULL, at bigint NOT NULL
);
