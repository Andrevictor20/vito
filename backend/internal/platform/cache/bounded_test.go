package cache

import (
	"fmt"
	"sync"
	"testing"
	"time"
)

func TestBoundedTTL_LRUEviction(t *testing.T) {
	c := NewBoundedTTL[string, int](2, time.Minute)
	c.Set("a", 1)
	c.Set("b", 2)

	// Acessa "a" para torná-lo mais recente; "b" deve ser despejado.
	if v, ok := c.Get("a"); !ok || v != 1 {
		t.Fatalf("expected a=1, got %v %v", v, ok)
	}
	c.Set("c", 3)

	if _, ok := c.Get("b"); ok {
		t.Fatalf("expected b to be evicted")
	}
	if c.Len() != 2 {
		t.Fatalf("expected len 2, got %d", c.Len())
	}
}

func TestBoundedTTL_ExpiryAndPurge(t *testing.T) {
	now := time.Date(2026, 12, 25, 12, 0, 0, 0, time.UTC)
	c := NewBoundedTTL[string, string](10, 10*time.Second)
	c.now = func() time.Time { return now }

	c.Set("short", "v1")
	c.SetWithTTL("long", "v2", time.Minute)

	now = now.Add(15 * time.Second)
	removed := c.PurgeExpired()
	if removed != 1 {
		t.Fatalf("expected 1 purged, got %d", removed)
	}
	if _, ok := c.Get("short"); ok {
		t.Fatalf("expected short to be expired")
	}
	if v, ok := c.Get("long"); !ok || v != "v2" {
		t.Fatalf("expected long=v2, got %q %v", v, ok)
	}
}

func TestBoundedTTL_ConcurrentAccess(t *testing.T) {
	c := NewBoundedTTL[string, int](50, time.Minute)
	var wg sync.WaitGroup
	for g := 0; g < 8; g++ {
		wg.Add(1)
		go func(id int) {
			defer wg.Done()
			for i := 0; i < 100; i++ {
				k := fmt.Sprintf("k-%d-%d", id, i%20)
				c.Set(k, i)
				c.Get(k)
			}
		}(g)
	}
	wg.Wait()
	if c.Len() > 50 {
		t.Fatalf("cache exceeded maxEntries: %d", c.Len())
	}
}
