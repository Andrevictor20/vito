package sandbox

import (
	"encoding/json"
	"fmt"
	"math"
	"sort"
	"strconv"
	"strings"
)

const maxAggregateSummaryBytes = 1024

// RowFilter define um filtro determinístico aplicado antes da agregação.
type RowFilter struct {
	Field string `json:"field"`
	Op    string `json:"op"` // eq | neq | gt | gte | lt | lte | contains
	Value any    `json:"value"`
}

// AggregateRowsInput define a entrada da operação PTC Lite aggregate_rows.
type AggregateRowsInput struct {
	Rows       []map[string]any `json:"rows"`
	Filter     *RowFilter       `json:"filter,omitempty"`
	GroupBy    string           `json:"group_by,omitempty"`
	ValueField string           `json:"value_field,omitempty"`
	Agg        string           `json:"agg,omitempty"` // sum | count | avg | min | max
	SortBy     string           `json:"sort_by,omitempty"`
	SortDir    string           `json:"sort_dir,omitempty"` // asc | desc
	Limit      int              `json:"limit,omitempty"`
}

// AggregateGroup representa uma linha resumida de agregação.
type AggregateGroup struct {
	Key   string  `json:"key"`
	Value float64 `json:"value"`
	Count int     `json:"count"`
}

// AggregateRowsOutput representa o resultado compacto (<= 1 KB em SummaryForLLM).
type AggregateRowsOutput struct {
	Agg             string           `json:"agg"`
	TotalRows       int              `json:"total_rows"`
	MatchedRows     int              `json:"matched_rows"`
	Groups          []AggregateGroup `json:"groups,omitempty"`
	Result          float64          `json:"result,omitempty"`
	TruncatedGroups int              `json:"truncated_groups,omitempty"`
}

// AggregateRows executa filtro, agrupamento e agregação 100% em Go puro (zero container extra).
func AggregateRows(input AggregateRowsInput) (AggregateRowsOutput, string, error) {
	agg := strings.ToLower(strings.TrimSpace(input.Agg))
	if agg == "" {
		agg = "count"
	}
	switch agg {
	case "sum", "count", "avg", "min", "max":
	default:
		return AggregateRowsOutput{}, "", fmt.Errorf("agregação inválida: %q (use sum, count, avg, min ou max)", input.Agg)
	}

	filtered := make([]map[string]any, 0, len(input.Rows))
	for _, row := range input.Rows {
		if row == nil {
			continue
		}
		if input.Filter != nil && strings.TrimSpace(input.Filter.Field) != "" {
			if !matchRowFilter(row[input.Filter.Field], input.Filter.Op, input.Filter.Value) {
				continue
			}
		}
		filtered = append(filtered, row)
	}

	out := AggregateRowsOutput{
		Agg:         agg,
		TotalRows:   len(input.Rows),
		MatchedRows: len(filtered),
	}

	groupBy := strings.TrimSpace(input.GroupBy)
	if groupBy == "" {
		val := computeAggregate(filtered, input.ValueField, agg)
		out.Result = roundCompact(val)
		return out, marshalCompactSummary(out), nil
	}

	buckets := make(map[string][]map[string]any)
	for _, row := range filtered {
		key := fmt.Sprint(row[groupBy])
		if row[groupBy] == nil {
			key = "(vazio)"
		}
		buckets[key] = append(buckets[key], row)
	}

	groups := make([]AggregateGroup, 0, len(buckets))
	for key, items := range buckets {
		groups = append(groups, AggregateGroup{
			Key:   key,
			Value: roundCompact(computeAggregate(items, input.ValueField, agg)),
			Count: len(items),
		})
	}

	sortBy := strings.ToLower(strings.TrimSpace(input.SortBy))
	sortDesc := strings.ToLower(strings.TrimSpace(input.SortDir)) == "desc"
	sort.Slice(groups, func(i, j int) bool {
		var less bool
		switch sortBy {
		case "key", "group":
			less = groups[i].Key < groups[j].Key
		case "count":
			if groups[i].Count == groups[j].Count {
				less = groups[i].Key < groups[j].Key
			} else {
				less = groups[i].Count < groups[j].Count
			}
		default:
			if groups[i].Value == groups[j].Value {
				less = groups[i].Key < groups[j].Key
			} else {
				less = groups[i].Value < groups[j].Value
			}
		}
		if sortDesc {
			return !less
		}
		return less
	})

	if input.Limit > 0 && len(groups) > input.Limit {
		out.TruncatedGroups = len(groups) - input.Limit
		groups = groups[:input.Limit]
	}
	out.Groups = groups

	summary := marshalCompactSummary(out)
	for len(summary) > maxAggregateSummaryBytes && len(out.Groups) > 0 {
		out.Groups = out.Groups[:len(out.Groups)-1]
		out.TruncatedGroups++
		summary = marshalCompactSummary(out)
	}
	if len(summary) > maxAggregateSummaryBytes {
		summary = summary[:maxAggregateSummaryBytes]
	}
	return out, summary, nil
}

