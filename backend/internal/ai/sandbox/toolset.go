package sandbox

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// SandboxToolset expõe operações determinísticas de Code Interpreter em sandbox sem rede (MLY-16).
type SandboxToolset struct {
	exec  *Executor
	store *ArtifactStore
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
	return "Code Interpreter isolado em sandbox sem rede para cálculos matemáticos/financeiros exatos (compound, pmt), análise de CSV/extratos, formatação de tabelas/séries e criação de artefatos interativos no chat (HTML/CSS/JS, SVG, Mermaid). Operações: eval_expression, analyze_csv, format_table, create_artifact, update_artifact."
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

	default:
		return nil, fmt.Errorf("operação '%s' não suportada pelo code_sandbox (use eval_expression, analyze_csv, format_table, create_artifact ou update_artifact)", operation)
	}
}
