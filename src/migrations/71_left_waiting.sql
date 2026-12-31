-- What waits for the answer of one person, that their agent found in their mail or in a channel and left in their Inicio (oiksys.left-waiting.v1). Only that
-- person reads it. It only adds: the version of the program before does not look at the table.
CREATE TABLE oiksys_left_waiting (
  id uuid PRIMARY KEY, person text NOT NULL,
  connection uuid NOT NULL, generation uuid NOT NULL, program text NOT NULL,
  -- With what it was read, and which mailbox it was in, as a mark that says nothing without the key of the portal. A mailbox that ends takes with it what is of it.
  operation text NOT NULL, account text NOT NULL CHECK (account ~ '^[0-9a-f]{64}$'),
  -- Which letter or message it is, as a mark too: the same one twice is once, and one that was done does not come back.
  mark text NOT NULL CHECK (mark ~ '^[0-9a-f]{64}$'),
  at bigint NOT NULL,
  -- What the portal read of it, `words` being how it begins. All of it is erased when it is done.
  who text CHECK (length(who) BETWEEN 1 AND 80), address text CHECK (length(address) BETWEEN 1 AND 254), checked text CHECK (length(checked) BETWEEN 1 AND 300),
  subject text CHECK (length(subject) BETWEEN 1 AND 300), place text CHECK (length(place) BETWEEN 1 AND 200), words text CHECK (length(words) BETWEEN 1 AND 240),
  written_at bigint,
  -- What the agent says: what it is about and, if somebody said so, until when.
  about text CHECK (length(about) BETWEEN 1 AND 80), due text CHECK (due ~ '^\d{4}-\d{2}-\d{2}$'),
  -- When the agent said that its person had answered already, and when its person said that it was done.
  answered_at bigint, done_at bigint,
  UNIQUE (person, mark),
  CHECK ((about IS NULL) = (done_at IS NOT NULL) AND (written_at IS NULL) = (done_at IS NOT NULL)),
  CHECK (done_at IS NULL OR num_nonnulls(who, address, checked, subject, place, words, due) = 0)
);
