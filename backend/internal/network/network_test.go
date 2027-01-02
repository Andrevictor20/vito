package network

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/platform/database"
)

func setupTestDB(t *testing.T) (*Store, func()) {
	t.Helper()
	db, err := database.Open(filepath.Join(t.TempDir(), "net.db"))
	if err != nil {
		t.Fatalf("NewSQLite: %v", err)
	}
	now := time.Now().UTC().Format(time.RFC3339)
	for _, u := range []struct{ id, name, email, phone string }{
		{"u1", "André", "andre.victor+vito@gmail.com", "+5511999990001"},
		{"u2", "André 2", "andrevictor8@gmail.com", "+5511999990002"},
		{"u3", "Carlos", "ab@gmail.com", "+5511999990003"},
	} {
		if _, err := db.Exec(`INSERT INTO users (id, name, email, password_hash, phone, created_at, updated_at) VALUES (?, ?, ?, 'x', ?, ?, ?)`,
			u.id, u.name, u.email, u.phone, now, now); err != nil {
			t.Fatalf("seed user: %v", err)
		}
	}
	return NewStore(db, db), func() { _ = db.Close() }
}

func TestHandleDerivationAndBlocklist(t *testing.T) {
	if got := DeriveHandleBaseFromEmail("Joao.Silva+tag@gmail.com"); got != "joao_silva" {
		t.Fatalf("esperado joao_silva, veio %s", got)
	}
	for _, reserved := range []string{"gmail", "notion", "financas", "vito", "admin", "support"} {
		if _, err := ValidateHandle(reserved); err != ErrReservedHandle {
			t.Fatalf("esperava ErrReservedHandle para @%s, veio %v", reserved, err)
		}
	}

	taken := map[string]bool{"joao_silva": true}
	alt := PickUniqueHandle("joao.silva@gmail.com", func(norm string) bool { return taken[norm] })
	if !strings.HasPrefix(alt, "joao_silva_") || len(alt) > 24 {
		t.Fatalf("handle alternativo inválido: %s", alt)
	}

	shortH := PickUniqueHandle("ab@gmail.com", func(string) bool { return false })
	if len(shortH) < 3 || !strings.HasPrefix(shortH, "ab_") {
		t.Fatalf("handle curto deveria receber sufixo: %s", shortH)
	}
}

