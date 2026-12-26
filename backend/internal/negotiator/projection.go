package negotiator

import (
	"fmt"
	"regexp"
	"sort"
	"strings"
	"time"
)

// OpaqueFreeSlot é a única estrutura de agenda que pode cruzar o firewall de privacidade.
// Títulos, locais, descrições e participantes privados jamais existem aqui.
type OpaqueFreeSlot struct {
	Start time.Time `json:"start"`
	End   time.Time `json:"end"`
	Score int       `json:"score"`
}

// BusyInterval representa um intervalo ocupado sem nenhum metadado privado.
type BusyInterval struct {
	Start time.Time
	End   time.Time
}

var (
	emailRe = regexp.MustCompile(`(?i)[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}`)
	phoneRe = regexp.MustCompile(`\+?\d[\d\-\s\(\)]{7,}\d`)
)

// SanitizeShortNote aplica o Outbound Policy Gate anti-PII e limita a 140 chars.
func SanitizeShortNote(note string) string {
	s := strings.TrimSpace(note)
	s = emailRe.ReplaceAllString(s, "[contato oculto]")
	s = phoneRe.ReplaceAllString(s, "[telefone oculto]")
	runes := []rune(s)
	if len(runes) > 140 {
		s = string(runes[:140])
	}
	return s
}

// ProjectFreeSlots converte intervalos ocupados em janelas livres opacas respeitando WorkHoursOnly.
func ProjectFreeSlots(windowStart, windowEnd time.Time, duration time.Duration, busy []BusyInterval, workHoursOnly bool) []OpaqueFreeSlot {
	if duration <= 0 {
		duration = 30 * time.Minute
	}
	if !windowEnd.After(windowStart) {
		return nil
	}
	step := 30 * time.Minute
	slots := make([]OpaqueFreeSlot, 0)

	for t := windowStart.UTC().Truncate(step); t.Add(duration).Before(windowEnd.UTC()) || t.Add(duration).Equal(windowEnd.UTC()); t = t.Add(step) {
		end := t.Add(duration)
		if workHoursOnly {
			wd := t.Weekday()
			if wd == time.Saturday || wd == time.Sunday {
				continue
			}
			// Horário comercial padrão UTC-3 aproximado (11:00–21:00 UTC ≈ 08:00–18:00 BRT).
			if t.Hour() < 11 || end.Hour() > 21 || (end.Hour() == 21 && end.Minute() > 0) {
				continue
			}
		}
		overlaps := false
		for _, b := range busy {
			if t.Before(b.End) && end.After(b.Start) {
				overlaps = true
				break
			}
		}
		if !overlaps {
			score := scoreSlot(t)
			slots = append(slots, OpaqueFreeSlot{Start: t, End: end, Score: score})
		}
	}
	return slots
}

// IntersectFreeSlots calcula deterministicamente (0 tokens) os top 3 horários comuns.
func IntersectFreeSlots(a, b []OpaqueFreeSlot, maxResults int) []OpaqueFreeSlot {
	if maxResults <= 0 {
		maxResults = 3
	}
	bMap := make(map[string]OpaqueFreeSlot, len(b))
	for _, s := range b {
		bMap[s.Start.UTC().Format(time.RFC3339)+"|"+s.End.UTC().Format(time.RFC3339)] = s
	}
	common := make([]OpaqueFreeSlot, 0)
	for _, s := range a {
		key := s.Start.UTC().Format(time.RFC3339) + "|" + s.End.UTC().Format(time.RFC3339)
		if other, ok := bMap[key]; ok {
			common = append(common, OpaqueFreeSlot{
				Start: s.Start.UTC(),
				End:   s.End.UTC(),
				Score: s.Score + other.Score,
			})
		}
	}
	sort.Slice(common, func(i, j int) bool {
		if common[i].Score != common[j].Score {
			return common[i].Score > common[j].Score
		}
		return common[i].Start.Before(common[j].Start)
	})
	if len(common) > maxResults {
		common = common[:maxResults]
	}
	return common
}

// BuildNegotiatorPrompt gera o contexto estritamente opaco para o agente negociador (sem PII/títulos).
func BuildNegotiatorPrompt(topic string, durationMin int, mySlots []OpaqueFreeSlot, peerSlots []OpaqueFreeSlot) string {
	var b strings.Builder
	fmt.Fprintf(&b, "Negocie um horário para: %s (%d min).\n", SanitizeShortNote(topic), durationMin)
	b.WriteString("Use apenas os horários livres opacos abaixo (nenhum detalhe privado é fornecido):\n")
	b.WriteString("Seus horários livres:\n")
	for _, s := range mySlots {
		fmt.Fprintf(&b, "- %s a %s (score=%d)\n", s.Start.Format(time.RFC3339), s.End.Format(time.RFC3339), s.Score)
	}
	b.WriteString("Horários livres do contato:\n")
	for _, s := range peerSlots {
		fmt.Fprintf(&b, "- %s a %s (score=%d)\n", s.Start.Format(time.RFC3339), s.End.Format(time.RFC3339), s.Score)
	}
	return b.String()
}

func scoreSlot(t time.Time) int {
	h := t.Hour()
	// Prefere meio da manhã / tarde em BRT.
	if h >= 13 && h <= 19 {
		return 10
	}
	if h >= 11 && h <= 21 {
		return 7
	}
	return 3
}
