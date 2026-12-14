package sandbox

import (
	"context"
	"encoding/csv"
	"fmt"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"
)

// Config define os limites rígidos de execução do sandbox sem rede (MLY-16).
type Config struct {
	Enabled        bool
	Timeout        time.Duration
	MaxOutputBytes int
	MaxRows        int
}

// DefaultConfig retorna a configuração segura padrão para Raspberry Pi 4.
func DefaultConfig() Config {
	return Config{
		Enabled:        true,
		Timeout:        2 * time.Second,
		MaxOutputBytes: 32 * 1024,
		MaxRows:        5000,
	}
}

// DefaultConfigFromEnv lê VITO_SANDBOX_ENABLED preservando os limites de segurança padrão.
func DefaultConfigFromEnv() Config {
	cfg := DefaultConfig()
	if raw := strings.TrimSpace(strings.ToLower(os.Getenv("VITO_SANDBOX_ENABLED"))); raw != "" {
		if raw == "false" || raw == "0" || raw == "off" || raw == "no" {
			cfg.Enabled = false
		}
	}
	return cfg
}

// ColumnStats consolida estatísticas determinísticas de uma coluna numérica em CSV.
type ColumnStats struct {
	Count  int     `json:"count"`
	Sum    float64 `json:"sum"`
	Avg    float64 `json:"avg"`
	Min    float64 `json:"min"`
	Max    float64 `json:"max"`
	Median float64 `json:"median"`
}

// CSVAnalysisResult resume estatísticas exatas e agrupamentos de um CSV em memória.
type CSVAnalysisResult struct {
	RowCount     int                    `json:"row_count"`
	Headers      []string               `json:"headers"`
	NumericStats map[string]ColumnStats `json:"numeric_stats"`
	Groups       map[string]float64     `json:"groups,omitempty"`
}

// FormattedTableResult gera tabela Markdown e séries estruturadas para gráficos no cliente.
type FormattedTableResult struct {
	Markdown    string    `json:"markdown"`
	ChartLabels []string  `json:"chart_labels,omitempty"`
	ChartValues []float64 `json:"chart_values,omitempty"`
}

// Executor executa cálculos e análises tabulares em memória sem rede nem acesso a disco.
type Executor struct {
	cfg Config
}

// NewExecutor instancia o executor sandbox com limites aplicados.
func NewExecutor(cfg Config) *Executor {
	def := DefaultConfig()
	if cfg.Timeout <= 0 {
		cfg.Timeout = def.Timeout
	}
	if cfg.MaxOutputBytes <= 0 {
		cfg.MaxOutputBytes = def.MaxOutputBytes
	}
	if cfg.MaxRows <= 0 {
		cfg.MaxRows = def.MaxRows
	}
	return &Executor{cfg: cfg}
}

// Enabled informa se o sandbox está habilitado por configuração.
func (e *Executor) Enabled() bool {
	return e != nil && e.cfg.Enabled
}

// EvalExpression avalia uma expressão matemática/financeira determinística com timeout estrito.
func (e *Executor) EvalExpression(ctx context.Context, expr string) (float64, error) {
	if !e.Enabled() {
		return 0, fmt.Errorf("code sandbox desabilitado por configuração (VITO_SANDBOX_ENABLED=false)")
	}
	if len(expr) > e.cfg.MaxOutputBytes {
		return 0, fmt.Errorf("expressão excede o limite de tamanho (%d bytes)", e.cfg.MaxOutputBytes)
	}
	runCtx, cancel := context.WithTimeout(ctx, e.cfg.Timeout)
	defer cancel()
	return evalMathExpr(runCtx, expr)
}

