package memory

import (
	"context"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/repository"
)

// TemporalAction define a decisão determinística de consolidação temporal de fatos.
type TemporalAction string

const (
	TemporalActionNOOP   TemporalAction = "NOOP"
	TemporalActionADD    TemporalAction = "ADD"
	TemporalActionUPDATE TemporalAction = "UPDATE"
	TemporalActionDELETE TemporalAction = "DELETE"
)

// TemporalCandidate representa uma memória ativa candidata à consolidação.
type TemporalCandidate struct {
	ID      string
	Content string
	Vec     []float32
}

var revocationPhrases = []string{
	"esqueci",
	"esquece",
	"não quero mais",
	"nao quero mais",
	"parei de",
	"não gosto mais",
	"nao gosto mais",
	"cancela a preferência",
	"cancelei",
	"deixei de",
}

var temporalStopWords = map[string]bool{
	"a": true, "o": true, "e": true, "de": true, "do": true, "da": true,
	"em": true, "no": true, "na": true, "para": true, "por": true, "com": true,
	"sem": true, "que": true, "se": true, "um": true, "uma": true, "eu": true,
	"meu": true, "minha": true, "mais": true, "nao": true, "não": true,
	"prefiro": true, "gosto": true, "quero": true, "parei": true, "deixei": true,
}

func tokenizeSignificant(text string) map[string]struct{} {
	lower := strings.ToLower(strings.TrimSpace(text))
	raw := strings.FieldsFunc(lower, func(r rune) bool {
		return !(r >= 'a' && r <= 'z' || r >= '0' && r <= '9' || r >= 'à' && r <= 'ÿ')
	})
	out := make(map[string]struct{}, len(raw))
	for _, t := range raw {
		if len(t) < 2 || temporalStopWords[t] {
			continue
		}
		out[t] = struct{}{}
	}
	return out
}

func lexicalOverlap(a, b string) int {
	ta := tokenizeSignificant(a)
	tb := tokenizeSignificant(b)
	count := 0
	for k := range ta {
		if _, ok := tb[k]; ok {
			count++
		}
	}
	return count
}

func isRevocationText(text string) bool {
	lower := strings.ToLower(strings.TrimSpace(text))
	for _, phrase := range revocationPhrases {
		if strings.Contains(lower, phrase) {
			return true
		}
	}
	return false
}

func hasOppositePolarity(a, b string) bool {
	la := " " + strings.ToLower(a) + " "
	lb := " " + strings.ToLower(b) + " "
	pairs := [][2]string{
		{" sem ", " com "},
		{" não ", " "},
		{" nao ", " "},
		{"odeio", "amo"},
		{"odeio", "gosto"},
	}
	for _, p := range pairs {
		aHasFirst := strings.Contains(la, p[0])
		bHasFirst := strings.Contains(lb, p[0])
		aHasSecond := strings.Contains(la, p[1])
		bHasSecond := strings.Contains(lb, p[1])
		if p[1] == " " {
			if aHasFirst != bHasFirst {
				return true
			}
			continue
		}
		if (aHasFirst && bHasSecond) || (aHasSecond && bHasFirst) {
			return true
		}
	}
	return false
}

func hasDivergentValue(a, b string) bool {
	la := strings.ToLower(strings.TrimSpace(a))
	lb := strings.ToLower(strings.TrimSpace(b))
	if la == lb {
		return false
	}
	prefixes := []string{"moro em ", "moro no ", "moro na ", "trabalho na ", "trabalho no ", "trabalho em "}
	for _, p := range prefixes {
		if strings.HasPrefix(la, p) && strings.HasPrefix(lb, p) {
			return true
		}
		if strings.Contains(la, "moro ") && strings.Contains(lb, "moro ") {
			return true
		}
		if strings.Contains(la, "trabalho ") && strings.Contains(lb, "trabalho ") {
			return true
		}
	}
	return false
}

