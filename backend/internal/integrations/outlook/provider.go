package outlook

import (
	"context"
	"encoding/json"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/integrations/vault"
)

const defaultGraphBaseURL = "https://graph.microsoft.com/v1.0"

// OutlookEvent representa um evento normalizado do Microsoft Graph Calendar.
type OutlookEvent struct {
	ID      string `json:"id"`
	Subject string `json:"subject"`
	Start   string `json:"start"`
	End     string `json:"end"`
	Online  bool   `json:"is_online_meeting"`
	JoinURL string `json:"join_url,omitempty"`
}

// DeltaSyncResult agrupa os eventos retornados e o próximo deltaLink incremental.
type DeltaSyncResult struct {
	Events        []OutlookEvent `json:"events"`
	NextDeltaLink string         `json:"next_delta_link,omitempty"`
}

// OutlookCalendarProvider executa sincronização incremental (Delta Sync) via Microsoft Graph API.
type OutlookCalendarProvider struct {
	vaultSvc   *vault.VaultService
	baseURL    string
	httpClient *http.Client
}

// NewOutlookCalendarProvider cria o provedor de calendário Microsoft 365.
func NewOutlookCalendarProvider(vaultSvc *vault.VaultService, client *http.Client) *OutlookCalendarProvider {
	if client == nil {
		client = httpx.ClientWithTimeout(15 * time.Second)
	}
	return &OutlookCalendarProvider{
		vaultSvc:   vaultSvc,
		baseURL:    defaultGraphBaseURL,
		httpClient: client,
	}
}

// SetBaseURL sobrescreve a URL do Microsoft Graph (útil em testes).
func (p *OutlookCalendarProvider) SetBaseURL(u string) {
	if strings.TrimSpace(u) != "" {
		p.baseURL = strings.TrimRight(u, "/")
	}
}

// DeltaSync executa /me/calendarView/delta usando o token OAuth salvo no Vault (provider_key = "microsoft").
func (p *OutlookCalendarProvider) DeltaSync(ctx context.Context, userID, deltaLink string, startAt, endAt time.Time) (*DeltaSyncResult, error) {
	if p.vaultSvc == nil || strings.TrimSpace(userID) == "" {
		return nil, fmt.Errorf("usuário não autenticado para Outlook")
	}
	creds, err := p.vaultSvc.GetDecryptedCredentials(ctx, userID, "microsoft")
	if err != nil {
		return nil, fmt.Errorf("conta Microsoft 365 não conectada: %w", err)
	}
	token := strings.TrimSpace(creds["access_token"])
	if token == "" {
		token = strings.TrimSpace(creds["auth_code"])
	}
	if token == "" {
		return nil, fmt.Errorf("access_token Microsoft ausente")
	}

	targetURL := strings.TrimSpace(deltaLink)
	if targetURL == "" {
		q := url.Values{}
		q.Set("startDateTime", startAt.UTC().Format(time.RFC3339))
		q.Set("endDateTime", endAt.UTC().Format(time.RFC3339))
		targetURL = p.baseURL + "/me/calendarView/delta?" + q.Encode()
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, targetURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	raw, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("microsoft graph retornou HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(raw)))
	}

	var parsed struct {
		Value     []graphEvent `json:"value"`
		DeltaLink string       `json:"@odata.deltaLink"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return nil, err
	}

	events := make([]OutlookEvent, 0, len(parsed.Value))
	for _, ev := range parsed.Value {
		events = append(events, OutlookEvent{
			ID:      ev.ID,
			Subject: ev.Subject,
			Start:   ev.Start.DateTime,
			End:     ev.End.DateTime,
			Online:  ev.IsOnlineMeeting,
			JoinURL: ev.OnlineMeeting.JoinURL,
		})
	}
	return &DeltaSyncResult{
		Events:        events,
		NextDeltaLink: parsed.DeltaLink,
	}, nil
}

type graphEvent struct {
	ID              string `json:"id"`
	Subject         string `json:"subject"`
	IsOnlineMeeting bool   `json:"isOnlineMeeting"`
	Start           struct {
		DateTime string `json:"dateTime"`
	} `json:"start"`
	End struct {
		DateTime string `json:"dateTime"`
	} `json:"end"`
	OnlineMeeting struct {
		JoinURL string `json:"joinUrl"`
	} `json:"onlineMeeting"`
}
