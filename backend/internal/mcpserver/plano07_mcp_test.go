package mcpserver

import (
	"context"
	"database/sql"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	_ "modernc.org/sqlite"
)

func TestMCP_Plano07FinanceTools_ListAndCall(t *testing.T) {
	srvCheck := NewServer(Config{})
	defs := srvCheck.listToolDefinitions()
	want := map[string]bool{
		"vito_finance_upcoming_months": false,
		"vito_finance_best_card_today": false,
		"vito_finance_goals":           false,
		"vito_finance_budget_alerts":   false,
		"vito_finance_retrospective":   false,
	}
	for _, d := range defs {
		if _, ok := want[d.Name]; ok {
			want[d.Name] = true
		}
	}
	for name, found := range want {
		if !found {
			t.Fatalf("tool MCP %s ausente em ListToolDefinitions()", name)
		}
	}

	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	migrationsDir := filepath.Join("..", "platform", "database", "migrations")
	for _, m := range []string{
		"001_initial_schema.sql",
		"011_vito2_finance_reconciler_and_plans_views.sql",
		"012_finance_recurring_bills.sql",
		"018_vito2_finance_installments_goals_and_review_queue.sql",
	} {
		raw, err := os.ReadFile(filepath.Join(migrationsDir, m))
		if err != nil {
			t.Fatalf("read %s: %v", m, err)
		}
		if _, err := db.Exec(string(raw)); err != nil {
			t.Fatalf("exec %s: %v", m, err)
		}
	}

	srv := NewServer(Config{ReadDB: db, WriteDB: db})
	tok := &AuthTokenInfo{UserID: "u1", Scopes: []string{"read"}}
	ctx := context.Background()

	// Verifica que escopo insuficiente é negado
	noScopeTok := &AuthTokenInfo{UserID: "u1", Scopes: []string{"chat"}}
	if _, isErr, handled := srv.callExtraTool(ctx, noScopeTok, "vito_finance_goals", json.RawMessage(`{}`)); !handled || !isErr {
		t.Fatalf("esperava negação por escopo insuficiente em vito_finance_goals")
	}

	// Verifica chamadas de leitura
	for _, tc := range []struct {
		name string
		args string
	}{
		{"vito_finance_upcoming_months", `{"months":3,"scope":"personal"}`},
		{"vito_finance_goals", `{}`},
		{"vito_finance_budget_alerts", `{}`},
		{"vito_finance_retrospective", `{"period":"2026-12","scope":"personal"}`},
	} {
		res, isErr, handled := srv.callExtraTool(ctx, tok, tc.name, json.RawMessage(tc.args))
		if !handled || isErr || res == nil {
			t.Fatalf("tool MCP %s falhou: handled=%v isErr=%v res=%+v", tc.name, handled, isErr, res)
		}
	}
}
