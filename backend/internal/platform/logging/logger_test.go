package logging

import (
	"bytes"
	"log/slog"
	"strings"
	"testing"
)

func TestSensitiveAttrRedaction(t *testing.T) {
	var buf bytes.Buffer
	h := slog.NewJSONHandler(&buf, &slog.HandlerOptions{
		ReplaceAttr: func(_ []string, a slog.Attr) slog.Attr {
			if isSensitiveAttr(a.Key) {
				return slog.String(a.Key, "[REDACTED]")
			}
			return a
		},
	})
	logger := slog.New(h)
	logger.Info("auth", "user_id", "u1", "api_key", "sk-12345", "access_token", "tok-abc")
	out := buf.String()
	if strings.Contains(out, "sk-12345") || strings.Contains(out, "tok-abc") {
		t.Fatalf("expected secrets redacted, got %s", out)
	}
	if !strings.Contains(out, "[REDACTED]") || !strings.Contains(out, "u1") {
		t.Fatalf("expected [REDACTED] and u1 present, got %s", out)
	}
}
