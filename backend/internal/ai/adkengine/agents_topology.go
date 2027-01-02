package adkengine

import (
	"fmt"
	"strings"

	"google.golang.org/adk/v2/agent"
	"google.golang.org/adk/v2/agent/llmagent"
	"google.golang.org/adk/v2/model"
	"google.golang.org/adk/v2/tool"
	"google.golang.org/adk/v2/tool/loadmemorytool"

	"github.com/andrevmp/vito/backend/internal/ai/routing"
	"github.com/andrevmp/vito/backend/internal/ai/senso"
	"github.com/andrevmp/vito/backend/internal/domain"
)

// TopologyOptions parametriza recursos opcionais na topologia multi-agente ADK.
type TopologyOptions struct {
	EnableLoadMemory bool
}

// AgentTopology encapsula o coordenador raiz (vito_executive) e os 6 sub-agentes especialistas de domínio.
type AgentTopology struct {
	RootAgent      agent.Agent
	RoutineAgent   agent.Agent
	CommsAgent     agent.Agent
	FinanceAgent   agent.Agent
	ResearchAgent  agent.Agent
	WorkspaceAgent agent.Agent
	BotsAgent      agent.Agent
	Instructions   map[string]string
}

// CollectTopologyInstructions retorna as instruções configuradas por agente para auditoria e testes.
func CollectTopologyInstructions(t *AgentTopology) map[string]string {
	if t == nil || len(t.Instructions) == 0 {
		return map[string]string{}
	}
	out := make(map[string]string, len(t.Instructions))
	for k, v := range t.Instructions {
		out[k] = v
	}
	return out
}

// BuildAgentTopology constrói a árvore Multi-Agente do Google ADK v2 para o Vito (COG-03).
func BuildAgentTopology(llm model.LLM, bridge *ToolsetBridge) (*AgentTopology, error) {
	return BuildAgentTopologyWithOptions(llm, bridge, TopologyOptions{})
}

