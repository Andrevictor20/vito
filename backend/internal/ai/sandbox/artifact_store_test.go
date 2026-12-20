package sandbox

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

func TestArtifactStoreAndHandler_CrossDevice(t *testing.T) {
	db, err := database.Open(filepath.Join(t.TempDir(), "artifacts.db"))
	if err != nil {
		t.Fatalf("erro ao abrir db: %v", err)
	}
	defer db.Close()

	store := NewArtifactStore(db, "http://localhost:8180")
	ctx := context.Background()

	// 1. Save novo artefato
	saved, err := store.SaveArtifact(ctx, "user-1", "thread-1", ArtifactInput{
		ArtifactID:  "flores-da-ilha",
		Title:       "Flores da Ilha",
		Kind:        "html",
		Code:        "<!DOCTYPE html><html><head><title>Flores</title></head><body><h1>Oi</h1></body></html>",
		Description: "Landing page",
	})
	if err != nil {
		t.Fatalf("SaveArtifact falhou: %v", err)
	}
	if saved.ShareToken == "" || !strings.HasPrefix(saved.PublicURL, "http://localhost:8180/artifacts/") || saved.Version != 1 {
		t.Fatalf("artefato salvo inesperado: %#v", saved)
	}

	// 2. Update preserva share_token e incrementa versão
	updated, err := store.SaveArtifact(ctx, "user-1", "thread-1", ArtifactInput{
		ArtifactID: "flores-da-ilha",
		Title:      "Flores da Ilha v2",
		Kind:       "html",
		Code:       "<!DOCTYPE html><html><head><title>Flores v2</title></head><body><h1>Atualizado</h1></body></html>",
	})
	if err != nil {
		t.Fatalf("update SaveArtifact falhou: %v", err)
	}
	if updated.ShareToken != saved.ShareToken || updated.Version != 2 {
		t.Fatalf("esperava mesmo share_token e version=2, veio %#v", updated)
	}

	// 3. ListByUser e isolamento por usuário
	list1, err := store.ListByUser(ctx, "user-1", 10)
	if err != nil || len(list1) != 1 || list1[0].ID != "flores-da-ilha" {
		t.Fatalf("ListByUser user-1 inesperado: %#v err=%v", list1, err)
	}
	list2, err := store.ListByUser(ctx, "user-2", 10)
	if err != nil || len(list2) != 0 {
		t.Fatalf("user-2 não deveria ver artefato de user-1: %#v", list2)
	}

	// 4. Handler público GET /artifacts/{token} e protegido GET /api/v1/artifacts
	h := NewArtifactHandler(store)
	r := chi.NewRouter()
	h.RegisterPublicRoutes(r)
	r.Route("/api/v1", func(api chi.Router) {
		h.RegisterProtectedRoutes(api)
	})

	pubRec := httptest.NewRecorder()
	r.ServeHTTP(pubRec, httptest.NewRequest(http.MethodGet, "/artifacts/"+saved.ShareToken, nil))
	if pubRec.Code != http.StatusOK || !strings.Contains(pubRec.Body.String(), "Atualizado") {
		t.Fatalf("GET /artifacts/{token} falhou: status=%d body=%s", pubRec.Code, pubRec.Body.String())
	}
	if ct := pubRec.Header().Get("Content-Type"); !strings.Contains(ct, "text/html") {
		t.Fatalf("Content-Type inesperado: %q", ct)
	}

	authReq := httptest.NewRequest(http.MethodGet, "/api/v1/artifacts", nil)
	authReq = authReq.WithContext(context.WithValue(authReq.Context(), middleware.UserIDKey, "user-1"))
	listRec := httptest.NewRecorder()
	r.ServeHTTP(listRec, authReq)
	if listRec.Code != http.StatusOK {
		t.Fatalf("GET /api/v1/artifacts falhou: %d", listRec.Code)
	}
	var resp struct {
		Items []StoredArtifact `json:"items"`
	}
	if err := json.Unmarshal(listRec.Body.Bytes(), &resp); err != nil || len(resp.Items) != 1 {
		t.Fatalf("payload /api/v1/artifacts inesperado: %s err=%v", listRec.Body.String(), err)
	}

	// 5. Delete remove artefato
	if err := store.Delete(ctx, "flores-da-ilha", "user-1"); err != nil {
		t.Fatalf("Delete falhou: %v", err)
	}
	gone, err := store.GetByShareToken(ctx, saved.ShareToken)
	if err != nil || gone != nil {
		t.Fatalf("esperava artefato removido, veio %#v err=%v", gone, err)
	}
}
