-- What Plane last said of each person, beside is_guest: their role in the workspace and the IDs of their projects.
-- A publish token of Webs arrives without its person's session, so there is nobody to ask Plane with.
ALTER TABLE identities ADD COLUMN plane_role smallint;
ALTER TABLE identities ADD COLUMN plane_projects text;
