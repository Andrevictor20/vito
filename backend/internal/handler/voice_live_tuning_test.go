package handler

import (
	"strings"
	"testing"
	"time"
)

func TestVoiceLiveTuningSlowDelegateNotice(t *testing.T) {
	if SlowDelegateNoticeThreshold != 1500*time.Millisecond {
		t.Fatalf("threshold = %v, want 1.5s", SlowDelegateNoticeThreshold)
	}
	if SlowDelegateFillerText != "Só um segundo, tô conferindo aqui..." {
		t.Fatalf("filler = %q", SlowDelegateFillerText)
	}
	if ShouldEmitSlowDelegateNotice(1499 * time.Millisecond) {
		t.Fatalf("expected false below threshold")
	}
	if !ShouldEmitSlowDelegateNotice(1500 * time.Millisecond) {
		t.Fatalf("expected true at threshold")
	}
	if !ShouldEmitSlowDelegateNotice(2500 * time.Millisecond) {
		t.Fatalf("expected true above threshold")
	}
}

func TestVoiceLiveTuningCadenceDirective(t *testing.T) {
	directive := BuildGeminiLive2CadenceDirective()
	lower := strings.ToLower(directive)
	for _, token := range []string{"vad", "barge-in", "curtos"} {
		if !strings.Contains(lower, token) {
			t.Fatalf("directive %q missing token %q", directive, token)
		}
	}
}
