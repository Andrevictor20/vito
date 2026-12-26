package negotiator

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/ai/uiblocks"
	"github.com/andrevmp/vito/backend/internal/network"
	"github.com/andrevmp/vito/backend/internal/platform/database"
)

const (
	StatusOpen             = "open"
	StatusAwaitingApproval = "awaiting_approval"
	StatusConfirmed        = "confirmed"
	StatusDeclined         = "declined"
	StatusExpired          = "expired"

	ActionPropose         = "propose"
	ActionCounter         = "counter"
	ActionAccept          = "accept"
	ActionNeedWiderWindow = "need_wider_window"

	MaxRounds = 4
)

var (
	ErrNotFound     = errors.New("negociação não encontrada")
	ErrForbidden    = errors.New("você não participa desta negociação")
	ErrNoConnection = errors.New("é necessário ter conexão aceita na Rede Vito")
	ErrMaxRounds    = errors.New("limite máximo de 4 rodadas atingido")
	ErrInvalidState = errors.New("estado inválido para esta ação")
)

// Envelope representa uma rodada tipada e auditável no transcript_json.
type Envelope struct {
	Round     int             `json:"round"`
	ActorID   string          `json:"actor_id"`
	Action    string          `json:"action"` // propose | counter | accept | need_wider_window
	Slot      *OpaqueFreeSlot `json:"slot,omitempty"`
	ShortNote string          `json:"short_note,omitempty"`
	Timestamp string          `json:"timestamp"`
}

// Negotiation representa uma negociação Vito <-> Vito persistida.
type Negotiation struct {
	ID                string          `json:"id"`
	ConnectionID      string          `json:"connection_id"`
	InitiatorUserID   string          `json:"initiator_user_id"`
	ResponderUserID   string          `json:"responder_user_id"`
	Topic             string          `json:"topic"`
	DurationMin       int             `json:"duration_min"`
	WindowStart       string          `json:"window_start"`
	WindowEnd         string          `json:"window_end"`
	Status            string          `json:"status"`
	RoundCount        int             `json:"round_count"`
	SelectedSlot      *OpaqueFreeSlot `json:"selected_slot,omitempty"`
	InitiatorApproved bool            `json:"initiator_approved"`
	ResponderApproved bool            `json:"responder_approved"`
	Transcript        []Envelope      `json:"transcript"`
	SuggestedSlots    []OpaqueFreeSlot `json:"suggested_slots,omitempty"`
	ExpiresAt         string          `json:"expires_at"`
	UpdatedAt         string          `json:"updated_at"`
}

// BusyProvider retorna apenas intervalos ocupados opacos (sem título/local/participantes).
type BusyProvider func(ctx context.Context, userID string, start, end time.Time) ([]BusyInterval, error)

// OnConfirmedFunc grava o evento separadamente na agenda de cada usuário após Double Opt-In.
type OnConfirmedFunc func(ctx context.Context, neg *Negotiation) error

// Store gerencia negociações Vito <-> Vito com firewall de privacidade e Double Opt-In.
type Store struct {
	readDB       *sql.DB
	writeDB      *sql.DB
	netStore     *network.Store
	uiBlocks     *uiblocks.Store
	busyProvider BusyProvider
	onConfirmed  OnConfirmedFunc
}

// NewStore instancia o Store do Negotiator.
func NewStore(readDB, writeDB *sql.DB, netStore *network.Store) *Store {
	if readDB == nil {
		readDB = writeDB
	}
	return &Store{readDB: readDB, writeDB: writeDB, netStore: netStore}
}

func (s *Store) SetUIBlocksStore(b *uiblocks.Store) { s.uiBlocks = b }
func (s *Store) SetBusyProvider(fn BusyProvider)    { s.busyProvider = fn }
func (s *Store) SetOnConfirmed(fn OnConfirmedFunc)  { s.onConfirmed = fn }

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

