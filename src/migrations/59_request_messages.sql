-- What is said about a question before it is answered (oiksys.requests.v1, «The conversation»). It only adds: the version of the
-- program before does not look at this table, and for it a question goes on waiting for its area.
CREATE TABLE oiksys_request_messages (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES oiksys_requests (id),
  person text NOT NULL,
  -- Without them it was thrown away, or its question was. The row stays, so that an old page cannot send it later.
  body text CHECK (length(body) BETWEEN 1 AND 1000),
  -- Its place in the conversation. Until it is sent, the one that it would have had when it was prepared.
  position integer NOT NULL CHECK (position > 0),
  sent boolean NOT NULL,
  -- With an agent, also its connection and its program. By hand, neither.
  connection uuid, program text, at bigint NOT NULL
);
CREATE UNIQUE INDEX oiksys_request_messages_sent ON oiksys_request_messages (request_id, position DESC) WHERE sent;
-- What an agent prepared and its person has not sent: one for each person in each conversation.
CREATE UNIQUE INDEX oiksys_request_messages_prepared ON oiksys_request_messages (request_id, person) WHERE NOT sent AND body IS NOT NULL;
-- «Visto»: the place of the last message that who asked has said that they read.
ALTER TABLE oiksys_requests ADD COLUMN seen_message integer NOT NULL DEFAULT 0, ADD COLUMN seen_at bigint;

-- A deleted question leaves no word of what was said about it, and one that is answered leaves none that nobody sent. It is here and
-- not in the program so that the version before, which knows nothing of the messages, does the same.
CREATE FUNCTION oiksys_request_ends() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE oiksys_request_messages SET body = NULL
    WHERE request_id = NEW.id AND body IS NOT NULL AND (NEW.deleted_at IS NOT NULL OR NOT sent);
  RETURN NULL;
END
$$;
CREATE TRIGGER oiksys_request_ends AFTER UPDATE OF deleted_at, answered_by ON oiksys_requests FOR EACH ROW
  WHEN (OLD.deleted_at IS DISTINCT FROM NEW.deleted_at OR OLD.answered_by IS DISTINCT FROM NEW.answered_by)
  EXECUTE FUNCTION oiksys_request_ends();

ALTER TABLE oiksys_request_log DROP CONSTRAINT oiksys_request_log_action_check;
ALTER TABLE oiksys_request_log ADD CONSTRAINT oiksys_request_log_action_check CHECK (action IN ('asked', 'drafted', 'discarded', 'approved', 'deleted', 'read', 'listed', 'prepared',
  'prepared_message', 'sent_message', 'discarded_message', 'seen'));
