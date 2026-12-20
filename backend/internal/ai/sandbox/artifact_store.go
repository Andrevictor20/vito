package sandbox

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"html"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/platform/database"
)

// StoredArtifact representa um artefato interativo salvo e compartilhável entre dispositivos.
type StoredArtifact struct {
	ID          string    `json:"id"`
	UserID      string    `json:"user_id"`
	ThreadID    string    `json:"thread_id,omitempty"`
	ShareToken  string    `json:"share_token"`
	Title       string    `json:"title"`
	Kind        string    `json:"kind"`
	Code        string    `json:"code"`
	Description string    `json:"description,omitempty"`
	Version     int       `json:"version"`
	PublicURL   string    `json:"public_url"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

// ArtifactStore persiste artefatos no SQLite e gera URLs públicas acessíveis em qualquer dispositivo.
type ArtifactStore struct {
	db            *sql.DB
	publicBaseURL string
}

// NewArtifactStore instancia o repositório persistente de artefatos.
func NewArtifactStore(db *sql.DB, publicBaseURL string) *ArtifactStore {
	return &ArtifactStore{
		db:            db,
		publicBaseURL: strings.TrimRight(strings.TrimSpace(publicBaseURL), "/"),
	}
}

func (s *ArtifactStore) buildPublicURL(token string) string {
	if token == "" {
		return ""
	}
	if s.publicBaseURL == "" {
		return "/artifacts/" + token
	}
	return s.publicBaseURL + "/artifacts/" + token
}

func generateArtifactToken(numBytes int) (string, error) {
	b := make([]byte, numBytes)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

// SaveArtifact cria ou atualiza um artefato do usuário preservando o share_token em atualizações.
func (s *ArtifactStore) SaveArtifact(ctx context.Context, userID, threadID string, in ArtifactInput) (*StoredArtifact, error) {
	if s == nil || s.db == nil {
		return nil, fmt.Errorf("artifact store não inicializado")
	}
	uid := strings.TrimSpace(userID)
	if uid == "" {
		return nil, fmt.Errorf("user_id obrigatório para salvar artefato")
	}
	title := strings.TrimSpace(in.Title)
	if title == "" {
		return nil, fmt.Errorf("parâmetro 'title' obrigatório")
	}
	code := strings.TrimSpace(in.Code)
	if code == "" {
		return nil, fmt.Errorf("parâmetro 'code' obrigatório")
	}
	if len(code) > maxArtifactBytes {
		return nil, fmt.Errorf("código do artefato excede o limite de 200 KB (%d bytes)", len(code))
	}

	kind := normalizeArtifactKind(in.Kind)
	desc := strings.TrimSpace(in.Description)
	now := time.Now().UTC()

	rawID := strings.TrimSpace(in.ArtifactID)
	var existing *StoredArtifact
	if rawID != "" {
		ex, err := s.GetByID(ctx, rawID, uid)
		if err == nil && ex != nil {
			existing = ex
		}
	}

	var out StoredArtifact
	if existing != nil {
		version := existing.Version + 1
		if in.Version > version {
			version = in.Version
		}
		targetThread := strings.TrimSpace(threadID)
		if targetThread == "" {
			targetThread = existing.ThreadID
		}
		err := database.ExecuteQueuedWrite(ctx, func() error {
			_, qErr := s.db.ExecContext(ctx, `
				UPDATE artifacts
				SET thread_id = ?, title = ?, kind = ?, code = ?, description = ?, version = ?, updated_at = ?
				WHERE id = ? AND user_id = ?`,
				targetThread, title, kind, code, desc, version, now, existing.ID, uid,
			)
			return qErr
		})
		if err != nil {
			return nil, err
		}
		out = StoredArtifact{
			ID:          existing.ID,
			UserID:      uid,
			ThreadID:    targetThread,
			ShareToken:  existing.ShareToken,
			Title:       title,
			Kind:        kind,
			Code:        code,
			Description: desc,
			Version:     version,
			PublicURL:   s.buildPublicURL(existing.ShareToken),
			CreatedAt:   existing.CreatedAt,
			UpdatedAt:   now,
		}
		return &out, nil
	}

	artifactID := rawID
	if artifactID == "" {
		suffix, err := generateArtifactToken(3)
		if err != nil {
			return nil, err
		}
		artifactID = slugifyArtifactID(title) + "-" + suffix
	}
	shareToken, err := generateArtifactToken(16)
	if err != nil {
		return nil, err
	}
	version := in.Version
	if version <= 0 {
		version = 1
	}

	err = database.ExecuteQueuedWrite(ctx, func() error {
		_, qErr := s.db.ExecContext(ctx, `
			INSERT INTO artifacts (id, user_id, thread_id, share_token, title, kind, code, description, version, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			artifactID, uid, strings.TrimSpace(threadID), shareToken, title, kind, code, desc, version, now, now,
		)
		return qErr
	})
	if err != nil {
		return nil, err
	}

	out = StoredArtifact{
		ID:          artifactID,
		UserID:      uid,
		ThreadID:    strings.TrimSpace(threadID),
		ShareToken:  shareToken,
		Title:       title,
		Kind:        kind,
		Code:        code,
		Description: desc,
		Version:     version,
		PublicURL:   s.buildPublicURL(shareToken),
		CreatedAt:   now,
		UpdatedAt:   now,
	}
	return &out, nil
}

