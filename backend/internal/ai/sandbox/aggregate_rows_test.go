package sandbox

import (
	"fmt"
	"testing"
)

func TestAggregateRows_Operations(t *testing.T) {
	rows := []map[string]any{
		{"cat": "alimentacao", "val": 120.5, "tipo": "debito"},
		{"cat": "alimentacao", "val": 79.5, "tipo": "debito"},
		{"cat": "transporte", "val": 50.0, "tipo": "debito"},
		{"cat": "salario", "val": 5000.0, "tipo": "credito"},
	}

	// sum com filter
	out, summary, err := AggregateRows(AggregateRowsInput{
		Rows:       rows,
		Filter:     &RowFilter{Field: "tipo", Op: "eq", Value: "debito"},
		ValueField: "val",
		Agg:        "sum",
	})
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if out.MatchedRows != 3 || out.Result != 250 {
		t.Fatalf("esperado matched=3 sum=250, obtido matched=%d result=%v", out.MatchedRows, out.Result)
	}
	if len(summary) > 1024 {
		t.Fatalf("summary excedeu 1 KB: %d bytes", len(summary))
	}

	// avg
	avgOut, _, err := AggregateRows(AggregateRowsInput{
		Rows:       rows,
		Filter:     &RowFilter{Field: "cat", Op: "eq", Value: "alimentacao"},
		ValueField: "val",
		Agg:        "avg",
	})
	if err != nil || avgOut.Result != 100 {
		t.Fatalf("esperado avg=100, obtido %v (err=%v)", avgOut.Result, err)
	}

	// count + group_by + sort desc
	grpOut, grpSummary, err := AggregateRows(AggregateRowsInput{
		Rows:       rows,
		Filter:     &RowFilter{Field: "tipo", Op: "eq", Value: "debito"},
		GroupBy:    "cat",
		ValueField: "val",
		Agg:        "sum",
		SortBy:     "value",
		SortDir:    "desc",
	})
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if len(grpOut.Groups) != 2 || grpOut.Groups[0].Key != "alimentacao" || grpOut.Groups[0].Value != 200 {
		t.Fatalf("agrupamento inesperado: %+v", grpOut.Groups)
	}
	if len(grpSummary) > 1024 {
		t.Fatalf("summary excedeu 1 KB: %d bytes", len(grpSummary))
	}
}

func TestAggregateRows_SummaryMax1KB(t *testing.T) {
	rows := make([]map[string]any, 0, 120)
	for i := 0; i < 120; i++ {
		rows = append(rows, map[string]any{
			"grupo": fmt.Sprintf("categoria_muito_longa_numero_%03d", i),
			"valor": float64(i + 1),
		})
	}
	out, summary, err := AggregateRows(AggregateRowsInput{
		Rows:       rows,
		GroupBy:    "grupo",
		ValueField: "valor",
		Agg:        "sum",
		SortBy:     "value",
		SortDir:    "desc",
	})
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if len(summary) > 1024 {
		t.Fatalf("SummaryForLLM excedeu 1024 bytes: %d", len(summary))
	}
	if out.TruncatedGroups == 0 {
		t.Fatalf("esperado truncated_groups > 0 para 120 grupos longos")
	}
}
