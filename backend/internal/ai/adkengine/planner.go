package adkengine

import (
	"encoding/json"
	"fmt"
	"strings"
)

// PlanStep representa uma etapa discreta dentro de um plano de execução multi-domínio.
type PlanStep struct {
	ID              int    `json:"id"`
	Domain          string `json:"domain"`
	Action          string `json:"action"`
	ExpectedOutcome string `json:"expected_outcome"`
	RequiresWrite   bool   `json:"requires_write"`
}

// ExecutionPlan estrutura o plano de ação JSON para intenções multi-etapa (M6 / MLY-15).
type ExecutionPlan struct {
	Goal      string     `json:"goal"`
	MultiStep bool       `json:"multi_step"`
	Steps     []PlanStep `json:"steps"`
}

type domainPlannerSpec struct {
	domain        string
	cues          []string
	readAction    string
	writeAction   string
	readOutcome   string
	writeOutcome  string
	writeVerbCues []string
}

var plannerDomainSpecs = []domainPlannerSpec{
	{
		domain:        "finance",
		cues:          []string{"fatura", "cartão", "cartao", "saldo", "gast", "finan", "limite", "orçamento", "orcamento", "boleto", "parcela", "economiz", "pix"},
		readAction:    "Consultar resumo financeiro, faturas e limites via finance_manager",
		writeAction:   "Registrar ou ajustar lançamento financeiro sob validação",
		readOutcome:   "Dados financeiros reais obtidos sem estimativas",
		writeOutcome:  "Alteração financeira confirmada ou pendente de aprovação HITL",
		writeVerbCues: []string{"paga", "pague", "pagar", "registra", "registre", "lança", "lance"},
	},
	{
		domain:        "calendar",
		cues:          []string{"agenda", "compromiss", "reunião", "reuniao", "horário", "horario", "evento", "booking", "dentista", "médico", "medico"},
		readAction:    "Verificar compromissos e janelas livres via calendar_manager",
		writeAction:   "Agendar ou atualizar evento na agenda via calendar_manager",
		readOutcome:   "Horários disponíveis e conflitos verificados",
		writeOutcome:  "Evento criado/atualizado com confirmação ou pedido de aprovação HITL",
		writeVerbCues: []string{"marca", "marque", "marcar", "agenda", "agende", "agendar", "reagenda", "reagende", "cancela", "cancele", "remova", "exclua"},
	},
	{
		domain:        "tasks",
		cues:          []string{"tarefa", "pendência", "pendencia", "lembrete", "todo", "fazer"},
		readAction:    "Listar tarefas e pendências via task_and_pending_manager",
		writeAction:   "Criar ou concluir tarefa via task_and_pending_manager",
		readOutcome:   "Lista atualizada de tarefas obtida",
		writeOutcome:  "Tarefa criada/concluída ou aguardando confirmação HITL",
		writeVerbCues: []string{"cria", "crie", "criar", "adiciona", "adicione", "anota", "anote", "conclui", "conclua", "lembra", "lembre"},
	},
	{
		domain:        "search",
		cues:          []string{"pesquis", "busca", "cotação", "cotacao", "preço", "preco", "notícia", "noticia", "selic", "dólar", "dolar", "compar"},
		readAction:    "Pesquisar fontes atualizadas via vito_research_agent",
		writeAction:   "Pesquisar e consolidar fontes verificáveis na web",
		readOutcome:   "Fatos recentes e URLs verificadas coletados",
		writeOutcome:  "Fontes verificadas coletadas",
		writeVerbCues: nil,
	},
	{
		domain:        "workspace",
		cues:          []string{"calcul", "juros", "csv", "planilha", "drive", "docs", "documento", "conver", "clima", "sandbox"},
		readAction:    "Executar cálculo determinístico ou consulta no vito_workspace_agent",
		writeAction:   "Gerar ou atualizar artefato no vito_workspace_agent sob HITL",
		readOutcome:   "Cálculo exato ou documento processado",
		writeOutcome:  "Documento atualizado com confirmação",
		writeVerbCues: []string{"salva", "salve", "escreve", "escreva", "cria documento", "atualiza planilha"},
	},
	{
		domain:        "comms",
		cues:          []string{"whatsapp", "zap", "mensagem", "e-mail", "email", "gmail", "avisa", "avise", "manda", "mande", "envia", "envie"},
		readAction:    "Consultar mensagens/e-mails ou resolver contato via vito_comms_agent",
		writeAction:   "Preparar rascunho ou envio externo via vito_comms_agent (HITL obrigatório)",
		readOutcome:   "Contexto de conversa e destinatário identificados",
		writeOutcome:  "Envio submetido ao ConfirmationGate para aprovação humana",
		writeVerbCues: []string{"manda", "mande", "mandar", "envia", "envie", "enviar", "avisa", "avise", "avisar", "responde", "responda"},
	},
	{
		domain:        "bots",
		cues:          []string{"bot ", "bots", "rotina", "vigília", "vigilia", "monitora", "radar"},
		readAction:    "Consultar rotinas e bots ativos via radar_and_trigger_manager",
		writeAction:   "Criar ou atualizar bot proativo via vito_bots_architect",
		readOutcome:   "Status dos bots verificado",
		writeOutcome:  "Bot criado/atualizado com confirmação",
		writeVerbCues: []string{"cria", "crie", "criar", "monitora", "monitore", "ativa", "ative", "exclui", "exclua"},
	},
}

