package calsync

import (
	"context"
	"encoding/json"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/composio"
	"github.com/andrevmp/vito/backend/internal/platform/crypto"
)

const (
	composioIntegrationPrefix = "composio:"
	composioGCalProviderName  = "composio_googlecalendar"
)

// SetComposioClient conecta o cliente Composio para descobrir contas Google Agenda ativas em tempo de execução.
func (s *CalendarSyncService) SetComposioClient(c *composio.Client) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.composioClient = c
}

func isComposioIntegration(integ domain.CalendarIntegration) bool {
	return strings.HasPrefix(integ.ID, composioIntegrationPrefix)
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if trimmed := strings.TrimSpace(v); trimmed != "" {
			return trimmed
		}
	}
	return ""
}

func (s *CalendarSyncService) listComposioGoogleIntegrations(ctx context.Context, userID string) []domain.CalendarIntegration {
	s.mu.RLock()
	client := s.composioClient
	s.mu.RUnlock()
	if client == nil || !client.IsConfigured() {
		return nil
	}
	accounts, err := client.ListConnectedAccounts(ctx, userID)
	if err != nil {
		return nil
	}
	var res []domain.CalendarIntegration
	for _, acc := range accounts {
		if !strings.EqualFold(acc.ToolkitSlug, "googlecalendar") || !strings.EqualFold(acc.Status, "ACTIVE") {
			continue
		}
		res = append(res, domain.CalendarIntegration{
			ID:           composioIntegrationPrefix + acc.ID,
			UserID:       userID,
			Provider:     composioGCalProviderName,
			AccountEmail: firstNonEmpty(acc.Email, acc.AccountLabel, acc.Alias, acc.ID),
			CalendarID:   "primary",
			CalendarName: "Google Agenda",
			Status:       domain.IntegrationStatusActive,
		})
	}
	return res
}

func (s *CalendarSyncService) listEffectiveIntegrations(ctx context.Context, userID string) []domain.CalendarIntegration {
	dbIntegrations, _ := s.syncRepo.ListIntegrationsByUser(userID)
	composioIntegrations := s.listComposioGoogleIntegrations(ctx, userID)
	if len(composioIntegrations) == 0 {
		return dbIntegrations
	}
	out := make([]domain.CalendarIntegration, 0, len(dbIntegrations)+len(composioIntegrations))
	out = append(out, dbIntegrations...)
	out = append(out, composioIntegrations...)
	return out
}

func (s *CalendarSyncService) resolveCreds(integ domain.CalendarIntegration) (string, error) {
	if isComposioIntegration(integ) {
		payload := map[string]string{
			"user_id":              integ.UserID,
			"connected_account_id": strings.TrimPrefix(integ.ID, composioIntegrationPrefix),
		}
		raw, err := json.Marshal(payload)
		if err != nil {
			return "", err
		}
		return string(raw), nil
	}
	return crypto.Decrypt(integ.EncryptedCredentials, s.encKey)
}
