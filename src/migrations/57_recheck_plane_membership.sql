-- An inactive account with the named email may be a different person. Automatic closures since step 55
-- did not record whether the ID was known. Recheck them once. Human receipts live in plane_confirmations.
UPDATE departure_checks SET finished_by=NULL, finished_name=NULL, failed_since=checked_at
  WHERE program='plane' AND finished_by IS NOT NULL;
UPDATE project_departures SET finished_at=NULL, failed_since=checked_at WHERE finished_at IS NOT NULL;
