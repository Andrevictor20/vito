-- 007_finance_pro_features.sql
-- Onda 0 (Frescor Pluggy + Webhook) + Plano 07 (Vito Finance Pro: F1-F12)
-- 100% idempotente e retrocompatível com 001-006.

-- 1. Onda 0: Telemetria de frescor Pluggy e webhook em finance_connections
ALTER TABLE finance_connections ADD COLUMN pluggy_last_updated_at DATETIME;
ALTER TABLE finance_connections ADD COLUMN next_auto_sync_at DATETIME;
ALTER TABLE finance_connections ADD COLUMN last_webhook_at DATETIME;

-- 2. F3: Carteiras Off-Bank (Dinheiro, VR/VA) em finance_accounts
ALTER TABLE finance_accounts ADD COLUMN source TEXT NOT NULL DEFAULT 'OPEN_FINANCE';
ALTER TABLE finance_accounts ADD COLUMN brand_key TEXT DEFAULT '';
ALTER TABLE finance_accounts ADD COLUMN monthly_credit_amount REAL;
ALTER TABLE finance_accounts ADD COLUMN monthly_credit_day INTEGER;

-- 3. F1 / F8: Anti-dupla contagem e IRPF em finance_transactions
ALTER TABLE finance_transactions ADD COLUMN source TEXT NOT NULL DEFAULT 'OPEN_FINANCE';
ALTER TABLE finance_transactions ADD COLUMN is_internal_transfer INTEGER NOT NULL DEFAULT 0;
ALTER TABLE finance_transactions ADD COLUMN exclude_from_totals INTEGER NOT NULL DEFAULT 0;
ALTER TABLE finance_transactions ADD COLUMN linked_transaction_id TEXT;
ALTER TABLE finance_transactions ADD COLUMN tax_deductible_category TEXT;

CREATE INDEX IF NOT EXISTS idx_fin_tx_user_exclude_date
    ON finance_transactions(user_id, exclude_from_totals, occurred_at DESC);

-- 4. F5 / F7: Tags e Rollover em finance_budgets_and_goals
ALTER TABLE finance_budgets_and_goals ADD COLUMN tag_id TEXT;
ALTER TABLE finance_budgets_and_goals ADD COLUMN rollover_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE finance_budgets_and_goals ADD COLUMN rollover_mode TEXT NOT NULL DEFAULT 'POSITIVE_ONLY';
ALTER TABLE finance_budgets_and_goals ADD COLUMN rollover_cap REAL;
ALTER TABLE finance_budgets_and_goals ADD COLUMN rollover_carry_amount REAL NOT NULL DEFAULT 0.0;

