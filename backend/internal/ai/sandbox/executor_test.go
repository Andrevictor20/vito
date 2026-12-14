package sandbox

import (
	"context"
	"encoding/json"
	"math"
	"strings"
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func TestSandbox_EvalExpressionExactFinancials(t *testing.T) {
	exec := NewExecutor(DefaultConfig())
	ctx := context.Background()

	// Juros compostos: R$ 1000 a 1% ao mês por 12 meses
	val, err := exec.EvalExpression(ctx, "round(compound(1000, 0.01, 12), 2)")
	if err != nil {
		t.Fatalf("erro inesperado: %v", err)
	}
	if math.Abs(val-1126.83) > 0.01 {
		t.Fatalf("esperava 1126.83, obteve %.4f", val)
	}

	// Parcela Tabela Price: R$ 12000 a 2% por 12 meses
	pmtVal, err := exec.EvalExpression(ctx, "round(pmt(12000, 0.02, 12), 2)")
	if err != nil {
		t.Fatalf("erro inesperado em pmt: %v", err)
	}
	if math.Abs(pmtVal-1134.72) > 0.02 {
		t.Fatalf("esperava ~1134.72, obteve %.4f", pmtVal)
	}

	if _, err := exec.EvalExpression(ctx, "10 / 0"); err == nil {
		t.Fatalf("esperava erro em divisão por zero")
	}
	if _, err := exec.EvalExpression(ctx, "exec(1)"); err == nil {
		t.Fatalf("esperava bloqueio de função não permitida")
	}
}

func TestSandbox_AnalyzeCSVAndFormatTable(t *testing.T) {
	exec := NewExecutor(DefaultConfig())
	ctx := context.Background()

	csvData := "categoria,valor\nMercado,350.50\niFood,120.00\nMercado,149.50\nTransporte,80.00"
	res, err := exec.AnalyzeCSV(ctx, csvData, "categoria", "valor")
	if err != nil {
		t.Fatalf("erro ao analisar CSV: %v", err)
	}
	if res.RowCount != 4 {
		t.Fatalf("esperava 4 linhas, obteve %d", res.RowCount)
	}
	stats := res.NumericStats["valor"]
	if math.Abs(stats.Sum-700.0) > 0.01 || math.Abs(stats.Avg-175.0) > 0.01 {
		t.Fatalf("estatísticas incorretas: %+v", stats)
	}
	if math.Abs(res.Groups["Mercado"]-500.0) > 0.01 {
		t.Fatalf("esperava Mercado=500.0, obteve %.2f", res.Groups["Mercado"])
	}

	tbl, err := exec.FormatTable(ctx, []string{"Categoria", "Total"}, [][]string{{"Mercado", "500.00"}, {"iFood", "120.00"}}, 0, 1)
	if err != nil {
		t.Fatalf("erro em FormatTable: %v", err)
	}
	if !strings.Contains(tbl.Markdown, "| Mercado | 500.00 |") || len(tbl.ChartValues) != 2 {
		t.Fatalf("saída FormatTable inválida: %+v", tbl)
	}
}

func TestSandbox_LimitsAndDisabledFlag(t *testing.T) {
	disabled := NewExecutor(Config{Enabled: false})
	if _, err := disabled.EvalExpression(context.Background(), "2+2"); err == nil {
		t.Fatalf("esperava erro quando sandbox desabilitado")
	}

	limited := NewExecutor(Config{Enabled: true, Timeout: time.Second, MaxRows: 2, MaxOutputBytes: 1024})
	if _, err := limited.AnalyzeCSV(context.Background(), "a,b\n1,2\n3,4\n5,6", "", ""); err == nil {
		t.Fatalf("esperava erro ao exceder MaxRows=2")
	}

	ts := NewSandboxToolset(DefaultConfig())
	isWrite, _, _ := ts.IsWriteOperation("eval_expression", nil)
	if isWrite {
		t.Fatalf("operações em memória não devem exigir escrita")
	}
	res, err := ts.Execute(context.Background(), &domain.ToolExecutionContext{UserID: "u1"}, "eval_expression", json.RawMessage(`{"expression":"15 * 4 + 2"}`))
	if err != nil || res == nil || res.Status != "COMPLETED" {
		t.Fatalf("falha no SandboxToolset: %+v, err=%v", res, err)
	}
}
