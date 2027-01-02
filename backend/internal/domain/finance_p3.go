package domain

import "time"

const MaxFinanceReceiptBytes = 5 * 1024 * 1024

// FinanceReceipt representa um comprovante (foto ou PDF) anexado para IRPF (F8).
type FinanceReceipt struct {
	ID            string    `json:"id"`
	UserID        string    `json:"user_id"`
	TransactionID string    `json:"transaction_id"`
	FilePath      string    `json:"-"`
	MimeType      string    `json:"mime_type"`
	SizeBytes     int64     `json:"size_bytes"`
	SHA256        string    `json:"sha256"`
	CreatedAt     time.Time `json:"created_at"`
}

// FinanceTaxCategoryTotal agrega dedutíveis por categoria do IRPF (F8).
type FinanceTaxCategoryTotal struct {
	Category            string  `json:"category"`
	Total               float64 `json:"total"`
	Count               int     `json:"count"`
	MissingReceiptCount int     `json:"missing_receipt_count"`
}

// FinanceTaxDeductibleItem representa uma transação elegível para IRPF e seu status de recibo.
type FinanceTaxDeductibleItem struct {
	TransactionID string  `json:"transaction_id"`
	Description   string  `json:"description"`
	OccurredAt    string  `json:"occurred_at"`
	Amount        float64 `json:"amount"`
	TaxCategory   string  `json:"tax_category"`
	HasReceipt    bool    `json:"has_receipt"`
	ReceiptCount  int     `json:"receipt_count"`
}

// FinanceTaxSummary consolida a pasta IRPF de um ano-calendário (F8).
type FinanceTaxSummary struct {
	Year            int                        `json:"year"`
	TotalDeductible float64                    `json:"total_deductible"`
	MissingReceipts int                        `json:"missing_receipts"`
	Categories      []FinanceTaxCategoryTotal  `json:"categories"`
	Items           []FinanceTaxDeductibleItem `json:"items"`
}

// FinancePayableBill representa um boleto ou conta a pagar capturado via Gmail, WhatsApp ou manual (F9).
type FinancePayableBill struct {
	ID                   string    `json:"id"`
	UserID               string    `json:"user_id"`
	Title                string    `json:"title"`
	IssuerName           string    `json:"issuer_name,omitempty"`
	Amount               float64   `json:"amount"`
	DueDate              string    `json:"due_date"` // YYYY-MM-DD
	BarcodeLine          string    `json:"barcode_line,omitempty"`
	PixCopyPaste         string    `json:"pix_copy_paste,omitempty"`
	Category             string    `json:"category,omitempty"`
	Source               string    `json:"source"` // GMAIL | WHATSAPP | MANUAL
	SourceRefID          string    `json:"source_ref_id,omitempty"`
	Status               string    `json:"status"` // PENDING | PAID | OVERDUE | DISMISSED
	MatchedTransactionID string    `json:"matched_transaction_id,omitempty"`
	RecurrenceHint       string    `json:"recurrence_hint,omitempty"`
	CreatedAt            time.Time `json:"created_at"`
	UpdatedAt            time.Time `json:"updated_at"`
}

// FinanceCalendarSyncPrefs configura a projeção Finanças <-> Agenda e Google Calendar/CalDAV (F12).
type FinanceCalendarSyncPrefs struct {
	UserID                 string `json:"user_id"`
	Enabled                bool   `json:"enabled"`
	SyncCardDue            bool   `json:"sync_card_due"`
	SyncCardClosing        bool   `json:"sync_card_closing"`
	SyncPayableBills       bool   `json:"sync_payable_bills"`
	SyncRecurring          bool   `json:"sync_recurring"`
	SyncLoansInvestments   bool   `json:"sync_loans_investments"`
	SyncWalletRecharge     bool   `json:"sync_wallet_recharge"`
	PushToExternalCalendar bool   `json:"push_to_external_calendar"`
	HideAmountsInCalendar  bool   `json:"hide_amounts_in_calendar"`
	ExternalCalendarID     string `json:"external_calendar_id,omitempty"`
	ReminderDaysBefore     []int  `json:"reminder_days_before"`
	UpdatedAt              string `json:"updated_at"`
}

// FinanceCalendarMilestone representa um marco financeiro unificado na Agenda (F12).
type FinanceCalendarMilestone struct {
	Key             string  `json:"key"`
	Kind            string  `json:"kind"` // CARD_BILL_DUE | CARD_CYCLE_CLOSING | CARD_BEST_BUY_DAY | PAYABLE_BILL_DUE | RECURRING_BILL | RECURRING_SUBSCRIPTION | LOAN_DUE | INVESTMENT_MATURITY | WALLET_RECHARGE
	Title           string  `json:"title"`
	Description     string  `json:"description,omitempty"`
	Date            string  `json:"date"` // YYYY-MM-DD
	Amount          float64 `json:"amount"`
	Status          string  `json:"status,omitempty"`
	AccountName     string  `json:"account_name,omitempty"`
	SourceEntityID  string  `json:"source_entity_id,omitempty"`
	CalendarEventID string  `json:"calendar_event_id,omitempty"`
}
