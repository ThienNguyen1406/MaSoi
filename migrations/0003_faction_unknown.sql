-- Add faction 'unknown' ("Phe Không rõ" in the Sheet). SQLite can't alter a CHECK, so rebuild roles keeping ids
-- (session_roles / role_requests reference roles.id; FK checks are deferred until the end of the migration).
PRAGMA defer_foreign_keys = true;

CREATE TABLE roles_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  image_url TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  faction TEXT NOT NULL CHECK (faction IN ('villager','wolf','neutral','solo','unknown')),
  deleted INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  difficulty TEXT NOT NULL DEFAULT '',
  timing TEXT NOT NULL DEFAULT ''
);
INSERT INTO roles_new (id, name, image_url, description, faction, deleted, created_at, difficulty, timing)
  SELECT id, name, image_url, description, faction, deleted, created_at, difficulty, timing FROM roles;
DROP TABLE roles;
ALTER TABLE roles_new RENAME TO roles;

PRAGMA defer_foreign_keys = false;
