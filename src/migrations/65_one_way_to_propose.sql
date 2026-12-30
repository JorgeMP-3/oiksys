-- Finishing a task and handing it over are now lists with one yes, as any other change (oiksys.proposals.v1).
-- Who a part is for, with the name that its person read, until it is over. Afterwards only the identifier stays, in the record.
ALTER TABLE oiksys_proposal_parts ADD COLUMN people text;
ALTER TABLE oiksys_proposal_log ADD COLUMN receiver_id uuid;

-- Nobody shows any more what waited in the place of before. It ends here, without its words, and the record says it.
INSERT INTO oiksys_task_proposal_log (proposal_id, person_id, connection_id, program, action, client_id, item, revision, event, at, receiver_id)
  SELECT id, person_id, connection_id, program, action, client_id, item, revision,
    CASE result WHEN 'approved' THEN 'unknown' ELSE 'expired' END, (extract(epoch FROM now()) * 1000)::bigint, receiver_id
  FROM oiksys_task_proposals WHERE result IN ('prepared', 'approved');
UPDATE oiksys_task_proposals SET result = CASE result WHEN 'approved' THEN 'unknown' ELSE 'expired' END, title = NULL, state = NULL, receiver_name = NULL
  WHERE result IN ('prepared', 'approved');

-- What waited of a copy was read without saying where its links lead. It ends here too, and whoever wants it prepares it again and reads all of it.
INSERT INTO oiksys_proposal_log (proposal_id, person_id, connection_id, program, operation, things, event, at)
  SELECT id, person_id, connection_id, program, operation, 0, 'expired', (extract(epoch FROM now()) * 1000)::bigint
  FROM oiksys_proposals WHERE result = 'prepared' AND operation = 'plane-tasks.copy@1';
UPDATE oiksys_proposal_parts SET body = NULL, shown = NULL, seals = NULL
  WHERE proposal_id IN (SELECT id FROM oiksys_proposals WHERE result = 'prepared' AND operation = 'plane-tasks.copy@1');
UPDATE oiksys_proposals SET result = 'expired', subject = NULL WHERE result = 'prepared' AND operation = 'plane-tasks.copy@1';
