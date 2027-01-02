CREATE TABLE password_recoveries (
  id integer PRIMARY KEY AUTOINCREMENT,
  company_id integer NOT NULL,
  phone text NOT NULL,
  code_hash text NOT NULL DEFAULT '',
  code_salt text NOT NULL DEFAULT '',
  attempts integer NOT NULL DEFAULT 0,
  issued_at integer,
  expires_at integer,
  used_at integer,
  created_at integer NOT NULL
);

