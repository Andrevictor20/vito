package bootstrap

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/andrevmp/vito/backend/internal/integrations/composio"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
	"golang.org/x/sync/singleflight"
)

type cachedIntContext struct {
	value          string
	vaultConnected map[string]bool
	expiresAt      time.Time
}

type connectedIntegrationsContextBuilder struct {
	vaultSvc       *vault.VaultService
	composioClient *composio.Client
	mu             sync.RWMutex
	cache          map[string]cachedIntContext
	sf             singleflight.Group
}

// Invalidate limpa o cache de contexto de integrações de um usuário (ou de todos se vazio).
func (b *connectedIntegrationsContextBuilder) Invalidate(userID string) {
	if b == nil {
		return
	}
	uid := strings.TrimSpace(userID)
	b.mu.Lock()
	defer b.mu.Unlock()
	if uid == "" {
		clear(b.cache)
		return
	}
	delete(b.cache, uid)
}

func newConnectedIntegrationsContextBuilder(vaultSvc *vault.VaultService, composioClient *composio.Client) *connectedIntegrationsContextBuilder {
	return &connectedIntegrationsContextBuilder{
		vaultSvc:       vaultSvc,
		composioClient: composioClient,
		cache:          make(map[string]cachedIntContext),
	}
}

// PrewarmAsync aquece em background o cache de integrações dos últimos 5 usuários ativos.
func (b *connectedIntegrationsContextBuilder) PrewarmAsync(db *sql.DB) {
	if b == nil || db == nil {
		return
	}
	go func() {
		// Absorve cold start do Composio no Raspberry Pi 4 antes do 1º turno.
		ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
		defer cancel()
		rows, err := db.QueryContext(ctx, `SELECT id FROM users ORDER BY updated_at DESC LIMIT 5`)
		if err != nil {
			return
		}
		var userIDs []string
		for rows.Next() {
			var uid string
			if scanErr := rows.Scan(&uid); scanErr == nil && strings.TrimSpace(uid) != "" {
				userIDs = append(userIDs, strings.TrimSpace(uid))
			}
		}
		_ = rows.Close()
		for _, uid := range userIDs {
			if ctx.Err() != nil {
				return
			}
			_ = b.BuildConnectedIntegrationsContext(ctx, uid)
		}
	}()
}

func (b *connectedIntegrationsContextBuilder) BuildConnectedIntegrationsContext(ctx context.Context, userID string) string {
	if b == nil || strings.TrimSpace(userID) == "" {
		return ""
	}
	b.mu.RLock()
	if hit, ok := b.cache[userID]; ok && time.Now().Before(hit.expiresAt) {
		b.mu.RUnlock()
		return hit.value
	}
	b.mu.RUnlock()

	val, _, _ := b.sf.Do(userID, func() (any, error) {
		subCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
		defer cancel()

		var connected []string
		seen := make(map[string]bool)
		addConn := func(label string) {
			label = strings.TrimSpace(label)
			key := strings.ToLower(label)
			if label == "" || seen[key] {
				return
			}
			seen[key] = true
			connected = append(connected, label)
		}

		var vaultConnected map[string]bool
		if b.vaultSvc != nil {
			if providers, err := b.vaultSvc.ListProvidersWithStatus(subCtx, userID); err == nil {
				vaultConnected = make(map[string]bool)
				for _, p := range providers {
					if p.Connected {
						addConn(p.DisplayName)
						if key := strings.ToLower(strings.TrimSpace(p.ProviderKey)); key != "" {
							vaultConnected[key] = true
						}
					}
				}
			}
		}

		var composioNames []string
		if b.composioClient != nil && b.composioClient.IsConfigured() {
			if accounts, err := b.composioClient.ListConnectedAccounts(subCtx, userID); err == nil {
				countBySlug := make(map[string]int)
				for _, acc := range accounts {
					if !strings.EqualFold(acc.Status, "ACTIVE") {
						continue
					}
					slug := strings.ToLower(strings.TrimSpace(acc.ToolkitSlug))
					if slug == "" {
						continue
					}
					countBySlug[slug]++
				}
				for slug, count := range countBySlug {
					name := slug
					if tk, ok := composio.FindCuratedToolkit(slug); ok {
						name = tk.DisplayName
					}
					composioNames = append(composioNames, name)
					if count > 1 {
						addConn(fmt.Sprintf("%s (%d contas)", name, count))
					} else {
						addConn(name)
					}
				}
			}
		}

		var sb strings.Builder
		sb.WriteString("### INTEGRAÇÕES CONECTADAS DO USUÁRIO\n")
		if len(connected) > 0 {
			sb.WriteString("Conectadas agora: ")
			sb.WriteString(strings.Join(connected, ", "))
			sb.WriteString(".\n")
		} else {
			sb.WriteString("Nenhuma integração externa adicional detectada no cache atual.\n")
		}
		if len(composioNames) > 0 {
			sb.WriteString("Via Composio (use hub_discover_actions + hub_invoke_actions, não use tools Vault): ")
			sb.WriteString(strings.Join(composioNames, ", "))
			sb.WriteString(".\n")
		}
		sb.WriteString("Google Maps (rotas/trânsito/card de mapa) e pesquisa web estão sempre disponíveis nativamente.\n")
		sb.WriteString("Quando o usuário pedir algo de uma integração conectada, acione-a diretamente (via ferramenta específica ou hub). Se pedir algo de um app suportado ainda NÃO conectado (ex.: Notion, Slack, Linear, GitHub, Trello, HubSpot, Figma, Canva, Zoom, Jira, Asana, Todoist, ClickUp), informe claramente que ele pode conectá-lo na tela de Integrações do Vito.")

		result := sb.String()
		b.mu.Lock()
		b.cache[userID] = cachedIntContext{
			value:          result,
			vaultConnected: vaultConnected,
			expiresAt:      time.Now().Add(5 * time.Minute),
		}
		b.mu.Unlock()
		return result, nil
	})
	result, _ := val.(string)
	return result
}

func (b *connectedIntegrationsContextBuilder) ListConnectedVaultProviders(ctx context.Context, userID string) map[string]bool {
	if b == nil || b.vaultSvc == nil || strings.TrimSpace(userID) == "" {
		return nil
	}
	b.mu.RLock()
	hit, ok := b.cache[userID]
	valid := ok && time.Now().Before(hit.expiresAt)
	b.mu.RUnlock()
	if !valid {
		b.BuildConnectedIntegrationsContext(ctx, userID)
		b.mu.RLock()
		hit, ok = b.cache[userID]
		b.mu.RUnlock()
	}
	if !ok || hit.vaultConnected == nil {
		return nil
	}
	clone := make(map[string]bool, len(hit.vaultConnected))
	for k, v := range hit.vaultConnected {
		clone[k] = v
	}
	return clone
}