// ListByUser lista os artefatos mais recentes pertencentes ao usuário.
func (s *ArtifactStore) ListByUser(ctx context.Context, userID string, limit int) ([]StoredArtifact, error) {
	if s == nil || s.db == nil {
		return []StoredArtifact{}, nil
	}
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	rows, err := s.db.QueryContext(ctx, `
		SELECT id, user_id, COALESCE(thread_id, ''), share_token, title, kind, code, COALESCE(description, ''), version, created_at, updated_at
		FROM artifacts
		WHERE user_id = ?
		ORDER BY updated_at DESC
		LIMIT ?`, strings.TrimSpace(userID), limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]StoredArtifact, 0)
	for rows.Next() {
		var a StoredArtifact
		if err := rows.Scan(&a.ID, &a.UserID, &a.ThreadID, &a.ShareToken, &a.Title, &a.Kind, &a.Code, &a.Description, &a.Version, &a.CreatedAt, &a.UpdatedAt); err != nil {
			return nil, err
		}
		a.PublicURL = s.buildPublicURL(a.ShareToken)
		out = append(out, a)
	}
	return out, rows.Err()
}

// GetByID busca um artefato específico pertencente ao usuário.
func (s *ArtifactStore) GetByID(ctx context.Context, id, userID string) (*StoredArtifact, error) {
	if s == nil || s.db == nil {
		return nil, nil
	}
	var a StoredArtifact
	err := s.db.QueryRowContext(ctx, `
		SELECT id, user_id, COALESCE(thread_id, ''), share_token, title, kind, code, COALESCE(description, ''), version, created_at, updated_at
		FROM artifacts
		WHERE id = ? AND user_id = ?`, strings.TrimSpace(id), strings.TrimSpace(userID),
	).Scan(&a.ID, &a.UserID, &a.ThreadID, &a.ShareToken, &a.Title, &a.Kind, &a.Code, &a.Description, &a.Version, &a.CreatedAt, &a.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	a.PublicURL = s.buildPublicURL(a.ShareToken)
	return &a, nil
}

// GetByShareToken busca um artefato pelo token público de compartilhamento.
func (s *ArtifactStore) GetByShareToken(ctx context.Context, token string) (*StoredArtifact, error) {
	if s == nil || s.db == nil {
		return nil, nil
	}
	var a StoredArtifact
	err := s.db.QueryRowContext(ctx, `
		SELECT id, user_id, COALESCE(thread_id, ''), share_token, title, kind, code, COALESCE(description, ''), version, created_at, updated_at
		FROM artifacts
		WHERE share_token = ?`, strings.TrimSpace(token),
	).Scan(&a.ID, &a.UserID, &a.ThreadID, &a.ShareToken, &a.Title, &a.Kind, &a.Code, &a.Description, &a.Version, &a.CreatedAt, &a.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	a.PublicURL = s.buildPublicURL(a.ShareToken)
	return &a, nil
}

// Delete remove um artefato do usuário.
func (s *ArtifactStore) Delete(ctx context.Context, id, userID string) error {
	if s == nil || s.db == nil {
		return nil
	}
	return database.ExecuteQueuedWrite(ctx, func() error {
		_, err := s.db.ExecContext(ctx, `DELETE FROM artifacts WHERE id = ? AND user_id = ?`, strings.TrimSpace(id), strings.TrimSpace(userID))
		return err
	})
}

// RenderPublicHTML gera o documento HTML completo para visualização direta no navegador.
func RenderPublicHTML(a *StoredArtifact) string {
	if a == nil {
		return ""
	}
	title := html.EscapeString(a.Title)
	trimmed := strings.TrimSpace(a.Code)
	low := strings.ToLower(trimmed)
	switch strings.ToLower(strings.TrimSpace(a.Kind)) {
	case "html":
		if strings.Contains(low, "<!doctype html") || strings.Contains(low, "<html") {
			return trimmed
		}
		return fmt.Sprintf(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>%s</title><style>body{font-family:system-ui,sans-serif;margin:0;padding:16px;background:#fff;color:#0f172a}</style></head><body>%s</body></html>`, title, trimmed)
	case "svg":
		return fmt.Sprintf(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>%s</title><style>html,body{margin:0;height:100%%;display:flex;align-items:center;justify-content:center;background:#fff}svg{max-width:100%%;max-height:100%%}</style></head><body>%s</body></html>`, title, trimmed)
	case "mermaid":
		escaped := html.EscapeString(trimmed)
		return fmt.Sprintf(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>%s</title><style>body{font-family:system-ui,sans-serif;margin:0;padding:24px;background:#fff;display:flex;justify-content:center}</style></head><body><pre class="mermaid">%s</pre><script type="module">import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs';mermaid.initialize({startOnLoad:true});</script></body></html>`, title, escaped)
	default:
		escaped := html.EscapeString(trimmed)
		return fmt.Sprintf(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>%s</title><style>body{font-family:ui-monospace,monospace;margin:0;padding:20px;background:#f8fafc;color:#0f172a;white-space:pre-wrap;font-size:14px;line-height:1.6}</style></head><body>%s</body></html>`, title, escaped)
	}
}
