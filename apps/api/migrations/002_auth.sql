-- Slipt multi-user authentication & strict tenant isolation (user_id)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL CHECK (char_length(trim(email)) >= 3),
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (lower(email));

ALTER TABLE friends
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE debt_items
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE receipts
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE settlements
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;

-- Safely backfill any pre-existing local dev rows so SET NOT NULL succeeds.
-- Does nothing on fresh databases (CI, Neon, new Docker volumes).
DO $$
DECLARE
  has_orphans BOOLEAN;
  legacy_user_id UUID;
BEGIN
  SELECT (
    EXISTS (SELECT 1 FROM friends WHERE user_id IS NULL) OR
    EXISTS (SELECT 1 FROM debt_items WHERE user_id IS NULL) OR
    EXISTS (SELECT 1 FROM receipts WHERE user_id IS NULL) OR
    EXISTS (SELECT 1 FROM settlements WHERE user_id IS NULL)
  ) INTO has_orphans;

  IF has_orphans THEN
    SELECT id INTO legacy_user_id
    FROM users
    WHERE lower(email) = 'legacy-local@slipt.internal'
    LIMIT 1;

    IF legacy_user_id IS NULL THEN
      INSERT INTO users (email, name, password_hash)
      VALUES ('legacy-local@slipt.internal', 'Legacy Local Data', 'disabled')
      RETURNING id INTO legacy_user_id;
    END IF;

    UPDATE friends SET user_id = legacy_user_id WHERE user_id IS NULL;
    UPDATE debt_items SET user_id = legacy_user_id WHERE user_id IS NULL;
    UPDATE receipts SET user_id = legacy_user_id WHERE user_id IS NULL;
    UPDATE settlements SET user_id = legacy_user_id WHERE user_id IS NULL;
  END IF;
END $$;

ALTER TABLE friends ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE debt_items ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE receipts ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE settlements ALTER COLUMN user_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_friends_user_id ON friends(user_id);
CREATE INDEX IF NOT EXISTS idx_debt_items_user_friend_status ON debt_items(user_id, friend_id, status);
CREATE INDEX IF NOT EXISTS idx_receipts_user_id ON receipts(user_id);
CREATE INDEX IF NOT EXISTS idx_settlements_user_id ON settlements(user_id);
