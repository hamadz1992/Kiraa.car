-- Additional portable auth tables. These do not change Muse's company or booking records.
CREATE TABLE portable_staff (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 email TEXT NOT NULL COLLATE NOCASE UNIQUE,
 name TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('owner','operations','bookings','catalog','viewer')),
 password_hash TEXT,
 state TEXT NOT NULL DEFAULT 'invited' CHECK(state IN ('invited','active','disabled')),
 created_at INTEGER NOT NULL,
 CHECK(role <> 'owner' OR state='active')
);
CREATE UNIQUE INDEX portable_single_owner ON portable_staff(role) WHERE role='owner';
CREATE TABLE portable_staff_invites (
 token_hash TEXT PRIMARY KEY, staff_id INTEGER NOT NULL REFERENCES portable_staff(id),
 expires_at INTEGER NOT NULL, used_at INTEGER
);
CREATE TABLE portable_sessions (
 token_hash TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('staff','company')),
 account_id INTEGER NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX portable_sessions_account ON portable_sessions(kind,account_id);
CREATE TABLE portable_rate_limits (
 key_hash TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX portable_rate_index ON portable_rate_limits(key_hash,created_at);
CREATE TABLE portable_audit (
 id INTEGER PRIMARY KEY AUTOINCREMENT, staff_id INTEGER NOT NULL, action TEXT NOT NULL,
 target_type TEXT NOT NULL, target_id INTEGER, created_at INTEGER NOT NULL
);
CREATE TABLE portable_meta (key TEXT PRIMARY KEY,value TEXT NOT NULL);
