package sandbox

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/spaces"
)

// NegotiationStarter inicia uma negociação Vito <-> Vito direto do chat/voz (Plano 04/05).
type NegotiationStarter func(ctx context.Context, initiatorID, peerQuery, topic string, durationMin int, winStart, winEnd time.Time) (map[string]any, error)

// ConnectionsLister lista conexões aceitas da Rede Vito do usuário para convites/negociações via chat.
type ConnectionsLister func(ctx context.Context, userID string) ([]map[string]any, error)

// SpacePeerInviter convida uma conexão da Rede Vito para uma colaboração recém-criada.
type SpacePeerInviter func(ctx context.Context, ownerID, spaceID, peerQuery string) error

// MemoryOverviewReader lê a visão unificada da "Memória do Vito" (Plano 05).
type MemoryOverviewReader func(ctx context.Context, userID string) (map[string]any, error)

// MemoryItemForgetter esquece uma regra de roteamento, finanças, feed ou pessoa (Plano 05).
type MemoryItemForgetter func(ctx context.Context, userID, source, id string) error

// AutonomousUndoFunc desfaz a última ação autônoma do usuário (Plano 05).
type AutonomousUndoFunc func(ctx context.Context, userID string) (map[string]any, error)

// LinkShortener abstrato para encurtar URLs de colaborações (Cloudflare principal -> Short.io fallback).
type LinkShortener interface {
	ShortenLink(ctx context.Context, targetURL, key string) (string, error)
}

// SandboxToolset expõe operações determinísticas de Code Interpreter em sandbox sem rede (MLY-16).
type SandboxToolset struct {
	exec               *Executor
	store              *ArtifactStore
	spacesStore        *spaces.Store
	shortener          LinkShortener
	publicBaseURL      string
	negotiationStarter NegotiationStarter
	connectionsLister  ConnectionsLister
	spacePeerInviter   SpacePeerInviter
	memoryReader       MemoryOverviewReader
	memoryForgetter    MemoryItemForgetter
	autonomousUndo     AutonomousUndoFunc
}

// SetPlano05MemoryTools conecta leitura/esquecimento da Memória do Vito e Undo por chat/voz.
func (t *SandboxToolset) SetPlano05MemoryTools(reader MemoryOverviewReader, forgetter MemoryItemForgetter, undo AutonomousUndoFunc) {
	t.memoryReader = reader
	t.memoryForgetter = forgetter
	t.autonomousUndo = undo
}

// SetNegotiationStarter conecta negociação Vito <-> Vito direto pelo chat/voz.
func (t *SandboxToolset) SetNegotiationStarter(fn NegotiationStarter) {
	t.negotiationStarter = fn
}

// SetConnectionsLister conecta listagem de conexões da Rede Vito direto pelo chat/voz.
func (t *SandboxToolset) SetConnectionsLister(fn ConnectionsLister) {
	t.connectionsLister = fn
}

// SetSpacePeerInviter conecta convite de amigos da Rede Vito ao criar uma colaboração pelo chat.
func (t *SandboxToolset) SetSpacePeerInviter(fn SpacePeerInviter) {
	t.spacePeerInviter = fn
}

// SetLinkShortener conecta o encurtador em cadeia (Cloudflare -> Short.io) para links /s/<slug>.
func (t *SandboxToolset) SetLinkShortener(s LinkShortener) {
	t.shortener = s
}

// SetSpacesStore conecta criação de espaços colaborativos (Plano 04) direto pelo chat/voz.
func (t *SandboxToolset) SetSpacesStore(s *spaces.Store, publicBaseURL string) {
	t.spacesStore = s
	t.publicBaseURL = strings.TrimRight(strings.TrimSpace(publicBaseURL), "/")
}

// NewSandboxToolset instancia o toolset de sandbox com a configuração informada.
func NewSandboxToolset(cfg Config) *SandboxToolset {
	return &SandboxToolset{
		exec: NewExecutor(cfg),
	}
}

