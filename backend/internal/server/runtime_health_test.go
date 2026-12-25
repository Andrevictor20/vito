package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestHandleRuntimeHealth(t *testing.T) {
	srv := New()
	req := httptest.NewRequest(http.MethodGet, "/api/v1/admin/runtime-health", nil)
	rec := httptest.NewRecorder()
	srv.handleRuntimeHealth(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	var snap runtimeHealthSnapshot
	if err := json.Unmarshal(rec.Body.Bytes(), &snap); err != nil {
		t.Fatalf("invalid json: %v", err)
	}
	if snap.GoGoroutines <= 0 {
		t.Fatalf("expected positive goroutines count, got %d", snap.GoGoroutines)
	}
}
