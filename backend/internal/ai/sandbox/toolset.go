package sandbox

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/spaces"
)

// LinkShortener abstrato para encurtar URLs de colaborações (Cloudflare principal -> Short.io fallback).
type LinkShortener interface {
	ShortenLink(ctx context.Context, targetURL, key string) (string, error)
}

// SandboxToolset expõe operações determinísticas de Code Interpreter em sandbox sem rede (MLY-16).
type SandboxToolset struct {
	exec          *Executor
	store         *ArtifactStore
	spacesStore   *spaces.Store
	shortener     LinkShortener
	publicBaseURL string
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
	return "Code Interpreter isolado em sandbox sem rede para cálculos matemáticos/financeiros exatos (compound, pmt), análise de CSV/extratos, formatação de tabelas/séries, artefatos interativos no chat (HTML/CSS/JS, SVG, Mermaid) e espaços colaborativos em tempo real com link compartilhável /s/<slug>. Operações: eval_expression, analyze_csv, format_table, create_artifact, update_artifact, create_collaborative_space (params: kind=booking|poll|trip|goal|custom_artifact, title, options[], artifact_code?, initial_state?)."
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
			ArtifactCode string         `json:"artifact_code"`
			InitialState map[string]any `json:"initial_state"`
		}
		if err := json.Unmarshal(rawParams, &p); err != nil || strings.TrimSpace(p.Title) == "" {
			return nil, fmt.Errorf("parâmetro 'title' obrigatório para create_collaborative_space")
		}
		if p.InitialState == nil {
			p.InitialState = map[string]any{}
		}
		if len(p.Options) > 0 {
			p.InitialState["options"] = p.Options
		}
		if p.Visibility == "" {
			p.Visibility = spaces.VisLinkGuest
		}
		sp, err := t.spacesStore.CreateSpace(ctx, execCtx.UserID, p.Kind, p.Title, p.Visibility, p.ArtifactCode, p.InitialState)
		if err != nil {
			return nil, err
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
		return &domain.ToolExecutionResult{
			Status: "COMPLETED",
			Data: map[string]any{
				"space_id":  sp.ID,
				"slug":      sp.Slug,
				"kind":      sp.Kind,
				"title":     sp.Title,
				"share_url": shortURL,
				"raw_url":   shareURL,
				"ics_url":   shareURL + "/ics",
			},
			SummaryForLLM: fmt.Sprintf("Colaboração '%s' (%s) criada com sucesso e já está disponível em Colaborações. Link compartilhável em tempo real: %s (exportar calendário: %s/ics). Sempre informe esse link ao usuário.", sp.Title, sp.Kind, shortURL, shareURL),
		}, nil

	default:
		return nil, fmt.Errorf("operação '%s' não suportada pelo code_sandbox (use eval_expression, analyze_csv, format_table, create_artifact, update_artifact ou create_collaborative_space)", operation)
	}
}
