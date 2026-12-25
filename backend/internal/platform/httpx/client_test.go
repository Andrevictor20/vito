package httpx

import (
	"testing"
	"time"
)

func TestSharedClientsReuseTransport(t *testing.T) {
	def := DefaultClient()
	fast := FastWebhookClient()
	custom := ClientWithTimeout(15 * time.Second)
	stream := StreamClient()

	if def.Transport != SharedTransport() {
		t.Fatalf("DefaultClient must reuse SharedTransport")
	}
	if fast.Transport != SharedTransport() {
		t.Fatalf("FastWebhookClient must reuse SharedTransport")
	}
	if custom.Transport != SharedTransport() {
		t.Fatalf("ClientWithTimeout must reuse SharedTransport")
	}
	if def.Timeout != 30*time.Second {
		t.Fatalf("DefaultClient timeout = %v, want 30s", def.Timeout)
	}
	if fast.Timeout != 10*time.Second {
		t.Fatalf("FastWebhookClient timeout = %v, want 10s", fast.Timeout)
	}
	if stream.Timeout != 0 {
		t.Fatalf("StreamClient timeout = %v, want 0", stream.Timeout)
	}
}
