-- The work itself is the queue. A mark belongs to one turn of one person, never to an address.
CREATE TABLE oiksys_work_notices (
  person text NOT NULL, item text NOT NULL, turn text NOT NULL,
  at bigint NOT NULL, opened boolean NOT NULL DEFAULT false,
  attempts integer NOT NULL DEFAULT 0, retry_at bigint,
  PRIMARY KEY (person, item, turn)
);
CREATE INDEX oiksys_work_notices_at ON oiksys_work_notices (at);
CREATE TABLE oiksys_notice_preferences (
  person text PRIMARY KEY, enabled boolean NOT NULL, changed_at bigint NOT NULL
);
CREATE INDEX oiksys_request_activity ON oiksys_request_log (at, request_id)
  WHERE action IN ('asked', 'sent_message', 'drafted', 'seen');
