package proactive

import (
	"context"
	"testing"
	"time"
)

func TestFeedService_Plano45LifecycleAndLessFrequent(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	svc := NewFeedService(db)

	it1, err := svc.CreateItem(ctx, FeedItem{
		UserID:       "u1",
		Kind:         FeedKindCrossApp,
		Topic:        "financas",
		Title:        "Amazon Prime subiu R$ 5,00",
		BodyMarkdown: "Passou de R$ 14,90 para R$ 19,90",
		Score:        80,
	})
	if err != nil {
		t.Fatalf("CreateItem 1: %v", err)
	}
	it2, err := svc.CreateItem(ctx, FeedItem{
		UserID:       "u1",
		Kind:         FeedKindRadar,
		Topic:        "precos",
		Title:        "Poco X8 Pro atingiu R$ 2.890",
		BodyMarkdown: "Menor preço registrado",
		Score:        90,
	})
	if err != nil {
		t.Fatalf("CreateItem 2: %v", err)
	}

	// Less frequent reduz peso sem silenciar o tópico
	_, pref, err := svc.RecordFeedback(ctx, "u1", it1.ID, "less_frequent")
	if err != nil {
		t.Fatalf("RecordFeedback less_frequent: %v", err)
	}
	if pref.Muted {
		t.Fatalf("less_frequent não deve silenciar o tópico")
	}
	if pref.Weight >= 1.0 {
		t.Fatalf("less_frequent deveria reduzir peso abaixo de 1.0, obteve %v", pref.Weight)
	}

	// MarkAllRead marca ambos como lidos
	affected, err := svc.MarkAllRead(ctx, "u1")
	if err != nil || affected != 2 {
		t.Fatalf("MarkAllRead esperado 2, obteve %d (err=%v)", affected, err)
	}

	// Dismiss remove it1 da lista ativa sem silenciar o tópico
	if err := svc.Dismiss(ctx, "u1", it1.ID); err != nil {
		t.Fatalf("Dismiss: %v", err)
	}
	items, err := svc.List(ctx, "u1", "para_voce", 20)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if len(items) != 1 || items[0].ID != it2.ID {
		t.Fatalf("esperado apenas it2 ativo, obteve %d itens", len(items))
	}
	if items[0].ReadAt == "" {
		t.Fatalf("it2 deveria ter read_at preenchido após MarkAllRead")
	}

	// Snooze + ListSnoozed + Unsnooze
	if _, err := svc.Snooze(ctx, "u1", it2.ID, "24h", time.Now().UTC()); err != nil {
		t.Fatalf("Snooze: %v", err)
	}
	snoozed, err := svc.ListSnoozed(ctx, "u1", 10)
	if err != nil || len(snoozed) != 1 {
		t.Fatalf("ListSnoozed esperado 1, obteve %d (err=%v)", len(snoozed), err)
	}
	if err := svc.Unsnooze(ctx, "u1", it2.ID); err != nil {
		t.Fatalf("Unsnooze: %v", err)
	}
	itemsAfter, _ := svc.List(ctx, "u1", "para_voce", 20)
	if len(itemsAfter) != 1 {
		t.Fatalf("esperado it2 reativado na lista, obteve %d", len(itemsAfter))
	}
}
