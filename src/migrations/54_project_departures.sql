-- One check for exactly the client link and person that the administrator removed.
CREATE TABLE project_departures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), person text NOT NULL, generation uuid NOT NULL,
  client text NOT NULL, project uuid NOT NULL, link_version bigint NOT NULL, workspace text NOT NULL,
  removed_at bigint NOT NULL, checked_at bigint, failed_since bigint, finished_at bigint,
  UNIQUE (person, client)
);
