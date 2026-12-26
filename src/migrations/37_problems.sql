-- The author is also the only reader with an unread cursor. The last
-- message decides whose turn it is. Administrators are resolved on demand.
CREATE TABLE problems (
  id text PRIMARY KEY, author text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('problem', 'tool')),
  title text NOT NULL, page text, device text,
  revision integer NOT NULL CHECK (revision > 0),
  seen integer NOT NULL CHECK (seen BETWEEN 0 AND revision),
  updated_at bigint NOT NULL, solved_at bigint
);
CREATE INDEX problems_by_date ON problems ((solved_at IS NOT NULL), updated_at DESC, id);
CREATE INDEX problems_by_author ON problems (author, (solved_at IS NOT NULL), updated_at DESC, id);
CREATE INDEX problems_expiry ON problems (solved_at) WHERE solved_at IS NOT NULL;

CREATE TABLE problem_messages (
  id text PRIMARY KEY,
  problem_id text NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
  revision integer NOT NULL, at bigint NOT NULL,
  writer text NOT NULL, writer_name text, body text NOT NULL,
  did text CHECK (did IN ('open', 'solved')),
  width integer, height integer,
  UNIQUE (problem_id, revision)
);

-- Width and height survive removal so the message can show a missing image.
CREATE TABLE problem_pictures (
  message_id text PRIMARY KEY REFERENCES problem_messages(id) ON DELETE CASCADE,
  pixels bytea NOT NULL
);

-- No foreign key. A late retry must not recreate a deleted conversation.
CREATE TABLE problem_receipts (
  sender text NOT NULL, request_id text NOT NULL,
  sent_at bigint NOT NULL, digest text NOT NULL, problem_id text NOT NULL,
  PRIMARY KEY (sender, request_id)
);
CREATE INDEX problem_sends ON problem_receipts (sender, sent_at);

CREATE TABLE problem_deletions (
  id bigserial PRIMARY KEY, deleted_at bigint NOT NULL,
  actor text NOT NULL, author text NOT NULL
);
