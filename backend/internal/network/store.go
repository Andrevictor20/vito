package network

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/platform/database"
)

// Store persiste perfis @handle, conexões assimétricas e convites na Rede Vito.
type Store struct {
	readDB  *sql.DB
	writeDB *sql.DB
}

// NewStore cria o Store usando dual-pool ReadDB/WriteDB (ou o mesmo db).
func NewStore(readDB, writeDB *sql.DB) *Store {
	if readDB == nil {
		readDB = writeDB
	}
	return &Store{readDB: readDB, writeDB: writeDB}
}

func (s *Store) execWrite(ctx context.Context, query string, args ...any) error {
	if q := database.DefaultWriterQueue(); q != nil {
		return q.Execute(ctx, func() error {
			_, err := s.writeDB.ExecContext(ctx, query, args...)
			return err
		})
	}
	_, err := s.writeDB.ExecContext(ctx, query, args...)
	return err
}

func canonicalPair(u1, u2 string) (string, string) {
	if u1 < u2 {
		return u1, u2
	}
	return u2, u1
}

func (s *Store) resolveAvatarURL(ctx context.Context, userID, storedURL string) string {
	if trimmed := strings.TrimSpace(storedURL); trimmed != "" {
		return trimmed
	}
	var updatedAt time.Time
	if err := s.readDB.QueryRowContext(ctx, `SELECT updated_at FROM user_avatars WHERE user_id = ?`, userID).Scan(&updatedAt); err == nil {
		return fmt.Sprintf("/api/v1/public/avatars/%s?v=%d", userID, updatedAt.Unix())
	}
	return ""
}

// EnsureProfile garante que o usuário tenha um @handle único derivado do e-mail.
func (s *Store) EnsureProfile(ctx context.Context, userID, email, displayName, avatarURL string) (*UserProfile, error) {
	if strings.TrimSpace(userID) == "" {
		return nil, ErrInvalidHandle
	}
	existing, err := s.GetProfile(ctx, userID)
	if err == nil && existing != nil {
		return existing, nil
	}
	if email == "" || displayName == "" {
		var dbEmail, dbName string
		_ = s.readDB.QueryRowContext(ctx, `SELECT email, name FROM users WHERE id = ?`, userID).Scan(&dbEmail, &dbName)
		if email == "" {
			email = dbEmail
		}
		if displayName == "" {
			displayName = dbName
		}
	}
	if displayName == "" {
		displayName = "Usuário Vito"
	}
	avatarURL = s.resolveAvatarURL(ctx, userID, avatarURL)

	handle := PickUniqueHandle(email, func(norm string) bool {
		var dummy string
		return s.readDB.QueryRowContext(ctx, `SELECT user_id FROM user_profiles WHERE handle_normalized = ?`, norm).Scan(&dummy) == nil
	})
	now := time.Now().UTC().Format(time.RFC3339)
	if err := s.execWrite(ctx, `
		INSERT OR IGNORE INTO user_profiles
		(user_id, handle, handle_normalized, display_name, avatar_url, discoverable_by, public_booking_enabled, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, 0, ?)
	`, userID, handle, handle, displayName, avatarURL, DiscoverHandleOnly, now); err != nil {
		return nil, err
	}
	return s.GetProfile(ctx, userID)
}

