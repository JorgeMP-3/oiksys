-- Prepared work belongs to one person. The two grant ids prevent a later opt-in from reviving a proposal.
CREATE TABLE oiksys_task_proposals (
  id uuid PRIMARY KEY,
  person_id text NOT NULL,
  connection_id uuid NOT NULL,
  generation uuid NOT NULL,
  program text NOT NULL,
  read_grant bigint NOT NULL,
  action_grant bigint NOT NULL,
  action text NOT NULL,
  client_id text NOT NULL,
  item text NOT NULL,
  revision text NOT NULL,
  title text,
  state text,
  made bigint NOT NULL,
  decided bigint,
  result text NOT NULL CHECK (result IN ('prepared', 'approved', 'discarded', 'expired', 'done', 'refused', 'unknown'))
);
CREATE INDEX task_proposals_for_person ON oiksys_task_proposals(person_id, made);
CREATE UNIQUE INDEX task_proposals_once ON oiksys_task_proposals(person_id, item) WHERE result IN ('prepared', 'approved');

-- The record names both actors and the exact operation, without the words of the task.
CREATE TABLE oiksys_task_proposal_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  proposal_id uuid NOT NULL,
  person_id text NOT NULL,
  connection_id uuid NOT NULL,
  program text NOT NULL,
  action text NOT NULL,
  client_id text NOT NULL,
  item text NOT NULL,
  revision text NOT NULL,
  event text NOT NULL,
  at bigint NOT NULL
);
CREATE TRIGGER task_proposal_log_append_only BEFORE UPDATE OR DELETE ON oiksys_task_proposal_log FOR EACH ROW EXECUTE FUNCTION bff_append_only();