-- 5. F2: Splits de transação
CREATE TABLE IF NOT EXISTS finance_transaction_splits (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    transaction_id TEXT NOT NULL,
    category TEXT NOT NULL,
    amount REAL NOT NULL,
    tag_id TEXT,
    note TEXT DEFAULT '',
    created_at DATETIME NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(transaction_id) REFERENCES finance_transactions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_fin_splits_tx
    ON finance_transaction_splits(user_id, transaction_id);

-- 6. F2: Vínculos de reembolso / rateio
CREATE TABLE IF NOT EXISTS finance_reimbursement_links (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expense_tx_id TEXT NOT NULL,
    credit_tx_id TEXT,
    reimbursed_amount REAL NOT NULL,
    note TEXT DEFAULT '',
    created_at DATETIME NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(expense_tx_id) REFERENCES finance_transactions(id) ON DELETE CASCADE,
    FOREIGN KEY(credit_tx_id) REFERENCES finance_transactions(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_fin_reimb_expense
    ON finance_reimbursement_links(user_id, expense_tx_id);

-- 7. F5: Tags, Projetos e Modo Viagem
CREATE TABLE IF NOT EXISTS finance_tags (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    color_token TEXT NOT NULL DEFAULT 'accent',
    icon_key TEXT DEFAULT '',
    auto_start_date TEXT,
    auto_end_date TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL,
    UNIQUE(user_id, name),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS finance_transaction_tags (
    transaction_id TEXT NOT NULL,
    tag_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    PRIMARY KEY(transaction_id, tag_id),
    FOREIGN KEY(transaction_id) REFERENCES finance_transactions(id) ON DELETE CASCADE,
    FOREIGN KEY(tag_id) REFERENCES finance_tags(id) ON DELETE CASCADE,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_fin_tx_tags_user_tag
    ON finance_transaction_tags(user_id, tag_id);

-- 8. F4: Investimentos, Empréstimos e Histórico de Patrimônio Líquido
CREATE TABLE IF NOT EXISTS finance_investments (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    connection_id TEXT,
    pluggy_investment_id TEXT NOT NULL UNIQUE,
    institution_name TEXT NOT NULL,
    name TEXT NOT NULL,
    asset_type TEXT NOT NULL,
    subtype TEXT DEFAULT '',
    balance REAL NOT NULL DEFAULT 0.0,
    amount_original REAL,
    annual_rate REAL,
    liquidity_type TEXT DEFAULT '',
    due_date TEXT,
    updated_at DATETIME NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(connection_id) REFERENCES finance_connections(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_fin_inv_user
    ON finance_investments(user_id);

CREATE TABLE IF NOT EXISTS finance_loans (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    connection_id TEXT,
    pluggy_loan_id TEXT NOT NULL UNIQUE,
    institution_name TEXT NOT NULL,
    product_name TEXT NOT NULL,
    outstanding_balance REAL NOT NULL DEFAULT 0.0,
    total_amount REAL,
    installment_amount REAL,
    interest_rate REAL,
    due_date TEXT,
    updated_at DATETIME NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(connection_id) REFERENCES finance_connections(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_fin_loans_user
    ON finance_loans(user_id);

CREATE TABLE IF NOT EXISTS finance_net_worth_snapshots (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    snapshot_month TEXT NOT NULL,
    bank_balance REAL NOT NULL DEFAULT 0.0,
    cash_balance REAL NOT NULL DEFAULT 0.0,
    investments_total REAL NOT NULL DEFAULT 0.0,
    liabilities_total REAL NOT NULL DEFAULT 0.0,
    net_worth REAL NOT NULL DEFAULT 0.0,
    emergency_months REAL NOT NULL DEFAULT 0.0,
    created_at DATETIME NOT NULL,
    UNIQUE(user_id, snapshot_month),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 9. F8: Comprovantes e Recibos IRPF
CREATE TABLE IF NOT EXISTS finance_receipts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    transaction_id TEXT NOT NULL,
    file_path TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    created_at DATETIME NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(transaction_id) REFERENCES finance_transactions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_fin_receipts_tx
    ON finance_receipts(user_id, transaction_id);

-- 10. F9: Radar de Boletos & Contas a Pagar
CREATE TABLE IF NOT EXISTS finance_payable_bills (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    issuer_name TEXT DEFAULT '',
    amount REAL NOT NULL,
    due_date TEXT NOT NULL,
    barcode_line TEXT DEFAULT '',
    pix_copy_paste TEXT DEFAULT '',
    category TEXT DEFAULT 'Contas',
    source TEXT NOT NULL DEFAULT 'MANUAL',
    source_ref_id TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'PENDING',
    matched_transaction_id TEXT,
    recurrence_hint TEXT DEFAULT '',
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(matched_transaction_id) REFERENCES finance_transactions(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_fin_payable_user_due
    ON finance_payable_bills(user_id, status, due_date ASC);

-- 11. F12: Integração Profunda Finanças <-> Agenda & Calendários
CREATE TABLE IF NOT EXISTS finance_calendar_sync_prefs (
    user_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 1,
    sync_card_due INTEGER NOT NULL DEFAULT 1,
    sync_card_closing INTEGER NOT NULL DEFAULT 1,
    sync_payable_bills INTEGER NOT NULL DEFAULT 1,
    sync_recurring INTEGER NOT NULL DEFAULT 1,
    sync_loans_investments INTEGER NOT NULL DEFAULT 1,
    sync_wallet_recharge INTEGER NOT NULL DEFAULT 0,
    push_to_external_calendar INTEGER NOT NULL DEFAULT 0,
    hide_amounts_in_calendar INTEGER NOT NULL DEFAULT 1,
    external_calendar_id TEXT DEFAULT '',
    reminder_days_before_json TEXT NOT NULL DEFAULT '[2,0]',
    updated_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS finance_calendar_links (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    finance_event_key TEXT NOT NULL,
    event_kind TEXT NOT NULL,
    source_entity_id TEXT DEFAULT '',
    calendar_event_id TEXT NOT NULL,
    occurrence_date TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    synced_to_external INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    UNIQUE(user_id, finance_event_key),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_fin_cal_links_user_date
    ON finance_calendar_links(user_id, occurrence_date);

-- BYOK Webhook config por usuário (zero .env global no Raspberry Pi)
CREATE TABLE IF NOT EXISTS finance_webhook_configs (
    user_id TEXT PRIMARY KEY,
    webhook_secret TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0,
    pluggy_webhook_id TEXT NOT NULL DEFAULT '',
    last_triggered_at TEXT,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_fin_wh_cfg_secret
    ON finance_webhook_configs(webhook_secret);