// StartNegotiation inicia uma negociação, calcula interseção determinística (0 tokens) e cria UIBlocks se houver match.
func (s *Store) StartNegotiation(ctx context.Context, initiatorID, responderID, topic string, durationMin int, winStart, winEnd time.Time) (*Negotiation, error) {
	if durationMin <= 0 {
		durationMin = 30
	}
	if strings.TrimSpace(topic) == "" {
		topic = "Encontro"
	}
	if winStart.IsZero() {
		winStart = time.Now().UTC().Add(1 * time.Hour)
	}
	if winEnd.IsZero() || !winEnd.After(winStart) {
		winEnd = winStart.Add(72 * time.Hour)
	}

	conn, err := s.findAcceptedConnection(ctx, initiatorID, responderID)
	if err != nil || conn == nil {
		return nil, ErrNoConnection
	}

	var initBusy, respBusy []BusyInterval
	if s.busyProvider != nil {
		initBusy, _ = s.busyProvider(ctx, initiatorID, winStart, winEnd)
		respBusy, _ = s.busyProvider(ctx, responderID, winStart, winEnd)
	}
	initWorkOnly := conn.MyPolicy.WorkHoursOnly
	respWorkOnly := s.peerWorkHoursOnly(ctx, responderID, conn.ID)
	dur := time.Duration(durationMin) * time.Minute
	initSlots := ProjectFreeSlots(winStart, winEnd, dur, initBusy, initWorkOnly)
	respSlots := ProjectFreeSlots(winStart, winEnd, dur, respBusy, respWorkOnly)
	top3 := IntersectFreeSlots(initSlots, respSlots, 3)

	id := uuid.NewString()
	now := time.Now().UTC()
	nowStr := now.Format(time.RFC3339)
	expStr := now.Add(48 * time.Hour).Format(time.RFC3339)
	status := StatusOpen
	var selected *OpaqueFreeSlot
	action := ActionNeedWiderWindow
	note := "Sem janela limpa encontrada; sugiro ampliar o período."
	if len(top3) > 0 {
		chosen := top3[0]
		selected = &chosen
		status = StatusAwaitingApproval
		action = ActionPropose
		note = "Encontrei horários livres em comum para vocês."
	}

	transcript := []Envelope{{
		Round:     1,
		ActorID:   initiatorID,
		Action:    action,
		Slot:      selected,
		ShortNote: SanitizeShortNote(note),
		Timestamp: nowStr,
	}}
	tBytes, _ := json.Marshal(transcript)
	var selBytes string
	if selected != nil {
		b, _ := json.Marshal(selected)
		selBytes = string(b)
	}

	if err := s.execWrite(ctx, `
		INSERT INTO agent_negotiations
		(id, connection_id, initiator_user_id, responder_user_id, topic, duration_min,
		 window_start, window_end, status, round_count, selected_slot_json,
		 initiator_approved, responder_approved, transcript_json, expires_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, 0, ?, ?, ?)
	`, id, conn.ID, initiatorID, responderID, SanitizeShortNote(topic), durationMin,
		winStart.UTC().Format(time.RFC3339), winEnd.UTC().Format(time.RFC3339),
		status, selBytes, string(tBytes), expStr, nowStr); err != nil {
		return nil, err
	}

	neg, err := s.Get(ctx, id, initiatorID)
	if err != nil {
		return nil, err
	}
	neg.SuggestedSlots = top3

	if status == StatusAwaitingApproval && s.uiBlocks != nil {
		s.emitApprovalBlocks(ctx, neg)
	}
	return neg, nil
}

