package proactive

import (
	"context"
	"database/sql"
	"encoding/json"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/platform/database"
)

// Person representa um contato unificado entre múltiplos canais (Grafo Leve do Vito 2.0).
type Person struct {
	ID               string   `json:"id"`
	UserID           string   `json:"user_id"`
	DisplayName      string   `json:"display_name"`
	Aliases          []string `json:"aliases"`
	Relationship     string   `json:"relationship,omitempty"`
	VIPScore         int      `json:"vip_score"` // 0..30
	PreferredChannel string   `json:"preferred_channel,omitempty"`
	ToneProfile      string   `json:"tone_profile,omitempty"`
	UpdatedAt        string   `json:"updated_at"`
}

// Matter agrega ponteiros de múltiplos apps em um assunto vivo.
type Matter struct {
	ID             string `json:"id"`
	UserID         string `json:"user_id"`
	Title          string `json:"title"`
	Category       string `json:"category,omitempty"`
	Status         string `json:"status"`
	Summary        string `json:"summary,omitempty"`
	RoutineID      string `json:"routine_id,omitempty"`
	LastActivityAt string `json:"last_activity_at"`
}

// MatterLink vincula um recurso externo a um assunto vivo.
type MatterLink struct {
	ID           string `json:"id"`
	MatterID     string `json:"matter_id"`
	Toolkit      string `json:"toolkit"`
	ExternalRef  string `json:"external_ref"`
	Label        string `json:"label,omitempty"`
	MetadataJSON string `json:"metadata_json"`
	CreatedAt    string `json:"created_at"`
}

// OpenLoop representa uma pendência aberta indexada por fingerprint.
type OpenLoop struct {
	ID                string `json:"id"`
	UserID            string `json:"user_id"`
	MatterID          string `json:"matter_id,omitempty"`
	PersonID          string `json:"person_id,omitempty"`
	LoopType          string `json:"loop_type"` // reply_needed | bill_due | approval | waiting_on_other | price_watch
	Status            string `json:"status"`    // open | resolved | dismissed
	SourceToolkit     string `json:"source_toolkit"`
	SourceRef         string `json:"source_ref"`
	Fingerprint       string `json:"fingerprint"`
	DueAt             string `json:"due_at,omitempty"`
	PayloadJSON       string `json:"payload_json"`
	ResolvedByEventID string `json:"resolved_by_event_id,omitempty"`
	ResolvedAt        string `json:"resolved_at,omitempty"`
	CreatedAt         string `json:"created_at"`
}

// GraphRepo persiste o grafo leve no SQLite com todas as escritas via DefaultWriterQueue.
type GraphRepo struct {
	db *sql.DB
}

// NewGraphRepo cria uma instância do repositório do grafo leve.
func NewGraphRepo(db *sql.DB) *GraphRepo {
	return &GraphRepo{db: db}
}

func (r *GraphRepo) execWrite(ctx context.Context, fn func() error) error {
	if r == nil || r.db == nil {
		return nil
	}
	if ctx == nil {
		ctx = context.Background()
	}
	if q := database.DefaultWriterQueue(); q != nil {
		return q.Execute(ctx, fn)
	}
	return fn()
}

// UpsertPerson cria ou atualiza uma pessoa no grafo e clampa vip_score em [0, 30].
func (r *GraphRepo) UpsertPerson(ctx context.Context, p Person) (*Person, error) {
	if p.ID == "" {
		p.ID = uuid.New().String()
	}
	if p.VIPScore < 0 {
		p.VIPScore = 0
	} else if p.VIPScore > 30 {
		p.VIPScore = 30
	}
	if p.Aliases == nil {
		p.Aliases = []string{}
	}
	p.UpdatedAt = time.Now().UTC().Format(time.RFC3339)
	aliasesBytes, _ := json.Marshal(p.Aliases)
	err := r.execWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			INSERT INTO people (id, user_id, display_name, aliases_json, relationship, vip_score, preferred_channel, tone_profile, updated_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(id) DO UPDATE SET
				display_name = excluded.display_name,
				aliases_json = excluded.aliases_json,
				relationship = excluded.relationship,
				vip_score = excluded.vip_score,
				preferred_channel = excluded.preferred_channel,
				tone_profile = excluded.tone_profile,
				updated_at = excluded.updated_at
		`, p.ID, p.UserID, p.DisplayName, string(aliasesBytes), p.Relationship, p.VIPScore, p.PreferredChannel, p.ToneProfile, p.UpdatedAt)
		return e
	})
	if err != nil {
		return nil, err
	}
	return &p, nil
}

// LinkIdentity associa um identificador externo (email, JID, handle) a uma pessoa.
func (r *GraphRepo) LinkIdentity(ctx context.Context, userID, personID, channel, externalID string) error {
	ch := strings.ToLower(strings.TrimSpace(channel))
	ext := strings.TrimSpace(externalID)
	if ch == "" || ext == "" || personID == "" {
		return nil
	}
	return r.execWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			INSERT INTO person_identities (person_id, user_id, channel, external_id)
			VALUES (?, ?, ?, ?)
			ON CONFLICT(user_id, channel, external_id) DO UPDATE SET person_id = excluded.person_id
		`, personID, userID, ch, ext)
		return e
	})
}

