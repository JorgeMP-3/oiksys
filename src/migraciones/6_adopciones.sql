-- Adoption of the Plane accounts (oiksys#131): which run of the kit created each person and their link. Undoing only
-- acts on what that same run created; an earlier link never enters here. A person is adopted once at most.
CREATE TABLE oiksys_adoptions (
  user_id text PRIMARY KEY REFERENCES oiksys_users (id),
  ejecucion text NOT NULL, issuer text NOT NULL, subject text NOT NULL,
  at bigint NOT NULL, actor text NOT NULL, undone_at bigint, undone_by text
);

-- Generation of each link: the database sets it, so an older BFF too (which inserts with the usual five columns) gives
-- it a new one when it creates it again. An adoption only counts for the generation it created.
ALTER TABLE oiksys_identities ADD COLUMN generation uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE oiksys_adoptions ADD COLUMN link_generation uuid NOT NULL;
