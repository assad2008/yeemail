CREATE TABLE IF NOT EXISTS contact (
  contact_id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  user_id INTEGER NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  remark TEXT NOT NULL DEFAULT '',
  group_name TEXT NOT NULL DEFAULT '',
  create_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
  update_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_user_email ON contact(user_id, email COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_contact_user_update ON contact(user_id, update_time);

CREATE TABLE IF NOT EXISTS draft (
  draft_id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  user_id INTEGER NOT NULL,
  client_id TEXT NOT NULL DEFAULT '',
  account_id INTEGER NOT NULL DEFAULT 0,
  receive_email TEXT NOT NULL DEFAULT '[]',
  cc_email TEXT NOT NULL DEFAULT '[]',
  bcc_email TEXT NOT NULL DEFAULT '[]',
  subject TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL DEFAULT '',
  many_type TEXT NOT NULL DEFAULT 'together',
  send_type TEXT NOT NULL DEFAULT '',
  reply_email_id INTEGER NOT NULL DEFAULT 0,
  attachments TEXT NOT NULL DEFAULT '[]',
  create_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
  update_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_draft_user_update ON draft(user_id, update_time);
CREATE UNIQUE INDEX IF NOT EXISTS idx_draft_user_client ON draft(user_id, client_id) WHERE client_id <> '';

CREATE TABLE IF NOT EXISTS mail_rule (
  rule_id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  match_type TEXT NOT NULL DEFAULT 'all',
  conditions TEXT NOT NULL DEFAULT '[]',
  actions TEXT NOT NULL DEFAULT '[]',
  stop INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  create_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
  update_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mail_rule_user_sort ON mail_rule(user_id, enabled, sort, rule_id);

CREATE TABLE IF NOT EXISTS outbox (
  outbox_id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  user_id INTEGER NOT NULL,
  account_id INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  subject TEXT NOT NULL DEFAULT '',
  recipient TEXT NOT NULL DEFAULT '[]',
  scheduled_at DATETIME NOT NULL,
  next_attempt_at DATETIME NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  payload TEXT NOT NULL DEFAULT '{}',
  result TEXT NOT NULL DEFAULT '',
  last_error TEXT NOT NULL DEFAULT '',
  create_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
  update_time DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_outbox_due ON outbox(status, next_attempt_at, outbox_id);
CREATE INDEX IF NOT EXISTS idx_outbox_user ON outbox(user_id, create_time);

CREATE INDEX IF NOT EXISTS idx_email_thread ON email(user_id, thread_key, email_id);
CREATE INDEX IF NOT EXISTS idx_email_raw ON email(create_time) WHERE raw_key <> '';

UPDATE email
SET thread_key = COALESCE(
  NULLIF(lower(trim(replace(replace(message_id, '<', ''), '>', ''))), ''),
  'legacy-' || email_id
)
WHERE thread_key IS NULL OR thread_key = '';
