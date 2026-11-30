-- Birthday (day/month only, "D/M" without leading zeros, e.g. "5/9"), read from the Profile tab's "Sinh nhật" column.
ALTER TABLE players ADD COLUMN birthday TEXT;
