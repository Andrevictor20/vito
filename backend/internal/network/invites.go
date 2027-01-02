package network

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strings"
	"time"
)

// CreateInvite gera um token único de convite com hash SHA-256 armazenado em friend_invites.
func (s *Store) CreateInvite(ctx context.Context, creatorID, tier string, maxUses int, ttl time.Duration) (*FriendInvite, error) {
	if !IsValidTier(tier) {
		tier = TierFriend
	}
	if maxUses <= 0 {
		maxUses = 1
	}
	if ttl <= 0 {
		ttl = 7 * 24 * time.Hour
	}
	rawBytes := make([]byte, 18)
	if _, err := rand.Read(rawBytes); err != nil {
		return nil, err
	}
	token := hex.EncodeToString(rawBytes)
	hash := sha256Hex(token)
	now := time.Now().UTC()
	exp := now.Add(ttl).Format(time.RFC3339)
	if err := s.execWrite(ctx, `
		INSERT INTO friend_invites (token_hash, creator_user_id, default_tier, max_uses, uses_count, expires_at, created_at)
		VALUES (?, ?, ?, ?, 0, ?, ?)
	`, hash, creatorID, tier, maxUses, exp, now.Format(time.RFC3339)); err != nil {
		return nil, err
	}
	return &FriendInvite{Token: token, DefaultTier: tier, MaxUses: maxUses, ExpiresAt: exp}, nil
}

// AcceptInvite consome um token de convite e estabelece conexão aceita.
func (s *Store) AcceptInvite(ctx context.Context, userID, token string) (*ConnectionView, error) {
	hash := sha256Hex(strings.TrimSpace(token))
	var creatorID, tier, expStr string
	var maxUses, usesCount int
	err := s.readDB.QueryRowContext(ctx, `
		SELECT creator_user_id, default_tier, max_uses, uses_count, expires_at
		FROM friend_invites WHERE token_hash = ?
	`, hash).Scan(&creatorID, &tier, &maxUses, &usesCount, &expStr)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrInviteInvalid
	}
	if err != nil {
		return nil, err
	}
	if exp, perr := time.Parse(time.RFC3339, expStr); perr == nil && time.Now().UTC().After(exp) {
		return nil, ErrInviteInvalid
	}
	if usesCount >= maxUses || creatorID == userID {
		return nil, ErrInviteInvalid
	}
	conn, err := s.RequestConnection(ctx, creatorID, userID, tier)
	if err != nil {
		return nil, err
	}
	accepted, err := s.RespondConnection(ctx, userID, conn.ID, "accept", TierFriend)
	if err != nil {
		return nil, err
	}
	_ = s.execWrite(ctx, `UPDATE friend_invites SET uses_count = uses_count + 1 WHERE token_hash = ?`, hash)
	return accepted, nil
}

// MatchContactHashes faz matching opt-in por SHA-256 de e-mail ou telefone normalizado.
func (s *Store) MatchContactHashes(ctx context.Context, userID string, hashes []string) ([]PublicProfileView, error) {
	if len(hashes) == 0 {
		return []PublicProfileView{}, nil
	}
	want := make(map[string]struct{}, len(hashes))
	for _, h := range hashes {
		if len(h) == 64 {
			want[strings.ToLower(h)] = struct{}{}
		}
	}
	rows, err := s.readDB.QueryContext(ctx, `
		SELECT p.user_id, p.handle_normalized, p.display_name, COALESCE(p.avatar_url,''), p.public_booking_enabled, u.email, COALESCE(u.phone,'')
		FROM user_profiles p
		JOIN users u ON u.id = p.user_id
		WHERE p.user_id <> ? AND p.discoverable_by = ?
	`, userID, DiscoverContactsHash)
	if err != nil {
		return nil, err
	}

	type rawMatch struct {
		uid   string
		pv    PublicProfileView
		pub   int
		email string
		phone string
	}
	raws := make([]rawMatch, 0)
	for rows.Next() {
		var rm rawMatch
		if err := rows.Scan(&rm.uid, &rm.pv.Handle, &rm.pv.DisplayName, &rm.pv.AvatarURL, &rm.pub, &rm.email, &rm.phone); err != nil {
			continue
		}
		raws = append(raws, rm)
	}
	rowsErr := rows.Err()
	_ = rows.Close()
	if rowsErr != nil {
		return nil, rowsErr
	}

	out := make([]PublicProfileView, 0)
	for _, rm := range raws {
		_, matchEmail := want[sha256Hex(strings.ToLower(strings.TrimSpace(rm.email)))]
		_, matchPhone := want[sha256Hex(strings.TrimSpace(rm.phone))]
		if matchEmail || (rm.phone != "" && matchPhone) {
			rm.pv.AvatarURL = s.resolveAvatarURL(ctx, rm.uid, rm.pv.AvatarURL)
			rm.pv.PublicBookingEnabled = rm.pub == 1
			out = append(out, rm.pv)
		}
	}
	return out, nil
}

// bridgeAcceptedProfiles grava o vito_user_id em person_identities no grafo people local de ambos.
func (s *Store) bridgeAcceptedProfiles(ctx context.Context, userA, userB string) error {
	pA, _ := s.GetProfile(ctx, userA)
	pB, _ := s.GetProfile(ctx, userB)
	if pA != nil && pB != nil {
		_ = s.upsertVitoIdentity(ctx, userA, userB, pB.HandleNormalized, pB.DisplayName)
		_ = s.upsertVitoIdentity(ctx, userB, userA, pA.HandleNormalized, pA.DisplayName)
	}
	return nil
}

func (s *Store) upsertVitoIdentity(ctx context.Context, ownerID, peerID, peerHandle, peerName string) error {
	var existingPersonID string
	err := s.readDB.QueryRowContext(ctx, `
		SELECT person_id FROM person_identities WHERE user_id = ? AND channel = 'vito' AND external_id = ?
	`, ownerID, peerID).Scan(&existingPersonID)
	if err == nil && existingPersonID != "" {
		return nil
	}
	personID := "person_vito_" + peerID
	aliases, _ := json.Marshal([]string{peerHandle, "@" + peerHandle})
	now := time.Now().UTC().Format(time.RFC3339)
	_ = s.execWrite(ctx, `
		INSERT OR IGNORE INTO people (id, user_id, display_name, aliases_json, relationship, vip_score, preferred_channel, updated_at)
		VALUES (?, ?, ?, ?, 'vito_network', 15, 'vito', ?)
	`, personID, ownerID, peerName, string(aliases), now)
	return s.execWrite(ctx, `
		INSERT OR IGNORE INTO person_identities (person_id, user_id, channel, external_id)
		VALUES (?, ?, 'vito', ?)
	`, personID, ownerID, peerID)
}

// ResolvePeerByNameOrHandle resolve apelido/nome/@handle para uma conexão Vito aceita.
func (s *Store) ResolvePeerByNameOrHandle(ctx context.Context, userID, query string) (*ConnectionView, error) {
	q := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(query), "@"))
	if q == "" {
		return nil, ErrNotFound
	}
	conns, err := s.ListConnections(ctx, userID)
	if err != nil {
		return nil, err
	}
	for i := range conns {
		c := conns[i]
		if c.Status != StatusAccepted {
			continue
		}
		if strings.ToLower(c.PeerHandle) == q || strings.Contains(strings.ToLower(c.PeerName), q) || strings.Contains(strings.ToLower(c.PeerHandle), q) {
			return &c, nil
		}
	}
	return nil, ErrNotFound
}

func sha256Hex(v string) string {
	sum := sha256.Sum256([]byte(v))
	return hex.EncodeToString(sum[:])
}