// ClassifyMemoryOperation decide de forma determinística entre NOOP, ADD, UPDATE e DELETE.
func ClassifyMemoryOperation(newFact string, newVec []float32, candidates []TemporalCandidate) (TemporalAction, string) {
	if strings.TrimSpace(newFact) == "" || len(candidates) == 0 {
		return TemporalActionADD, ""
	}

	type scoredCandidate struct {
		c       TemporalCandidate
		cos     float64
		overlap int
	}
	scored := make([]scoredCandidate, 0, len(candidates))
	for _, c := range candidates {
		cos := 0.0
		if len(newVec) > 0 && len(c.Vec) == len(newVec) {
			cos = repository.CosineSimilarity(newVec, c.Vec)
		}
		scored = append(scored, scoredCandidate{
			c:       c,
			cos:     cos,
			overlap: lexicalOverlap(newFact, c.Content),
		})
	}
	sort.Slice(scored, func(i, j int) bool {
		if scored[i].cos != scored[j].cos {
			return scored[i].cos > scored[j].cos
		}
		return scored[i].overlap > scored[j].overlap
	})
	if len(scored) > 5 {
		scored = scored[:5]
	}

	best := scored[0]
	if isRevocationText(newFact) && (best.cos >= 0.55 || best.overlap >= 2) {
		return TemporalActionDELETE, best.c.ID
	}

	for _, sc := range scored {
		opposite := hasOppositePolarity(newFact, sc.c.Content)
		divergent := hasDivergentValue(newFact, sc.c.Content)
		if sc.cos >= 0.94 && !opposite && !divergent {
			return TemporalActionNOOP, sc.c.ID
		}
		if opposite && (sc.cos >= 0.55 || sc.overlap >= 1) {
			return TemporalActionUPDATE, sc.c.ID
		}
		if sc.cos >= 0.72 && (opposite || divergent) {
			return TemporalActionUPDATE, sc.c.ID
		}
	}

	return TemporalActionADD, ""
}

// ConsolidateFactTemporal consolida um novo fato contra as memórias ativas do usuário
// aplicando NOOP, DELETE, UPDATE (fecha valid_to + superseded_by) ou ADD (com valid_from).
func (s *SQLiteMemoryService) ConsolidateFactTemporal(
	ctx context.Context,
	userID, category, content string,
	importance int,
) (TemporalAction, string, error) {
	content = strings.TrimSpace(content)
	if s == nil || s.factRepo == nil || strings.TrimSpace(userID) == "" || content == "" {
		return TemporalActionNOOP, "", nil
	}
	if category == "" {
		category = "preference"
	}
	if importance <= 0 {
		importance = 3
	}

	var newVec []float32
	if s.embedder != nil {
		if vec, err := s.embedder(ctx, content); err == nil && len(vec) > 0 {
			newVec = vec
		}
	}

	activeMems, _ := s.factRepo.SearchRelevantHybrid(userID, content, 5, newVec)
	vecMap := s.factRepo.LoadUserEmbeddings(userID)
	candidates := make([]TemporalCandidate, 0, len(activeMems))
	for _, m := range activeMems {
		candidates = append(candidates, TemporalCandidate{
			ID:      m.ID,
			Content: m.Content,
			Vec:     vecMap[m.ID],
		})
	}

	action, targetID := ClassifyMemoryOperation(content, newVec, candidates)
	switch action {
	case TemporalActionNOOP:
		return TemporalActionNOOP, targetID, nil
	case TemporalActionDELETE:
		if err := s.factRepo.CloseMemoryTemporal(targetID, userID, ""); err != nil {
			return action, targetID, err
		}
		return TemporalActionDELETE, targetID, nil
	case TemporalActionUPDATE:
		now := time.Now().UTC()
		newID := uuid.New().String()
		mem := &domain.Memory{
			ID:         newID,
			UserID:     userID,
			Category:   category,
			Content:    content,
			Importance: importance,
			Confidence: 0.90,
			ValidFrom:  now.Format(time.RFC3339),
			CreatedAt:  now,
			UpdatedAt:  now,
		}
		if err := s.factRepo.Create(mem); err != nil {
			return action, "", err
		}
		if len(newVec) > 0 {
			modelID := s.embeddingModelID
			if modelID == "" {
				modelID = "gemini-embedding-001"
			}
			_ = s.factRepo.UpsertEmbedding(ctx, newID, userID, modelID, newVec)
		}
		if err := s.factRepo.CloseMemoryTemporal(targetID, userID, newID); err != nil {
			return action, newID, err
		}
		return TemporalActionUPDATE, newID, nil
	default:
		now := time.Now().UTC()
		newID := uuid.New().String()
		mem := &domain.Memory{
			ID:         newID,
			UserID:     userID,
			Category:   category,
			Content:    content,
			Importance: importance,
			Confidence: 0.85,
			ValidFrom:  now.Format(time.RFC3339),
			CreatedAt:  now,
			UpdatedAt:  now,
		}
		if err := s.factRepo.Create(mem); err != nil {
			return TemporalActionADD, "", err
		}
		if len(newVec) > 0 {
			modelID := s.embeddingModelID
			if modelID == "" {
				modelID = "gemini-embedding-001"
			}
			_ = s.factRepo.UpsertEmbedding(ctx, newID, userID, modelID, newVec)
		}
		return TemporalActionADD, newID, nil
	}
}

// GetCoreMemoryBlock retorna o bloco ultra-compacto de memória essencial (<= 1200 chars / ~300 tokens).
func (s *SQLiteMemoryService) GetCoreMemoryBlock(userID string) string {
	if s == nil || s.factRepo == nil || strings.TrimSpace(userID) == "" {
		return ""
	}
	return s.factRepo.GetCoreMemoryBlock(userID, 1200)
}
