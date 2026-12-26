-- 011_vito2_finance_reconciler_and_plans_views.sql
CREATE TABLE IF NOT EXISTS finance_rules (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  match_type TEXT NOT NULL,          -- "merchant" | "description_regex" | "person_id"
  match_value TEXT NOT NULL,
  set_flow_type TEXT,
  set_category_pt TEXT,
  set_is_recurring INTEGER,
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_finance_rules_user ON finance_rules(user_id);

CREATE TABLE IF NOT EXISTS enriched_transactions (
  pluggy_tx_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  account_type TEXT NOT NULL,        -- "BANK" | "CREDIT"
  date TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  flow_type TEXT NOT NULL,           -- "expense" | "income" | "internal_transfer" | "bill_payment" | "reimbursement"
  net_amount_cents INTEGER NOT NULL,
  merchant_clean TEXT NOT NULL,
  category_pt TEXT NOT NULL,
  person_id TEXT,
  matter_id TEXT,
  receipt_summary TEXT,
  is_recurring INTEGER NOT NULL DEFAULT 0,
  linked_tx_id TEXT,
  rule_id TEXT REFERENCES finance_rules(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_enriched_tx_user_date ON enriched_transactions(user_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_enriched_tx_user_flow ON enriched_transactions(user_id, flow_type, date DESC);
