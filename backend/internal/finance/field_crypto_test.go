package finance

import (
	"context"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

func TestFinanceRepositoryFieldEncryptionAtRest(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "test_enc.db"))
	if err != nil {
		t.Fatalf("database.Open: %v", err)
	}
	defer db.Close()

	encKey := "0123456789abcdef0123456789abcdef"
	repo := NewFinanceRepositoryWithKey(db, encKey)
	ctx := context.Background()
	userID := "user-enc-test"

	now := time.Now().UTC()
	if _, err := db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES (?, 'Teste', 'enc@vito.test', 'x', ?, ?)`, userID, now, now); err != nil {
		t.Fatalf("insert user: %v", err)
	}

	conn := &domain.FinanceConnection{
		ID:              "conn-enc-1",
		UserID:          userID,
		PluggyItemID:    "item-enc-1",
		ConnectorID:     212,
		InstitutionName: "Banco Secreto S.A.",
		Status:          "UPDATED",
	}
	if err := repo.UpsertConnection(ctx, conn); err != nil {
		t.Fatalf("UpsertConnection: %v", err)
	}

	acc := domain.FinanceAccount{
		ID:              "acc-enc-1",
		UserID:          userID,
		ConnectionID:    conn.ID,
		PluggyAccountID: "pluggy-acc-enc-1",
		InstitutionName: "Banco Secreto S.A.",
		AccountType:     "BANK",
		Name:            "Conta Salário Privada",
		Balance:         4200.5,
		CurrencyCode:    "BRL",
	}
	if err := repo.UpsertAccountsBatch(ctx, userID, []domain.FinanceAccount{acc}); err != nil {
		t.Fatalf("UpsertAccountsBatch: %v", err)
	}

	tx := domain.FinanceTransaction{
		ID:                  "tx-enc-1",
		UserID:              userID,
		AccountID:           acc.ID,
		PluggyTransactionID: "pluggy-tx-enc-1",
		Description:         "Compra Farmácia Confidencial",
		CleanMerchantName:   "Farmácia Confidencial",
		Amount:              -120.75,
		TransactionType:     "DEBIT",
		Category:            "Saúde",
		OccurredAt:          time.Now().UTC(),
	}
	if err := repo.UpsertTransactionsBatch(ctx, userID, []domain.FinanceTransaction{tx}); err != nil {
		t.Fatalf("UpsertTransactionsBatch: %v", err)
	}

	// 1. Leitura direta no SQLite deve encontrar apenas texto cifrado (enc:v1:...)
	var rawConnInst, rawAccName, rawTxDesc, rawTxMerchant string
	if err := db.QueryRow(`SELECT institution_name FROM finance_connections WHERE id = ?`, conn.ID).Scan(&rawConnInst); err != nil {
		t.Fatalf("select raw conn: %v", err)
	}
	if err := db.QueryRow(`SELECT name FROM finance_accounts WHERE id = ?`, acc.ID).Scan(&rawAccName); err != nil {
		t.Fatalf("select raw acc: %v", err)
	}
	if err := db.QueryRow(`SELECT description, clean_merchant_name FROM finance_transactions WHERE id = ?`, tx.ID).Scan(&rawTxDesc, &rawTxMerchant); err != nil {
		t.Fatalf("select raw tx: %v", err)
	}

	for label, raw := range map[string]string{
		"conn.institution_name": rawConnInst,
		"acc.name":              rawAccName,
		"tx.description":        rawTxDesc,
		"tx.clean_merchant":     rawTxMerchant,
	} {
		if !strings.HasPrefix(raw, financeEncPrefix) {
			t.Errorf("%s deveria estar cifrado com %s, obteve: %q", label, financeEncPrefix, raw)
		}
		if strings.Contains(raw, "Secreto") || strings.Contains(raw, "Confidencial") || strings.Contains(raw, "Privada") {
			t.Errorf("%s vazou texto claro no SQLite: %q", label, raw)
		}
	}

	// 2. Leitura via repositório deve decifrar de forma transparente
	conns, err := repo.ListConnections(ctx, userID)
	if err != nil || len(conns) != 1 || conns[0].InstitutionName != "Banco Secreto S.A." {
		t.Fatalf("ListConnections decifrado inesperado: %+v, err=%v", conns, err)
	}
	accs, err := repo.ListAccounts(ctx, userID)
	if err != nil || len(accs) != 1 || accs[0].Name != "Conta Salário Privada" || accs[0].InstitutionName != "Banco Secreto S.A." {
		t.Fatalf("ListAccounts decifrado inesperado: %+v, err=%v", accs, err)
	}
	txs, err := repo.ListTransactions(ctx, userID, 10, 0)
	if err != nil || len(txs) != 1 || txs[0].Description != "Compra Farmácia Confidencial" || txs[0].CleanMerchantName != "Farmácia Confidencial" {
		t.Fatalf("ListTransactions decifrado inesperado: %+v, err=%v", txs, err)
	}
}
