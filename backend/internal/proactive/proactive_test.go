package proactive

import (
	"context"
	"database/sql"
	"path/filepath"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/platform/database"
)

func openTestDB(t *testing.T) *sql.DB {
	t.Helper()
	dbPath := filepath.Join(t.TempDir(), "test.db")
	db, err := database.Open(dbPath)
	if err != nil {
		t.Fatalf("OpenSQLite: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return db
}

func TestLoopCloser_DeterministicWhatsAppOutboundAndSSE(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := NewGraphRepo(db)

	var emittedEvent string
	var emittedLoopID string
	closer := NewLoopCloser(repo, func(userID, loopID, eventType string, payload map[string]any) {
		emittedEvent = eventType
		emittedLoopID = loopID
	})
	bus := NewEventBus()
	bus.Subscribe(closer.HandleEvent)

	loop, err := repo.CreateOpenLoop(ctx, OpenLoop{
		UserID:        "u1",
		LoopType:      "reply_needed",
		SourceToolkit: "whatsapp",
		SourceRef:     "msg-1",
		Fingerprint:   WhatsAppReplyFingerprint("5511999990000@s.whatsapp.net"),
		PayloadJSON:   `{"contact":"Carlos"}`,
	})
	if err != nil {
		t.Fatalf("CreateOpenLoop: %v", err)
	}

	start := time.Now()
	if err := bus.Publish(ctx, InboundEvent{
		ID:          "evt-out-1",
		UserID:      "u1",
		Toolkit:     "whatsapp",
		Direction:   DirectionOutbound,
		Fingerprint: WhatsAppReplyFingerprint("5511999990000@s.whatsapp.net"),
	}); err != nil {
		t.Fatalf("Publish: %v", err)
	}
	elapsed := time.Since(start)
	if elapsed > 200*time.Millisecond {
		t.Fatalf("esperado fechamento rápido, levou %v", elapsed)
	}
	if emittedEvent != "block.updated" || emittedLoopID != loop.ID {
		t.Fatalf("SSE esperado block.updated/%s, obteve %s/%s", loop.ID, emittedEvent, emittedLoopID)
	}
	open, err := repo.ListOpenLoopsByFingerprint(ctx, "u1", loop.Fingerprint)
	if err != nil {
		t.Fatalf("ListOpenLoopsByFingerprint: %v", err)
	}
	if len(open) != 0 {
		t.Fatalf("loop deveria estar fechado, ainda restam %d", len(open))
	}
}

func TestLoopCloser_CrossAppBillMatchWithinTolerance(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	repo := NewGraphRepo(db)
	closer := NewLoopCloser(repo, nil)

	_, err := repo.CreateOpenLoop(ctx, OpenLoop{
		UserID:        "u1",
		LoopType:      "bill_due",
		SourceToolkit: "gmail",
		SourceRef:     "mail-enel",
		Fingerprint:   "bill:enel:2026-12",
		PayloadJSON:   `{"amount_cents":10000,"issuer":"Enel"}`,
	})
	if err != nil {
		t.Fatalf("CreateOpenLoop: %v", err)
	}

	// Pagamento com variação de 1.5% (dentro de ±2%)
	if err := closer.HandleEvent(ctx, InboundEvent{
		ID:          "evt-pluggy-1",
		UserID:      "u1",
		Toolkit:     "pluggy",
		Direction:   DirectionInbound,
		AmountCents: 10150,
		Issuer:      "ENEL DISTRIBUICAO",
	}); err != nil {
		t.Fatalf("HandleEvent: %v", err)
	}
	open, _ := repo.ListOpenLoopsByType(ctx, "u1", "bill_due")
	if len(open) != 0 {
		t.Fatalf("bill_due deveria ter sido fechado pelo match ±2%%")
	}
}

func TestAttentionGatekeeper_AllBandsOverrideAndDebouncer(t *testing.T) {
	gk := NewAttentionGatekeeper(60 * time.Second)
	now := time.Date(2026, 12, 26, 14, 0, 0, 0, time.UTC)

	// < 30 -> silent
	dSilent := gk.Evaluate(CandidateAlert{UserID: "u1", Kind: KindInformative, Now: now})
	if dSilent.Route != RouteSilent || dSilent.Score != 20 {
		t.Fatalf("esperado silent/20, obteve %s/%d", dSilent.Route, dSilent.Score)
	}

	// 30-59 -> feed
	dFeed := gk.Evaluate(CandidateAlert{UserID: "u1", Kind: KindReplyNeeded, VIPScore: 10, Now: now})
	if dFeed.Route != RouteFeed || dFeed.Score != 45 {
		t.Fatalf("esperado feed/45, obteve %s/%d", dFeed.Route, dFeed.Score)
	}

	// 60-79 -> home_soft
	in6h := now.Add(6 * time.Hour)
	dHome := gk.Evaluate(CandidateAlert{UserID: "u1", Kind: KindApprovalDue, DueAt: &in6h, Now: now})
	if dHome.Route != RouteHomeSoft || dHome.Score != 70 {
		t.Fatalf("esperado home_soft/70, obteve %s/%d", dHome.Route, dHome.Score)
	}

	// >= 80 -> immediate + override horário de silêncio (Base 55 + Prazo 40 = 95 >= 85)
	in1h := now.Add(1 * time.Hour)
	dImm := gk.Evaluate(CandidateAlert{
		UserID:            "u1",
		Kind:              KindRoutineCritical,
		DueAt:             &in1h,
		InQuietHours:      true,
		CriticalAlarmFlag: true,
		Now:               now,
	})
	if dImm.Route != RouteImmediate || !dImm.OverrideQuiet || !dImm.CriticalAlarm {
		t.Fatalf("esperado immediate com override e critical_alarm, obteve %+v", dImm)
	}

	// Penalidades de reunião (-25), voz (-35) e fadiga (-20 -15)
	dPen := gk.Evaluate(CandidateAlert{
		UserID:           "u1",
		Kind:             KindApprovalDue,
		DueAt:            &in6h,
		InMeetingNow:     true,
		InVoiceSession:   true,
		RecentIgnoredCnt: 3,
		PushedLast15Min:  true,
		Now:              now,
	})
	if dPen.Route != RouteSilent || dPen.Score != 0 {
		t.Fatalf("esperado silent/0 após penalidades, obteve %s/%d", dPen.Route, dPen.Score)
	}

	// Debouncer de 60s
	gk.EnqueueDebounce(CandidateAlert{UserID: "u1", Title: "Preço Poco X8 atingiu R$ 2.890"})
	gk.EnqueueDebounce(CandidateAlert{UserID: "u1", Title: "Reunião com Carlos em 30 min"})
	batch, digest := gk.FlushUser("u1")
	if len(batch) != 2 || digest == "" {
		t.Fatalf("esperado batch=2 e digest preenchido, obteve len=%d digest=%q", len(batch), digest)
	}
}

func TestFeedService_LifecycleCalibrateSnoozeDiscussPromote(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	svc := NewFeedService(db)
	svc.SetRoutinePromoter(func(ctx context.Context, userID string, item FeedItem) (string, error) {
		return "routine-promoted-1", nil
	})

	item, err := svc.CreateItem(ctx, FeedItem{
		UserID:       "u1",
		Kind:         FeedKindProactiveIdea,
		Topic:        "promocoes",
		Title:        "Você checou este preço 3 vezes",
		BodyMarkdown: "Quer criar um alerta automático?",
		Score:        52,
		ActionLabel:  "Criar rotina",
	})
	if err != nil {
		t.Fatalf("CreateItem: %v", err)
	}

	// Filtro Sugestões
	sugs, err := svc.List(ctx, "u1", "sugestoes", 10)
	if err != nil || len(sugs) != 1 {
		t.Fatalf("esperado 1 sugestão, obteve %d (err=%v)", len(sugs), err)
	}

	// Promover para Rotina 2.0
	rid, err := svc.PromoteToRoutine(ctx, "u1", item.ID)
	if err != nil || rid != "routine-promoted-1" {
		t.Fatalf("PromoteToRoutine falhou: %s / %v", rid, err)
	}

	// Discutir abre conversa com contexto
	disc, err := svc.Discuss(ctx, "u1", item.ID)
	if err != nil || disc == nil || disc.ConversationID == "" {
		t.Fatalf("Discuss falhou: %+v / %v", disc, err)
	}

	// Calibração pela barra superior
	pref, _, err := svc.Calibrate(ctx, "u1", "menos promocoes")
	if err != nil || !pref.Muted {
		t.Fatalf("Calibrate deveria mutar promocoes: %+v / %v", pref, err)
	}

	// Snooze até segunda oculta o item
	if _, err := svc.Snooze(ctx, "u1", item.ID, "until_monday", time.Now().UTC()); err != nil {
		t.Fatalf("Snooze falhou: %v", err)
	}
	afterSnooze, _ := svc.List(ctx, "u1", "para_voce", 10)
	if len(afterSnooze) != 0 {
		t.Fatalf("esperado 0 itens após snooze, obteve %d", len(afterSnooze))
	}
}

func TestRefineToneProfileFromDiff(t *testing.T) {
	prof := RefineToneProfileFromDiff(
		"Prezado Carlos, gostaria de informar que vou confirmar a reunião amanhã pela manhã.",
		"Oi Carlos, confirmo amanhã cedo! Valeu",
	)
	if prof == "" {
		t.Fatal("esperado tone_profile não vazio")
	}
}