// FindPersonByIdentity resolve uma pessoa a partir do canal e ID externo.
func (r *GraphRepo) FindPersonByIdentity(ctx context.Context, userID, channel, externalID string) (*Person, error) {
	if r == nil || r.db == nil {
		return nil, nil
	}
	ch := strings.ToLower(strings.TrimSpace(channel))
	ext := strings.TrimSpace(externalID)
	var p Person
	var aliasesJSON string
	var rel, pref, tone sql.NullString
	err := r.db.QueryRowContext(ctx, `
		SELECT p.id, p.user_id, p.display_name, p.aliases_json, p.relationship, p.vip_score, p.preferred_channel, p.tone_profile, p.updated_at
		FROM person_identities pi
		JOIN people p ON p.id = pi.person_id
		WHERE pi.user_id = ? AND pi.channel = ? AND pi.external_id = ?
		LIMIT 1
	`, userID, ch, ext).Scan(&p.ID, &p.UserID, &p.DisplayName, &aliasesJSON, &rel, &p.VIPScore, &pref, &tone, &p.UpdatedAt)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	p.Relationship = rel.String
	p.PreferredChannel = pref.String
	p.ToneProfile = tone.String
	_ = json.Unmarshal([]byte(aliasesJSON), &p.Aliases)
	return &p, nil
}

// UpdateToneProfile atualiza o perfil de tom aprendido para uma pessoa.
func (r *GraphRepo) UpdateToneProfile(ctx context.Context, userID, personID, toneProfile string) error {
	now := time.Now().UTC().Format(time.RFC3339)
	return r.execWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			UPDATE people SET tone_profile = ?, updated_at = ?
			WHERE id = ? AND user_id = ?
		`, toneProfile, now, personID, userID)
		return e
	})
}

// UpsertMatter cria ou atualiza um assunto vivo.
func (r *GraphRepo) UpsertMatter(ctx context.Context, m Matter) (*Matter, error) {
	if m.ID == "" {
		m.ID = uuid.New().String()
	}
	if m.Status == "" {
		m.Status = "active"
	}
	if m.LastActivityAt == "" {
		m.LastActivityAt = time.Now().UTC().Format(time.RFC3339)
	}
	err := r.execWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			INSERT INTO matters (id, user_id, title, category, status, summary, routine_id, last_activity_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(id) DO UPDATE SET
				title = excluded.title,
				category = excluded.category,
				status = excluded.status,
				summary = excluded.summary,
				routine_id = excluded.routine_id,
				last_activity_at = excluded.last_activity_at
		`, m.ID, m.UserID, m.Title, m.Category, m.Status, m.Summary, nullIfEmpty(m.RoutineID), m.LastActivityAt)
		return e
	})
	if err != nil {
		return nil, err
	}
	return &m, nil
}