// SubmitRound registra uma proposta/contraproposta respeitando o limite de 4 rodadas.
func (s *Store) SubmitRound(ctx context.Context, userID, negID, action string, slot *OpaqueFreeSlot, shortNote string) (*Negotiation, error) {
	neg, err := s.Get(ctx, negID, userID)
	if err != nil {
		return nil, err
	}
	if neg.Status == StatusConfirmed || neg.Status == StatusDeclined || neg.Status == StatusExpired {
		return nil, ErrInvalidState
	}
	if neg.RoundCount >= MaxRounds {
		return nil, ErrMaxRounds
	}
	if action != ActionPropose && action != ActionCounter && action != ActionAccept && action != ActionNeedWiderWindow {
		return nil, ErrInvalidState
	}

	nextRound := neg.RoundCount + 1
	nowStr := time.Now().UTC().Format(time.RFC3339)
	env := Envelope{
		Round:     nextRound,
		ActorID:   userID,
		Action:    action,
		Slot:      slot,
		ShortNote: SanitizeShortNote(shortNote),
		Timestamp: nowStr,
	}
	neg.Transcript = append(neg.Transcript, env)
	tBytes, _ := json.Marshal(neg.Transcript)

	newStatus := neg.Status
	selStr := ""
	if slot != nil {
		b, _ := json.Marshal(slot)
		selStr = string(b)
		neg.SelectedSlot = slot
	} else if neg.SelectedSlot != nil {
		b, _ := json.Marshal(neg.SelectedSlot)
		selStr = string(b)
	}
	if action == ActionAccept || (action == ActionPropose && slot != nil) || (action == ActionCounter && slot != nil) {
		newStatus = StatusAwaitingApproval
	}

	if err := s.execWrite(ctx, `
		UPDATE agent_negotiations
		SET status = ?, round_count = ?, selected_slot_json = ?,
		    initiator_approved = 0, responder_approved = 0, transcript_json = ?, updated_at = ?
		WHERE id = ?
	`, newStatus, nextRound, selStr, string(tBytes), nowStr, negID); err != nil {
		return nil, err
	}
	return s.Get(ctx, negID, userID)
}

// Approve aplica Double Opt-In: só confirma e aciona onConfirmed quando AMBOS aprovam.
func (s *Store) Approve(ctx context.Context, userID, negID, resolvedVia string) (*Negotiation, error) {
	neg, err := s.Get(ctx, negID, userID)
	if err != nil {
		return nil, err
	}
	if neg.Status == StatusDeclined || neg.Status == StatusExpired {
		return nil, ErrInvalidState
	}
	if neg.Status == StatusConfirmed {
		return neg, nil
	}

	initApp := neg.InitiatorApproved
	respApp := neg.ResponderApproved
	if userID == neg.InitiatorUserID {
		initApp = true
	} else {
		respApp = true
	}
	newStatus := StatusAwaitingApproval
	if initApp && respApp {
		newStatus = StatusConfirmed
	}
	initInt, respInt := 0, 0
	if initApp {
		initInt = 1
	}
	if respApp {
		respInt = 1
	}
	nowStr := time.Now().UTC().Format(time.RFC3339)
	if err := s.execWrite(ctx, `
		UPDATE agent_negotiations
		SET status = ?, initiator_approved = ?, responder_approved = ?, updated_at = ?
		WHERE id = ?
	`, newStatus, initInt, respInt, nowStr, negID); err != nil {
		return nil, err
	}
	updated, err := s.Get(ctx, negID, userID)
	if err != nil {
		return nil, err
	}
	if newStatus == StatusConfirmed && s.onConfirmed != nil {
		_ = s.onConfirmed(ctx, updated)
	}
	_ = resolvedVia
	return updated, nil
}

// Decline encerra a negociação sem gravar eventos.
func (s *Store) Decline(ctx context.Context, userID, negID string) (*Negotiation, error) {
	if _, err := s.Get(ctx, negID, userID); err != nil {
		return nil, err
	}
	nowStr := time.Now().UTC().Format(time.RFC3339)
	if err := s.execWrite(ctx, `UPDATE agent_negotiations SET status = ?, updated_at = ? WHERE id = ?`, StatusDeclined, nowStr, negID); err != nil {
		return nil, err
	}
	return s.Get(ctx, negID, userID)
}

