package ai

import (
	"fmt"
	"strings"
)

// LongAudioTranscriptThreshold defines the minimum transcript length (in runes)
// for treating an audio message as long enough to summarize with commitments.
const LongAudioTranscriptThreshold = 120

// MultimodalActionPlan describes the suggested next action for a multimodal turn.
type MultimodalActionPlan struct {
	MediaKind          string `json:"media_kind"`
	Category           string `json:"category"`
	SuggestedAction    string `json:"suggested_action"`
	ActionLabel        string `json:"action_label"`
	ShouldSummarize    bool   `json:"should_summarize"`
	ExtractCommitments bool   `json:"extract_commitments"`
	Directive          string `json:"directive"`
}

// ClassifyMultimodalAction inspects media kind, optional caption, and transcript
// to propose a concise 1-tap action for images/documents or a bullet summary with
// extracted commitments for long audio messages.
func ClassifyMultimodalAction(mediaKind, caption, transcript string) MultimodalActionPlan {
	kind := strings.ToLower(strings.TrimSpace(mediaKind))
	trimmedCaption := strings.TrimSpace(caption)
	trimmedTranscript := strings.TrimSpace(transcript)
	combined := strings.ToLower(strings.TrimSpace(kind + " " + trimmedCaption + " " + trimmedTranscript))

	if isAudioMediaKind(kind) {
		return classifyAudioAction(kind, trimmedTranscript, combined)
	}

	if isVisualMediaKind(kind) || hasVisualHintKeyword(combined) {
		return classifyVisualAction(kind, combined)
	}

	return MultimodalActionPlan{
		MediaKind: kind,
		Category:  "none",
	}
}

// FormatForTurn renders a crisp PT-BR directive ready to be appended to the LLM turn context.
func (p MultimodalActionPlan) FormatForTurn() string {
	if strings.TrimSpace(p.Directive) != "" {
		return strings.TrimSpace(p.Directive)
	}
	if p.ShouldSummarize || p.ExtractCommitments {
		return "Resumo de áudio longo: responda em 2–3 tópicos curtos e extraia explicitamente os compromissos, prazos ou promessas mencionados."
	}
	if p.SuggestedAction == "" || p.ActionLabel == "" {
		return ""
	}
	return fmt.Sprintf(
		"Mídia detectada (%s): interprete o conteúdo e ofereça a ação rápida de 1 toque '%s' (%s).",
		p.Category,
		p.ActionLabel,
		p.SuggestedAction,
	)
}

func classifyAudioAction(kind, trimmedTranscript, combined string) MultimodalActionPlan {
	if len([]rune(trimmedTranscript)) > LongAudioTranscriptThreshold {
		plan := MultimodalActionPlan{
			MediaKind:          kind,
			Category:           "long_audio",
			SuggestedAction:    "summarize_commitments",
			ActionLabel:        "Resumir e extrair combinados",
			ShouldSummarize:    true,
			ExtractCommitments: true,
			Directive:          "Áudio longo detectado: resuma em 2–3 tópicos objetivos e liste compromissos, prazos ou promessas citados. Ofereça criar tarefa ou evento se houver data.",
		}
		return plan
	}

	if containsAny(combined, "lembrar", "tarefa", "fazer", "enviar", "pagar", "comprar", "resolver", "marcar") {
		return MultimodalActionPlan{
			MediaKind:       kind,
			Category:        "audio",
			SuggestedAction: "create_task",
			ActionLabel:     "Criar tarefa",
			Directive:       "Áudio curto com ação detectada: responda de forma direta e sugira a ação rápida de 1 toque 'Criar tarefa' (create_task).",
		}
	}

	return MultimodalActionPlan{
		MediaKind:       kind,
		Category:        "audio",
		SuggestedAction: "draft_reply",
		ActionLabel:     "Rascunhar resposta",
		Directive:       "Áudio curto recebido: responda em PT-BR objetivo e ofereça a ação rápida de 1 toque 'Rascunhar resposta' (draft_reply) se couber retorno.",
	}
}

