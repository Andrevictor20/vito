package composio

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"strings"
)

// UnmarshalJSON aceita o formato v3 onde toolkit pode vir como objeto {slug} ou string.
func (c *ConnectedAccount) UnmarshalJSON(data []byte) error {
	var raw struct {
		ID               string          `json:"id"`
		UserID           string          `json:"user_id"`
		EntityID         string          `json:"entity_id"`
		WordID           string          `json:"word_id"`
		Alias            string          `json:"alias"`
		Status           string          `json:"status"`
		AuthConfigID     string          `json:"auth_config_id"`
		AuthConfig       json.RawMessage `json:"auth_config"`
		Toolkit          json.RawMessage `json:"toolkit"`
		State            json.RawMessage `json:"state"`
		Data             json.RawMessage `json:"data"`
		Params           json.RawMessage `json:"params"`
		ConnectionParams json.RawMessage `json:"connection_params"`
		Member           json.RawMessage `json:"member"`
	}
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}
	c.ID = raw.ID
	c.UserID = raw.UserID
	if c.UserID == "" {
		c.UserID = raw.EntityID
	}
	c.Alias = strings.TrimSpace(raw.Alias)
	c.Status = raw.Status
	c.AuthConfigID = raw.AuthConfigID
	if c.AuthConfigID == "" && len(raw.AuthConfig) > 0 {
		var ac struct {
			ID string `json:"id"`
		}
		if json.Unmarshal(raw.AuthConfig, &ac) == nil {
			c.AuthConfigID = ac.ID
		}
	}
	if len(raw.Toolkit) > 0 {
		var tkObj struct {
			Slug string `json:"slug"`
		}
		if json.Unmarshal(raw.Toolkit, &tkObj) == nil && tkObj.Slug != "" {
			c.ToolkitSlug = strings.ToLower(tkObj.Slug)
		} else {
			var tkStr string
			if json.Unmarshal(raw.Toolkit, &tkStr) == nil {
				c.ToolkitSlug = strings.ToLower(tkStr)
			}
		}
	}
	email, label := extractComposioAccountIdentity(raw.State, raw.Data, raw.Params, raw.ConnectionParams, raw.Member)
	c.Email = email
	if email != "" {
		c.AccountLabel = email
	} else {
		c.AccountLabel = label
	}
	return nil
}

func isValidIdentityValue(v string) bool {
	s := strings.TrimSpace(v)
	if s == "" || len(s) > 120 {
		return false
	}
	upper := strings.ToUpper(s)
	if upper == "REDACTED" || upper == "MASKED" || upper == "NULL" || upper == "UNDEFINED" {
		return false
	}
	if strings.Contains(s, "***") || strings.Contains(s, "...") || strings.Contains(s, "•") {
		return false
	}
	return true
}

func extractEmailFromJWT(token string) string {
	parts := strings.Split(strings.TrimSpace(token), ".")
	if len(parts) < 2 {
		return ""
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return ""
	}
	var claims map[string]any
	if json.Unmarshal(payload, &claims) != nil {
		return ""
	}
	if em, ok := claims["email"].(string); ok && isValidIdentityValue(em) && strings.Contains(em, "@") {
		return strings.TrimSpace(em)
	}
	return ""
}

func extractComposioAccountIdentity(blobs ...json.RawMessage) (email, label string) {
	emailKeys := []string{"email", "user_email", "account_email", "mail", "userPrincipalName", "emailAddress"}
	labelKeys := []string{"displayName", "display_name", "username", "user_name", "login", "name", "account_name", "workspace_name", "team_name", "org_name", "handle"}
	nestedKeys := []string{"val", "user", "profile", "account"}

	var inspect func(m map[string]any, depth int)
	inspect = func(m map[string]any, depth int) {
		if m == nil || depth > 3 {
			return
		}
		if email == "" {
			for _, k := range emailKeys {
				if s, ok := m[k].(string); ok && isValidIdentityValue(s) && strings.Contains(s, "@") {
					email = strings.TrimSpace(s)
					break
				}
			}
		}
		if email == "" {
			if idTok, ok := m["id_token"].(string); ok {
				if em := extractEmailFromJWT(idTok); em != "" {
					email = em
				}
			}
		}
		if label == "" {
			for _, k := range labelKeys {
				if s, ok := m[k].(string); ok && isValidIdentityValue(s) {
					label = strings.TrimSpace(s)
					break
				}
			}
		}
		for _, nk := range nestedKeys {
			if sub, ok := m[nk].(map[string]any); ok {
				inspect(sub, depth+1)
			}
		}
	}

	for _, b := range blobs {
		if len(bytes.TrimSpace(b)) == 0 {
			continue
		}
		var m map[string]any
		if json.Unmarshal(b, &m) == nil {
			inspect(m, 0)
		}
		if email != "" && label != "" {
			break
		}
	}
	return email, label
}