func TestCanonicalAutoAcceptCooldownAndBridge(t *testing.T) {
	ctx := context.Background()
	store, cleanup := setupTestDB(t)
	defer cleanup()

	p1, err := store.EnsureProfile(ctx, "u1", "andre.victor+vito@gmail.com", "André", "")
	if err != nil || p1.HandleNormalized != "andre_victor" {
		t.Fatalf("EnsureProfile u1 falhou: %+v err=%v", p1, err)
	}
	p2, err := store.EnsureProfile(ctx, "u2", "andrevictor8@gmail.com", "André 2", "")
	if err != nil || p2.HandleNormalized != "andrevictor8" {
		t.Fatalf("EnsureProfile u2 falhou: %+v err=%v", p2, err)
	}

	// Convites cruzados devem auto-aceitar via ordenação canônica user_a < user_b.
	c1, err := store.RequestConnection(ctx, "u1", "u2", TierWork)
	if err != nil || c1.Status != StatusPending {
		t.Fatalf("request u1->u2 falhou: %+v err=%v", c1, err)
	}
	c2, err := store.RequestConnection(ctx, "u2", "u1", TierInnerCircle)
	if err != nil || c2.Status != StatusAccepted {
		t.Fatalf("esperava auto-aceite no convite cruzado, veio %+v err=%v", c2, err)
	}

	// Resolução por nome/@handle via ponte.
	peer, err := store.ResolvePeerByNameOrHandle(ctx, "u1", "@andrevictor8")
	if err != nil || peer.PeerUserID != "u2" {
		t.Fatalf("ResolvePeerByNameOrHandle falhou: %+v err=%v", peer, err)
	}

	// Recusa + cooldown de 30 dias.
	c3, err := store.RequestConnection(ctx, "u1", "u3", TierFriend)
	if err != nil {
		t.Fatalf("request u1->u3: %v", err)
	}
	if _, err := store.RespondConnection(ctx, "u3", c3.ID, "decline", TierFriend); err != nil {
		t.Fatalf("decline u3: %v", err)
	}
	if _, err := store.RequestConnection(ctx, "u1", "u3", TierFriend); err != ErrDeclineCooldown {
		t.Fatalf("esperava ErrDeclineCooldown, veio %v", err)
	}

	// Matching opt-in por hash SHA-256.
	pub := false
	if _, err := store.UpdateProfile(ctx, "u2", "", "", DiscoverContactsHash, &pub); err != nil {
		t.Fatalf("UpdateProfile u2: %v", err)
	}
	sum := sha256.Sum256([]byte("andrevictor8@gmail.com"))
	matches, err := store.MatchContactHashes(ctx, "u1", []string{hex.EncodeToString(sum[:])})
	if err != nil || len(matches) != 1 || matches[0].Handle != "andrevictor8" {
		t.Fatalf("MatchContactHashes inesperado: %+v err=%v", matches, err)
	}

	// Visibilidade global OFF (link_only) e remoção de amizade.
	if _, err := store.UpdateProfile(ctx, "u2", "", "", DiscoverLinkOnly, &pub); err != nil {
		t.Fatalf("UpdateProfile link_only: %v", err)
	}
	if err := store.RemoveConnection(ctx, "u1", c2.ID); err != nil {
		t.Fatalf("RemoveConnection falhou: %v", err)
	}
	afterList, err := store.ListConnections(ctx, "u1")
	if err != nil || len(afterList) != 0 {
		t.Fatalf("esperava 0 conexões após remover amizade, veio %+v err=%v", afterList, err)
	}
}

func TestAvatarFallbackFromUserAvatarsTable(t *testing.T) {
	ctx := context.Background()
	store, cleanup := setupTestDB(t)
	defer cleanup()

	if _, err := store.EnsureProfile(ctx, "u1", "andre.victor+vito@gmail.com", "André", ""); err != nil {
		t.Fatalf("EnsureProfile u1: %v", err)
	}
	if _, err := store.EnsureProfile(ctx, "u2", "andrevictor8@gmail.com", "André 2", ""); err != nil {
		t.Fatalf("EnsureProfile u2: %v", err)
	}
	// Simula avatar salvo apenas em user_avatars (como ocorreu antes do fix de avatar_handler.go).
	ts := time.Date(2027, 1, 2, 13, 0, 0, 0, time.UTC)
	if _, err := store.writeDB.Exec(`INSERT INTO user_avatars (user_id, content_type, data, updated_at) VALUES (?, ?, ?, ?)`,
		"u2", "image/png", []byte("png"), ts); err != nil {
		t.Fatalf("seed user_avatars: %v", err)
	}
	if _, err := store.RequestConnection(ctx, "u1", "u2", TierFriend); err != nil {
		t.Fatalf("RequestConnection: %v", err)
	}

	p2, err := store.GetProfile(ctx, "u2")
	if err != nil || !strings.HasPrefix(p2.AvatarURL, "/api/v1/public/avatars/u2?v=") {
		t.Fatalf("esperava avatar_url de user_avatars em GetProfile, veio %+v err=%v", p2, err)
	}
	byHandle, err := store.GetProfileByHandle(ctx, "andrevictor8")
	if err != nil || byHandle == nil || !strings.HasPrefix(byHandle.AvatarURL, "/api/v1/public/avatars/u2?v=") {
		t.Fatalf("esperava avatar_url de user_avatars em GetProfileByHandle, veio %+v err=%v", byHandle, err)
	}
	conns, err := store.ListConnections(ctx, "u1")
	if err != nil || len(conns) != 1 || !strings.HasPrefix(conns[0].PeerAvatarURL, "/api/v1/public/avatars/u2?v=") {
		t.Fatalf("esperava peer_avatar_url em ListConnections, veio %+v err=%v", conns, err)
	}
}
