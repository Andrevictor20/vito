package skills

import (
	"fmt"
	"sort"
	"strings"
)

// Skill representa o conhecimento progressivo (L1/L2/L3) de uma integração.
// Unifica integrações nativas em Go e toolkits long-tail do Composio.
type Skill struct {
	Toolkit   string            // slug canônico (ex.: "linear", "notion", "gmail")
	Category  string            // email|tasks|notes|calendar|messaging|code|files|finance
	Native    bool              // true para integrações zero-hop em Go
	L1Summary string            // 1 linha cacheável com inclusão e exclusão explícitas
	L2Doc     string            // SKILL.md (10-20 linhas) + exemplos JSON válidos
	Resources map[string]string // Nível 3: operadores avançados sob demanda
}

// Registry mantém as skills disponíveis com geração determinística do índice L1.
type Registry struct {
	items map[string]Skill
}

// DefaultRegistry retorna o registry pré-carregado com os playbooks essenciais do Vito 2.0.
func DefaultRegistry() *Registry {
	r := &Registry{items: make(map[string]Skill)}
	for _, s := range builtinSkills() {
		r.Register(s)
	}
	return r
}

// Register adiciona ou atualiza uma skill no registry.
func (r *Registry) Register(s Skill) {
	key := strings.ToLower(strings.TrimSpace(s.Toolkit))
	if key == "" {
		return
	}
	s.Toolkit = key
	r.items[key] = s
}

// Get retorna uma skill pelo slug do toolkit.
func (r *Registry) Get(toolkit string) (Skill, bool) {
	if r == nil {
		return Skill{}, false
	}
	s, ok := r.items[strings.ToLower(strings.TrimSpace(toolkit))]
	return s, ok
}

// BuildL1Index gera o bloco estático e ordenado de 1 linha por toolkit (100% cacheável).
func (r *Registry) BuildL1Index(connected []string) string {
	if r == nil {
		return ""
	}
	var keys []string
	if len(connected) == 0 {
		for k := range r.items {
			keys = append(keys, k)
		}
	} else {
		seen := make(map[string]bool, len(connected))
		for _, c := range connected {
			k := strings.ToLower(strings.TrimSpace(c))
			if !seen[k] {
				if _, ok := r.items[k]; ok {
					seen[k] = true
					keys = append(keys, k)
				}
			}
		}
	}
	sort.Strings(keys)
	var b strings.Builder
	for _, k := range keys {
		s := r.items[k]
		b.WriteString("- ")
		b.WriteString(s.Toolkit)
		b.WriteString(": ")
		b.WriteString(s.L1Summary)
		b.WriteByte('\n')
	}
	return strings.TrimSpace(b.String())
}

// LoadSkill devolve o documento Nível 2 (SKILL.md) do toolkit.
func (r *Registry) LoadSkill(toolkit string) (string, error) {
	s, ok := r.Get(toolkit)
	if !ok {
		return "", fmt.Errorf("skill não encontrada para o toolkit %q", toolkit)
	}
	return s.L2Doc, nil
}

// LoadResource devolve um recurso Nível 3 (referência avançada) sob demanda.
func (r *Registry) LoadResource(toolkit, resourceName string) (string, error) {
	s, ok := r.Get(toolkit)
	if !ok {
		return "", fmt.Errorf("skill não encontrada para o toolkit %q", toolkit)
	}
	resKey := strings.ToLower(strings.TrimSpace(resourceName))
	for k, v := range s.Resources {
		if strings.ToLower(k) == resKey {
			return v, nil
		}
	}
	return "", fmt.Errorf("recurso %q não encontrado na skill %q", resourceName, toolkit)
}

