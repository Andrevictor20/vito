package bootstrap

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/andrevmp/vito/backend/internal/integrations/composio"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
)

type cachedIntContext struct {
	value     string
	expiresAt time.Time
}

type connectedIntegrationsContextBuilder struct {
	vaultSvc       *vault.VaultService
	composioClient *composio.Client
	mu             sync.RWMutex
	cache          map[string]cachedIntContext
}

func newConnectedIntegrationsContextBuilder(vaultSvc *vault.VaultService, composioClient *composio.Client) *connectedIntegrationsContextBuilder {
	return &connectedIntegrationsContextBuilder{
		vaultSvc:       vaultSvc,
		composioClient: composioClient,
		cache:          make(map[string]cachedIntContext),
	}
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

	if b.vaultSvc != nil {
		if providers, err := b.vaultSvc.ListProvidersWithStatus(subCtx, userID); err == nil {
			for _, p := range providers {
				if p.Connected {
					addConn(p.DisplayName)
				}
			}
		}
	}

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
	sb.WriteString("Google Maps (rotas/trânsito/card de mapa) e pesquisa web estão sempre disponíveis nativamente.\n")
	sb.WriteString("Quando o usuário pedir algo de uma integração conectada, acione-a diretamente (via ferramenta específica ou hub). Se pedir algo de um app suportado ainda NÃO conectado (ex.: Notion, Slack, Linear, GitHub, Trello, HubSpot, Figma, Canva, Zoom, Jira, Asana, Todoist, ClickUp), informe claramente que ele pode conectá-lo na tela de Integrações do Vito.")

	result := sb.String()
	b.mu.Lock()
	b.cache[userID] = cachedIntContext{
		value:     result,
		expiresAt: time.Now().Add(45 * time.Second),
	}
	b.mu.Unlock()
	return result
}
