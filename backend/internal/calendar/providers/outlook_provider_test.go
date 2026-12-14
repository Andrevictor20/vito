package providers

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestOutlookSyncProvider_FetchEventsAndRefresh(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.URL.Path == "/token" {
			_, _ = w.Write([]byte(`{"access_token":"ms-new","refresh_token":"ms-ref-2"}`))
			return
		}
		if r.Header.Get("Authorization") != "Bearer ms-tok" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		_, _ = w.Write([]byte(`{"value":[{"id":"oe-1","subject":"All Hands","location":{"displayName":"Teams"},"start":{"dateTime":"2026-12-14T14:00:00Z"},"end":{"dateTime":"2026-12-14T15:00:00Z"}}],"@odata.deltaLink":"https://graph.microsoft.com/v1.0/me/calendarView/delta?tok=1"}`))
	}))
	defer srv.Close()

	p := NewOutlookSyncProvider("cid", "csec", srv.Client())
	p.SetEndpoints(srv.URL, srv.URL+"/token")

	res, err := p.FetchEvents(context.Background(), `{"access_token":"ms-tok","refresh_token":"ms-ref"}`, "", "", time.Now(), time.Now().Add(24*time.Hour))
	if err != nil {
		t.Fatalf("FetchEvents falhou: %v", err)
	}
	if len(res.Items) != 1 || res.Items[0].Title != "All Hands" || res.NewSyncToken == "" {
		t.Fatalf("resultado inesperado: %#v", res)
	}

	newCreds, err := p.RefreshToken(context.Background(), `{"access_token":"ms-tok","refresh_token":"ms-ref"}`)
	if err != nil {
		t.Fatalf("RefreshToken falhou: %v", err)
	}
	var parsed outlookCreds
	if err := json.Unmarshal([]byte(newCreds), &parsed); err != nil || parsed.AccessToken != "ms-new" {
		t.Fatalf("credenciais renovadas inesperadas: %s", newCreds)
	}
}