// GetProfile retorna o perfil @handle do usuário.
func (s *Store) GetProfile(ctx context.Context, userID string) (*UserProfile, error) {
	var p UserProfile
	var avatar sql.NullString
	var pub int
	err := s.readDB.QueryRowContext(ctx, `
		SELECT user_id, handle, handle_normalized, display_name, avatar_url, discoverable_by, public_booking_enabled, updated_at
		FROM user_profiles WHERE user_id = ?
	`, userID).Scan(&p.UserID, &p.Handle, &p.HandleNormalized, &p.DisplayName, &avatar, &p.DiscoverableBy, &pub, &p.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	p.AvatarURL = s.resolveAvatarURL(ctx, p.UserID, avatar.String)
	p.PublicBookingEnabled = pub == 1
	return &p, nil
}

// GetProfileByHandle busca exatamente por @handle normalizado.
func (s *Store) GetProfileByHandle(ctx context.Context, rawHandle string) (*UserProfile, error) {
	norm := NormalizeHandle(rawHandle)
	if norm == "" {
		return nil, nil
	}
	var p UserProfile
	var avatar sql.NullString
	var pub int
	err := s.readDB.QueryRowContext(ctx, `
		SELECT user_id, handle, handle_normalized, display_name, avatar_url, discoverable_by, public_booking_enabled, updated_at
		FROM user_profiles WHERE handle_normalized = ?
	`, norm).Scan(&p.UserID, &p.Handle, &p.HandleNormalized, &p.DisplayName, &avatar, &p.DiscoverableBy, &pub, &p.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	p.AvatarURL = s.resolveAvatarURL(ctx, p.UserID, avatar.String)
	p.PublicBookingEnabled = pub == 1
	return &p, nil
}

// UpdateProfile atualiza handle, nome, descoberta e booking público.
func (s *Store) UpdateProfile(ctx context.Context, userID string, rawHandle, displayName, discoverableBy string, publicBooking *bool) (*UserProfile, error) {
	cur, err := s.EnsureProfile(ctx, userID, "", "", "")
	if err != nil {
		return nil, err
	}
	newHandle := cur.HandleNormalized
	if strings.TrimSpace(rawHandle) != "" {
		valid, err := ValidateHandle(rawHandle)
		if err != nil {
			return nil, err
		}
		if valid != cur.HandleNormalized {
			var owner string
			if err := s.readDB.QueryRowContext(ctx, `SELECT user_id FROM user_profiles WHERE handle_normalized = ?`, valid).Scan(&owner); err == nil && owner != userID {
				return nil, ErrHandleTaken
			}
			newHandle = valid
		}
	}
	if strings.TrimSpace(displayName) == "" {
		displayName = cur.DisplayName
	}
	if discoverableBy != DiscoverHandleOnly && discoverableBy != DiscoverContactsHash && discoverableBy != DiscoverLinkOnly {
		discoverableBy = cur.DiscoverableBy
	}
	pub := 0
	if cur.PublicBookingEnabled {
		pub = 1
	}
	if publicBooking != nil {
		if *publicBooking {
			pub = 1
		} else {
			pub = 0
		}
	}
	now := time.Now().UTC().Format(time.RFC3339)
	if err := s.execWrite(ctx, `
		UPDATE user_profiles
		SET handle = ?, handle_normalized = ?, display_name = ?, discoverable_by = ?, public_booking_enabled = ?, updated_at = ?
		WHERE user_id = ?
	`, newHandle, newHandle, strings.TrimSpace(displayName), discoverableBy, pub, now, userID); err != nil {
		return nil, err
	}
	return s.GetProfile(ctx, userID)
}

// RequestConnection cria ou auto-aceita convite cruzado (ordenação canônica user_a < user_b).
func (s *Store) RequestConnection(ctx context.Context, fromUserID, toUserID, tier string) (*ConnectionView, error) {
	if fromUserID == toUserID {
		return nil, ErrSelfConnection
	}
	if !IsValidTier(tier) {
		tier = TierFriend
	}
	userA, userB := canonicalPair(fromUserID, toUserID)
	now := time.Now().UTC()
	nowStr := now.Format(time.RFC3339)
	polBytes, _ := json.Marshal(DefaultPolicyForTier(tier))

	var existingID, status, initBy, blockedBy string
	var updatedAtStr string
	err := s.readDB.QueryRowContext(ctx, `
		SELECT id, status, initiated_by, COALESCE(blocked_by, ''), updated_at
		FROM vito_connections WHERE user_a = ? AND user_b = ?
	`, userA, userB).Scan(&existingID, &status, &initBy, &blockedBy, &updatedAtStr)

	if err == nil {
		switch status {
		case StatusBlocked:
			return nil, ErrBlocked
		case StatusAccepted:
			return s.getConnectionView(ctx, fromUserID, existingID)
		case StatusPending:
			if initBy != fromUserID {
				// Convite cruzado: auto-aceita!
				tierCol, polCol := "tier_a_to_b", "policy_a_json"
				if fromUserID == userB {
					tierCol, polCol = "tier_b_to_a", "policy_b_json"
				}
				if err := s.execWrite(ctx, `
					UPDATE vito_connections SET status = ?, `+tierCol+` = ?, `+polCol+` = ?, updated_at = ?
					WHERE id = ?
				`, StatusAccepted, tier, string(polBytes), nowStr, existingID); err != nil {
					return nil, err
				}
				_ = s.bridgeAcceptedProfiles(ctx, userA, userB)
			}
			return s.getConnectionView(ctx, fromUserID, existingID)
		case StatusDeclined:
			if upd, perr := time.Parse(time.RFC3339, updatedAtStr); perr == nil && now.Sub(upd) < DeclineCooldown {
				return nil, ErrDeclineCooldown
			}
			tierCol, polCol := "tier_a_to_b", "policy_a_json"
			if fromUserID == userB {
				tierCol, polCol = "tier_b_to_a", "policy_b_json"
			}
			if err := s.execWrite(ctx, `
				UPDATE vito_connections SET status = ?, initiated_by = ?, `+tierCol+` = ?, `+polCol+` = ?, updated_at = ?
				WHERE id = ?
			`, StatusPending, fromUserID, tier, string(polBytes), nowStr, existingID); err != nil {
				return nil, err
			}
			return s.getConnectionView(ctx, fromUserID, existingID)
		}
	} else if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}

	id := uuid.NewString()
	tierA, tierB := TierFriend, TierFriend
	polA, _ := json.Marshal(DefaultPolicyForTier(TierFriend))
	polB := polA
	if fromUserID == userA {
		tierA, polA = tier, polBytes
	} else {
		tierB, polB = tier, polBytes
	}
	if err := s.execWrite(ctx, `
		INSERT INTO vito_connections
		(id, user_a, user_b, initiated_by, status, tier_a_to_b, tier_b_to_a, policy_a_json, policy_b_json, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`, id, userA, userB, fromUserID, StatusPending, tierA, tierB, string(polA), string(polB), nowStr, nowStr); err != nil {
		return nil, err
	}
	return s.getConnectionView(ctx, fromUserID, id)
}

// RespondConnection aceita, recusa ou bloqueia uma conexão.
func (s *Store) RespondConnection(ctx context.Context, userID, connID, action, tier string) (*ConnectionView, error) {
	if !IsValidTier(tier) {
		tier = TierFriend
	}
	var userA, userB, status, initBy string
	err := s.readDB.QueryRowContext(ctx, `
		SELECT user_a, user_b, status, initiated_by FROM vito_connections WHERE id = ?
	`, connID).Scan(&userA, &userB, &status, &initBy)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if userID != userA && userID != userB {
		return nil, ErrForbidden
	}
	nowStr := time.Now().UTC().Format(time.RFC3339)
	tierCol, polCol := "tier_a_to_b", "policy_a_json"
	if userID == userB {
		tierCol, polCol = "tier_b_to_a", "policy_b_json"
	}
	polBytes, _ := json.Marshal(DefaultPolicyForTier(tier))

	switch strings.ToLower(strings.TrimSpace(action)) {
	case "accept":
		if status == StatusBlocked {
			return nil, ErrBlocked
		}
		if err := s.execWrite(ctx, `
			UPDATE vito_connections SET status = ?, `+tierCol+` = ?, `+polCol+` = ?, updated_at = ? WHERE id = ?
		`, StatusAccepted, tier, string(polBytes), nowStr, connID); err != nil {
			return nil, err
		}
		_ = s.bridgeAcceptedProfiles(ctx, userA, userB)
	case "decline":
		if err := s.execWrite(ctx, `
			UPDATE vito_connections SET status = ?, updated_at = ? WHERE id = ?
		`, StatusDeclined, nowStr, connID); err != nil {
			return nil, err
		}
	case "block":
		if err := s.execWrite(ctx, `
			UPDATE vito_connections SET status = ?, blocked_by = ?, updated_at = ? WHERE id = ?
		`, StatusBlocked, userID, nowStr, connID); err != nil {
			return nil, err
		}
	default:
		return nil, ErrForbidden
	}
	return s.getConnectionView(ctx, userID, connID)
}

// UpdateConnectionTier altera o preset assimétrico do usuário autenticado nessa conexão.
func (s *Store) UpdateConnectionTier(ctx context.Context, userID, connID, tier string) (*ConnectionView, error) {
	if !IsValidTier(tier) {
		return nil, ErrForbidden
	}
	var userA, userB string
	if err := s.readDB.QueryRowContext(ctx, `SELECT user_a, user_b FROM vito_connections WHERE id = ?`, connID).Scan(&userA, &userB); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	if userID != userA && userID != userB {
		return nil, ErrForbidden
	}
	tierCol, polCol := "tier_a_to_b", "policy_a_json"
	if userID == userB {
		tierCol, polCol = "tier_b_to_a", "policy_b_json"
	}
	polBytes, _ := json.Marshal(DefaultPolicyForTier(tier))
	nowStr := time.Now().UTC().Format(time.RFC3339)
	if err := s.execWrite(ctx, `
		UPDATE vito_connections SET `+tierCol+` = ?, `+polCol+` = ?, updated_at = ? WHERE id = ?
	`, tier, string(polBytes), nowStr, connID); err != nil {
		return nil, err
	}
	return s.getConnectionView(ctx, userID, connID)
}

// RemoveConnection remove a amizade e limpa o vínculo person_identities (channel='vito') de ambos.
func (s *Store) RemoveConnection(ctx context.Context, userID, connID string) error {
	var userA, userB string
	err := s.readDB.QueryRowContext(ctx, `
		SELECT user_a, user_b FROM vito_connections WHERE id = ?
	`, connID).Scan(&userA, &userB)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if userID != userA && userID != userB {
		return ErrForbidden
	}
	if err := s.execWrite(ctx, `DELETE FROM vito_connections WHERE id = ?`, connID); err != nil {
		return err
	}
	_ = s.execWrite(ctx, `DELETE FROM person_identities WHERE user_id = ? AND channel = 'vito' AND external_id = ?`, userA, userB)
	_ = s.execWrite(ctx, `DELETE FROM person_identities WHERE user_id = ? AND channel = 'vito' AND external_id = ?`, userB, userA)
	return nil
}

// ListConnections retorna todas as conexões aceitas e pendentes (bloqueios invisíveis para o bloqueado).
func (s *Store) ListConnections(ctx context.Context, userID string) ([]ConnectionView, error) {
	rows, err := s.readDB.QueryContext(ctx, `
		SELECT id, user_a, user_b, initiated_by, status, COALESCE(blocked_by,''),
		       tier_a_to_b, tier_b_to_a, policy_a_json, policy_b_json, created_at, updated_at
		FROM vito_connections
		WHERE (user_a = ? OR user_b = ?)
		  AND status IN ('pending', 'accepted')
		ORDER BY updated_at DESC
	`, userID, userID)
	if err != nil {
		return nil, err
	}

	type rawConn struct {
		id, uA, uB, initBy, status, blockedBy, tA, tB, pA, pB, created, updated string
	}
	raws := make([]rawConn, 0)
	for rows.Next() {
		var rc rawConn
		if err := rows.Scan(&rc.id, &rc.uA, &rc.uB, &rc.initBy, &rc.status, &rc.blockedBy, &rc.tA, &rc.tB, &rc.pA, &rc.pB, &rc.created, &rc.updated); err != nil {
			continue
		}
		raws = append(raws, rc)
	}
	rowsErr := rows.Err()
	_ = rows.Close()
	if rowsErr != nil {
		return nil, rowsErr
	}

	// Fecha rows antes de consultar perfis para evitar deadlock em pool readDB limitado (DB_READ_CONNS).
	out := make([]ConnectionView, 0, len(raws))
	for _, rc := range raws {
		peerID, myTier, myPolStr := rc.uB, rc.tA, rc.pA
		if userID == rc.uB {
			peerID, myTier, myPolStr = rc.uA, rc.tB, rc.pB
		}
		var pol ConnectionPolicy
		if err := json.Unmarshal([]byte(myPolStr), &pol); err != nil || myPolStr == "{}" {
			pol = DefaultPolicyForTier(myTier)
		}
		peer, _ := s.GetProfile(ctx, peerID)
		view := ConnectionView{
			ID:            rc.id,
			PeerUserID:    peerID,
			InitiatedByMe: rc.initBy == userID,
			Status:        rc.status,
			MyTier:        myTier,
			MyPolicy:      pol,
			CreatedAt:     rc.created,
			UpdatedAt:     rc.updated,
		}
		if peer != nil {
			view.PeerHandle = peer.HandleNormalized
			view.PeerName = peer.DisplayName
			view.PeerAvatarURL = peer.AvatarURL
		}
		out = append(out, view)
	}
	return out, nil
}

func (s *Store) getConnectionView(ctx context.Context, userID, connID string) (*ConnectionView, error) {
	items, err := s.ListConnections(ctx, userID)
	if err == nil {
		for i := range items {
			if items[i].ID == connID {
				return &items[i], nil
			}
		}
	}
	return &ConnectionView{ID: connID}, nil
}
