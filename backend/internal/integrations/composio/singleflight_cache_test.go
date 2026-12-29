package composio

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestListConnectedAccounts_SingleflightCacheAndInvalidate(t *testing.T) {
	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		time.Sleep(40 * time.Millisecond)
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"items": []ConnectedAccount{
				{ID: "acc_1", UserID: "user_1", Status: "ACTIVE", ToolkitSlug: "gmail"},
			},
			"next_cursor": "",
		})
	}))
	defer srv.Close()

	client := NewClient("test-api-key", srv.Client())
	client.SetBaseURL(srv.URL)

	const goroutines = 10
	var wg sync.WaitGroup
	errs := make(chan error, goroutines)
	for i := 0; i < goroutines; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			accs, err := client.ListConnectedAccounts(context.Background(), "user_1")
			if err != nil {
				errs <- err
				return
			}
			if len(accs) != 1 || accs[0].ID != "acc_1" {
				t.Errorf("esperava 1 conta acc_1, obtive %+v", accs)
			}
			// Mutação no slice retornado não deve corromper o cache.
			accs[0].ID = "mutated"
		}()
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		t.Fatalf("erro inesperado: %v", err)
	}
	if got := hits.Load(); got != 1 {
		t.Fatalf("esperava apenas 1 request HTTP via singleflight, obtive %d", got)
	}

	// 2ª chamada dentro de 60s deve bater no cache e preservar valor original.
	cached, err := client.ListConnectedAccounts(context.Background(), "user_1")
	if err != nil {
		t.Fatalf("erro na chamada cacheada: %v", err)
	}
	if len(cached) != 1 || cached[0].ID != "acc_1" {
		t.Fatalf("cache corrompido ou inesperado: %+v", cached)
	}
	if got := hits.Load(); got != 1 {
		t.Fatalf("2ª chamada deveria usar cache, hits=%d", got)
	}

	// Invalidação deve forçar novo fetch.
	client.InvalidateConnectedAccounts("user_1")
	if _, err := client.ListConnectedAccounts(context.Background(), "user_1"); err != nil {
		t.Fatalf("erro após invalidação: %v", err)
	}
	if got := hits.Load(); got != 2 {
		t.Fatalf("esperava 2 requests HTTP após invalidação, obtive %d", got)
	}
}
