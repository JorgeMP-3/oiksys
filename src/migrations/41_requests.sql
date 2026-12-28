-- One request (oiksys.requests.v1): a question about a client to an area, and the way to one more text of what is known of that
-- client. The answer is never here: only which text and which version it is. It only adds: the version of the program before
-- does not look at these tables. `kind` and `choice` have no list here, so that another rule is not another table.
CREATE TABLE oiksys_requests (
  id uuid PRIMARY KEY, kind text NOT NULL,
  client_id text NOT NULL REFERENCES oiksys_clients (id), area text NOT NULL,
  -- Erased when it is deleted. The text it is about may be deleted too, so it is not a reference.
  question text CHECK (length(question) BETWEEN 1 AND 1000), about uuid,
  -- With an agent, also its connection and its program. By hand, neither.
  asked_by text NOT NULL, asked_connection uuid, asked_program text, asked_at bigint NOT NULL,
  -- The draft there is now. Each one has an identifier of its own, which is what somebody approves.
  draft_id uuid UNIQUE, draft_title text CHECK (length(draft_title) BETWEEN 1 AND 80), draft_text text CHECK (length(draft_text) BETWEEN 1 AND 2000),
  drafted_by text, drafted_connection uuid, drafted_program text, drafted_at bigint,
  answered_by text, answered_at bigint, choice text, answered_draft uuid, text_id uuid, text_version integer,
  deleted_at bigint,
  CHECK (num_nonnulls(draft_id, draft_title, draft_text, drafted_by, drafted_at) IN (0, 5)),
  CHECK (num_nonnulls(answered_by, answered_at, choice, text_id, text_version) IN (0, 5)),
  CHECK (draft_id IS NULL OR (answered_by IS NULL AND deleted_at IS NULL)),
  CHECK ((question IS NULL) = (deleted_at IS NOT NULL))
);
CREATE INDEX oiksys_requests_asked ON oiksys_requests (asked_by, asked_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX oiksys_requests_area ON oiksys_requests (area, asked_at) WHERE deleted_at IS NULL AND answered_by IS NULL;

-- Who did what, and when. Never a word of a question or of a draft.
CREATE TABLE oiksys_request_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES oiksys_requests (id),
  action text NOT NULL CHECK (action IN ('asked', 'drafted', 'discarded', 'approved', 'deleted')),
  person text NOT NULL, connection uuid, program text, at bigint NOT NULL
);
CREATE INDEX oiksys_request_log_request ON oiksys_request_log (request_id, id);
CREATE TRIGGER oiksys_request_log_append_only BEFORE UPDATE OR DELETE ON oiksys_request_log FOR EACH ROW EXECUTE FUNCTION bff_append_only();
