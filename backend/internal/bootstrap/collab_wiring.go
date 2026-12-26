package bootstrap

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/ai/sandbox"
	"github.com/andrevmp/vito/backend/internal/ai/uiblocks"
	"github.com/andrevmp/vito/backend/internal/calendar"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/negotiator"
	"github.com/andrevmp/vito/backend/internal/network"
	"github.com/andrevmp/vito/backend/internal/service"
	"github.com/andrevmp/vito/backend/internal/spaces"
)

// CollabRuntimeConfig agrupa dependências para o Plano 04 (Rede Vito, Negotiator e Spaces).
type CollabRuntimeConfig struct {
	ReadDB        *sql.DB
	WriteDB       *sql.DB
	EventRepo     *calendar.EventRepositorySQLite
	UIBlocksStore *uiblocks.Store
	AuthSvc       *service.AuthService
	SpacesStore   *spaces.Store
	Turnstile        *service.TurnstileValidator
	TurnstileSiteKey string
	SandboxToolset   *sandbox.SandboxToolset
}

// wireCollabRuntime inicializa Rede Vito, Negociação Vito<->Vito e Spaces em tempo real.
func wireCollabRuntime(cfg CollabRuntimeConfig) (registerPublic func(chi.Router), registerProtected func(chi.Router)) {
	netStore := network.NewStore(cfg.ReadDB, cfg.WriteDB)
	netHandler := network.NewHandler(netStore)

	negStore := negotiator.NewStore(cfg.ReadDB, cfg.WriteDB, netStore)
	if cfg.UIBlocksStore != nil {
		negStore.SetUIBlocksStore(cfg.UIBlocksStore)
	}
	if cfg.EventRepo != nil {
		// Firewall de privacidade: projeta SOMENTE {Start, End} opacos — nunca títulos/locais/participantes.
		negStore.SetBusyProvider(func(_ context.Context, userID string, start, end time.Time) ([]negotiator.BusyInterval, error) {
			events, err := cfg.EventRepo.ListByUser(userID, start, end)
			if err != nil {
				return nil, err
			}
			busy := make([]negotiator.BusyInterval, 0, len(events))
			for _, ev := range events {
				if ev.EndAt.After(ev.StartAt) {
					busy = append(busy, negotiator.BusyInterval{Start: ev.StartAt, End: ev.EndAt})
				}
			}
			return busy, nil
		})
		// Double Opt-In: grava o evento separadamente na agenda de cada usuário após confirmação mútua.
		negStore.SetOnConfirmed(func(_ context.Context, neg *negotiator.Negotiation) error {
			if neg == nil || neg.SelectedSlot == nil {
				return nil
			}
			now := time.Now().UTC()
			for _, uid := range []string{neg.InitiatorUserID, neg.ResponderUserID} {
				ev := &domain.Event{
					ID:          uuid.NewString(),
					UserID:      uid,
					Title:       neg.Topic,
					Description: "Confirmado via Negociação Vito ↔ Vito",
					StartAt:     neg.SelectedSlot.Start,
					EndAt:       neg.SelectedSlot.End,
					CreatedAt:   now,
					UpdatedAt:   now,
				}
				_ = cfg.EventRepo.Create(ev)
			}
			return nil
		})
	}
	negHandler := negotiator.NewHandler(negStore, netStore)

	if cfg.SandboxToolset != nil {
		findAcceptedPeer := func(ctx context.Context, ownerID, peerQuery string) (*network.ConnectionView, error) {
			q := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(peerQuery), "@"))
			conns, err := netStore.ListConnections(ctx, ownerID)
			if err != nil {
				return nil, err
			}
			for i := range conns {
				c := &conns[i]
				if c.Status != "accepted" {
					continue
				}
				h := strings.ToLower(strings.TrimPrefix(c.PeerHandle, "@"))
				n := strings.ToLower(c.PeerName)
				if h == q || (q != "" && (strings.Contains(h, q) || strings.Contains(n, q))) {
					return c, nil
				}
			}
			return nil, fmt.Errorf("nenhuma conexão aceita encontrada para '%s'. Adicione a pessoa em Colaborações -> Rede", peerQuery)
		}

		cfg.SandboxToolset.SetConnectionsLister(func(ctx context.Context, userID string) ([]map[string]any, error) {
			conns, err := netStore.ListConnections(ctx, userID)
			if err != nil {
				return nil, err
			}
			out := make([]map[string]any, 0, len(conns))
			for _, c := range conns {
				if c.Status != "accepted" {
					continue
				}
				out = append(out, map[string]any{
					"handle": "@" + strings.TrimPrefix(c.PeerHandle, "@"),
					"name":   c.PeerName,
					"tier":   c.MyTier,
				})
			}
			return out, nil
		})

		cfg.SandboxToolset.SetNegotiationStarter(func(ctx context.Context, initiatorID, peerQuery, topic string, durationMin int, winStart, winEnd time.Time) (map[string]any, error) {
			matched, err := findAcceptedPeer(ctx, initiatorID, peerQuery)
			if err != nil {
				return nil, err
			}
			neg, err := negStore.StartNegotiation(ctx, initiatorID, matched.PeerUserID, topic, durationMin, winStart, winEnd)
			if err != nil {
				return nil, err
			}
			return map[string]any{
				"negotiation_id": neg.ID,
				"peer":           matched.PeerName + " (@" + matched.PeerHandle + ")",
				"topic":          neg.Topic,
				"status":         neg.Status,
			}, nil
		})
	}

	spacesStore := cfg.SpacesStore
	if spacesStore == nil {
		spacesStore = spaces.NewStore(cfg.ReadDB, cfg.WriteDB, spaces.NewBroker())
	}
	if cfg.SandboxToolset != nil {
		cfg.SandboxToolset.SetSpacePeerInviter(func(ctx context.Context, ownerID, spaceSlug, peerQuery string) error {
			q := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(peerQuery), "@"))
			conns, err := netStore.ListConnections(ctx, ownerID)
			if err != nil {
				return err
			}
			for _, c := range conns {
				if c.Status != "accepted" {
					continue
				}
				h := strings.ToLower(strings.TrimPrefix(c.PeerHandle, "@"))
				n := strings.ToLower(c.PeerName)
				if h == q || (q != "" && (strings.Contains(h, q) || strings.Contains(n, q))) {
					_, err = spacesStore.AddMember(ctx, spaceSlug, ownerID, c.PeerUserID, spaces.RoleEditor)
					return err
				}
			}
			return fmt.Errorf("nenhuma conexão aceita encontrada para '%s'", peerQuery)
		})
	}
	spacesHandler := spaces.NewHandler(spacesStore)
	spacesHandler.SetMemberHandleResolver(func(r *http.Request, ownerID, handle string) (string, error) {
		prof, err := netStore.GetProfileByHandle(r.Context(), handle)
		if err != nil || prof == nil {
			return "", err
		}
		if prof.DiscoverableBy != "link_only" {
			return prof.UserID, nil
		}
		conns, err := netStore.ListConnections(r.Context(), ownerID)
		if err == nil {
			for _, c := range conns {
				if c.Status == network.StatusAccepted && c.PeerUserID == prof.UserID {
					return prof.UserID, nil
				}
			}
		}
		return "", spaces.ErrNotFound
	})
	if cfg.TurnstileSiteKey != "" {
		spacesHandler.SetTurnstileSiteKey(cfg.TurnstileSiteKey)
	}
	if cfg.Turnstile != nil {
		spacesHandler.SetTurnstileValidator(func(r *http.Request, token string) (bool, error) {
			return cfg.Turnstile.Validate(r.Context(), token, r.RemoteAddr)
		})
	}
	if cfg.AuthSvc != nil {
		spacesHandler.SetOptionalUserResolver(func(r *http.Request) string {
			auth := strings.TrimSpace(r.Header.Get("Authorization"))
			if !strings.HasPrefix(strings.ToLower(auth), "bearer ") {
				return ""
			}
			token := strings.TrimSpace(auth[7:])
			claims, err := cfg.AuthSvc.ValidateToken(token)
			if err != nil || claims == nil {
				return ""
			}
			return claims.UserID
		})
	}

	summaryHandler := func(w http.ResponseWriter, r *http.Request) {
		uid, ok := middleware.UserIDFromContext(r.Context())
		if !ok || strings.TrimSpace(uid) == "" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		_, _ = netStore.EnsureProfile(r.Context(), uid, "", "", "")
		spList, _ := spacesStore.ListForUser(r.Context(), uid)
		negList, _ := negStore.ListForUser(r.Context(), uid)
		connList, _ := netStore.ListConnections(r.Context(), uid)

		activeSpaces := 0
		privateArtifacts := 0
		for _, sp := range spList {
			if sp.Kind == spaces.KindCustomArtifact && sp.Visibility == spaces.VisPrivate {
				privateArtifacts++
			} else if sp.Kind == spaces.KindCustomArtifact {
				privateArtifacts++
			} else {
				activeSpaces++
			}
		}
		activeNegs := 0
		for _, n := range negList {
			if n.Status == negotiator.StatusOpen || n.Status == negotiator.StatusAwaitingApproval {
				activeNegs++
			}
		}
		acceptedConns := 0
		pendingInvites := 0
		for _, c := range connList {
			if c.Status == network.StatusAccepted {
				acceptedConns++
			} else if c.Status == network.StatusPending && !c.InitiatedByMe {
				pendingInvites++
			}
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]int{
			"active_spaces":       activeSpaces,
			"private_artifacts":   privateArtifacts,
			"active_negotiations": activeNegs,
			"connections_count":   acceptedConns,
			"pending_invites":     pendingInvites,
		})
	}

	registerPublic = func(r chi.Router) {
		netHandler.RegisterPublicRoutes(r)
		spacesHandler.RegisterPublicRoutes(r)
	}
	registerProtected = func(r chi.Router) {
		netHandler.RegisterProtectedRoutes(r)
		negHandler.RegisterProtectedRoutes(r)
		spacesHandler.RegisterProtectedRoutes(r)
		r.Get("/collaborations/summary", summaryHandler)
	}
	return registerPublic, registerProtected
}
