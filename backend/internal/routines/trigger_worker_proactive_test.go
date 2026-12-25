package routines_test

import (
	"context"
	"testing"
	"time"
)

func TestTriggerWorker_ProactiveNotifierCalledOnNotify(t *testing.T) {
	_, _, w := gateFixture(`{"condition_met":true,"confidence":95,"urgency":"normal"}`, nil)

	var gotUser, gotTrigger, gotMsg string
	called := 0
	w.SetProactiveNotifier(func(_ context.Context, userID, triggerID, _, message string) error {
		called++
		gotUser = userID
		gotTrigger = triggerID
		gotMsg = message
		return nil
	})

	count, err := w.CheckAndEvaluateTriggers(time.Now())
	if err != nil {
		t.Fatalf("erro inesperado: %v", err)
	}
	if count != 1 {
		t.Fatalf("esperava 1 avaliação, obteve %d", count)
	}
	if called != 1 {
		t.Fatalf("esperava proactiveNotifier chamado 1 vez, obteve %d", called)
	}
	if gotUser != "user-1" || gotTrigger == "" || gotMsg == "" {
		t.Fatalf("dados inesperados no notifier: user=%q trigger=%q msg=%q", gotUser, gotTrigger, gotMsg)
	}
}

func TestTriggerWorker_ProactiveNotifierSuppressedWhenGateBlocks(t *testing.T) {
	_, _, w := gateFixture(`{"condition_met":false,"confidence":20,"urgency":"normal"}`, nil)

	called := 0
	w.SetProactiveNotifier(func(_ context.Context, _, _, _, _ string) error {
		called++
		return nil
	})

	if _, err := w.CheckAndEvaluateTriggers(time.Now()); err != nil {
		t.Fatalf("erro inesperado: %v", err)
	}
	if called != 0 {
		t.Fatalf("notifier não deve ser chamado quando gate bloqueia; chamadas=%d", called)
	}
}