// Get retorna uma negociação garantindo que o solicitante participa dela.
func (s *Store) Get(ctx context.Context, negID, userID string) (*Negotiation, error) {
	var n Negotiation
	var selStr, tStr string
	var initApp, respApp int
	err := s.readDB.QueryRowContext(ctx, `
		SELECT id, connection_id, initiator_user_id, responder_user_id, topic, duration_min,
		       window_start, window_end, status, round_count, COALESCE(selected_slot_json,''),
		       initiator_approved, responder_approved, transcript_json, expires_at, updated_at
		FROM agent_negotiations WHERE id = ?
	`, negID).Scan(&n.ID, &n.ConnectionID, &n.InitiatorUserID, &n.ResponderUserID, &n.Topic, &n.DurationMin,
		&n.WindowStart, &n.WindowEnd, &n.Status, &n.RoundCount, &selStr,
		&initApp, &respApp, &tStr, &n.ExpiresAt, &n.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if userID != n.InitiatorUserID && userID != n.ResponderUserID {
		return nil, ErrForbidden
	}
	n.InitiatorApproved = initApp == 1
	n.ResponderApproved = respApp == 1
	if selStr != "" {
		var slot OpaqueFreeSlot
		if json.Unmarshal([]byte(selStr), &slot) == nil {
			n.SelectedSlot = &slot
		}
	}
	_ = json.Unmarshal([]byte(tStr), &n.Transcript)
	return &n, nil
}

// ListForUser lista todas as negociações do usuário ordenadas pela atualização mais recente.
func (s *Store) ListForUser(ctx context.Context, userID string) ([]Negotiation, error) {
	rows, err := s.readDB.QueryContext(ctx, `
		SELECT id FROM agent_negotiations
		WHERE initiator_user_id = ? OR responder_user_id = ?
		ORDER BY updated_at DESC LIMIT 50
	`, userID, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := make([]string, 0)
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err == nil {
			ids = append(ids, id)
		}
	}
	out := make([]Negotiation, 0, len(ids))
	for _, id := range ids {
		if n, err := s.Get(ctx, id, userID); err == nil {
			out = append(out, *n)
		}
	}
	return out, nil
}

func (s *Store) findAcceptedConnection(ctx context.Context, u1, u2 string) (*network.ConnectionView, error) {
	if s.netStore == nil {
		return nil, ErrNoConnection
	}
	conns, err := s.netStore.ListConnections(ctx, u1)
	if err != nil {
		return nil, err
	}
	for i := range conns {
		if conns[i].PeerUserID == u2 && conns[i].Status == network.StatusAccepted {
			return &conns[i], nil
		}
	}
	return nil, ErrNoConnection
}

func (s *Store) peerWorkHoursOnly(ctx context.Context, peerID, connID string) bool {
	if s.netStore == nil {
		return false
	}
	conns, err := s.netStore.ListConnections(ctx, peerID)
	if err != nil {
		return false
	}
	for _, c := range conns {
		if c.ID == connID {
			return c.MyPolicy.WorkHoursOnly
		}
	}
	return false
}

func (s *Store) emitApprovalBlocks(ctx context.Context, neg *Negotiation) {
	if neg.SelectedSlot == nil {
		return
	}
	for _, uid := range []string{neg.InitiatorUserID, neg.ResponderUserID} {
		data, _ := json.Marshal(map[string]any{
			"title":          "Confirmar: " + neg.Topic,
			"negotiation_id": neg.ID,
			"slot_start":     neg.SelectedSlot.Start.Format(time.RFC3339),
			"slot_end":       neg.SelectedSlot.End.Format(time.RFC3339),
			"duration_min":   neg.DurationMin,
			"kind":           "vito_negotiation",
		})
		_, _ = s.uiBlocks.Create(ctx, uiblocks.Block{
			ID:        "neg_" + neg.ID + "_" + uid,
			UserID:    uid,
			BlockType: "action_proposal",
			Status:    uiblocks.StatusPending,
			Data:      data,
		})
	}
}
