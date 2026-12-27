package ai_test

import (
	"strings"
	"testing"

	"github.com/andrevmp/vito/backend/internal/ai"
)

func TestMultimodalActionHintImages(t *testing.T) {
	cases := []struct {
		name           string
		mediaKind      string
		caption        string
		transcript     string
		wantCategory   string
		wantAction     string
		wantLabelMatch string
	}{
		{
			name:           "boleto registers bill",
			mediaKind:      "image",
			caption:        "Boleto da internet vence amanhã",
			wantCategory:   "bill",
			wantAction:     "register_bill",
			wantLabelMatch: "Registrar conta",
		},
		{
			name:           "nota fiscal registers bill",
			mediaKind:      "pdf",
			caption:        "Nota fiscal do mercado",
			wantCategory:   "receipt",
			wantAction:     "register_bill",
			wantLabelMatch: "Registrar conta",
		},
		{
			name:           "convite creates event",
			mediaKind:      "image",
			caption:        "Convite de casamento sábado às 18h",
			wantCategory:   "invite",
			wantAction:     "create_event",
			wantLabelMatch: "Criar evento",
		},
		{
			name:           "print de conversa drafts reply",
			mediaKind:      "print",
			caption:        "Print da mensagem no WhatsApp perguntando se posso ir",
			wantCategory:   "screenshot",
			wantAction:     "draft_reply",
			wantLabelMatch: "Rascunhar resposta",
		},
		{
			name:           "print de pendencia creates task",
			mediaKind:      "screenshot",
			caption:        "Print da pendência para resolver segunda",
			wantCategory:   "screenshot",
			wantAction:     "create_task",
			wantLabelMatch: "Criar tarefa",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			plan := ai.ClassifyMultimodalAction(tc.mediaKind, tc.caption, tc.transcript)
			if plan.Category != tc.wantCategory {
				t.Fatalf("category = %q, want %q", plan.Category, tc.wantCategory)
			}
			if plan.SuggestedAction != tc.wantAction {
				t.Fatalf("suggested_action = %q, want %q", plan.SuggestedAction, tc.wantAction)
			}
			directive := plan.FormatForTurn()
			if !strings.Contains(directive, tc.wantLabelMatch) {
				t.Fatalf("directive %q missing label %q", directive, tc.wantLabelMatch)
			}
		})
	}
}

func TestMultimodalActionHintAudio(t *testing.T) {
	longTranscript := "Oi, tudo bem? Só passando para avisar que eu consigo te enviar a proposta revisada até quarta-feira à tarde e também prometo confirmar o horário da reunião com o time financeiro amanhã de manhã."
	if len([]rune(longTranscript)) <= ai.LongAudioTranscriptThreshold {
		t.Fatalf("expected test transcript > %d runes", ai.LongAudioTranscriptThreshold)
	}

	plan := ai.ClassifyMultimodalAction("audio", "", longTranscript)
	if !plan.ShouldSummarize {
		t.Fatalf("expected ShouldSummarize = true for long audio")
	}
	if !plan.ExtractCommitments {
		t.Fatalf("expected ExtractCommitments = true for long audio")
	}
	if plan.Category != "long_audio" {
		t.Fatalf("category = %q, want %q", plan.Category, "long_audio")
	}
	directive := plan.FormatForTurn()
	if !strings.Contains(directive, "2–3 tópicos") {
		t.Fatalf("expected directive %q to request 2-3 bullet points", directive)
	}
	if !strings.Contains(strings.ToLower(directive), "compromiss") {
		t.Fatalf("expected directive %q to extract commitments", directive)
	}

	shortPlan := ai.ClassifyMultimodalAction("audio", "", "Pode me lembrar de ligar para o João?")
	if shortPlan.ShouldSummarize {
		t.Fatalf("expected ShouldSummarize = false for short audio")
	}
	if shortPlan.SuggestedAction != "create_task" {
		t.Fatalf("short audio suggested_action = %q, want %q", shortPlan.SuggestedAction, "create_task")
	}
}