// AddMatterLink adiciona um ponteiro de app externo ao assunto vivo.
func (r *GraphRepo) AddMatterLink(ctx context.Context, link MatterLink) error {
	if link.ID == "" {
		link.ID = uuid.New().String()
	}
	if link.MetadataJSON == "" {
		link.MetadataJSON = "{}"
	}
	if link.CreatedAt == "" {
		link.CreatedAt = time.Now().UTC().Format(time.RFC3339)
	}
	return r.execWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			INSERT INTO matter_links (id, matter_id, toolkit, external_ref, label, metadata_json, created_at)
			VALUES (?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(matter_id, toolkit, external_ref) DO UPDATE SET
				label = excluded.label,
				metadata_json = excluded.metadata_json
		`, link.ID, link.MatterID, link.Toolkit, link.ExternalRef, link.Label, link.MetadataJSON, link.CreatedAt)
		return e
	})
}

// CreateOpenLoop registra uma nova pendência aberta no grafo.
func (r *GraphRepo) CreateOpenLoop(ctx context.Context, l OpenLoop) (*OpenLoop, error) {
	if l.ID == "" {
		l.ID = uuid.New().String()
	}
	if l.Status == "" {
		l.Status = "open"
	}
	if l.PayloadJSON == "" {
		l.PayloadJSON = "{}"
	}
	if l.CreatedAt == "" {
		l.CreatedAt = time.Now().UTC().Format(time.RFC3339)
	}
	err := r.execWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			INSERT INTO open_loops (
				id, user_id, matter_id, person_id, loop_type, status,
				source_toolkit, source_ref, fingerprint, due_at, payload_json, created_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`, l.ID, l.UserID, nullIfEmpty(l.MatterID), nullIfEmpty(l.PersonID), l.LoopType, l.Status,
			l.SourceToolkit, l.SourceRef, l.Fingerprint, nullIfEmpty(l.DueAt), l.PayloadJSON, l.CreatedAt)
		return e
	})
	if err != nil {
		return nil, err
	}
	return &l, nil
}

// ListOpenLoopsByFingerprint busca pendências abertas para fechamento determinístico (Camada 1).
func (r *GraphRepo) ListOpenLoopsByFingerprint(ctx context.Context, userID, fingerprint string) ([]OpenLoop, error) {
	if r == nil || r.db == nil {
		return nil, nil
	}
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, user_id, matter_id, person_id, loop_type, status, source_toolkit, source_ref,
		       fingerprint, due_at, payload_json, resolved_by_event_id, resolved_at, created_at
		FROM open_loops
		WHERE user_id = ? AND status = 'open' AND fingerprint = ?
	`, userID, fingerprint)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanOpenLoops(rows)
}

// ListOpenLoopsByType lista pendências abertas de um tipo (ex.: bill_due para Camada 2).
func (r *GraphRepo) ListOpenLoopsByType(ctx context.Context, userID, loopType string) ([]OpenLoop, error) {
	if r == nil || r.db == nil {
		return nil, nil
	}
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, user_id, matter_id, person_id, loop_type, status, source_toolkit, source_ref,
		       fingerprint, due_at, payload_json, resolved_by_event_id, resolved_at, created_at
		FROM open_loops
		WHERE user_id = ? AND status = 'open' AND loop_type = ?
	`, userID, loopType)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanOpenLoops(rows)
}

// ResolveOpenLoop marca uma pendência aberta como resolvida pelo evento informado.
func (r *GraphRepo) ResolveOpenLoop(ctx context.Context, userID, loopID, eventID string) error {
	now := time.Now().UTC().Format(time.RFC3339)
	return r.execWrite(ctx, func() error {
		_, e := r.db.ExecContext(ctx, `
			UPDATE open_loops
			SET status = 'resolved', resolved_by_event_id = ?, resolved_at = ?
			WHERE id = ? AND user_id = ? AND status = 'open'
		`, eventID, now, loopID, userID)
		return e
	})
}

func scanOpenLoops(rows *sql.Rows) ([]OpenLoop, error) {
	var out []OpenLoop
	for rows.Next() {
		var l OpenLoop
		var matterID, personID, dueAt, resolvedBy, resolvedAt sql.NullString
		if err := rows.Scan(
			&l.ID, &l.UserID, &matterID, &personID, &l.LoopType, &l.Status,
			&l.SourceToolkit, &l.SourceRef, &l.Fingerprint, &dueAt,
			&l.PayloadJSON, &resolvedBy, &resolvedAt, &l.CreatedAt,
		); err != nil {
			return nil, err
		}
		l.MatterID = matterID.String
		l.PersonID = personID.String
		l.DueAt = dueAt.String
		l.ResolvedByEventID = resolvedBy.String
		l.ResolvedAt = resolvedAt.String
		out = append(out, l)
	}
	return out, rows.Err()
}

func nullIfEmpty(s string) any {
	if strings.TrimSpace(s) == "" {
		return nil
	}
	return s
}
