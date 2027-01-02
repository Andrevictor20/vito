package finance

import (
	"context"
	"path/filepath"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/platform/crypto"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

func TestDecryptLegacyEncryptedFinanceRows(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "test_dec.db"))
	if err != nil {
		t.Fatalf("database.Open: %v", err)
	}
	defer db.Close()

	encKey := "0123456789abcdef0123456789abcdef"
	userID := "user-dec-test"
	now := time.Now().UTC()

	if _, err := db.Exec(`INSERT INTO users (id, name, email, password_hash, created_at, updated_at) VALUES (?, 'Teste', 'dec@vito.test', 'x', ?, ?)`, userID, now, now); err != nil {
		t.Fatalf("insert user: %v", err)
	}

	encInst, err := crypto.Encrypt("Nubank", encKey)
	if err != nil {
		t.Fatalf("encrypt: %v", err)
	}
	encDesc, err := crypto.Encrypt("Supermercado Central", encKey)
	if err != nil {
		t.Fatalf("encrypt: %v", err)
	}

	if _, err := db.Exec(`INSERT INTO finance_connections (id, user_id, pluggy_item_id, connector_id, institution_name, status, created_at, updated_at) VALUES ('c1', ?, 'i1', 212, ?, 'UPDATED', ?, ?)`, userID, financeEncPrefix+encInst, now, now); err != nil {
		t.Fatalf("insert conn: %v", err)
	}
	if _, err := db.Exec(`INSERT INTO finance_accounts (id, user_id, connection_id, pluggy_account_id, institution_name, account_type, name, balance, currency_code, updated_at) VALUES ('a1', ?, 'c1', 'pa1', ?, 'BANK', ?, 100, 'BRL', ?)`, userID, financeEncPrefix+encInst, financeEncPrefix+encInst, now); err != nil {
		t.Fatalf("insert acc: %v", err)
	}
	if _, err := db.Exec(`INSERT INTO finance_transactions (id, user_id, account_id, pluggy_transaction_id, description, clean_merchant_name, amount, transaction_type, category, occurred_at, created_at) VALUES ('t1', ?, 'a1', 'pt1', ?, ?, -50, 'DEBIT', 'Mercado', ?, ?)`, userID, financeEncPrefix+encDesc, financeEncPrefix+encDesc, now, now); err != nil {
		t.Fatalf("insert tx: %v", err)
	}

	DecryptLegacyEncryptedFinanceRows(db, encKey)

	repo := NewFinanceRepositoryWithKey(db, encKey)
	txs, err := repo.ListTransactions(context.Background(), userID, 10, 0)
	if err != nil || len(txs) != 1 || txs[0].Description != "Supermercado Central" {
		t.Fatalf("esperava descrição decifrada, obteve: %+v, err=%v", txs, err)
	}
	var rawDesc string
	if err := db.QueryRow(`SELECT description FROM finance_transactions WHERE id = 't1'`).Scan(&rawDesc); err != nil {
		t.Fatalf("select raw: %v", err)
	}
	if rawDesc != "Supermercado Central" {
		t.Fatalf("esperava texto normalizado no SQLite após migração, obteve: %q", rawDesc)
	}
}