// SetArtifactStore conecta persistência cross-device de artefatos no SQLite.
func (t *SandboxToolset) SetArtifactStore(store *ArtifactStore) {
	t.store = store
}

func (t *SandboxToolset) Name() domain.ToolsetName {
	return domain.ToolsetCodeSandbox
}

func (t *SandboxToolset) Description() string {
	return "Code Interpreter isolado em sandbox sem rede para cálculos matemáticos/financeiros exatos (compound, pmt), análise de CSV/extratos, agregação determinística de linhas JSON (aggregate_rows <= 1 KB), formatação de tabelas/séries, artefatos interativos no chat (HTML/CSS/JS, SVG, Mermaid), espaços colaborativos em tempo real com link compartilhável /s/<slug> e negociação de encontros Vito ↔ Vito entre conexões. " + CollabChatGuidance + " Operações: eval_expression, analyze_csv, aggregate_rows, format_table, create_artifact, update_artifact, list_network_connections, create_collaborative_space (params: kind=booking|poll|trip|goal|custom_artifact, title, options[], invite_peers[]?, artifact_code?, initial_state?), start_vito_negotiation (params: peer=@handle ou nome da conexão, topic, duration_min=60, window_days=7)."
}

// IsWriteOperation garante que cálculos em memória são somente leitura; futuras exportações exigem HITL.
func (t *SandboxToolset) IsWriteOperation(operation string, _ json.RawMessage) (bool, bool, map[string]any) {
	return false, false, nil
}

