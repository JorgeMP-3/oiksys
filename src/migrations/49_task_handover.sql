-- A handover binds one recipient. Retain the id for the audit, and the name only while deciding.
ALTER TABLE oiksys_task_proposals ADD COLUMN receiver_id uuid;
ALTER TABLE oiksys_task_proposals ADD COLUMN receiver_name text;
ALTER TABLE oiksys_task_proposals ADD CONSTRAINT handover_target CHECK (
  (action = 'plane-tasks.handover@1') = (receiver_id IS NOT NULL)
);
ALTER TABLE oiksys_task_proposal_log ADD COLUMN receiver_id uuid;
