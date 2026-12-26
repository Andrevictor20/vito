package turns

import (
	"context"
	"testing"
	"time"
)

func TestTurnManager_SSEReplayWithoutDuplicationOrLoss(t *testing.T) {
	mgr := NewManager(5 * time.Second)
	release := make(chan struct{})

	turn := mgr.Start("t1", "u1", "c1", func(_ context.Context, emit func(event, data string)) error {
		emit("tool.progress", "Checando Google Agenda...")
		emit("token", "Olá ")
		<-release
		emit("token", "mundo!")
		return nil
	})

	// Espera os 2 primeiros eventos serem gravados
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		replay, _, unsub := turn.ReplayAndSubscribe(0)
		unsub()
		if len(replay) >= 2 {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}

	// Cliente reconecta após seq=1 -> deve receber seq=2 no replay e seq=3,4 no live
	replay, live, unsub := turn.ReplayAndSubscribe(1)
	defer unsub()
	if len(replay) != 1 || replay[0].Seq != 2 || replay[0].Data != "Olá " {
		t.Fatalf("replay inesperado após Last-Event-ID=1: %+v", replay)
	}

	close(release)
	var got []TurnEvent
	for ev := range live {
		got = append(got, ev)
	}
	if len(got) != 2 || got[0].Seq != 3 || got[0].Data != "mundo!" || got[1].Event != "done" {
		t.Fatalf("eventos live inesperados: %+v", got)
	}
}
