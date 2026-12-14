package service

import (
	"context"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// ImplicitFeedbackService transforma rejeições e edições HITL em preferências aprendidas persistentes (MLY-17).
type ImplicitFeedbackService struct {
	memRepo domain.MemoryRepository
}

// NewImplicitFeedbackService instancia o serviço de aprendizado contínuo a partir de feedback implícito.
func NewImplicitFeedbackService(memRepo domain.MemoryRepository) *ImplicitFeedbackService {
	return &ImplicitFeedbackService{memRepo: memRepo}
}

// RecordHITLRejection registra uma rejeição no ConfirmationGate como preferência persistente do usuário.
func (s *ImplicitFeedbackService) RecordHITLRejection(
	ctx context.Context,
	userID, toolName, operation, reason string,
	params map[string]any,
) string {
	if ImplicitFeedbackDisabled || strings.TrimSpace(userID) == "" {
		return ""
	}
	cleanReason := strings.TrimSpace(reason)
	if cleanReason == "" {
		cleanReason = "ação rejeitada pelo usuário sem motivo adicional"
	}
	target := extractPreferenceTarget(params)
	var insight string
	if target != "" {
		insight = fmt.Sprintf("Preferência HITL (%s/%s, %s): usuário rejeitou '%s'. Evite repetir sem ajuste.", toolName, operation, target, cleanReason)
	} else {
		insight = fmt.Sprintf("Preferência HITL (%s/%s): usuário rejeitou '%s'. Evite repetir sem ajuste.", toolName, operation, cleanReason)
	}
	s.persistPreference(ctx, userID, insight)
	return insight
}

// RecordHITLEdit compara parâmetros originais e editados no HITL e grava regra de preferência aprendida.
func (s *ImplicitFeedbackService) RecordHITLEdit(
	ctx context.Context,
	userID, entity string,
	before, after map[string]any,
) string {
	if ImplicitFeedbackDisabled || strings.TrimSpace(userID) == "" || len(after) == 0 {
		return ""
	}
	keys := make([]string, 0, len(after))
	for k := range after {
		keys = append(keys, k)
	}
	sort.Strings(keys)

	var changes []string
	for _, k := range keys {
		newVal := strings.TrimSpace(fmt.Sprint(after[k]))
		oldVal := strings.TrimSpace(fmt.Sprint(before[k]))
		if newVal == "" || newVal == "<nil>" {
			continue
		}
		if _, existed := before[k]; existed && strings.EqualFold(oldVal, newVal) {
			continue
		}
		if existedStr := oldVal; existedStr != "" && existedStr != "<nil>" && before[k] != nil {
			changes = append(changes, fmt.Sprintf("%s de '%s' para '%s'", k, existedStr, newVal))
		} else {
			changes = append(changes, fmt.Sprintf("%s para '%s'", k, newVal))
		}
	}
	if len(changes) == 0 {
		return ""
	}
	insight := fmt.Sprintf("Preferência aprendida (%s): usuário ajustou %s. Adote este padrão em propostas futuras.", entity, strings.Join(changes, "; "))
	s.persistPreference(ctx, userID, insight)
	return insight
}

// ListLearnedPreferences retorna as preferências aprendidas recentes para injeção no contexto Nível 1.
func (s *ImplicitFeedbackService) ListLearnedPreferences(_ context.Context, userID string, limit int) []string {
	if s == nil || s.memRepo == nil || strings.TrimSpace(userID) == "" {
		return nil
	}
	if limit <= 0 {
		limit = 5
	}
	mems, err := s.memRepo.ListByUser(userID, limit*4)
	if err != nil || len(mems) == 0 {
		return nil
	}
	var out []string
	for _, m := range mems {
		if m.SupersededBy != "" {
			continue
		}
		if m.Category == "preference" || strings.HasPrefix(m.Content, "Preferência") {
			out = append(out, m.Content)
			if len(out) >= limit {
				break
			}
		}
	}
	return out
}

func (s *ImplicitFeedbackService) persistPreference(_ context.Context, userID, insight string) {
	if s != nil && s.memRepo != nil {
		now := time.Now().UTC()
		_ = s.memRepo.Create(&domain.Memory{
			ID:         uuid.New().String(),
			UserID:     userID,
			Category:   "preference",
			Content:    insight,
			Importance: 4,
			Confidence: 0.92,
			CreatedAt:  now,
			UpdatedAt:  now,
		})
	}
	EmitImplicitFeedback(userID, insight)
}

func extractPreferenceTarget(params map[string]any) string {
	if len(params) == 0 {
		return ""
	}
	for _, key := range []string{"title", "recipient", "to", "subject", "category"} {
		if v, ok := params[key].(string); ok && strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}
