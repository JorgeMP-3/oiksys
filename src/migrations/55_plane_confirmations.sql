-- A human confirmation survives a later return. A numeric event and a project withdrawal UUID never overlap.
CREATE TABLE plane_confirmations (
  withdrawal text PRIMARY KEY, person text NOT NULL, client text, project uuid,
  actor text NOT NULL, name text, at bigint NOT NULL, checked_at bigint NOT NULL
);

-- Earlier automatic negatives did not distinguish an absent account from a mistyped email. Verify those again.
UPDATE departure_checks SET finished_by=NULL, finished_name=NULL, failed_since=checked_at
  WHERE program='plane' AND finished_by IS NOT NULL;
UPDATE project_departures SET finished_at=NULL, failed_since=checked_at WHERE finished_at IS NOT NULL;
