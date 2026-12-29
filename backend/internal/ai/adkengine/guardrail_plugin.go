package adkengine

import (
	"strings"
	"sync"
	"time"

	"google.golang.org/adk/v2/agent"
	"google.golang.org/adk/v2/model"
	"google.golang.org/adk/v2/plugin"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/service"
)

// TurnCollector acumula os artefatos ricos (ChatCards, Sources, ExecutedTools, HITL) durante a execução do Runner.
type TurnCollector struct {
	Mu                    sync.Mutex
	ExecutedTools         []domain.ExecutedTool
	ToolSummaries         []string
	ToolUserSummaries     []string
	Cards                 []domain.ChatCard
	Sources               []domain.SearchSource
	Reasoning             []string
	RequiresConfirmation  bool
	PendingConfirmationID string
	SuspendedPromptText   string
	WhatsAppMessage       *domain.ChatWhatsAppMessage
	GmailMessage          *domain.ChatGmailMessage
	Entities              ExtractedToolEntities
	RepairAttempts        map[string]int
	ToolStarts            map[string]time.Time
	Tainted               bool
}

type collectorContextKey struct{}

// GuardrailPlugin implementa BeforeModelCallback, BeforeToolCallback e AfterToolCallback nativos do Google ADK.
type GuardrailPlugin struct {
	bridge           *ToolsetBridge
	scopeGuard       domain.ScopeGuard
	confirmationGate *service.ConfirmationGateService
	traceRecorder    ai.TraceRecorder
}

// NewGuardrailPlugin cria o plugin de segurança e observabilidade Zero-Trust do ADK.
func NewGuardrailPlugin(
	bridge *ToolsetBridge,
	scopeGuard domain.ScopeGuard,
	confirmationGate *service.ConfirmationGateService,
	traceRecorder ai.TraceRecorder,
) *GuardrailPlugin {
	return &GuardrailPlugin{
		bridge:           bridge,
		scopeGuard:       scopeGuard,
		confirmationGate: confirmationGate,
		traceRecorder:    traceRecorder,
	}
}

// BuildADKPlugin empacota os callbacks em um *plugin.Plugin oficial do Google ADK v2.
func (g *GuardrailPlugin) BuildADKPlugin() (*plugin.Plugin, error) {
	return plugin.New(plugin.Config{
		Name:                "vito_zero_trust_guardrails",
		BeforeModelCallback: g.BeforeModel,
		BeforeToolCallback:  g.BeforeTool,
		AfterToolCallback:   g.AfterTool,
	})
}

// ApplyBeforeModelConfig aplica ThinkingBudget adaptativo, teto de 320 tokens na voz
// e separa o prefixo estático cacheável do contexto dinâmico do turno (COG-01).
func ApplyBeforeModelConfig(
	llmReq *model.LLMRequest,
	channel string,
	effort string,
	staticPrompt string,
	volatileContext string,
) {
	if llmReq == nil {
		return
	}
	if llmReq.Config == nil {
		llmReq.Config = &genai.GenerateContentConfig{}
	}

	// 1. Separação de Prefixo Estático Cacheável (SystemInstruction imutável) + Contexto Volátil no fim de Contents
	if staticPrompt != "" || (llmReq.Config.SystemInstruction != nil && len(llmReq.Config.SystemInstruction.Parts) > 0) {
		var parts []*genai.Part
		if staticPrompt != "" {
			parts = append(parts, genai.NewPartFromText(staticPrompt))
		}
		if llmReq.Config.SystemInstruction != nil {
			for _, p := range llmReq.Config.SystemInstruction.Parts {
				if p != nil {
					parts = append(parts, p)
				}
			}
		}
		llmReq.Config.SystemInstruction = &genai.Content{
			Role:  "system",
			Parts: parts,
		}
	}
	lastUserText := extractLastUserText(llmReq)
	if volatileContext != "" {
		const volatileHeader = "[CONTEXTO DO TURNO]\n"
		block := genai.NewContentFromText(volatileHeader+volatileContext, genai.RoleUser)
		replaced := false
		for i := len(llmReq.Contents) - 1; i >= 0; i-- {
			c := llmReq.Contents[i]
			if c != nil && c.Role == genai.RoleUser && len(c.Parts) == 1 && c.Parts[0] != nil && strings.HasPrefix(c.Parts[0].Text, volatileHeader) {
				llmReq.Contents[i] = block
				replaced = true
				break
			}
		}
		if !replaced {
			llmReq.Contents = append(llmReq.Contents, block)
		}
	}

	isVoice := strings.Contains(strings.ToLower(channel), "voice")
	decision := ClassifyTurnEffort(lastUserText, channel, effort)

	if isVoice {
		// MLY-13: Voz mantém MaxOutputTokens=320 e libera ThinkingBudget 256-512 em ações/análise (0 em simples)
		llmReq.Config.MaxOutputTokens = 320
		budget := decision.ThinkingBudget
		llmReq.Config.ThinkingConfig = &genai.ThinkingConfig{
			IncludeThoughts: false,
			ThinkingBudget:  &budget,
		}
		return
	}

	// 2. ThinkingBudget adaptativo para canais de texto
	budget := decision.ThinkingBudget
	llmReq.Config.ThinkingConfig = &genai.ThinkingConfig{
		IncludeThoughts: budget > 0,
		ThinkingBudget:  &budget,
	}
}

