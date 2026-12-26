package database

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestR2UploaderSignsAndUploadsSnapshot(t *testing.T) {
	var gotAuth, gotPath, gotMethod string
	var gotBody []byte
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotMethod = r.Method
		gotPath = r.URL.Path
		gotAuth = r.Header.Get("Authorization")
		buf := make([]byte, r.ContentLength)
		_, _ = r.Body.Read(buf)
		gotBody = buf
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	file := filepath.Join(t.TempDir(), "snap.db.enc")
	want := []byte("VITOBKP1-encrypted-data")
	if err := os.WriteFile(file, want, 0600); err != nil {
		t.Fatal(err)
	}

	up := NewR2Uploader(R2UploaderConfig{
		Endpoint:        srv.URL,
		Bucket:          "vito-backups",
		AccessKeyID:     "AKTEST",
		SecretAccessKey: "SKTEST",
		Prefix:          "pi",
	})
	if err := up.UploadFile(context.Background(), file); err != nil {
		t.Fatalf("UploadFile falhou: %v", err)
	}
	if gotMethod != http.MethodPut || gotPath != "/vito-backups/pi/snap.db.enc" {
		t.Fatalf("requisição inesperada: %s %s", gotMethod, gotPath)
	}
	if !strings.HasPrefix(gotAuth, "AWS4-HMAC-SHA256 Credential=AKTEST/") {
		t.Fatalf("header Authorization inválido: %s", gotAuth)
	}
	if string(gotBody) != string(want) {
		t.Fatalf("body inesperado: %q", string(gotBody))
	}
}
