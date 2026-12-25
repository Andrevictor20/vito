package runtime

import (
	"context"
	"testing"
	"time"
)

func TestInMemPubSubBroker(t *testing.T) {
	b := NewInMemPubSubBroker()
	ctx := context.Background()
	ch, unsub := b.Subscribe(ctx, "block.updated")
	defer unsub()

	if err := b.Publish(ctx, "block.updated", []byte("ok")); err != nil {
		t.Fatalf("Publish error: %v", err)
	}
	select {
	case msg := <-ch:
		if string(msg) != "ok" {
			t.Fatalf("got %q, want ok", msg)
		}
	case <-time.After(time.Second):
		t.Fatalf("timed out waiting for pubsub message")
	}
}

func TestInMemRateLimiterStore(t *testing.T) {
	s := NewInMemRateLimiterStore(100)
	now := time.Date(2026, 12, 25, 12, 0, 0, 0, time.UTC)
	s.now = func() time.Time { return now }

	ctx := context.Background()
	for i := 0; i < 2; i++ {
		allowed, _, err := s.Allow(ctx, "u1:/chat", 2, time.Minute)
		if err != nil || !allowed {
			t.Fatalf("attempt %d should be allowed: %v %v", i, allowed, err)
		}
	}
	allowed, _, _ := s.Allow(ctx, "u1:/chat", 2, time.Minute)
	if allowed {
		t.Fatalf("3rd attempt should be blocked")
	}
	now = now.Add(61 * time.Second)
	allowed, _, _ = s.Allow(ctx, "u1:/chat", 2, time.Minute)
	if !allowed {
		t.Fatalf("should reset after window")
	}
}

func TestInMemTurnBufferStore(t *testing.T) {
	b := NewInMemTurnBufferStore(10, 3, time.Minute)
	ctx := context.Background()
	_ = b.Append(ctx, "t1", 1, []byte("a"))
	_ = b.Append(ctx, "t1", 2, []byte("b"))
	_ = b.Append(ctx, "t1", 3, []byte("c"))
	_ = b.Append(ctx, "t1", 4, []byte("d"))

	got, err := b.ReadSince(ctx, "t1", 2)
	if err != nil || len(got) != 2 || string(got[0]) != "c" || string(got[1]) != "d" {
		t.Fatalf("unexpected ReadSince result: %q %v", got, err)
	}
}

func TestInMemDistributedLock(t *testing.T) {
	l := NewInMemDistributedLock()
	ctx := context.Background()
	rel, ok, err := l.Acquire(ctx, "cron:briefing", time.Minute)
	if err != nil || !ok {
		t.Fatalf("expected lock acquire: %v %v", ok, err)
	}
	_, ok2, _ := l.Acquire(ctx, "cron:briefing", time.Minute)
	if ok2 {
		t.Fatalf("expected second acquire to fail")
	}
	rel()
	rel3, ok3, _ := l.Acquire(ctx, "cron:briefing", time.Minute)
	if !ok3 {
		t.Fatalf("expected acquire after release")
	}
	rel3()
}