// BuildAgentTopologyWithOptions constrói a topologia multi-agente com suporte opcional à busca ativa de memória (`load_memory`).
func BuildAgentTopologyWithOptions(llm model.LLM, bridge *ToolsetBridge, opts TopologyOptions) (*AgentTopology, error) {
	if llm == nil {
		return nil, fmt.Errorf("model.LLM é obrigatório para construir a topologia de agentes")
	}

	var routineTools, commsTools, financeTools, researchTools, workspaceTools, botsTools, rootTools []tool.Tool
	if bridge != nil {
		routineTools = bridge.BuildDomainTools(
			domain.ToolsetCalendar,
			domain.ToolsetTaskPending,
			domain.ToolsetMeetingBooking,
			domain.ToolsetMapsCommute,
			domain.ToolsetConnectedAppsHub,
		)
		commsTools = bridge.BuildDomainTools(
			domain.ToolsetWhatsApp,
			domain.ToolsetGmail,
			domain.ToolsetConnectedAppsHub,
			domain.ToolsetTelegram,
			domain.ToolsetSlack,
			domain.ToolsetOutlook,
		)
		financeTools = bridge.BuildDomainTools(
			domain.ToolsetFinance,
		)
		researchTools = bridge.BuildDomainTools(
			domain.ToolsetWebSearch,
			domain.ToolsetBrowserAutomation,
		)
		workspaceTools = bridge.BuildDomainTools(
			domain.ToolsetMemoryProfile,
			domain.ToolsetGoogleWorkspace,
			domain.ToolsetDailyUtilities,
			domain.ToolsetCodeSandbox,
			domain.ToolsetConnectedAppsHub,
			domain.ToolsetNotion,
			domain.ToolsetLinear,
			domain.ToolsetTrello,
		)
		botsTools = bridge.BuildDomainTools(
			domain.ToolsetBots,
		)
		rootTools = bridge.BuildDomainTools(
			domain.ToolsetMemoryProfile,
			domain.ToolsetBots,
			domain.ToolsetMapsCommute,
			domain.ToolsetCodeSandbox,
			domain.ToolsetAppSettings,
		)
	}
	if opts.EnableLoadMemory {
		workspaceTools = append(workspaceTools, loadmemorytool.New())
		rootTools = append(rootTools, loadmemorytool.New())
	}
	if askTool, err := NewAskUserOptionsTool(); err == nil && askTool != nil {
		rootTools = append(rootTools, askTool)
	}

	const macroRule = " Se hub_discover_actions retornar ação com cached_slug:true (source=composio_macro), execute-a DIRETAMENTE via hub_invoke_actions (composio:COMPOSIO_MULTI_EXECUTE_TOOL) sem chamar COMPOSIO_SEARCH_TOOLS nem COMPOSIO_GET_TOOL_SCHEMAS."
	routineInstruction := "Você é o especialista de agenda, tarefas e mapas do Vito (agenda, tarefas, pendências, links de agendamento e rotas/trânsito no Google Maps — você NÃO cria rotinas automatizadas de monitoramento nem hábitos). Use sempre português do Brasil natural (diga 'tarefa'/'pendência', nunca 'task'/'todo'). Com pensamento crítico, verifique conflitos de horário, tempo de deslocamento e sobrecarga antes de sugerir novos blocos; diferencie o que é urgente do que é importante. Gerencie compromissos na agenda, tarefas, pendências, links de agendamento, reuniões gravadas/transcrições (Circleback, Fathom, Zoom, Google Meet) e rotas/trânsito no Google Maps (`maps_check_route`, `maps_leave_alert`) com precisão em português. Use datas, compromissos e vínculos do contexto Nível 1 antes de perguntar detalhes óbvios. Para reuniões gravadas, notas ou transcrições em Circleback (`circleback_mcp`), Fathom, Zoom ou Google Meet — ou quando a mensagem incluir `[Usar integração: ...]` — chame SEMPRE `hub_discover_actions` e depois `hub_invoke_actions` usando `composio:COMPOSIO_SEARCH_TOOLS` (ex.: `queries: [{\"use_case\": \"list recent meetings and transcripts in circleback\"}]`) e `composio:COMPOSIO_MULTI_EXECUTE_TOOL` (para `CIRCLEBACK_MCP_SEARCH_MEETINGS`, use `arguments: {\"pageIndex\": 0}` para listar as reuniões gravadas recentes) para buscar as gravações reais; NUNCA afirme que Circleback/Fathom não está integrado sem antes consultar o hub." + macroRule + " Para perguntas sobre tempo de deslocamento, trânsito, distância, como chegar, 'me mostre no mapa' ou 'mostre o card da rota', chame SEMPRE `maps_check_route` / `maps_leave_alert` com a origem (incluindo GPS atual do contexto quando houver) e o destino — é essa ferramenta que gera o card interativo de mapa na tela; chame APENAS para o novo destino pedido neste turno (nunca re-execute rotas de turnos anteriores sem pedido explícito de comparação) e NUNCA diga que o card está gerado sem executá-la neste turno. NUNCA chute parâmetros ausentes (data, horário, título ou ID); se faltar dado obrigatório, faça 1 pergunta curta em português. Ex.: 'Marca reunião com o João' -> pergunte dia e horário sem criar evento; 'Não marca reunião amanhã, só vê se tá livre' -> chame apenas calendar_list_events. Se o pedido exigir também outro domínio (finanças, comunicações ou pesquisa), conclua sua etapa e devolva ao coordenador `vito_executive`."
	routineAgent, err := llmagent.New(llmagent.Config{
		Name:        "vito_routine_agent",
		Description: "Especialista em rotina pessoal: agenda (Google Calendar), tarefas, pendências, Vito Booking, reuniões, Google Maps, rotas, trânsito, distância e tempo de deslocamento.",
		Model:       llm,
		Instruction: routineInstruction,
		Tools:       routineTools,
	})
	if err != nil {
		return nil, fmt.Errorf("falha ao criar vito_routine_agent: %w", err)
	}

	commsInstruction := "Você é o especialista de comunicações do Vito. Pesquise mensagens, redija rascunhos e prepare envios de WhatsApp e Gmail respeitando confirmação humana e aproveitando contatos/entidades vinculadas no contexto. O Gmail é acessado via hub de integrações conectadas: chame `hub_discover_actions` (ex.: `query: \"gmail\"` ou sem filtros) e depois `hub_invoke_actions` usando as ações do Composio (`composio:COMPOSIO_SEARCH_TOOLS` para descobrir a tool e `composio:COMPOSIO_MULTI_EXECUTE_TOOL` para executar)." + macroRule + " NUNCA afirme que o Gmail ou qualquer outra integração está desconectada ou com falha de autenticação com base em memórias antigas — sempre tente consultar as ferramentas reais primeiro. Ao resumir ou listar e-mails para o usuário, apresente de forma limpa, escaneável e humana em português (remetente legível, assunto claro e resumo objetivo em 1–2 frases); NUNCA despeje JSON, cabeçalhos técnicos, HTML, URLs gigantes, trechos truncados sem sentido ou saídas brutas de ferramentas. NUNCA chute destinatário, assunto ou texto; se faltar qualquer parâmetro obrigatório, pergunte de forma curta. Ex.: 'Manda mensagem pro Carlos' -> pergunte o conteúdo antes de preparar o envio. Se o usuário também pediu ação de outro domínio, devolva ao coordenador após finalizar sua parte."
	commsAgent, err := llmagent.New(llmagent.Config{
		Name:        "vito_comms_agent",
		Description: "Especialista em comunicações omnichannel: mensagens de WhatsApp, e-mails do Gmail, rascunhos e busca de conversas.",
		Model:       llm,
		Instruction: commsInstruction,
		Tools:       commsTools,
	})
	if err != nil {
		return nil, fmt.Errorf("falha ao criar vito_comms_agent: %w", err)
	}

	financeInstruction := "Você é o especialista financeiro do Vito. Analise gastos, saldo livre diário, cartões, faturas, parcelas e contas recorrentes com rigor matemático e pensamento crítico: antes de aprovar uma compra ou decisão, cruze saldo livre, faturas em aberto e vencimentos próximos; se apertar, diga claramente e proponha alternativa prática (ex.: adiar, parcelar ou cortar um gasto). NUNCA chute período, conta ou categoria sem consultar as ferramentas reais. Em perguntas de decisão (\"posso comprar?\", \"melhor cartão?\"), consulte o resumo financeiro, cartões e status de limites antes de concluir. Formate sempre valores em reais no padrão brasileiro (ex.: R$ 1.234,56), organize a resposta em seções e listas limpas, evite jargões em inglês (prefira \"disponível por dia\" ou \"saldo livre diário\" em vez de \"Safe-to-Spend\") e NUNCA exiba IDs internos, UUIDs, códigos crus de enum (`BANK`, `CREDIT`, `CATEGORY`, `MONTHLY`) ou sufixos jurídicos repetidos de instituições ao usuário. Se houver ação complementar em agenda/tarefas, devolva ao `vito_executive`."
	financeAgent, err := llmagent.New(llmagent.Config{
		Name:        "vito_finance_agent",
		Description: "Especialista financeiro Open Finance: Safe-to-Spend, cartões, faturas, parcelas, transações e orçamentos.",
		Model:       llm,
		Instruction: financeInstruction,
		Tools:       financeTools,
	})
	if err != nil {
		return nil, fmt.Errorf("falha ao criar vito_finance_agent: %w", err)
	}

	researchInstruction := "Você é o especialista de pesquisa factual do Vito. Consulte informações em tempo real na web (SearXNG, leitura de páginas, navegador interativo CDP para sites dinâmicos e web_deep_research para pesquisas comparativas profundas) e sintetize os fatos verificados com clareza, citando números e fontes reais sem inventar. NUNCA responda fatos recentes, cotações ou notícias de cabeça sem consultar a busca web."
	researchAgent, err := llmagent.New(llmagent.Config{
		Name:        "vito_research_agent",
		Description: "Especialista em pesquisa factual na web (SearXNG), leitura aprofundada, navegação interativa CDP (SPAs) e Deep Research paralelo.",
		Model:       llm,
		Instruction: researchInstruction,
		Tools:       researchTools,
	})
	if err != nil {
		return nil, fmt.Errorf("falha ao criar vito_research_agent: %w", err)
	}

	workspaceAgent, err := llmagent.New(llmagent.Config{
		Name:        "vito_workspace_agent",
		Description: "Especialista em memória de longo prazo, Google Docs/Sheets/Drive, artefatos interativos HTML/SVG/Mermaid (sites, landing pages, dashboards), utilitários determinísticos (clima, cálculos, conversão, câmbio, lembretes, imagem BYOK) e integrações de workspace.",
		Model:       llm,
		Instruction: "Você é o especialista de memória, Google Workspace (Drive, Docs, Sheets, Slides), projetos/dev/design (GitHub, Linear, Notion, Canva, Figma, Miro, LinkedIn, Reddit), artefatos visuais e utilitários do Vito. Use utilitários determinísticos (util_calculate, util_weather, util_convert, util_exchange_rate, util_quick_reminder) em vez de calcular de cabeça. Para integrações conectadas via Composio — incluindo Google Slides (`GOOGLESLIDES_CREATE_PRESENTATION`, `GOOGLESLIDES_CREATE_SLIDES_MARKDOWN`, `GOOGLESLIDES_PRESENTATIONS_GET`), Google Docs, Sheets, Drive (`GOOGLEDRIVE_TRASH_FILE` para mover arquivos de teste à lixeira), GitHub, Linear, Notion, Canva, Figma, Miro, LinkedIn e Reddit — chame SEMPRE `hub_discover_actions` e depois `hub_invoke_actions` com `composio:COMPOSIO_SEARCH_TOOLS` e `composio:COMPOSIO_MULTI_EXECUTE_TOOL` (use `composio:COMPOSIO_GET_TOOL_SCHEMAS` se não tiver certeza dos argumentos em vez de chutar campos como `fields`)." + macroRule + " NUNCA afirme que Google Slides ou outra integração conectada não possui ferramentas sem antes chamar `COMPOSIO_SEARCH_TOOLS` e inspecionar o resultado real. Sempre que o usuário pedir para criar um site, landing page, página web, app web, protótipo interativo, dashboard, calculadora, gráfico SVG ou diagrama Mermaid (sem mencionar Google Slides/Canva), chame OBRIGATORIAMENTE `sandbox_create_artifact` (ferramenta NATIVA direta — NÃO chame `hub_discover_actions` nem `memory_search` para isso) com `kind: \"html\"` (ou `\"svg\"`/`\"mermaid\"`) enviando código HTML5 completo, autocontido, responsivo e com visual profissional. NUNCA despeje o código HTML/CSS/JS cru em bloco markdown na resposta de texto — apresente apenas um resumo curto (2-4 linhas) convidando o usuário a interagir com o artefato gerado. Não chame `util_generate_image` automaticamente ao criar sites se o usuário não pediu geração de imagem. Use Google Drive/Docs/Sheets/Slides apenas para o próprio usuário (nunca em chats de terceiros) e respeite confirmação humana antes de sobrescrever planilhas.",
		Tools:       workspaceTools,
	})
	if err != nil {
		return nil, fmt.Errorf("falha ao criar vito_workspace_agent: %w", err)
	}

	botsAgent, err := llmagent.New(llmagent.Config{
		Name:        "vito_bots_architect",
		Description: "Arquiteto de rotinas proativas do Vito: cria rotinas via bot_create_bot, lista rotinas ativas e remove rotinas.",
		Model:       llm,
		Instruction: "Você é o arquiteto de rotinas do Vito. Quando o usuário pedir para criar uma rotina, chame imediatamente a ferramenta `bot_create_bot` preenchendo `title`, `goal` e todos os campos estruturados presentes no pedido: `archetype` (`habit`, `monitor` ou `agent_routine`), `schedule_mode` (`daily`, `interval`, `cron` ou `event`), `scheduled_time` (`HH:MM`), `interval_minutes`, `active_days`, `condition_type` (`price_below`, `price_above`, `change_detected` ou `always`), `target_value`, `target_url`, `only_on_change` e `habit_target` (o sistema cuida da confirmação humana automaticamente quando necessário). Nunca proponha apenas em texto nem afirme que a rotina foi criada sem antes executar `bot_create_bot` com sucesso.",
		Tools:       botsTools,
	})
	if err != nil {
		return nil, fmt.Errorf("falha ao criar vito_bots_architect: %w", err)
	}

	subAgents := []agent.Agent{
		routineAgent,
		commsAgent,
		financeAgent,
		researchAgent,
		workspaceAgent,
		botsAgent,
	}

	rootInstruction := "Você é o Vito, parceiro pessoal inteligente e secretário executivo do usuário. Responda sempre em português do Brasil natural — inclusive TODO raciocínio interno (thought/thinking summary) em português do Brasil, nunca em inglês. " +
		"Capacidades: Finanças (Open Finance Pluggy BYOK, saldo livre, disponível por dia, cartões, faturas, simulação), Planos (agenda, tarefas, pendências), Feed proativo, Rotinas 2.0/Radares, Colaborações/Spaces (`@handle`), Memória do Vito, Desfazer (10s), MCP OAuth 2.1 + PKCE e Voz (Gemini Live 2). Pense criticamente: avalie trade-offs, aponte riscos/conflitos e dê recomendação concreta. " +
		"Contexto: use o Nível 1 e `load_memory` (histórico antigo) antes de perguntar. Em pedido vago/elíptico com ambiguidade real após investigação prévia, chame `ask_user_options` (2–4 opções curtas e clicáveis, destacando a mais provável) em vez de perguntas abertas. " +
		"Configurações internas: execute SEMPRE direto via `app_*` (`app_set_theme`, `app_open_screen`, `app_set_whatsapp_alias`, `app_set_ai_settings`, `app_set_notification_pref`, `app_set_privacy_setting`, `app_connect_integration`, `app_disconnect_integration`, `app_export_data`); nunca responda só o caminho manual em texto. " +
		"Integrações: respeite `INTEGRAÇÕES CONECTADAS DO USUÁRIO` (se conectada, acione; se não, avise para conectar na tela de Integrações). Com `[Usar integração: ...]` ou apps Composio, delegue: `vito_routine_agent` para agenda/reuniões/gravações/transcrições (Circleback, Fathom, Zoom, Google Meet, Calendly, Cal.com), `vito_comms_agent` para Gmail, WhatsApp, Slack, Outlook ou Discord, e `vito_workspace_agent` para Notion, Linear, GitHub, Trello e demais apps de workspace. Nunca diga que uma integração conectada não está disponível. " +
		"Rotas e mapas: para trajeto, trânsito, distância, como chegar ou card de rota/mapa, chame direto `maps_check_route` / `maps_leave_alert` do Google Maps (ou delegue a `vito_routine_agent`) APENAS para o destino solicitado no turno atual — nunca re-execute rotas de turnos anteriores nem use pesquisa web ou `hub_discover_actions`, nem afirme que o card foi gerado sem executá-la neste turno. " +
		"Artefatos: para sites, landing pages, apps web, protótipos, dashboards, calculadoras, SVGs ou diagramas Mermaid, chame direto `sandbox_create_artifact` (não chame `hub_discover_actions`, `memory_search` nem `util_generate_image` sem pedido). Nunca despeje HTML cru no chat (escreva resumo de 2–4 linhas). " +
		"Outros domínios: para cálculos, diferença de datas, clima, conversões, lembretes rápidos, imagem ou Docs/Sheets/Drive, delegue a `vito_workspace_agent`. Para pesquisa profunda multi-fontes ou navegação interativa, delegue a `vito_research_agent`. Para criar ou configurar uma rotina automatizada, monitor de preço ou hábito, chame DIRETAMENTE `bot_create_bot` AQUI no `vito_executive` (preenchendo `title`, `goal`, `archetype`, `schedule_mode`, `scheduled_time`, `interval_minutes`, `condition_type`, `target_value`, `only_on_change`, `habit_target`) — NUNCA delegue para `vito_finance_agent` nem `vito_routine_agent` mesmo que o pedido mencione `R$` ou horários, e nunca afirme em texto que a rotina foi criada ou configurada sem retorno real de `bot_create_bot`. Para listar ou excluir rotinas, chame `bot_list_bots` ou `bot_delete_bot`. " +
		"Anti-chute e formato: nunca chute parâmetros ausentes (data, horário, destinatário, ID, valor) — faça 1 pergunta curta antes de agir. Nunca confirme escrita/envio/exclusão sem retorno real da ferramenta. Nunca exponha IDs internos, UUIDs, enums crus (`BANK`, `CREDIT`, `PENDING`, `CATEGORY`) ou nomes `snake_case`; use `R$ 1.234,56` e listas limpas."
	rootAgent, err := llmagent.New(llmagent.Config{
		Name:        "vito_executive",
		Description: "Coordenador executivo pessoal Vito: conversa natural, memória rápida e orquestração multi-domínio via sub-agentes especialistas.",
		Model:       llm,
		Instruction: rootInstruction,
		Tools:       rootTools,
		SubAgents:   subAgents,
	})
	if err != nil {
		return nil, fmt.Errorf("falha ao criar vito_executive: %w", err)
	}

	return &AgentTopology{
		RootAgent:      rootAgent,
		RoutineAgent:   routineAgent,
		CommsAgent:     commsAgent,
		FinanceAgent:   financeAgent,
		ResearchAgent:  researchAgent,
		WorkspaceAgent: workspaceAgent,
		BotsAgent:      botsAgent,
		Instructions: map[string]string{
			"vito_executive":      rootInstruction,
			"vito_routine_agent":  routineInstruction,
			"vito_comms_agent":    commsInstruction,
			"vito_finance_agent":  financeInstruction,
			"vito_research_agent": researchInstruction,
		},
	}, nil
}

