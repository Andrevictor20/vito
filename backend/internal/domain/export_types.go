package domain

import "time"

// ExportPeriod define os recortes temporais aceitos na exportação LGPD.
type ExportPeriod string

const (
	ExportPeriod30d    ExportPeriod = "30d"
	ExportPeriod90d    ExportPeriod = "90d"
	ExportPeriod1y     ExportPeriod = "1y"
	ExportPeriodCustom ExportPeriod = "custom"
	ExportPeriodAll    ExportPeriod = "all"
)

// ExportFilter descreve o intervalo temporal aplicado aos dados históricos exportados.
type ExportFilter struct {
	Period ExportPeriod `json:"period"`
	From   *time.Time   `json:"from,omitempty"`
	To     *time.Time   `json:"to,omitempty"`
	Label  string       `json:"label"`
}

// ExportedSubtask representa uma subtarefa de um Todo no pacote LGPD.
type ExportedSubtask struct {
	ID        string    `json:"id"`
	TodoID    string    `json:"todo_id"`
	Title     string    `json:"title"`
	Completed bool      `json:"completed"`
	CreatedAt time.Time `json:"created_at"`
}

// ExportedMeeting representa uma reunião/enquete de horários no pacote LGPD.
type ExportedMeeting struct {
	ID                 string     `json:"id"`
	Title              string     `json:"title"`
	Description        string     `json:"description,omitempty"`
	DurationMinutes    int        `json:"duration_minutes"`
	Mode               string     `json:"mode"`
	Status             string     `json:"status"`
	ConfirmedSlotStart *time.Time `json:"confirmed_slot_start,omitempty"`
	ConfirmedSlotEnd   *time.Time `json:"confirmed_slot_end,omitempty"`
	CreatedAt          time.Time  `json:"created_at"`
}

// ExportedBookingAppointment representa um agendamento recebido no pacote LGPD.
type ExportedBookingAppointment struct {
	ID         string    `json:"id"`
	GuestName  string    `json:"guest_name"`
	GuestEmail string    `json:"guest_email"`
	GuestNotes string    `json:"guest_notes,omitempty"`
	StartAt    time.Time `json:"start_at"`
	EndAt      time.Time `json:"end_at"`
	Status     string    `json:"status"`
	CreatedAt  time.Time `json:"created_at"`
}

// ExportedBotAction representa uma ação/política configurada em um bot.
type ExportedBotAction struct {
	ID        string    `json:"id"`
	BotID     string    `json:"bot_id"`
	ActionKey string    `json:"action_key"`
	Policy    string    `json:"policy"`
	CreatedAt time.Time `json:"created_at"`
}

// ExportedBriefingSettings representa preferências do briefing matinal.
type ExportedBriefingSettings struct {
	Enabled          bool   `json:"enabled"`
	ScheduledTime    string `json:"scheduled_time"`
	WakeupAlarmEarly bool   `json:"wakeup_alarm_early"`
	LastSentDate     string `json:"last_sent_date,omitempty"`
}

// ExportedCoreProfileItem representa um atributo de perfil executivo aprendido pelo Vito.
type ExportedCoreProfileItem struct {
	Key       string    `json:"key"`
	Value     string    `json:"value"`
	UpdatedAt time.Time `json:"updated_at"`
}

// ExportedUserEntity representa uma entidade (pessoa/organização/local) conhecida pelo Vito.
type ExportedUserEntity struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Relation  string    `json:"relation,omitempty"`
	UpdatedAt time.Time `json:"updated_at"`
}

