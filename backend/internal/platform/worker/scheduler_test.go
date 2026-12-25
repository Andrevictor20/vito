package worker

import (
	"context"
	"sync/atomic"
	"testing"
	"time"
)

func TestScheduler_EnforcesConcurrencyAndGracefulStop(t *testing.T) {
	s := NewScheduler(1)
	var active atomic.Int32
	var maxSeen atomic.Int32
	var runs atomic.Int32

	jobFn := func(ctx context.Context) {
		cur := active.Add(1)
		for {
			prev := maxSeen.Load()
			if cur <= prev || maxSeen.CompareAndSwap(prev, cur) {
				break
			}
		}
		runs.Add(1)
		select {
		case <-time.After(15 * time.Millisecond):
		case <-ctx.Done():
		}
		active.Add(-1)
	}

	s.Register(JobSpec{Name: "job-a", Interval: 20 * time.Millisecond, RunImmediately: true, Fn: jobFn})
	s.Register(JobSpec{Name: "job-b", Interval: 20 * time.Millisecond, RunImmediately: true, Fn: jobFn})

	s.Start(context.Background())
	time.Sleep(60 * time.Millisecond)

	if err := s.Stop(2 * time.Second); err != nil {
		t.Fatalf("Scheduler.Stop failed: %v", err)
	}
	if runs.Load() < 2 {
		t.Fatalf("expected at least 2 runs, got %d", runs.Load())
	}
	if maxSeen.Load() > 1 {
		t.Fatalf("expected max concurrency 1, got %d", maxSeen.Load())
	}
}

func TestDeterministicJitter_Bounds(t *testing.T) {
	base := 100 * time.Second
	for _, name := range []string{"backup", "retention", "optimize", "briefing"} {
		got := deterministicJitter(name, base)
		if got < 90*time.Second || got > 110*time.Second {
			t.Fatalf("jitter out of bounds for %s: %v", name, got)
		}
	}
}
