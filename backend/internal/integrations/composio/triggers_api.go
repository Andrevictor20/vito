package composio

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"strings"
)

// UpsertTriggerInstance cria ou atualiza uma instância de trigger gerenciada no Composio
// via POST /api/v3.1/trigger_instances/{slug}/upsert e retorna o trigger_id.
func (c *Client) UpsertTriggerInstance(
	ctx context.Context,
	slug string,
	userID string,
	connectedAccountID string,
	triggerConfig map[string]any,
) (string, error) {
	cleanSlug := strings.TrimSpace(slug)
	if cleanSlug == "" {
		return "", fmt.Errorf("slug do trigger obrigatório")
	}
	body := map[string]any{}
	if uid := strings.TrimSpace(userID); uid != "" {
		body["user_id"] = uid
	}
	if accID := strings.TrimSpace(connectedAccountID); accID != "" {
		body["connected_account_id"] = accID
	}
	if len(triggerConfig) > 0 {
		body["trigger_config"] = triggerConfig
	}
	var out struct {
		TriggerID string `json:"trigger_id"`
		ID        string `json:"id"`
	}
	path := "/api/v3.1/trigger_instances/" + url.PathEscape(cleanSlug) + "/upsert"
	if err := c.doJSON(ctx, http.MethodPost, path, body, &out); err != nil {
		return "", err
	}
	id := strings.TrimSpace(out.TriggerID)
	if id == "" {
		id = strings.TrimSpace(out.ID)
	}
	if id == "" {
		return "", fmt.Errorf("composio não retornou trigger_id para %s", cleanSlug)
	}
	return id, nil
}

// DeleteTriggerInstance remove uma instância de trigger gerenciada no Composio
// via DELETE /api/v3.1/trigger_instances/manage/{triggerId}.
func (c *Client) DeleteTriggerInstance(ctx context.Context, triggerID string) error {
	cleanID := strings.TrimSpace(triggerID)
	if cleanID == "" {
		return fmt.Errorf("triggerID obrigatório")
	}
	path := "/api/v3.1/trigger_instances/manage/" + url.PathEscape(cleanID)
	return c.doJSON(ctx, http.MethodDelete, path, nil, nil)
}
