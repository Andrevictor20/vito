package proactive

import (
	"context"
	"strings"
)

// RefineToneProfileFromDiff compara o rascunho original com o texto final aprovado pelo usuário
// e gera um resumo curto de estilo para refinar people.tone_profile.
func RefineToneProfileFromDiff(originalDraft, finalText string) string {
	orig := strings.TrimSpace(originalDraft)
	fin := strings.TrimSpace(finalText)
	if fin == "" || orig == fin {
		return ""
	}
	var traits []string
	if len(fin) < int(float64(len(orig))*0.75) {
		traits = append(traits, "conciso e direto")
	} else if len(fin) > int(float64(len(orig))*1.3) {
		traits = append(traits, "detalhado e explicativo")
	}

	lowOrig := strings.ToLower(orig)
	lowFin := strings.ToLower(fin)
	if strings.Contains(lowOrig, "prezado") && !strings.Contains(lowFin, "prezado") {
		traits = append(traits, "informal")
	} else if !strings.Contains(lowOrig, "prezado") && strings.Contains(lowFin, "prezado") {
		traits = append(traits, "formal")
	}
	if strings.Contains(lowFin, "oi ") || strings.Contains(lowFin, "fala ") || strings.Contains(lowFin, "valeu") {
		traits = append(traits, "saudação casual")
	}
	if strings.Contains(lowFin, "atenciosamente") || strings.Contains(lowFin, "att.") {
		traits = append(traits, "fechamento formal")
	}
	if strings.Contains(lowFin, "abraço") || strings.Contains(lowFin, "abs") {
		traits = append(traits, "fechamento próximo")
	}
	if len(traits) == 0 {
		traits = append(traits, "ajustado manualmente")
	}
	return strings.Join(traits, ", ")
}

// CalibratePersonTone persiste o tone_profile refinado no grafo se houver diferença relevante.
func (r *GraphRepo) CalibratePersonTone(ctx context.Context, userID, personID, originalDraft, finalText string) (string, error) {
	profile := RefineToneProfileFromDiff(originalDraft, finalText)
	if profile == "" || personID == "" {
		return "", nil
	}
	if err := r.UpdateToneProfile(ctx, userID, personID, profile); err != nil {
		return "", err
	}
	return profile, nil
}
