package adkengine

import (
	"fmt"
	"strings"
)

// DetectMemoryContradiction detecta atualizações explícitas de hábito ou preferência
// e retorna uma diretiva para SUBSTITUIR a regra antiga em vez de acumular conflitos.
func DetectMemoryContradiction(text string) (topic string, replacementHint string, ok bool) {
	normalized := strings.Join(strings.Fields(strings.ToLower(strings.TrimSpace(text))), " ")
	if normalized == "" {
		return "", "", false
	}

	markers := []string{
		"agora uso mais",
		"mudei meu",
		"mudei minha",
		"troquei para",
		"troquei de",
		"não uso mais",
		"nao uso mais",
		"parei de usar",
		"passei a usar",
		"prefiro agora",
	}

	for _, marker := range markers {
		idx := strings.Index(normalized, marker)
		if idx == -1 {
			continue
		}
		tail := strings.TrimSpace(normalized[idx+len(marker):])
		tail = strings.Trim(tail, ".,;:!?\"'()")
		words := strings.Fields(tail)
		if len(words) > 6 {
			words = words[:6]
		}
		topic = strings.Join(words, " ")
		if topic == "" {
			topic = marker
		}
		replacementHint = fmt.Sprintf(
			"Atualização de preferência detectada (%q): SUBSTITUA a preferência ou hábito anterior sobre esse tema na memória em vez de acumular regras conflitantes.",
			topic,
		)
		return topic, replacementHint, true
	}

	return "", "", false
}