func countMentionedDomains(lower string) int {
	groups := [][]string{
		{"agenda", "compromiss", "reunião", "reuniao", "horário", "horario", "booking"},
		{"tarefa", "pendênci", "pendenci", "lembrete", "todo"},
		{"fatura", "cartão", "cartao", "saldo", "gasto", "finan", "limite", "orçamento", "orcamento", "pagar", "assinatura", "recorrent", "conta fixa", "contas fixas", "mensalidade"},
		{"whatsapp", "mensagem", "e-mail", "email", "gmail"},
		{"bot ", "bots", "vigília", "vigilia", "monitora"},
		{"pesquis", "cotação", "cotacao", "preço", "preco", "notícia", "noticia"},
	}
	matched := 0
	for _, cues := range groups {
		for _, c := range cues {
			if strings.Contains(lower, c) {
				matched++
				break
			}
		}
	}
	return matched
}

// BeforeModel intercepta a requisição antes de chamar a LLM para aplicar Context Caching e ThinkingBudget.
func (g *GuardrailPlugin) BeforeModel(ctx agent.Context, llmReq *model.LLMRequest) (*model.LLMResponse, error) {
	meta := TurnExecutionMetaFromContext(ctx)
	channel := ""
	effort := "auto"
	if meta != nil {
		channel = meta.Channel
		meta.Mu.Lock()
		if meta.Effort != "" {
			effort = meta.Effort
		}
		if name := ctx.AgentName(); name != "" {
			meta.AgentName = name
		}
		meta.Mu.Unlock()
	}

	// Se uma ferramenta já foi suspensa pelo ConfirmationGate neste turno, interrompe novas chamadas à LLM
	if col := turnCollectorFromAgentContext(ctx); col != nil {
		col.Mu.Lock()
		suspended := col.RequiresConfirmation
		promptText := col.SuspendedPromptText
		col.Mu.Unlock()
		if suspended {
			return &model.LLMResponse{
				TurnComplete: true,
				Content: &genai.Content{
					Role:  genai.RoleModel,
					Parts: []*genai.Part{{Text: promptText}},
				},
			}, nil
		}
	}

	var staticPrompt, volatileCtx string
	var vaultConn map[string]bool
	if st := ctx.ReadonlyState(); st != nil {
		if sp, err := st.Get("static_system_prompt"); err == nil {
			staticPrompt, _ = sp.(string)
		}
		if vc, err := st.Get("volatile_turn_context"); err == nil {
			volatileCtx, _ = vc.(string)
		}
		if rawVault, err := st.Get("vault_connected"); err == nil {
			if m, ok := rawVault.(map[string]bool); ok {
				vaultConn = m
			}
		}
	}

	ApplyBeforeModelConfig(llmReq, channel, effort, staticPrompt, volatileCtx)
	if vaultConn != nil {
		StripDisconnectedVaultTools(llmReq, vaultConn)
	}
	PruneLLMRequestTools(llmReq, resolveTurnUserText(ctx, llmReq), HardMaxToolsPerTurn)
	return nil, nil
}

func turnCollectorFromAgentContext(ctx agent.Context) *TurnCollector {
	if ctx == nil {
		return nil
	}
	if v, ok := ctx.Value(collectorContextKey{}).(*TurnCollector); ok {
		return v
	}
	return nil
}
