-- Where a person wants their notices. The version before does not know the column, and sends mail.
ALTER TABLE oiksys_notice_preferences ADD COLUMN way text NOT NULL DEFAULT 'mail' CHECK (way IN ('mail', 'telegram'));
