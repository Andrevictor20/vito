package spaces

import (
	"bytes"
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

func TestSpaceMemberSharingAcrossTwoVitoUsers(t *testing.T) {
	pair, err := database.OpenPair(filepath.Join(t.TempDir(), "members_pair.db"))
	if err != nil {
		t.Fatalf("OpenPair: %v", err)
	}
	defer pair.Close()

	store := NewStore(pair.Read, pair.Write, NewBroker())
	handler := NewHandler(store)
	handler.SetOptionalUserResolver(func(r *http.Request) string {
		return r.Header.Get("X-Test-User")
	})
	handler.SetMemberHandleResolver(func(_ *http.Request, _ string, handle string) (string, error) {
		if strings.TrimPrefix(handle, "@") == "andrevictor8" {
			return "u2", nil
		}
		return "", ErrNotFound
	})

	router := chi.NewRouter()
	handler.RegisterPublicRoutes(router)
	router.Group(func(pr chi.Router) {
		pr.Use(func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				uid := r.Header.Get("X-Test-User")
				if uid == "" {
					w.WriteHeader(http.StatusUnauthorized)
					return
				}
				next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), middleware.UserIDKey, uid)))
			})
		})
		handler.RegisterProtectedRoutes(pr)
	})

	doReq := func(method, path, user string, payload any) *httptest.ResponseRecorder {
		var buf bytes.Buffer
		if payload != nil {
			_ = json.NewEncoder(&buf).Encode(payload)
		}
		req := httptest.NewRequest(method, path, &buf)
		if user != "" {
			req.Header.Set("X-Test-User", user)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}

	// 1. u1 cria um roteiro colaborativo
	recCreate := doReq(http.MethodPost, "/spaces/", "u1", map[string]any{
		"kind":       KindTrip,
		"title":      "Roteiro Floripa",
		"visibility": VisLinkGuest,
		"initial_state": map[string]any{
			"options": []string{"Sexta", "Sábado"},
		},
	})
	if recCreate.Code != http.StatusCreated {
		t.Fatalf("create falhou: %d %s", recCreate.Code, recCreate.Body.String())
	}
	var sp Space
	_ = json.Unmarshal(recCreate.Body.Bytes(), &sp)

	// 2. Antes de compartilhar: u2 não vê nem vota
	if recList := doReq(http.MethodGet, "/spaces/", "u2", nil); strings.Contains(recList.Body.String(), sp.Slug) {
		t.Fatalf("u2 não deveria listar antes de compartilhar")
	}
	if recOp := doReq(http.MethodPost, "/api/v1/spaces/"+sp.Slug+"/ops", "u2", SpaceOp{Type: OpToggleVote, Path: "votes", ItemID: "Sexta"}); recOp.Code != http.StatusForbidden {
		t.Fatalf("u2 deveria receber 403 antes de compartilhar, veio %d", recOp.Code)
	}

	// 3. u2 não pode adicionar membros (só owner)
	if recForb := doReq(http.MethodPost, "/spaces/"+sp.Slug+"/members", "u2", map[string]any{"user_id": "u3", "role": RoleEditor}); recForb.Code != http.StatusForbidden {
		t.Fatalf("não-owner deveria receber 403 ao adicionar membro, veio %d", recForb.Code)
	}

	// 4. u1 compartilha com u2 via @handle como voter
	recAdd := doReq(http.MethodPost, "/spaces/"+sp.Slug+"/members", "u1", map[string]any{
		"handle": "@andrevictor8",
		"role":   RoleVoter,
	})
	if recAdd.Code != http.StatusCreated {
		t.Fatalf("add member falhou: %d %s", recAdd.Code, recAdd.Body.String())
	}
	var member SpaceMember
	_ = json.Unmarshal(recAdd.Body.Bytes(), &member)

	// Agora u2 lista o space na própria conta
	if recList := doReq(http.MethodGet, "/spaces/", "u2", nil); !strings.Contains(recList.Body.String(), sp.Slug) {
		t.Fatalf("u2 deveria listar após compartilhamento: %s", recList.Body.String())
	}
	// Como voter: pode votar (200), mas não pode editar via set (403)
	if recVote := doReq(http.MethodPost, "/api/v1/spaces/"+sp.Slug+"/ops", "u2", SpaceOp{Type: OpToggleVote, Path: "votes", ItemID: "Sexta"}); recVote.Code != http.StatusOK {
		t.Fatalf("voter deveria poder votar: %d %s", recVote.Code, recVote.Body.String())
	}
	if recSet := doReq(http.MethodPost, "/api/v1/spaces/"+sp.Slug+"/ops", "u2", SpaceOp{Type: OpSet, Path: "note", Value: "x"}); recSet.Code != http.StatusForbidden {
		t.Fatalf("voter não deveria executar set: %d", recSet.Code)
	}

	// 5. u1 promove u2 para editor (idempotente, sem duplicar) -> set passa a retornar 200
	if recProm := doReq(http.MethodPost, "/spaces/"+sp.Slug+"/members", "u1", map[string]any{
		"user_id": "u2",
		"role":    RoleEditor,
	}); recProm.Code != http.StatusCreated {
		t.Fatalf("promover para editor falhou: %d %s", recProm.Code, recProm.Body.String())
	}
	if recSet := doReq(http.MethodPost, "/api/v1/spaces/"+sp.Slug+"/ops", "u2", SpaceOp{Type: OpSet, Path: "note", Value: "ok"}); recSet.Code != http.StatusOK {
		t.Fatalf("editor deveria executar set: %d %s", recSet.Code, recSet.Body.String())
	}
	// Editor ainda não pode alterar artifact_code (só owner)
	if recCode := doReq(http.MethodPut, "/spaces/"+sp.Slug+"/code", "u2", map[string]any{"code": "<h1>x</h1>"}); recCode.Code != http.StatusForbidden {
		t.Fatalf("editor não deveria editar código do artefato: %d", recCode.Code)
	}

	// 6. u1 remove u2 -> acesso revogado imediatamente
	if recDel := doReq(http.MethodDelete, "/spaces/"+sp.Slug+"/members/"+member.ID, "u1", nil); recDel.Code != http.StatusNoContent {
		t.Fatalf("remove member falhou: %d %s", recDel.Code, recDel.Body.String())
	}
	if recList := doReq(http.MethodGet, "/spaces/", "u2", nil); strings.Contains(recList.Body.String(), sp.Slug) {
		t.Fatalf("u2 não deveria listar após remoção")
	}
	if recOp := doReq(http.MethodPost, "/api/v1/spaces/"+sp.Slug+"/ops", "u2", SpaceOp{Type: OpToggleVote, Path: "votes", ItemID: "Sexta"}); recOp.Code != http.StatusForbidden {
		t.Fatalf("u2 deveria receber 403 após remoção, veio %d", recOp.Code)
	}

	// 7. Não-owner não pode apagar o space (403); owner apaga (204) e some da listagem
	if recDelForb := doReq(http.MethodDelete, "/spaces/"+sp.Slug, "u2", nil); recDelForb.Code != http.StatusForbidden {
		t.Fatalf("não-owner deveria receber 403 ao apagar space, veio %d", recDelForb.Code)
	}
	if recDelOK := doReq(http.MethodDelete, "/spaces/"+sp.Slug, "u1", nil); recDelOK.Code != http.StatusNoContent {
		t.Fatalf("owner deveria apagar space com 204, veio %d %s", recDelOK.Code, recDelOK.Body.String())
	}
	if recList := doReq(http.MethodGet, "/spaces/", "u1", nil); strings.Contains(recList.Body.String(), sp.Slug) {
		t.Fatalf("space apagado não deveria aparecer em HandleList")
	}
}