// AnalyzeCSV processa CSV em memória calculando estatísticas exatas e agregações opcionais.
func (e *Executor) AnalyzeCSV(ctx context.Context, csvData, groupByCol, valueCol string) (*CSVAnalysisResult, error) {
	if !e.Enabled() {
		return nil, fmt.Errorf("code sandbox desabilitado por configuração (VITO_SANDBOX_ENABLED=false)")
	}
	if len(csvData) > e.cfg.MaxOutputBytes*16 {
		return nil, fmt.Errorf("conteúdo CSV excede o limite máximo permitido no sandbox")
	}
	runCtx, cancel := context.WithTimeout(ctx, e.cfg.Timeout)
	defer cancel()

	reader := csv.NewReader(strings.NewReader(strings.TrimSpace(csvData)))
	records, err := reader.ReadAll()
	if err != nil {
		return nil, fmt.Errorf("CSV inválido: %w", err)
	}
	if len(records) < 2 {
		return nil, fmt.Errorf("CSV precisa conter cabeçalho e ao menos 1 linha de dados")
	}
	if len(records)-1 > e.cfg.MaxRows {
		return nil, fmt.Errorf("CSV excede o limite máximo de %d linhas do sandbox", e.cfg.MaxRows)
	}

	headers := records[0]
	colValues := make(map[int][]float64)
	groupTotals := make(map[string]float64)

	groupIdx := findColumnIndex(headers, groupByCol)
	valIdx := findColumnIndex(headers, valueCol)

	for _, row := range records[1:] {
		select {
		case <-runCtx.Done():
			return nil, runCtx.Err()
		default:
		}
		for colIdx := 0; colIdx < len(headers) && colIdx < len(row); colIdx++ {
			if num, ok := parseLocaleNumber(row[colIdx]); ok {
				colValues[colIdx] = append(colValues[colIdx], num)
			}
		}
		if groupIdx >= 0 && valIdx >= 0 && groupIdx < len(row) && valIdx < len(row) {
			if num, ok := parseLocaleNumber(row[valIdx]); ok {
				key := strings.TrimSpace(row[groupIdx])
				if key == "" {
					key = "(vazio)"
				}
				groupTotals[key] += num
			}
		}
	}

	stats := make(map[string]ColumnStats)
	for colIdx, vals := range colValues {
		stats[headers[colIdx]] = computeColumnStats(vals)
	}

	res := &CSVAnalysisResult{
		RowCount:     len(records) - 1,
		Headers:      headers,
		NumericStats: stats,
	}
	if len(groupTotals) > 0 {
		res.Groups = groupTotals
	}
	return res, nil
}

// FormatTable formata tabela Markdown e extrai séries numéricas estruturadas para visualização.
func (e *Executor) FormatTable(ctx context.Context, headers []string, rows [][]string, labelCol, valueCol int) (*FormattedTableResult, error) {
	if !e.Enabled() {
		return nil, fmt.Errorf("code sandbox desabilitado por configuração")
	}
	if len(headers) == 0 {
		return nil, fmt.Errorf("cabeçalhos da tabela são obrigatórios")
	}
	if len(rows) > e.cfg.MaxRows {
		return nil, fmt.Errorf("quantidade de linhas excede o limite do sandbox (%d)", e.cfg.MaxRows)
	}
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	default:
	}

	var sb strings.Builder
	sb.WriteString("| " + strings.Join(headers, " | ") + " |\n")
	seps := make([]string, len(headers))
	for i := range seps {
		seps[i] = "---"
	}
	sb.WriteString("| " + strings.Join(seps, " | ") + " |\n")

	var labels []string
	var values []float64
	for _, r := range rows {
		cells := make([]string, len(headers))
		for i := range headers {
			if i < len(r) {
				cells[i] = strings.ReplaceAll(strings.TrimSpace(r[i]), "|", "\\|")
			}
		}
		sb.WriteString("| " + strings.Join(cells, " | ") + " |\n")
		if labelCol >= 0 && valueCol >= 0 && labelCol < len(r) && valueCol < len(r) {
			if v, ok := parseLocaleNumber(r[valueCol]); ok {
				labels = append(labels, strings.TrimSpace(r[labelCol]))
				values = append(values, v)
			}
		}
		if sb.Len() > e.cfg.MaxOutputBytes {
			return nil, fmt.Errorf("saída da tabela excedeu o limite de %d bytes", e.cfg.MaxOutputBytes)
		}
	}

	return &FormattedTableResult{
		Markdown:    strings.TrimSpace(sb.String()),
		ChartLabels: labels,
		ChartValues: values,
	}, nil
}

func findColumnIndex(headers []string, target string) int {
	t := strings.ToLower(strings.TrimSpace(target))
	if t == "" {
		return -1
	}
	for i, h := range headers {
		if strings.ToLower(strings.TrimSpace(h)) == t {
			return i
		}
	}
	return -1
}

func parseLocaleNumber(raw string) (float64, bool) {
	s := strings.TrimSpace(raw)
	s = strings.TrimPrefix(s, "R$")
	s = strings.TrimSpace(s)
	if s == "" {
		return 0, false
	}
	if strings.Contains(s, ",") && !strings.Contains(s, ".") {
		s = strings.ReplaceAll(s, ",", ".")
	} else if strings.Contains(s, ".") && strings.Contains(s, ",") {
		s = strings.ReplaceAll(s, ".", "")
		s = strings.ReplaceAll(s, ",", ".")
	}
	v, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return 0, false
	}
	return v, true
}

func computeColumnStats(vals []float64) ColumnStats {
	sorted := append([]float64(nil), vals...)
	sort.Float64s(sorted)
	sum := 0.0
	for _, v := range sorted {
		sum += v
	}
	n := len(sorted)
	median := sorted[n/2]
	if n%2 == 0 {
		median = (sorted[n/2-1] + sorted[n/2]) / 2.0
	}
	return ColumnStats{
		Count:  n,
		Sum:    sum,
		Avg:    sum / float64(n),
		Min:    sorted[0],
		Max:    sorted[n-1],
		Median: median,
	}
}
