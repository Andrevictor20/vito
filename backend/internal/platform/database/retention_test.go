package database

import (
	"context"
	"path/filepath"
	"testing"
	"time"
)

func TestRunRetention_DeletesExpiredRowsOnly(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "retention.db")
	pair, err := OpenPair(dbPath)
	if err != nil {
		t.Fatalf("OpenPair failed: %v", err)
	}
	defer func() { _ = pair.Close() }()

	oldTS := time.Now().UTC().AddDate(0, 0, -45).Format("2006-01-02 15:04:05")
	freshTS := time.Now().UTC().AddDate(0, 0, -2).Format("2006-01-02 15:04:05")

	// Seed usuário base para FKs.
	if _, err := pair.Write.Exec(`INSERT INTO users (id, email, name, password_hash, created_at, updated_at) VALUES ('u1', 'u@test.com', 'U', 'h', datetime('now'), datetime('now'))`); err != nil {
		t.Fatalf("seed user: %v", err)
	}
	// Seed ai_traces antigo e recente.
	if _, err := pair.Write.Exec(
		`INSERT INTO ai_traces (id, provider_name, model_name, created_at) VALUES ('t-old', 'p', 'm', ?), ('t-new', 'p', 'm', ?)`,
		oldTS, freshTS,
	); err != nil {
		t.Fatalf("seed ai_traces: %v", err)
	}
	// Seed notifications lida antiga e não lida antiga (não lida deve permanecer).
	if _, err := pair.Write.Exec(
		`INSERT INTO user_notifications (id, user_id, title, is_unread, is_dismissed, created_at) VALUES ('n-read-old', 'u1', 'Old Read', 0, 0, ?), ('n-unread-old', 'u1', 'Old Unread', 1, 0, ?)`,
		oldTS, oldTS,
	); err != nil {
		t.Fatalf("seed user_notifications: %v", err)
	}
	// Seed OTP expirado e válido.
	if _, err := pair.Write.Exec(
		`INSERT INTO whatsapp_auth_otps (phone, otp_hash, expires_at) VALUES ('5511999999999', 'h1', ?), ('5511888888888', 'h2', ?)`,
		oldTS, time.Now().UTC().Add(10*time.Minute).Format("2006-01-02 15:04:05"),
	); err != nil {
		t.Fatalf("seed otps: %v", err)
	}

	report, err := RunRetention(context.Background(), pair.Write, DefaultRetentionPolicy())
	if err != nil {
		t.Fatalf("RunRetention failed: %v", err)
	}
	if report.AITracesDeleted != 1 {
		t.Fatalf("expected 1 ai_trace deleted, got %d", report.AITracesDeleted)
	}
	if report.NotificationsDeleted != 1 {
		t.Fatalf("expected 1 read notification deleted, got %d", report.NotificationsDeleted)
	}
	if report.ExpiredOTPsDeleted != 1 {
		t.Fatalf("expected 1 expired otp deleted, got %d", report.ExpiredOTPsDeleted)
	}

	var remainingUnread int
	if err := pair.Read.QueryRow(`SELECT COUNT(*) FROM user_notifications WHERE id='n-unread-old'`).Scan(&remainingUnread); err != nil {
		t.Fatalf("count unread: %v", err)
	}
	if remainingUnread != 1 {
		t.Fatalf("expected unread notification to be preserved, got %d", remainingUnread)
	}
}
