-- Each player name is bound to the first device that picks it (secret id in the HttpOnly `ms_dev` cookie).
-- NULL = unclaimed; the GM resets it to NULL when a player changes phone.
ALTER TABLE players ADD COLUMN device_id TEXT;
