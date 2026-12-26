-- 012_finance_recurring_bills.sql
CREATE TABLE IF NOT EXISTS finance_recurring_bills (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  merchant_key TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'subscription', -- 'subscription' | 'telecom' | 'utility' | 'card_bill' | 'manual'
  expected_amount_cents INTEGER NOT NULL DEFAULT 0,
  due_day INTEGER,                           -- 1..31
  account_id TEXT,
  is_variable INTEGER NOT NULL DEFAULT 0,    -- 1 para água/luz/telefonia variável
  source TEXT NOT NULL DEFAULT 'auto_detected', -- 'auto_detected' | 'user_confirmed' | 'manual' | 'ai_chat'
  status TEXT NOT NULL DEFAULT 'suggested',  -- 'active' | 'suggested' | 'paused' | 'dismissed'
  last_paid_at TEXT,
  confidence REAL NOT NULL DEFAULT 0.7,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, merchant_key)
);
CREATE INDEX IF NOT EXISTS idx_recurring_bills_user ON finance_recurring_bills(user_id, status);