// ExportedChatSession representa uma sessão de conversa no app/web.
type ExportedChatSession struct {
	ID        string    `json:"id"`
	Title     string    `json:"title"`
	Preview   string    `json:"preview,omitempty"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

// ExportedChatMessage representa uma mensagem de chat no app/web (sem anexos binários).
type ExportedChatMessage struct {
	ID              string    `json:"id"`
	SessionID       string    `json:"session_id"`
	Sender          string    `json:"sender"`
	Text            string    `json:"text"`
	ActionPerformed string    `json:"action_performed,omitempty"`
	CreatedAt       time.Time `json:"created_at"`
}

// ExportedConversationThread representa uma thread unificada de conversa do assistente.
type ExportedConversationThread struct {
	ID             string    `json:"id"`
	Channel        string    `json:"channel"`
	Title          string    `json:"title"`
	RollingSummary string    `json:"rolling_summary,omitempty"`
	LastActivityAt time.Time `json:"last_activity_at"`
	CreatedAt      time.Time `json:"created_at"`
}

// ExportedConversationTurn representa um turno de conversa do assistente (sem raciocínio interno).
type ExportedConversationTurn struct {
	ID        string    `json:"id"`
	ThreadID  string    `json:"thread_id"`
	Channel   string    `json:"channel"`
	Role      string    `json:"role"`
	Content   string    `json:"content"`
	CreatedAt time.Time `json:"created_at"`
}

// ExportedWhatsAppMessage representa uma mensagem sincronizada do WhatsApp (sem payload de mídia).
type ExportedWhatsAppMessage struct {
	ID        string    `json:"id"`
	ChatLabel string    `json:"chat_label,omitempty"`
	ChatKind  string    `json:"chat_kind,omitempty"`
	Sender    string    `json:"sender_name,omitempty"`
	FromMe    bool      `json:"from_me"`
	Kind      string    `json:"kind"`
	Text      string    `json:"text,omitempty"`
	MediaKind string    `json:"media_kind,omitempty"`
	MediaText string    `json:"media_text,omitempty"`
	CreatedAt time.Time `json:"created_at"`
}

// ExportedSyncedContact representa um contato sincronizado do usuário.
type ExportedSyncedContact struct {
	ID          string `json:"id"`
	SavedName   string `json:"saved_name,omitempty"`
	ProfileName string `json:"profile_name,omitempty"`
	Phone       string `json:"phone,omitempty"`
	Source      string `json:"source,omitempty"`
}

// ExportedArtifact representa um artefato criado pelo usuário/assistente.
type ExportedArtifact struct {
	ID          string    `json:"id"`
	Title       string    `json:"title"`
	Kind        string    `json:"kind"`
	Description string    `json:"description,omitempty"`
	Version     int       `json:"version"`
	CreatedAt   time.Time `json:"created_at"`
}

// ExportedFinanceAccount representa uma conta bancária/cartão (sem tokens de conexão).
type ExportedFinanceAccount struct {
	ID                   string  `json:"id"`
	InstitutionName      string  `json:"institution_name"`
	AccountType          string  `json:"account_type"`
	AccountSubtype       string  `json:"account_subtype,omitempty"`
	Name                 string  `json:"name"`
	Balance              float64 `json:"balance"`
	CreditLimit          float64 `json:"credit_limit,omitempty"`
	AvailableCreditLimit float64 `json:"available_credit_limit,omitempty"`
	CurrencyCode         string  `json:"currency_code"`
}

// ExportedFinanceTransaction representa uma transação financeira.
type ExportedFinanceTransaction struct {
	ID                string    `json:"id"`
	Description       string    `json:"description"`
	CleanMerchantName string    `json:"clean_merchant_name,omitempty"`
	Amount            float64   `json:"amount"`
	TransactionType   string    `json:"transaction_type"`
	PaymentMethod     string    `json:"payment_method,omitempty"`
	Category          string    `json:"category,omitempty"`
	IsRecurring       bool      `json:"is_recurring"`
	Status            string    `json:"status,omitempty"`
	OccurredAt        time.Time `json:"occurred_at"`
}

// ExportedFinanceGoal representa uma meta ou orçamento financeiro.
type ExportedFinanceGoal struct {
	ID             string  `json:"id"`
	Kind           string  `json:"kind"`
	Title          string  `json:"title"`
	CategoryFilter string  `json:"category_filter,omitempty"`
	TargetAmount   float64 `json:"target_amount"`
	CurrentAmount  float64 `json:"current_amount"`
	DeadlineDate   string  `json:"deadline_date,omitempty"`
}

// ExportedFinanceCreditBill representa uma fatura de cartão de crédito.
type ExportedFinanceCreditBill struct {
	ID             string  `json:"id"`
	ClosingDate    string  `json:"closing_date,omitempty"`
	DueDate        string  `json:"due_date,omitempty"`
	TotalAmount    float64 `json:"total_amount"`
	MinimumPayment float64 `json:"minimum_payment"`
	Status         string  `json:"status"`
}

// ExportedFinancePayableBill representa uma conta a pagar (sem linha digitável/PIX copia e cola).
type ExportedFinancePayableBill struct {
	ID         string  `json:"id"`
	Title      string  `json:"title"`
	IssuerName string  `json:"issuer_name,omitempty"`
	Amount     float64 `json:"amount"`
	DueDate    string  `json:"due_date,omitempty"`
	Category   string  `json:"category,omitempty"`
	Status     string  `json:"status"`
}

// ExportedFinanceInvestment representa um investimento do usuário.
type ExportedFinanceInvestment struct {
	ID              string  `json:"id"`
	InstitutionName string  `json:"institution_name"`
	Name            string  `json:"name"`
	AssetType       string  `json:"asset_type"`
	Balance         float64 `json:"balance"`
	AmountOriginal  float64 `json:"amount_original,omitempty"`
	AnnualRate      float64 `json:"annual_rate,omitempty"`
	DueDate         string  `json:"due_date,omitempty"`
}

// ExportedFinanceLoan representa um empréstimo/financiamento do usuário.
type ExportedFinanceLoan struct {
	ID                 string  `json:"id"`
	InstitutionName    string  `json:"institution_name"`
	ProductName        string  `json:"product_name"`
	OutstandingBalance float64 `json:"outstanding_balance"`
	TotalAmount        float64 `json:"total_amount,omitempty"`
	InstallmentAmount  float64 `json:"installment_amount,omitempty"`
	DueDate            string  `json:"due_date,omitempty"`
}

// ExportedFinanceNetWorthSnapshot representa um snapshot mensal de patrimônio.
type ExportedFinanceNetWorthSnapshot struct {
	SnapshotMonth    string  `json:"snapshot_month"`
	BankBalance      float64 `json:"bank_balance"`
	CashBalance      float64 `json:"cash_balance"`
	InvestmentsTotal float64 `json:"investments_total"`
	LiabilitiesTotal float64 `json:"liabilities_total"`
	NetWorth         float64 `json:"net_worth"`
}