// BuildExecutionPlan constrói um plano JSON determinístico quando o roteador indica intenção multi-etapa.
func BuildExecutionPlan(message string, decision EffortDecision) *ExecutionPlan {
	if !decision.NeedsPlanner {
		return nil
	}
	trimmed := strings.TrimSpace(message)
	if trimmed == "" {
		return nil
	}
	lower := strings.ToLower(trimmed)

	var steps []PlanStep
	for _, spec := range plannerDomainSpecs {
		if !containsAnySubstr(lower, spec.cues) {
			continue
		}
		isWrite := len(spec.writeVerbCues) > 0 && containsAnySubstr(lower, spec.writeVerbCues)
		action := spec.readAction
		outcome := spec.readOutcome
		if isWrite {
			action = spec.writeAction
			outcome = spec.writeOutcome
		}
		steps = append(steps, PlanStep{
			ID:              len(steps) + 1,
			Domain:          spec.domain,
			Action:          action,
			ExpectedOutcome: outcome,
			RequiresWrite:   isWrite,
		})
	}

	if len(steps) < 2 {
		steps = ensureMultiStepFallback(lower, steps)
	}

	return &ExecutionPlan{
		Goal:      trimmed,
		MultiStep: len(steps) > 1,
		Steps:     steps,
	}
}

func ensureMultiStepFallback(lower string, existing []PlanStep) []PlanStep {
	if len(existing) == 0 {
		existing = append(existing, PlanStep{
			ID:              1,
			Domain:          "context",
			Action:          "Coletar dados reais nos domínios envolvidos antes de decidir",
			ExpectedOutcome: "Informações verificadas sem suposições",
		})
	}
	existing = append(existing, PlanStep{
		ID:              len(existing) + 1,
		Domain:          "synthesis",
		Action:          "Consolidar resultados das ferramentas e validar parâmetros obrigatórios",
		ExpectedOutcome: "Resposta final factual ou pedido curto de confirmação/esclarecimento",
		RequiresWrite:   containsAnySubstr(lower, []string{"cria", "crie", "marca", "marque", "agenda", "agende", "envia", "envie", "manda", "mande"}),
	})
	return existing
}

func containsAnySubstr(text string, cues []string) bool {
	for _, c := range cues {
		if strings.Contains(text, c) {
			return true
		}
	}
	return false
}

// ToJSON serializa o plano de execução para auditoria e injeção estruturada.
func (p *ExecutionPlan) ToJSON() string {
	if p == nil {
		return ""
	}
	b, err := json.Marshal(p)
	if err != nil {
		return ""
	}
	return string(b)
}

// FormatPlanForContext formata o plano estruturado para o contexto volátil do turno do coordenador.
func (p *ExecutionPlan) FormatPlanForContext() string {
	if p == nil || len(p.Steps) == 0 {
		return ""
	}
	var sb strings.Builder
	sb.WriteString("### PLANO DE EXECUÇÃO MULTI-ETAPA (PLANNER)\n")
	sb.WriteString("Execute as etapas abaixo na ordem, validando resultados reais antes de responder:\n")
	sb.WriteString("```json\n")
	if b, err := json.MarshalIndent(p, "", "  "); err == nil {
		sb.WriteString(string(b))
		sb.WriteString("\n")
	} else {
		sb.WriteString(fmt.Sprintf(`{"goal":%q,"steps":%d}`, p.Goal, len(p.Steps)))
		sb.WriteString("\n")
	}
	sb.WriteString("```\n")
	sb.WriteString("REGRA DO PLANNER: Nunca dê uma etapa como concluída sem observar sucesso real da ferramenta correspondente; para ações de escrita/envio, respeite a confirmação humana (HITL).")
	return sb.String()
}
