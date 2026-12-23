-- Slipt initial schema (strict integer-cent accounting)
CREATE TABLE IF NOT EXISTS friends (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  phone TEXT,
  email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS debt_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  friend_id UUID NOT NULL REFERENCES friends(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
  note TEXT,
  currency CHAR(3) NOT NULL DEFAULT 'MYR',
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'partial', 'settled')),
  borrowed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  settled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  friend_id UUID REFERENCES friends(id) ON DELETE SET NULL,
  bucket TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  original_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER CHECK (size_bytes IS NULL OR size_bytes >= 0),
  sha256 TEXT,
  uploaded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  friend_id UUID REFERENCES friends(id) ON DELETE SET NULL,
  receipt_id UUID REFERENCES receipts(id) ON DELETE SET NULL,
  currency CHAR(3) NOT NULL DEFAULT 'MYR',
  paid_amount_cents INTEGER NOT NULL CHECK (paid_amount_cents > 0),
  note TEXT,
  settled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS settlement_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  settlement_id UUID NOT NULL REFERENCES settlements(id) ON DELETE CASCADE,
  debt_item_id UUID NOT NULL REFERENCES debt_items(id) ON DELETE RESTRICT,
  allocated_cents INTEGER NOT NULL CHECK (allocated_cents > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (settlement_id, debt_item_id)
);

CREATE INDEX IF NOT EXISTS idx_debt_items_friend_status ON debt_items(friend_id, status);
CREATE INDEX IF NOT EXISTS idx_debt_items_status ON debt_items(status);
CREATE INDEX IF NOT EXISTS idx_settlement_allocations_debt_item ON settlement_allocations(debt_item_id);
CREATE INDEX IF NOT EXISTS idx_settlement_allocations_settlement ON settlement_allocations(settlement_id);
CREATE INDEX IF NOT EXISTS idx_settlements_receipt ON settlements(receipt_id);
CREATE INDEX IF NOT EXISTS idx_settlements_friend ON settlements(friend_id);