// Execute executa a operação solicitada dentro do sandbox isolado.
func (t *SandboxToolset) Execute(ctx context.Context, execCtx *domain.ToolExecutionContext, operation string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	if t.exec == nil || !t.exec.Enabled() {
		return &domain.ToolExecutionResult{
			Status:        "ERROR",
			SummaryForLLM: "O Code Sandbox está desabilitado neste ambiente.",
		}, fmt.Errorf("code sandbox desabilitado")
	}

	switch strings.ToLower(strings.TrimSpace(operation)) {
	case "eval_expression":
		var p struct {
			Expression string `json:"expression"`
		}
		if err := json.Unmarshal(rawParams, &p); err != nil || strings.TrimSpace(p.Expression) == "" {
			return nil, fmt.Errorf("parâmetro 'expression' obrigatório")
		}
		val, err := t.exec.EvalExpression(ctx, p.Expression)
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			Data:          map[string]any{"expression": p.Expression, "result": val},
			SummaryForLLM: fmt.Sprintf("Resultado de `%s` = %.6g", p.Expression, val),
		}, nil

	case "analyze_csv":
		var p struct {
			CSV        string `json:"csv"`
			GroupByCol string `json:"group_by_col"`
			ValueCol   string `json:"value_col"`
		}
		if err := json.Unmarshal(rawParams, &p); err != nil || strings.TrimSpace(p.CSV) == "" {
			return nil, fmt.Errorf("parâmetro 'csv' obrigatório")
		}
		res, err := t.exec.AnalyzeCSV(ctx, p.CSV, p.GroupByCol, p.ValueCol)
		if err != nil {
			return nil, err
		}
		summary := fmt.Sprintf("CSV analisado (%d linhas, %d colunas numéricas).", res.RowCount, len(res.NumericStats))
		if len(res.Groups) > 0 {
			summary += fmt.Sprintf(" %d grupos agregados por %s.", len(res.Groups), p.GroupByCol)
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			Data:          res,
			SummaryForLLM: summary,
		}, nil

	case "aggregate_rows":
		var p AggregateRowsInput
		if err := json.Unmarshal(rawParams, &p); err != nil {
			return nil, fmt.Errorf("parâmetros inválidos para aggregate_rows: %w", err)
		}
		res, summary, err := AggregateRows(p)
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			Data:          res,
			SummaryForLLM: summary,
		}, nil

	case "format_table":
		var p struct {
			Headers  []string   `json:"headers"`
			Rows     [][]string `json:"rows"`
			LabelCol int        `json:"label_col"`
			ValueCol int        `json:"value_col"`
		}
		if err := json.Unmarshal(rawParams, &p); err != nil || len(p.Headers) == 0 {
			return nil, fmt.Errorf("parâmetro 'headers' obrigatório")
		}
		res, err := t.exec.FormatTable(ctx, p.Headers, p.Rows, p.LabelCol, p.ValueCol)
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			Data:          res,
			SummaryForLLM: res.Markdown,
		}, nil

	case "create_artifact", "update_artifact":
		var p ArtifactInput
		if err := json.Unmarshal(rawParams, &p); err != nil {
			return nil, fmt.Errorf("parâmetros inválidos para %s: %w", operation, err)
		}
		card, err := BuildArtifactCard(p)
		if err != nil {
			return nil, err
		}
		if t.store != nil && execCtx != nil && strings.TrimSpace(execCtx.UserID) != "" {
			if stored, saveErr := t.store.SaveArtifact(ctx, execCtx.UserID, execCtx.ThreadID, p); saveErr == nil && stored != nil {
				card.ID = "artifact-" + stored.ID
				card.Data["artifact_id"] = stored.ID
				card.Data["share_token"] = stored.ShareToken
				card.Data["public_url"] = stored.PublicURL
				card.Data["version"] = stored.Version
				if t.spacesStore != nil {
					_, _ = t.spacesStore.CreateSpace(ctx, execCtx.UserID, spaces.KindCustomArtifact, p.Title, spaces.VisLinkGuest, p.Code, map[string]any{
						"legacy_artifact_id": stored.ID,
						"artifact_kind":      p.Kind,
						"description":        p.Description,
					})
				}
			}
		}
		summary := fmt.Sprintf("Artefato '%s' (%v, v%v) criado e renderizado no chat.", card.Title, card.Data["kind"], card.Data["version"])
		if pubURL, ok := card.Data["public_url"].(string); ok && pubURL != "" {
			summary = fmt.Sprintf("%s Link persistente: %s", summary, pubURL)
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			Data:          card.Data,
			Cards:         []domain.ChatCard{card},
			SummaryForLLM: summary,
		}, nil

	case "list_network_connections":
		if t.connectionsLister == nil {
			return &domain.ToolExecutionResult{
				Status:        "ERROR",
				SummaryForLLM: "Rede Vito indisponível neste ambiente.",
			}, fmt.Errorf("connections lister não configurado")
		}
		if execCtx == nil || strings.TrimSpace(execCtx.UserID) == "" {
			return nil, fmt.Errorf("usuário autenticado obrigatório")
		}
		conns, err := t.connectionsLister(ctx, execCtx.UserID)
		if err != nil {
			return nil, err
		}
		if len(conns) == 0 {
			return &domain.ToolExecutionResult{
				Status:        "COMPLETED",
				Data:          map[string]any{"connections": []any{}},
				SummaryForLLM: "Você ainda não tem conexões aceitas na Rede Vito. Peça ao usuário para adicionar alguém em Colaborações -> Rede.",
			}, nil
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			Data:          map[string]any{"connections": conns},
			SummaryForLLM: fmt.Sprintf("Encontrei %d conexão(ões) aceita(s) na sua Rede Vito. Use o @handle para convidar para colaborações ou iniciar negociação de encontro.", len(conns)),
		}, nil

	case "create_collaborative_space":
		if t.spacesStore == nil {
			return &domain.ToolExecutionResult{
				Status:        "ERROR",
				SummaryForLLM: "Colaborações indisponíveis neste ambiente.",
			}, fmt.Errorf("spaces store não configurado")
		}
		if execCtx == nil || strings.TrimSpace(execCtx.UserID) == "" {
			return nil, fmt.Errorf("usuário autenticado obrigatório para criar colaboração")
		}
		var p struct {
			Kind         string         `json:"kind"`
			Title        string         `json:"title"`
			Visibility   string         `json:"visibility"`
			Options      []string       `json:"options"`
			InvitePeers  []string       `json:"invite_peers"`
			ArtifactCode string         `json:"artifact_code"`
			InitialState map[string]any `json:"initial_state"`
		}
		if err := json.Unmarshal(rawParams, &p); err != nil || strings.TrimSpace(p.Title) == "" {
			return nil, fmt.Errorf("parâmetro 'title' obrigatório para create_collaborative_space")
		}
		enrichedState, suggestions := CollaborationDefaults(p.Kind, p.Title, p.Options, p.InitialState)
		if p.Visibility == "" {
			p.Visibility = spaces.VisLinkGuest
		}
		sp, err := t.spacesStore.CreateSpace(ctx, execCtx.UserID, p.Kind, p.Title, p.Visibility, p.ArtifactCode, enrichedState)
		if err != nil {
			return nil, err
		}
		invited := make([]string, 0, len(p.InvitePeers))
		if t.spacePeerInviter != nil {
			for _, peer := range p.InvitePeers {
				if clean := strings.TrimSpace(peer); clean != "" {
					if err := t.spacePeerInviter(ctx, execCtx.UserID, sp.Slug, clean); err == nil {
						invited = append(invited, clean)
					}
				}
			}
		}
		base := t.publicBaseURL
		if base == "" {
			base = "https://vito.rasppi.cloud"
		}
		shareURL := fmt.Sprintf("%s/s/%s", base, sp.Slug)
		shortURL := shareURL
		if t.shortener != nil {
			if s, err := t.shortener.ShortenLink(ctx, shareURL, sp.Slug); err == nil && strings.TrimSpace(s) != "" {
				shortURL = s
			}
		}
		summary := fmt.Sprintf("Colaboração '%s' (%s) criada com sucesso e já está disponível em Colaborações. Link compartilhável em tempo real: %s (exportar calendário: %s/ics). Sempre informe esse link ao usuário.", sp.Title, sp.Kind, shortURL, shareURL)
		if len(invited) > 0 {
			summary += fmt.Sprintf(" Convidados adicionados: %s.", strings.Join(invited, ", "))
		}
		if len(suggestions) > 0 {
			summary += " Sugestões para perguntar ao usuário e completar a colaboração: " + strings.Join(suggestions, " | ")
		}
		return &domain.ToolExecutionResult{
			Status: "COMPLETED",
			Data: map[string]any{
				"space_id":            sp.ID,
				"slug":                sp.Slug,
				"kind":                sp.Kind,
				"title":               sp.Title,
				"share_url":           shortURL,
				"raw_url":             shareURL,
				"ics_url":             shareURL + "/ics",
				"invited_peers":       invited,
				"suggested_questions": suggestions,
			},
			SummaryForLLM: summary,
		}, nil

	case "start_vito_negotiation":
		if t.negotiationStarter == nil {
			return &domain.ToolExecutionResult{
				Status:        "ERROR",
				SummaryForLLM: "Negociação Vito ↔ Vito indisponível neste ambiente.",
			}, fmt.Errorf("negotiation starter não configurado")
		}
		if execCtx == nil || strings.TrimSpace(execCtx.UserID) == "" {
			return nil, fmt.Errorf("usuário autenticado obrigatório para iniciar negociação")
		}
		var p struct {
			Peer        string `json:"peer"`
			Topic       string `json:"topic"`
			DurationMin int    `json:"duration_min"`
			WindowDays  int    `json:"window_days"`
		}
		if err := json.Unmarshal(rawParams, &p); err != nil || strings.TrimSpace(p.Peer) == "" {
			return nil, fmt.Errorf("parâmetro 'peer' (@handle ou nome da conexão) obrigatório")
		}
		if strings.TrimSpace(p.Topic) == "" {
			p.Topic = "Encontro"
		}
		if p.DurationMin <= 0 {
			p.DurationMin = 60
		}
		if p.WindowDays <= 0 || p.WindowDays > 30 {
			p.WindowDays = 7
		}
		now := time.Now().UTC()
		res, err := t.negotiationStarter(ctx, execCtx.UserID, p.Peer, p.Topic, p.DurationMin, now, now.AddDate(0, 0, p.WindowDays))
		if err != nil {
			return &domain.ToolExecutionResult{
				Status:        "ERROR",
				SummaryForLLM: fmt.Sprintf("Não foi possível iniciar negociação com '%s': %v", p.Peer, err),
			}, nil
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			Data:          res,
			SummaryForLLM: fmt.Sprintf("Negociação '%s' (%d min) iniciada com %v! Status: %v. Ela já aparece em Colaborações -> Ativas.", p.Topic, p.DurationMin, res["peer"], res["status"]),
		}, nil

	case "memory_overview":
		if t.memoryReader == nil {
			return &domain.ToolExecutionResult{Status: "ERROR", SummaryForLLM: "Memória do Vito indisponível neste ambiente."}, nil
		}
		if execCtx == nil || strings.TrimSpace(execCtx.UserID) == "" {
			return nil, fmt.Errorf("usuário autenticado obrigatório")
		}
		data, err := t.memoryReader(ctx, execCtx.UserID)
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			Data:          data,
			SummaryForLLM: "Visão unificada da Memória do Vito carregada (roteamento, finanças, feed e pessoas). Resuma em português claro para o usuário.",
		}, nil

	case "memory_forget":
		if t.memoryForgetter == nil {
			return &domain.ToolExecutionResult{Status: "ERROR", SummaryForLLM: "Esquecimento de memória indisponível neste ambiente."}, nil
		}
		if execCtx == nil || strings.TrimSpace(execCtx.UserID) == "" {
			return nil, fmt.Errorf("usuário autenticado obrigatório")
		}
		var p struct {
			Source string `json:"source"`
			ID     string `json:"id"`
		}
		if err := json.Unmarshal(rawParams, &p); err != nil || strings.TrimSpace(p.Source) == "" || strings.TrimSpace(p.ID) == "" {
			return nil, fmt.Errorf("parâmetros 'source' (routing|finance|feed|person) e 'id' obrigatórios")
		}
		if err := t.memoryForgetter(ctx, execCtx.UserID, p.Source, p.ID); err != nil {
			return &domain.ToolExecutionResult{Status: "ERROR", SummaryForLLM: fmt.Sprintf("Não consegui esquecer essa regra: %v", err)}, nil
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			Data:          map[string]any{"deleted": true, "source": p.Source, "id": p.ID},
			SummaryForLLM: "Regra esquecida com efeito imediato na Memória do Vito.",
		}, nil

	case "undo_last_autonomous_action":
		if t.autonomousUndo == nil {
			return &domain.ToolExecutionResult{Status: "ERROR", SummaryForLLM: "Desfazer automático indisponível neste ambiente."}, nil
		}
		if execCtx == nil || strings.TrimSpace(execCtx.UserID) == "" {
			return nil, fmt.Errorf("usuário autenticado obrigatório")
		}
		res, err := t.autonomousUndo(ctx, execCtx.UserID)
		if err != nil {
			return &domain.ToolExecutionResult{Status: "ERROR", SummaryForLLM: fmt.Sprintf("Nenhuma ação recente para desfazer: %v", err)}, nil
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			Data:          res,
			SummaryForLLM: fmt.Sprintf("%v", res["message"]),
		}, nil

	default:
		return nil, fmt.Errorf("operação '%s' não suportada pelo code_sandbox (use eval_expression, analyze_csv, aggregate_rows, format_table, create_artifact, update_artifact, list_network_connections, create_collaborative_space, start_vito_negotiation, memory_overview, memory_forget ou undo_last_autonomous_action)", operation)
	}
}