func marshalCompactSummary(out AggregateRowsOutput) string {
	b, err := json.Marshal(out)
	if err != nil {
		return "{}"
	}
	return string(b)
}

func matchRowFilter(actual any, op string, target any) bool {
	op = strings.ToLower(strings.TrimSpace(op))
	if op == "" {
		op = "eq"
	}
	if op == "contains" {
		return strings.Contains(strings.ToLower(fmt.Sprint(actual)), strings.ToLower(fmt.Sprint(target)))
	}
	if aNum, aOK := toFloat(actual); aOK {
		if tNum, tOK := toFloat(target); tOK {
			switch op {
			case "eq":
				return aNum == tNum
			case "neq":
				return aNum != tNum
			case "gt":
				return aNum > tNum
			case "gte":
				return aNum >= tNum
			case "lt":
				return aNum < tNum
			case "lte":
				return aNum <= tNum
			}
		}
	}
	aStr := fmt.Sprint(actual)
	tStr := fmt.Sprint(target)
	switch op {
	case "eq":
		return strings.EqualFold(aStr, tStr)
	case "neq":
		return !strings.EqualFold(aStr, tStr)
	case "gt":
		return aStr > tStr
	case "gte":
		return aStr >= tStr
	case "lt":
		return aStr < tStr
	case "lte":
		return aStr <= tStr
	default:
		return false
	}
}

func computeAggregate(rows []map[string]any, valueField, agg string) float64 {
	if agg == "count" {
		return float64(len(rows))
	}
	if len(rows) == 0 {
		return 0
	}
	vals := make([]float64, 0, len(rows))
	for _, r := range rows {
		if v, ok := toFloat(r[valueField]); ok {
			vals = append(vals, v)
		}
	}
	if len(vals) == 0 {
		return 0
	}
	switch agg {
	case "sum":
		total := 0.0
		for _, v := range vals {
			total += v
		}
		return total
	case "avg":
		total := 0.0
		for _, v := range vals {
			total += v
		}
		return total / float64(len(vals))
	case "min":
		m := vals[0]
		for _, v := range vals[1:] {
			if v < m {
				m = v
			}
		}
		return m
	case "max":
		m := vals[0]
		for _, v := range vals[1:] {
			if v > m {
				m = v
			}
		}
		return m
	default:
		return 0
	}
}

func toFloat(v any) (float64, bool) {
	switch n := v.(type) {
	case float64:
		return n, true
	case float32:
		return float64(n), true
	case int:
		return float64(n), true
	case int64:
		return float64(n), true
	case int32:
		return float64(n), true
	case uint:
		return float64(n), true
	case uint64:
		return float64(n), true
	case json.Number:
		f, err := n.Float64()
		return f, err == nil
	case string:
		clean := strings.TrimSpace(strings.ReplaceAll(n, ",", "."))
		f, err := strconv.ParseFloat(clean, 64)
		return f, err == nil
	default:
		return 0, false
	}
}

func roundCompact(v float64) float64 {
	return math.Round(v*100) / 100
}
