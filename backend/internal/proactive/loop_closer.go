package proactive

import (
	"context"
	"encoding/json"
	"math"
	"strings"
)

// BlockUpdatedEmitter emite eventos SSE "block.updated" para atualizar a Home em tempo real.
type BlockUpdatedEmitter func(userID string, loopID string, eventType string, payload map[string]any)

// LoopCloser fecha pendências abertas automaticamente em 2 camadas:
//   - Camada 1: determinística por fingerprint (0 tokens, ~1ms).
//   - Camada 2: correspondência cross-app para contas (valor ±2% + emissor).
type LoopCloser struct {
	repo         *GraphRepo
	emitBlockSSE BlockUpdatedEmitter
}

// NewLoopCloser cria um LoopCloser ligado ao repositório do grafo.
func NewLoopCloser(repo *GraphRepo, emitter BlockUpdatedEmitter) *LoopCloser {
	return &LoopCloser{
		repo:         repo,
		emitBlockSSE: emitter,
	}
}

// HandleEvent processa um evento do EventBus e fecha open_loops correspondentes.
func (lc *LoopCloser) HandleEvent(ctx context.Context, ev InboundEvent) error {
	if lc == nil || lc.repo == nil || strings.TrimSpace(ev.UserID) == "" {
		return nil
	}
	// Camada 1 — determinística (0 tokens, ~1ms)
	if fp := strings.TrimSpace(ev.Fingerprint); fp != "" && (ev.Direction == DirectionOutbound || ev.Toolkit == "pluggy" || ev.Toolkit == "gmail" || ev.Toolkit == "routine") {
		loops, err := lc.repo.ListOpenLoopsByFingerprint(ctx, ev.UserID, fp)
		if err == nil && len(loops) > 0 {
			for _, l := range loops {
				if err := lc.closeLoop(ctx, ev.UserID, l, ev.ID, "deterministic_fingerprint"); err != nil {
					return err
				}
			}
			return nil
		}
	}

	// Camada 2 — correspondência cross-app (pagamento Pluggy / comprovante Gmail vs bill_due)
	if (ev.Toolkit == "pluggy" || ev.Toolkit == "gmail") && ev.AmountCents > 0 {
		return lc.matchBillDueLoops(ctx, ev)
	}
	return nil
}

func (lc *LoopCloser) matchBillDueLoops(ctx context.Context, ev InboundEvent) error {
	loops, err := lc.repo.ListOpenLoopsByType(ctx, ev.UserID, "bill_due")
	if err != nil || len(loops) == 0 {
		return err
	}
	evIssuer := strings.ToLower(strings.TrimSpace(ev.Issuer))
	for _, l := range loops {
		var payload struct {
			AmountCents int64  `json:"amount_cents"`
			Issuer      string `json:"issuer"`
		}
		if err := json.Unmarshal([]byte(l.PayloadJSON), &payload); err != nil {
			continue
		}
		if payload.AmountCents <= 0 {
			continue
		}
		if !amountsWithinTolerance(payload.AmountCents, ev.AmountCents, 0.02) {
			continue
		}
		loopIssuer := strings.ToLower(strings.TrimSpace(payload.Issuer))
		if loopIssuer != "" && evIssuer != "" && !strings.Contains(evIssuer, loopIssuer) && !strings.Contains(loopIssuer, evIssuer) {
			continue
		}
		if err := lc.closeLoop(ctx, ev.UserID, l, ev.ID, "cross_app_bill_match"); err != nil {
			return err
		}
	}
	return nil
}

func (lc *LoopCloser) closeLoop(ctx context.Context, userID string, loop OpenLoop, eventID, reason string) error {
	if err := lc.repo.ResolveOpenLoop(ctx, userID, loop.ID, eventID); err != nil {
		return err
	}
	if lc.emitBlockSSE != nil {
		lc.emitBlockSSE(userID, loop.ID, "block.updated", map[string]any{
			"loop_id":              loop.ID,
			"status":               "resolved",
			"fingerprint":          loop.Fingerprint,
			"resolved_by_event_id": eventID,
			"reason":               reason,
		})
	}
	return nil
}

func amountsWithinTolerance(expectedCents, actualCents int64, ratio float64) bool {
	diff := math.Abs(float64(expectedCents - actualCents))
	maxDiff := math.Abs(float64(expectedCents)) * ratio
	return diff <= maxDiff
}

// WhatsAppReplyFingerprint gera o fingerprint padrão para fechamento determinístico de resposta WhatsApp.
func WhatsAppReplyFingerprint(remoteJID string) string {
	return "reply:wa:" + strings.TrimSpace(remoteJID)
}
