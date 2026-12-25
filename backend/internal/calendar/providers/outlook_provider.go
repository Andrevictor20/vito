package providers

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

	"github.com/andrevmp/vito/backend/internal/domain"
)

const (
	defaultOutlookGraphURL = "https://graph.microsoft.com/v1.0"
	defaultOutlookTokenURL = "https://login.microsoftonline.com/common/oauth2/v2.0/token"
)

// OutlookSyncProvider implementa providers.Provider para Microsoft 365 / Outlook via Graph Delta Sync.
type OutlookSyncProvider struct {
	clientID     string
	clientSecret string
	baseURL      string
	tokenURL     string
	httpClient   *http.Client
}

// NewOutlookSyncProvider cria o adaptador Outlook para CalendarSyncService.
func NewOutlookSyncProvider(clientID, clientSecret string, client *http.Client) *OutlookSyncProvider {
	if client == nil {
		client = httpx.ClientWithTimeout(15 * time.Second)
	}
	return &OutlookSyncProvider{
		clientID:     strings.TrimSpace(clientID),
		clientSecret: strings.TrimSpace(clientSecret),
		baseURL:      defaultOutlookGraphURL,
		tokenURL:     defaultOutlookTokenURL,
		httpClient:   client,
	}
}

// SetEndpoints sobrescreve baseURL e tokenURL (útil em testes).
func (p *OutlookSyncProvider) SetEndpoints(graphURL, tokenURL string) {
	if graphURL != "" {
		p.baseURL = strings.TrimRight(graphURL, "/")
	}
	if tokenURL != "" {
		p.tokenURL = strings.TrimSpace(tokenURL)
	}
}

func (p *OutlookSyncProvider) Name() string {
	return "outlook"
}

type outlookCreds struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token"`
}

func parseOutlookCreds(raw string) (outlookCreds, error) {
	var c outlookCreds
	if err := json.Unmarshal([]byte(raw), &c); err == nil && c.AccessToken != "" {
		return c, nil
	}
	if trimmed := strings.TrimSpace(raw); trimmed != "" {
		return outlookCreds{AccessToken: trimmed}, nil
	}
	return c, fmt.Errorf("credenciais Outlook ausentes")
}

func (p *OutlookSyncProvider) FetchEvents(ctx context.Context, credentials, _ string, syncToken string, from, to time.Time) (*SyncResult, error) {
	creds, err := parseOutlookCreds(credentials)
	if err != nil {
		return nil, err
	}

	targetURL := strings.TrimSpace(syncToken)
	if targetURL == "" {
		q := url.Values{}
		q.Set("startDateTime", from.UTC().Format(time.RFC3339))
		q.Set("endDateTime", to.UTC().Format(time.RFC3339))
		targetURL = p.baseURL + "/me/calendarView/delta?" + q.Encode()
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, targetURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+creds.AccessToken)
	resp, err := p.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusGone {
		return &SyncResult{FullSyncReq: true}, nil
	}
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("outlook graph retornou HTTP %d", resp.StatusCode)
	}

	var parsed struct {
		Value     []outlookGraphEvent `json:"value"`
		DeltaLink string              `json:"@odata.deltaLink"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return nil, err
	}

	items := make([]SyncItem, 0, len(parsed.Value))
	for _, ev := range parsed.Value {
		startAt, _ := time.Parse(time.RFC3339, ev.Start.DateTime)
		endAt, _ := time.Parse(time.RFC3339, ev.End.DateTime)
		status := "confirmed"
		if ev.IsCancelled || ev.Removed != nil {
			status = "cancelled"
		}
		items = append(items, SyncItem{
			ExternalID: ev.ID,
			Title:      ev.Subject,
			Location:   ev.Location.DisplayName,
			StartAt:    startAt,
			EndAt:      endAt,
			Status:     status,
			IsAllDay:   ev.IsAllDay,
		})
	}
	return &SyncResult{Items: items, NewSyncToken: parsed.DeltaLink}, nil
}

func (p *OutlookSyncProvider) CreateEvent(_ context.Context, _, _ string, _ *domain.Event) (*SyncItem, error) {
	return nil, fmt.Errorf("escrita bidirecional Outlook ainda não habilitada")
}

func (p *OutlookSyncProvider) UpdateEvent(_ context.Context, _, _, _ string, _ *domain.Event) (*SyncItem, error) {
	return nil, fmt.Errorf("escrita bidirecional Outlook ainda não habilitada")
}

func (p *OutlookSyncProvider) DeleteEvent(_ context.Context, _, _, _ string) error {
	return fmt.Errorf("exclusão bidirecional Outlook ainda não habilitada")
}

func (p *OutlookSyncProvider) RefreshToken(ctx context.Context, credentials string) (string, error) {
	creds, err := parseOutlookCreds(credentials)
	if err != nil || creds.RefreshToken == "" {
		return "", fmt.Errorf("refresh_token Outlook ausente")
	}
	form := url.Values{
		"grant_type":    {"refresh_token"},
		"refresh_token": {creds.RefreshToken},
		"client_id":     {p.clientID},
		"client_secret": {p.clientSecret},
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, p.tokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := p.httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode >= 400 {
		return "", fmt.Errorf("refresh outlook falhou (%d)", resp.StatusCode)
	}
	var tok struct {
		AccessToken  string `json:"access_token"`
		RefreshToken string `json:"refresh_token"`
	}
	if err := json.Unmarshal(raw, &tok); err != nil || tok.AccessToken == "" {
		return "", fmt.Errorf("resposta refresh outlook inválida")
	}
	if tok.RefreshToken == "" {
		tok.RefreshToken = creds.RefreshToken
	}
	out, _ := json.Marshal(outlookCreds{AccessToken: tok.AccessToken, RefreshToken: tok.RefreshToken})
	return string(out), nil
}

type outlookGraphEvent struct {
	ID          string `json:"id"`
	Subject     string `json:"subject"`
	IsAllDay    bool   `json:"isAllDay"`
	IsCancelled bool   `json:"isCancelled"`
	Removed     any    `json:"@removed"`
	Start       struct {
		DateTime string `json:"dateTime"`
	} `json:"start"`
	End struct {
		DateTime string `json:"dateTime"`
	} `json:"end"`
	Location struct {
		DisplayName string `json:"displayName"`
	} `json:"location"`
}
