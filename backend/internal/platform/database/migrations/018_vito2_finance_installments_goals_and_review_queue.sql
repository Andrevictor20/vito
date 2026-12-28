-- 018_vito2_finance_installments_goals_and_review_queue.sql
-- Plano 07: Finanças Avançadas (Parcelas, Cartão de Terceiro, PF/PJ, Tax Deductible, Fila "Para Revisar", Alertas de Teto e Metas)

ALTER TABLE enriched_transactions ADD COLUMN installment_current INTEGER;
ALTER TABLE enriched_transactions ADD COLUMN installment_total INTEGER;
ALTER TABLE enriched_transactions ADD COLUMN installment_group_id TEXT;
ALTER TABLE enriched_transactions ADD COLUMN space_scope TEXT NOT NULL DEFAULT 'personal'; -- "personal" | "business"
ALTER TABLE enriched_transactions ADD COLUMN is_mine INTEGER NOT NULL DEFAULT 1;
ALTER TABLE enriched_transactions ADD COLUMN tax_deductible INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_enriched_tx_user_scope ON enriched_transactions(user_id, space_scope, date DESC);
CREATE INDEX IF NOT EXISTS idx_enriched_tx_installment_group ON enriched_transactions(user_id, installment_group_id);

CREATE TABLE IF NOT EXISTS finance_card_prefs (
  account_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  is_third_party_card INTEGER NOT NULL DEFAULT 0,
  closing_day INTEGER,
  due_day INTEGER,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_finance_card_prefs_user ON finance_card_prefs(user_id);

CREATE TABLE IF NOT EXISTS finance_pending_reviews (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  source TEXT NOT NULL,              -- "voice" | "chat" | "share_sheet" | "android_notif"
  raw_description TEXT NOT NULL,
  merchant_clean TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  category_pt TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  account_hint TEXT,
  space_scope TEXT NOT NULL DEFAULT 'personal',
  status TEXT NOT NULL DEFAULT 'pending', -- "pending" | "confirmed" | "merged" | "dismissed"
  matched_pluggy_tx_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pending_reviews_user ON finance_pending_reviews(user_id, status, occurred_at DESC);

CREATE TABLE IF NOT EXISTS finance_budget_alerts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  category_pt TEXT NOT NULL,
  monthly_limit_cents INTEGER NOT NULL,
  warn_at_pct INTEGER NOT NULL DEFAULT 80,
  enabled INTEGER NOT NULL DEFAULT 1,
  last_notified_month TEXT,
  last_notified_level INTEGER NOT NULL DEFAULT 0, -- 0 | 80 | 100
  created_at TEXT NOT NULL,
  UNIQUE(user_id, category_pt)
);
CREATE INDEX IF NOT EXISTS idx_budget_alerts_user ON finance_budget_alerts(user_id, enabled);

CREATE TABLE IF NOT EXISTS finance_goals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  target_cents INTEGER NOT NULL,
  current_cents INTEGER NOT NULL DEFAULT 0,
  target_date TEXT,
  color_token TEXT,
  status TEXT NOT NULL DEFAULT 'active', -- "active" | "completed" | "archived"
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_finance_goals_user ON finance_goals(user_id, status);
