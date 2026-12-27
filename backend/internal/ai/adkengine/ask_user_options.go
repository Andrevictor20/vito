package adkengine

import (
	"fmt"
	"strings"

	"github.com/google/uuid"
	"google.golang.org/adk/v2/agent"
	"google.golang.org/adk/v2/tool"
	"google.golang.org/adk/v2/tool/functiontool"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// ClarifyOption representa uma opção clicável/falada do bloco choice_prompt.
type ClarifyOption struct {
	ID          string `json:"id"`
	Label       string `json:"label"`
	Hint        string `json:"hint,omitempty"`
	Recommended bool   `json:"recommended,omitempty"`
}

// AskUserOptionsArgs define os argumentos da tool core ask_user_options.
type AskUserOptionsArgs struct {
	Question      string          `json:"question"`
	Options       []ClarifyOption `json:"options"`
	AllowFreeText bool            `json:"allow_free_text,omitempty"`
}

// AskUserOptionsResult é o retorno estruturado devolvido ao LLM após emitir o choice_prompt.
type AskUserOptionsResult struct {
	Status       string          `json:"status"`
	BlockID      string          `json:"block_id"`
	Question     string          `json:"question"`
	Options      []ClarifyOption `json:"options"`
	FormattedMsg string          `json:"formatted_message"`
}

// BuildChoicePromptCard constrói um ChatCard/UIBlock do tipo choice_prompt multi-canal.
func BuildChoicePromptCard(question string, options []ClarifyOption, allowFreeText bool) domain.ChatCard {
	blockID := "choice_" + uuid.NewString()[:8]
	cleanOpts := normalizeClarifyOptions(options)
	schema := map[string]any{
		"type":            "choice_prompt",
		"question":        strings.TrimSpace(question),
		"options":         cleanOpts,
		"allow_free_text": allowFreeText,
	}
	subtitle := FormatOptionsForTextChannel(cleanOpts)
	return domain.ChatCard{
		ID:          blockID,
		Type:        "choice_prompt",
		Title:       strings.TrimSpace(question),
		Subtitle:    subtitle,
		ActionLabel: "Escolher",
		InputSchema: schema,
	}
}

// FormatOptionsForChannel formata as opções de forma limpa para App, Voz, WhatsApp ou Telegram.
func FormatOptionsForChannel(question string, options []ClarifyOption, channel string) string {
	ch := strings.ToLower(strings.TrimSpace(channel))
	cleanOpts := normalizeClarifyOptions(options)
	q := strings.TrimSpace(question)
	if strings.Contains(ch, "voice") {
		labels := make([]string, 0, len(cleanOpts))
		for _, o := range cleanOpts {
			labels = append(labels, o.Label)
		}
		if len(labels) >= 2 {
			return fmt.Sprintf("%s %s ou %s?", strings.TrimSuffix(q, "?"), strings.Join(labels[:len(labels)-1], ", "), labels[len(labels)-1])
		}
		return q
	}
	var b strings.Builder
	b.WriteString(q)
	for i, o := range cleanOpts {
		rec := ""
		if o.Recommended {
			rec = " (sugerido)"
		}
		fmt.Fprintf(&b, "\n%d · %s%s", i+1, o.Label, rec)
		if o.Hint != "" {
			fmt.Fprintf(&b, " — %s", o.Hint)
		}
	}
	return b.String()
}

// FormatOptionsForTextChannel retorna lista numerada compacta para subtítulo de card.
func FormatOptionsForTextChannel(options []ClarifyOption) string {
	parts := make([]string, 0, len(options))
	for i, o := range options {
		parts = append(parts, fmt.Sprintf("%d · %s", i+1, o.Label))
	}
	return strings.Join(parts, "  ")
}

func normalizeClarifyOptions(options []ClarifyOption) []ClarifyOption {
	limit := len(options)
	if limit > 4 {
		limit = 4
	}
	out := make([]ClarifyOption, 0, limit)
	for i := 0; i < limit; i++ {
		lbl := strings.TrimSpace(options[i].Label)
		if lbl == "" {
			continue
		}
		id := strings.TrimSpace(options[i].ID)
		if id == "" {
			id = fmt.Sprintf("opt_%d", i+1)
		}
		out = append(out, ClarifyOption{
			ID:          id,
			Label:       lbl,
			Hint:        strings.TrimSpace(options[i].Hint),
			Recommended: options[i].Recommended,
		})
	}
	return out
}

// NewAskUserOptionsTool cria a ferramenta core ADK ask_user_options (emite UIBlock choice_prompt).
func NewAskUserOptionsTool() (tool.Tool, error) {
	return functiontool.New(functiontool.Config{
		Name:        "ask_user_options",
		Description: "Quando houver ambiguidade real mesmo após investigar ou múltiplas opções plausíveis, apresenta 2 a 4 opções curtas e clicáveis (choice_prompt) para o usuário escolher em 1 toque ou por voz. Destaque a mais provável com recommended=true.",
	}, func(ctx agent.Context, args AskUserOptionsArgs) (AskUserOptionsResult, error) {
		opts := normalizeClarifyOptions(args.Options)
		if len(opts) == 0 {
			return AskUserOptionsResult{}, fmt.Errorf("ask_user_options exige ao menos 1 opção")
		}
		q := strings.TrimSpace(args.Question)
		if q == "" {
			q = "Qual destas opções você prefere?"
		}
		card := BuildChoicePromptCard(q, opts, args.AllowFreeText)
		channel := ""
		if meta := TurnExecutionMetaFromContext(ctx); meta != nil {
			channel = meta.Channel
		}
		if col := turnCollectorFromAgentContext(ctx); col != nil {
			col.Mu.Lock()
			col.Cards = append(col.Cards, card)
			col.Mu.Unlock()
		}
		return AskUserOptionsResult{
			Status:       "AWAITING_USER_CHOICE",
			BlockID:      card.ID,
			Question:     q,
			Options:      opts,
			FormattedMsg: FormatOptionsForChannel(q, opts, channel),
		}, nil
	})
}
