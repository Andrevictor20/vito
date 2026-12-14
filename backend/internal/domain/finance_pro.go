package domain

import "time"

// FinanceTransactionSplit representa uma divisão de categoria/tag de uma transação pai (F2).
type FinanceTransactionSplit struct {
	ID            string    `json:"id"`
	UserID        string    `json:"user_id"`
	TransactionID string    `json:"transaction_id"`
	Category      string    `json:"category"`
	Amount        float64   `json:"amount"`
	TagID         string    `json:"tag_id,omitempty"`
	Note          string    `json:"note,omitempty"`
	CreatedAt     time.Time `json:"created_at"`
}

// FinanceTransactionSplitItem define o payload de criação de um item de split.
type FinanceTransactionSplitItem struct {
	Category string  `json:"category"`
	Amount   float64 `json:"amount"`
	TagID    string  `json:"tag_id,omitempty"`
	Note     string  `json:"note,omitempty"`
}

// FinanceReimbursementLink vincula um crédito/Pix ou valor manual como reembolso de uma despesa (F2).
type FinanceReimbursementLink struct {
	ID               string    `json:"id"`
	UserID           string    `json:"user_id"`
	ExpenseTxID      string    `json:"expense_tx_id"`
	CreditTxID       string    `json:"credit_tx_id,omitempty"`
	ReimbursedAmount float64   `json:"reimbursed_amount"`
	Note             string    `json:"note,omitempty"`
	CreatedAt        time.Time `json:"created_at"`
}

// FinanceReimbursementInput define o payload de vínculo de reembolso.
type FinanceReimbursementInput struct {
	CreditTxID       string  `json:"credit_tx_id,omitempty"`
	ReimbursedAmount float64 `json:"reimbursed_amount"`
	Note             string  `json:"note,omitempty"`
}

// FinanceTransactionPatchInput permite ajuste manual de visibilidade contábil e categoria (F1/F8).
type FinanceTransactionPatchInput struct {
	Category              *string `json:"category,omitempty"`
	ApplyToMerchant       bool    `json:"apply_to_merchant,omitempty"`
	ExcludeFromTotals     *bool   `json:"exclude_from_totals,omitempty"`
	IsInternalTransfer    *bool   `json:"is_internal_transfer,omitempty"`
	TaxDeductibleCategory *string `json:"tax_deductible_category,omitempty"`
}

// ManualAccountInput define criação/edição de carteiras off-bank (Dinheiro, VR/VA - F3).
type ManualAccountInput struct {
	ID                  string   `json:"id,omitempty"`
	Name                string   `json:"name"`
	AccountSubtype      string   `json:"account_subtype"` // CASH | MEAL_VOUCHER | FOOD_VOUCHER
	BrandKey            string   `json:"brand_key,omitempty"`
	Balance             float64  `json:"balance"`
	MonthlyCreditAmount *float64 `json:"monthly_credit_amount,omitempty"`
	MonthlyCreditDay    *int     `json:"monthly_credit_day,omitempty"`
}

// ManualTransactionInput define criação de lançamento em carteira manual (F3).
type ManualTransactionInput struct {
	AccountID       string     `json:"account_id"`
	Description     string     `json:"description"`
	Amount          float64    `json:"amount"` // Valor absoluto positivo; TransactionType define débito/crédito
	TransactionType string     `json:"transaction_type"` // DEBIT | CREDIT
	Category        string     `json:"category,omitempty"`
	OccurredAt      *time.Time `json:"occurred_at,omitempty"`
}

// PluggyWebhookEvent representa o payload de webhook enviado pela Pluggy.
type PluggyWebhookEvent struct {
	Event              string   `json:"event"`
	EventID            string   `json:"eventId,omitempty"`
	ItemID             string   `json:"itemId"`
	AccountID          string   `json:"accountId,omitempty"`
	ClientUserID       string   `json:"clientUserId,omitempty"`
	TriggeredBy        string   `json:"triggeredBy,omitempty"`
	NewTransactions    int      `json:"newTransactions,omitempty"`
	TransactionIDs     []string `json:"transactionIds,omitempty"`
	ErrorCode          string   `json:"errorCode,omitempty"`
	ErrorMessage       string   `json:"errorMessage,omitempty"`
	WebhookID          string   `json:"webhookId,omitempty"`
}

// FinanceWebhookConfig guarda o segredo e estado do webhook Pluggy BYOK por usuário.
type FinanceWebhookConfig struct {
	UserID          string     `json:"user_id"`
	WebhookSecret   string     `json:"webhook_secret"`
	Enabled         bool       `json:"enabled"`
	PluggyWebhookID string     `json:"pluggy_webhook_id"`
	LastTriggeredAt *time.Time `json:"last_triggered_at,omitempty"`
	UpdatedAt       time.Time  `json:"updated_at"`
}
