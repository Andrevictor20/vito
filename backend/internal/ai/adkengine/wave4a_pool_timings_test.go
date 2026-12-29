package adkengine

import (
	"strings"
	"sync"
	"testing"
)

func TestBorrowSSEScanner_PoolAndRaceSafety(t *testing.T) {
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			payload := "data: {\"ok\":true}\n\n"
			scanner, release := borrowSSEScanner(strings.NewReader(payload))
			defer release()
			var lines []string
			for scanner.Scan() {
				lines = append(lines, scanner.Text())
			}
			if err := scanner.Err(); err != nil {
				t.Errorf("scanner erro: %v", err)
			}
			if len(lines) == 0 || lines[0] != "data: {\"ok\":true}" {
				t.Errorf("leitura inesperada: %v", lines)
			}
		}()
	}
	wg.Wait()
}

func TestTurnExecutionMeta_RecordStageTiming(t *testing.T) {
	var nilMeta *TurnExecutionMeta
	nilMeta.RecordStageTiming("senso_ms", 12) // não deve dar panic

	meta := &TurnExecutionMeta{}
	meta.RecordStageTiming("senso_ms", 5)
	meta.RecordStageTiming("probe_ms", 12)
	meta.RecordStageTiming("context_ms", 8)
	meta.RecordStageTiming("llm_ms", 340)

	meta.Mu.Lock()
	defer meta.Mu.Unlock()
	if meta.StageTimings["senso_ms"] != 5 ||
		meta.StageTimings["probe_ms"] != 12 ||
		meta.StageTimings["context_ms"] != 8 ||
		meta.StageTimings["llm_ms"] != 340 {
		t.Fatalf("StageTimings inesperado: %+v", meta.StageTimings)
	}
}
