package finance_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func TestSyncAlignment_IssuerNormalization_BestCard_And_RecurringMilestone(t *testing.T) {
	router, userID, finRepo, _ := setupP1TestEnv(t)
	ctx := t.Context()
	now := time.Now().UTC()
	closingDay := now.AddDate(0, 0, -1).Day()
	dueDay := 15
	avail := 2500.0

	// 1. IngestSyncPayload deve normalizar institution_name="GOLD" -> "Nubank"
	payload := domain.FinanceSyncPayload{
		PluggyItemID:    "item-nubank-align",
		ConnectorID:     200,
		InstitutionName: "Nubank",
		Status:          domain.ConnectionStatusUpdated,
		Accounts: []domain.FinanceAccount{
			{
				ID:                   "acc-nu-gold",
				PluggyAccountID:      "pluggy-nu-gold",
				InstitutionName:      "GOLD",
				AccountType:          domain.AccountTypeCredit,
				Name:                 "gold",
				Balance:              -416.0,
				AvailableCreditLimit: &avail,
				ClosingDay:           &closingDay,
				DueDay:               &dueDay,
			},
		},
		Transactions: []domain.FinanceTransaction{
			{
				ID:                  "tx-rec-spotify",
				AccountID:           "acc-nu-gold",
				PluggyAccountID:     "pluggy-nu-gold",
				PluggyTransactionID: "pluggy-tx-spotify",
				Description:         "Spotify Premium",
				Amount:              -21.90,
				TransactionType:     domain.TxDebit,
				Category:            "Assinaturas",
				IsRecurring:         true,
				OccurredAt:          now.AddDate(0, 0, -2),
			},
		},
	}

	body, _ := json.Marshal(payload)
	syncRec := httptest.NewRecorder()
	router.ServeHTTP(syncRec, withAuth(httptest.NewRequest(http.MethodPost, "/finance/sync", strings.NewReader(string(body))), userID))
	if syncRec.Code != http.StatusOK {
		t.Fatalf("POST /finance/sync falhou: %d %s", syncRec.Code, syncRec.Body.String())
	}

	accounts, err := finRepo.ListAccounts(ctx, userID)
	if err != nil {
		t.Fatalf("ListAccounts falhou: %v", err)
	}
	if len(accounts) != 1 || accounts[0].InstitutionName != "Nubank" {
		t.Fatalf("esperava institution_name='Nubank', obteve: %+v", accounts)
	}

	// 2. GetBestCardToday deve exibir "Nubank gold" (com emissor)
	bestRec := httptest.NewRecorder()
	router.ServeHTTP(bestRec, withAuth(httptest.NewRequest(http.MethodGet, "/finance/cards/best-today", nil), userID))
	if bestRec.Code != http.StatusOK {
		t.Fatalf("GET /finance/cards/best-today falhou: %d %s", bestRec.Code, bestRec.Body.String())
	}
	var best domain.BestCardTodayResponse
	_ = json.Unmarshal(bestRec.Body.Bytes(), &best)
	if !strings.Contains(strings.ToLower(best.CardName), "nubank") {
		t.Fatalf("esperava CardName com emissor 'Nubank', obteve: %+v", best)
	}
	if !strings.Contains(strings.ToLower(best.Reason), "nubank") {
		t.Fatalf("esperava Reason com emissor 'Nubank', obteve: %+v", best)
	}

	// 3. Milestones devem incluir assinatura recorrente mesmo com MAX(occurred_at) em string no SQLite
	msRec := httptest.NewRecorder()
	router.ServeHTTP(msRec, withAuth(httptest.NewRequest(http.MethodGet, "/finance/calendar/milestones", nil), userID))
	if msRec.Code != http.StatusOK {
		t.Fatalf("GET /finance/calendar/milestones falhou: %d %s", msRec.Code, msRec.Body.String())
	}
	var milestones []domain.FinanceCalendarMilestone
	if err := json.Unmarshal(msRec.Body.Bytes(), &milestones); err != nil {
		t.Fatalf("falha ao decodificar milestones: %v (%s)", err, msRec.Body.String())
	}
	foundSub := false
	for _, m := range milestones {
		if m.Kind == "RECURRING_SUBSCRIPTION" && strings.Contains(m.Title, "Spotify") {
			foundSub = true
			break
		}
	}
	if !foundSub {
		t.Fatalf("esperava milestone RECURRING_SUBSCRIPTION para Spotify, obteve: %+v", milestones)
	}
}

func TestSyncAlignment_GenericMeuPluggyResolvesToInter(t *testing.T) {
	router, userID, finRepo, _ := setupP1TestEnv(t)
	ctx := t.Context()

	payload := domain.FinanceSyncPayload{
		PluggyItemID:    "item-inter-via-meupluggy",
		ConnectorID:     200,
		InstitutionName: "MeuPluggy",
		Status:          domain.ConnectionStatusUpdated,
		Accounts: []domain.FinanceAccount{
			{
				ID:              "acc-inter-checking",
				PluggyAccountID: "pluggy-inter-chk",
				InstitutionName: "MeuPluggy",
				AccountType:     domain.AccountTypeBank,
				Name:            "Conta Corrente",
				Balance:         1200,
			},
			{
				ID:              "acc-inter-gold",
				PluggyAccountID: "pluggy-inter-card",
				InstitutionName: "Inter",
				AccountType:     domain.AccountTypeCredit,
				Name:            "Inter GOLD",
				Balance:         -1112,
			},
		},
	}

	body, _ := json.Marshal(payload)
	syncRec := httptest.NewRecorder()
	router.ServeHTTP(syncRec, withAuth(httptest.NewRequest(http.MethodPost, "/finance/sync", strings.NewReader(string(body))), userID))
	if syncRec.Code != http.StatusOK {
		t.Fatalf("POST /finance/sync falhou: %d %s", syncRec.Code, syncRec.Body.String())
	}

	conn, err := finRepo.GetConnectionByPluggyItemID(ctx, userID, "item-inter-via-meupluggy")
	if err != nil || conn == nil {
		t.Fatalf("GetConnectionByPluggyItemID falhou: %v", err)
	}
	if conn.InstitutionName != "Inter" {
		t.Fatalf("esperava connection InstitutionName='Inter', obteve: %q", conn.InstitutionName)
	}
}
