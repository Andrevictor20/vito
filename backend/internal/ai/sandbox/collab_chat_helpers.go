package sandbox

import (
	"fmt"
	"strings"

	"github.com/andrevmp/vito/backend/internal/spaces"
)

// CollaborationDefaults gera estado inicial sensato e lista sugestões/perguntas de refinamento
// para qualquer tipo de colaboração criada via chat (poll, trip, goal, booking, custom_artifact).
func CollaborationDefaults(kind, title string, options []string, initialState map[string]any) (state map[string]any, suggestions []string) {
	state = map[string]any{}
	for k, v := range initialState {
		state[k] = v
	}

	k := strings.ToLower(strings.TrimSpace(kind))
	if k == "" {
		k = spaces.KindPoll
	}

	switch k {
	case spaces.KindPoll:
		if len(options) > 0 {
			state["options"] = options
		} else if existing, ok := state["options"].([]any); !ok || len(existing) == 0 {
			suggestions = append(suggestions,
				"Quais opções você quer colocar na votação? (ex.: Quinta 19h, Sexta 20h, Sábado 18h)",
				"Quer definir um prazo de encerramento ou manter aberta até todos votarem?",
			)
		}
		if _, ok := state["votes"]; !ok {
			state["votes"] = map[string][]string{}
		}
		if _, ok := state["status"]; !ok {
			state["status"] = "open"
		}

	case spaces.KindTrip:
		if _, ok := state["items"]; !ok {
			if len(options) > 0 {
				items := make([]map[string]any, 0, len(options))
				for i, opt := range options {
					items = append(items, map[string]any{
						"id":    fmt.Sprintf("item-%d", i+1),
						"title": strings.TrimSpace(opt),
						"done":  false,
					})
				}
				state["items"] = items
			} else {
				state["items"] = []map[string]any{}
				suggestions = append(suggestions,
					"Qual o destino e as datas aproximadas da viagem?",
					"Quer que eu já sugira um roteiro inicial com transporte, hospedagem e passeios?",
					"Tem algum orçamento estimado por pessoa?",
				)
			}
		}

	case spaces.KindGoal:
		if _, ok := state["items"]; !ok {
			if len(options) > 0 {
				items := make([]map[string]any, 0, len(options))
				for i, opt := range options {
					items = append(items, map[string]any{
						"id":    fmt.Sprintf("meta-%d", i+1),
						"title": strings.TrimSpace(opt),
						"done":  false,
					})
				}
				state["items"] = items
			} else {
				state["items"] = []map[string]any{}
				suggestions = append(suggestions,
					"Qual é o critério de sucesso ou meta numérica (ex.: 10 treinos/mês, economizar R$ 1.000)?",
					"Quer definir um prazo e convidar alguém da sua Rede para acompanhar junto?",
				)
			}
		}

	case spaces.KindBooking:
		if len(options) > 0 {
			state["options"] = options
		} else if existing, ok := state["options"].([]any); !ok || len(existing) == 0 {
			suggestions = append(suggestions,
				"Quais horários ou dias prefere oferecer no agendamento?",
				"Qual a duração padrão (30 min, 1 hora ou 2 horas)?",
			)
		}
		if _, ok := state["duration_min"]; !ok {
			state["duration_min"] = 60
		}

	default:
		if _, ok := state["items"]; !ok {
			state["items"] = []map[string]any{}
		}
		suggestions = append(suggestions,
			"Quer que eu adicione itens iniciais ou convide alguém da sua Rede pelo @handle?",
		)
	}

	if strings.TrimSpace(title) == "" {
		suggestions = append([]string{"Qual título curto você quer dar para essa colaboração?"}, suggestions...)
	}

	return state, suggestions
}

// CollabChatGuidance instrui o LLM a sempre conduzir criações de colaboração de forma conversacional,
// perguntando dados faltantes e sugerindo opções práticas.
const CollabChatGuidance = "Quando o usuário pedir para criar qualquer colaboração (votação/poll, roteiro de viagem/trip, meta/goal, agendamento/booking, artefato/custom_artifact ou encontro Vito ↔ Vito), " +
	"conduza de forma natural e rápida: se faltarem dados importantes (ex.: opções da votação, destino/datas da viagem, critério/prazo da meta, duração/janela ou pessoa @handle), " +
	"pergunte de forma breve e já sugira 2–3 opções práticas prontas para o usuário escolher ou confirmar. " +
	"Use list_network_connections para checar amigos reais antes de convidar ou negociar. " +
	"Após criar, sempre informe o link compartilhável /s/<slug> e ofereça ajustar ou convidar conexões."