func classifyVisualAction(kind, combined string) MultimodalActionPlan {
	if kind == "" {
		kind = "image"
	}

	switch {
	case containsAny(combined, "boleto", "fatura", "código de barras", "codigo de barras", "vencimento", "pix", "linha digitável", "linha digitavel"):
		plan := MultimodalActionPlan{
			MediaKind:       kind,
			Category:        "bill",
			SuggestedAction: "register_bill",
			ActionLabel:     "Registrar conta",
		}
		plan.Directive = buildVisualDirective(plan.Category, "valor, vencimento e beneficiário", plan.ActionLabel, plan.SuggestedAction)
		return plan

	case containsAny(combined, "nota fiscal", "nf-e", "nfe", "danfe", "cupom fiscal", "recibo", "comprovante"):
		plan := MultimodalActionPlan{
			MediaKind:       kind,
			Category:        "receipt",
			SuggestedAction: "register_bill",
			ActionLabel:     "Registrar conta",
		}
		plan.Directive = buildVisualDirective(plan.Category, "valor total, data e estabelecimento", plan.ActionLabel, plan.SuggestedAction)
		return plan

	case containsAny(combined, "convite", "invite", "reunião", "reuniao", "evento", "casamento", "aniversário", "aniversario", "consulta", "jantar", "save the date", "ingresso", "horário", "horario"):
		plan := MultimodalActionPlan{
			MediaKind:       kind,
			Category:        "invite",
			SuggestedAction: "create_event",
			ActionLabel:     "Criar evento",
		}
		plan.Directive = buildVisualDirective(plan.Category, "título, data, horário e local", plan.ActionLabel, plan.SuggestedAction)
		return plan

	case containsAny(combined, "whatsapp", "mensagem", "conversa", "e-mail", "email", "chat", "dm", "responder", "resposta", "pergunta"):
		plan := MultimodalActionPlan{
			MediaKind:       kind,
			Category:        "screenshot",
			SuggestedAction: "draft_reply",
			ActionLabel:     "Rascunhar resposta",
		}
		plan.Directive = buildVisualDirective(plan.Category, "contexto e tom da conversa", plan.ActionLabel, plan.SuggestedAction)
		return plan

	case containsAny(combined, "print", "screenshot", "tarefa", "pendência", "pendencia", "lembrar", "resolver", "entregar"):
		plan := MultimodalActionPlan{
			MediaKind:       kind,
			Category:        "screenshot",
			SuggestedAction: "create_task",
			ActionLabel:     "Criar tarefa",
		}
		plan.Directive = buildVisualDirective(plan.Category, "ação pendente e prazo se visível", plan.ActionLabel, plan.SuggestedAction)
		return plan

	default:
		plan := MultimodalActionPlan{
			MediaKind:       kind,
			Category:        "image",
			SuggestedAction: "create_task",
			ActionLabel:     "Criar tarefa",
		}
		plan.Directive = buildVisualDirective(plan.Category, "pontos principais da imagem", plan.ActionLabel, plan.SuggestedAction)
		return plan
	}
}

func buildVisualDirective(category, fields, label, action string) string {
	return fmt.Sprintf(
		"Mídia visual (%s) detectada: extraia %s de forma enxuta e sugira 1 toque '%s' (%s).",
		category,
		fields,
		label,
		action,
	)
}

func isAudioMediaKind(kind string) bool {
	return containsAny(kind, "audio", "áudio", "voice", "ptt", "recording")
}

func isVisualMediaKind(kind string) bool {
	return containsAny(kind, "image", "photo", "foto", "print", "screenshot", "pdf", "doc")
}

func hasVisualHintKeyword(text string) bool {
	return containsAny(text, "boleto", "convite", "nota fiscal", "nf-e", "nfe", "danfe", "print")
}

func containsAny(text string, terms ...string) bool {
	for _, term := range terms {
		if strings.Contains(text, term) {
			return true
		}
	}
	return false
}