func builtinSkills() []Skill {
	return []Skill{
		{
			Toolkit:   "linear",
			Category:  "tasks",
			Native:    true,
			L1Summary: "issues de engenharia, sprints e bugs; NÃO usar para notas pessoais (use notion).",
			L2Doc: `# Linear Skill (L2)
- Resolver team_id em workspace_entities antes de criar issue.
- Mapear prioridade: 1=urgent, 2=high, 3=medium, 4=low.
- Exemplo: {"title":"Corrigir timeout SSE","team_id":"eng","priority":2}`,
			Resources: map[string]string{
				"filters": "Filtros suportados: state.type, assignee.email, cycle.isActive, labels.name.",
			},
		},
		{
			Toolkit:   "notion",
			Category:  "notes",
			Native:    true,
			L1Summary: "notas pessoais, páginas e bases de conhecimento; NÃO usar para bugs/sprints (use linear).",
			L2Doc: `# Notion Skill (L2)
- Checar schema de propriedades da database em workspace_entities antes de criar página.
- Nunca inventar nome de coluna ou opção de select.
- Exemplo: {"database_id":"db_123","title":"Ata Sync","properties":{"Status":"Ativo"}}`,
			Resources: map[string]string{
				"filters": "Filtros JSON Notion: property, select.equals, date.on_or_after, compound and/or.",
			},
		},
		{
			Toolkit:   "gmail",
			Category:  "email",
			Native:    false,
			L1Summary: "e-mails pessoais/trabalho e rascunhos; NÃO usar para mensagens instantâneas (use whatsapp ou slack).",
			L2Doc: `# Gmail Skill (L2)
- Para leitura, limitar maxResults <= 10 e priorizar metadados (from, subject, date, snippet).
- Para envio, exigir aprovação explícita via UIBlock action_proposal quando houver destinatário externo.
- Exemplo: {"query":"from:stripe newer_than:7d","max_results":5}`,
			Resources: map[string]string{
				"query_syntax": "Operadores Gmail: from:, to:, subject:, has:attachment, newer_than:7d, is:unread, label:.",
			},
		},
		{
			Toolkit:   "slack",
			Category:  "messaging",
			Native:    true,
			L1Summary: "canais e mensagens de equipe; NÃO usar para e-mails formais (use gmail).",
			L2Doc: `# Slack Skill (L2)
- Sempre resolver channel_id em workspace_entities antes de postar.
- Preferir responder em thread_ts quando o usuário referenciar uma conversa existente.
- Exemplo: {"channel":"C0123ABC","text":"Deploy concluído."}`,
			Resources: map[string]string{
				"search": "Operadores Slack: in:#canal, from:@usuario, after:2026-01-01, has:link.",
			},
		},
		{
			Toolkit:   "trello",
			Category:  "tasks",
			Native:    true,
			L1Summary: "quadros, listas e cartões simples; NÃO usar para notas longas (use notion).",
			L2Doc: `# Trello Skill (L2)
- Resolver board_id e list_id em workspace_entities antes de criar cartão.
- Exemplo: {"list_id":"lst_456","name":"Revisar contrato","desc":"Validar cláusula 4"}`,
			Resources: map[string]string{
				"operators": "Filtros Trello: list, label, due:week, member.",
			},
		},
		{
			Toolkit:   "googlecalendar",
			Category:  "calendar",
			Native:    true,
			L1Summary: "compromissos, reuniões e disponibilidade; NÃO usar para tarefas sem horário (use todo/linear).",
			L2Doc: `# Google Calendar Skill (L2)
- Converter datas relativas para RFC3339 com timezone local do usuário.
- Sempre checar conflitos de horário antes de propor criação de evento.
- Exemplo: {"summary":"1:1 Produto","start":"2026-12-26T14:00:00-03:00","end":"2026-12-26T14:30:00-03:00"}`,
			Resources: map[string]string{
				"recurrence": "RRULE RFC5545: FREQ=WEEKLY;BYDAY=MO,WE,FR.",
			},
		},
		{
			Toolkit:   "jira",
			Category:  "tasks",
			Native:    false,
			L1Summary: "backlog e tickets técnicos corporativos; NÃO usar para notas pessoais (use notion).",
			L2Doc: `# Jira Skill (L2)
- Confirmar project_key e issue_type antes de criar ticket.
- Exemplo: {"project_key":"ENG","issue_type":"Bug","summary":"Erro 500 no checkout"}`,
			Resources: map[string]string{
				"jql": "JQL: project = ENG AND status != Done AND assignee = currentUser() ORDER BY priority DESC.",
			},
		},
		{
			Toolkit:   "github",
			Category:  "code",
			Native:    false,
			L1Summary: "repositórios, issues e pull requests; NÃO usar para notas gerais (use notion).",
			L2Doc: `# GitHub Skill (L2)
- Sempre especificar owner e repo; nunca assumir repositório quando houver ambiguidade.
- Exemplo: {"owner":"org","repo":"app","state":"open","per_page":10}`,
			Resources: map[string]string{
				"search": "Qualificadores GitHub: is:pr is:open author:@me label:bug sort:updated-desc.",
			},
		},
		{
			Toolkit:   "finance",
			Category:  "finance",
			Native:    true,
			L1Summary: "Saldo livre, parcelas, próximos meses, cartão de terceiro, PF/PJ, fila Para revisar, alertas de teto, metas e retrospectiva; NÃO mutar dados brutos do Pluggy.",
			L2Doc: `# Finance Skill (L2)
- Sempre usar "Saldo livre" (nunca o termo em inglês "Safe-to-Spend").
- Respeitar space_scope ("personal" | "business" | "all") e is_third_party_card (compras sem is_mine=1 ficam fora do Saldo livre).
- Antes de responder "posso comprar?", consultar finance_get_pulse + finance_get_future_commitments(6) + finance_budget_alerts.
- Gastos rápidos vão para finance_queue_expense (merge automático com Pluggy em até 72h, ±1 centavo).
- Se o usuário lançar gasto sem dizer qual cartão/escopo e houver ambiguidade, acionar ask_user_options.
- O Vito NÃO executa Pix nem transferências bancárias diretas: deixe isso claro e ofereça lembrete ou rascunho de mensagem.
- Para "contas fixas sem fatura", distinguir contas fixas recorrentes (finance_recurring_bills, sem card_bill) de gastos variáveis totais.
- Exemplo: {"action":"finance_get_future_commitments","months":6,"scope":"personal"}`,
			Resources: map[string]string{
				"tools_v3": "finance_get_future_commitments, finance_best_card_today, finance_set_card_prefs, finance_mark_transaction_owner, finance_queue_expense, finance_resolve_review, finance_edit_transaction, finance_upsert_budget_alert, finance_manage_goal, finance_get_retrospective.",
			},
		},
		{
			Toolkit:   "googlemeet",
			Category:  "meetings",
			Native:    false,
			L1Summary: "reuniões em vídeo, links e participantes no Google Meet; NÃO usar para agenda sem vídeo (use googlecalendar).",
			L2Doc: `# Google Meet Skill (L2)
- Use para listar reuniões, obter links de chamada e conferir participantes.
- Para criar eventos com horário, prefira googlecalendar com conferência Meet.`,
		},
		{
			Toolkit:   "circleback_mcp",
			Category:  "meetings",
			Native:    false,
			L1Summary: "gravações, atas, transcrições e action items de reuniões via Circleback.",
			L2Doc: `# Circleback Skill (L2)
- Busque reuniões recentes por título, data ou participante.
- Extraia apenas decisões, pendências e trechos relevantes da transcrição.`,
		},
		{
			Toolkit:   "fathom",
			Category:  "meetings",
			Native:    false,
			L1Summary: "resumos, gravações e transcrições de calls no Fathom.",
			L2Doc: `# Fathom Skill (L2)
- Consulte reuniões gravadas para recuperar resumos, action items e decisões.
- Evite despejar transcrições inteiras; sintetize em tópicos objetivos.`,
		},
		{
			Toolkit:   "zoom",
			Category:  "meetings",
			Native:    false,
			L1Summary: "reuniões, links de acesso e gravações no Zoom.",
			L2Doc: `# Zoom Skill (L2)
- Use para listar reuniões agendadas, consultar gravações ou criar links Zoom.
- Confirme fuso horário antes de propor criação de nova reunião.`,
		},
		{
			Toolkit:   "googledrive",
			Category:  "files",
			Native:    false,
			L1Summary: "busca e organização de arquivos e pastas no Google Drive.",
			L2Doc: `# Google Drive Skill (L2)
- Pesquise por nome, tipo MIME ou pasta antes de tentar ler um arquivo.
- Nunca altere permissões de compartilhamento sem confirmação explícita.`,
		},
		{
			Toolkit:   "googledocs",
			Category:  "notes",
			Native:    false,
			L1Summary: "leitura, criação e edição de documentos de texto no Google Docs.",
			L2Doc: `# Google Docs Skill (L2)
- Localize o document_id via Drive ou busca antes de ler ou editar.
- Resuma documentos longos em vez de colar o texto bruto inteiro.`,
		},
		{
			Toolkit:   "googlesheets",
			Category:  "files",
			Native:    false,
			L1Summary: "leitura e atualização de planilhas e tabelas no Google Sheets.",
			L2Doc: `# Google Sheets Skill (L2)
- Informe sempre spreadsheet_id e intervalo (ex.: A1:D20).
- Confirme antes de sobrescrever células existentes.`,
		},
		{
			Toolkit:   "googleslides",
			Category:  "files",
			Native:    false,
			L1Summary: "consulta e estruturação de apresentações no Google Slides.",
			L2Doc: `# Google Slides Skill (L2)
- Localize o presentation_id antes de ler slides ou notas do apresentador.
- Estruture conteúdo novo em tópicos curtos por slide.`,
		},
	}
}
