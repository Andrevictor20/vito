package sandbox

import (
	"context"
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/spaces"
)

func TestCreateCollaborativeSpaceTool(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "sandbox_space.db"))
	if err != nil {
		t.Fatalf("database.Open: %v", err)
	}
	defer db.Close()

	spStore := spaces.NewStore(db, db, spaces.NewBroker())
	ts := NewSandboxToolset(Config{Enabled: true})
	ts.SetSpacesStore(spStore, "https://vito.rasppi.cloud")

	params, _ := json.Marshal(map[string]any{
		"kind":    "trip",
		"title":   "Roteiro Floripa 2027",
		"options": []string{"Praia Mole", "Jurerê", "Lagoa"},
	})
	res, err := ts.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "create_collaborative_space", params)
	if err != nil {
		t.Fatalf("Execute falhou: %v", err)
	}
	if res.Status != "COMPLETED" {
		t.Fatalf("status inesperado: %s", res.Status)
	}
	if !strings.Contains(res.SummaryForLLM, "https://vito.rasppi.cloud/s/") {
		t.Fatalf("link compartilhável ausente no resumo: %s", res.SummaryForLLM)
	}
	items, err := spStore.ListForUser(context.Background(), "u1")
	if err != nil || len(items) != 1 || items[0].Kind != spaces.KindTrip {
		t.Fatalf("space não persistido corretamente: %+v err=%v", items, err)
	}
}