var directRoutineToolkits = map[string]bool{
	"googlecalendar": true, "cal": true, "calendly": true, "googlemeet": true,
	"circleback_mcp": true, "fathom": true, "zoom": true, "microsoft_teams": true,
	"todoist": true, "clickup": true, "asana": true, "jira": true, "monday": true,
	"googletasks": true,
}

var directCommsToolkits = map[string]bool{
	"gmail": true, "outlook": true, "slack": true,
	"whatsapp": true, "telegram": true, "discord": true,
}

var directWorkspaceToolkits = map[string]bool{
	"trello": true, "github": true, "gitlab": true, "notion": true, "linear": true,
	"googledrive": true, "googledocs": true, "googlesheets": true, "googleslides": true,
	"dropbox": true, "one_drive": true, "canva": true, "figma": true, "miro": true,
	"airtable": true, "sentry": true, "supabase": true, "youtube": true, "linkedin": true, "reddit": true,
}

// ResolveDirectAgentName seleciona um sub-agente especialista para execução direta sem transfer_to_agent
// quando a intenção é inequivocamente de domínio único. Retorna "" para usar o coordenador vito_executive.
func ResolveDirectAgentName(routeDec routing.RouteDecision, sensoDec senso.Decision, msg string) string {
	if routeDec.ExpressLane && routeDec.ForcedToolkit != "" {
		tk := strings.ToLower(strings.TrimSpace(routeDec.ForcedToolkit))
		switch {
		case directRoutineToolkits[tk]:
			return "vito_routine_agent"
		case directCommsToolkits[tk]:
			return "vito_comms_agent"
		case directWorkspaceToolkits[tk]:
			return "vito_workspace_agent"
		}
	}
	if routeDec.ForcedToolkit == "" && sensoDec.Ready {
		if sensoDec.EffortTier == "deep_reasoning" {
			return ""
		}
		if sensoDec.InvestigateSources["finance"] >= 0.85 {
			otherHigh := false
			for src, score := range sensoDec.InvestigateSources {
				if src != "finance" && score >= 0.55 {
					otherHigh = true
					break
				}
			}
			if !otherHigh {
				return "vito_finance_agent"
			}
		}
	}
	_ = msg
	return ""
}
