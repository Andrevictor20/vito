package fastpath

import (
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
)

var (
	rePercentOf = regexp.MustCompile(`(\d+(?:[.,]\d+)?)\s*%\s*de\s*(\d+(?:[.,]\d+)?)`)
	reArith     = regexp.MustCompile(`(\d+(?:[.,]\d+)?)\s*(\+|-|\*|x|/|dividido por)\s*(\d+(?:[.,]\d+)?)`)
	reConvUnit  = regexp.MustCompile(`(\d+(?:[.,]\d+)?)\s*(km|quilômetros|quilometros|milhas?|°?\s*c|°?\s*f)\s+(?:em|para)\s+(km|quilômetros|quilometros|milhas?|°?\s*c|°?\s*f)`)
)

func (r *Router) handleUtilRoute(route string, msg string) (*domain.UnifiedAssistantResponse, bool) {
	if route != "fast_calc_convert" {
		return nil, false
	}
	lower := strings.ToLower(strings.TrimSpace(msg))

	if m := rePercentOf.FindStringSubmatch(lower); len(m) == 3 {
		pct, ok1 := parsePTNumber(m[1])
		base, ok2 := parsePTNumber(m[2])
		if ok1 && ok2 {
			val := (pct / 100.0) * base
			return utilTextResponse(fmt.Sprintf("%s%% de %s é **%s**.", formatNumBR(pct), formatNumBR(base), formatNumBR(val))), true
		}
	}

	if m := reConvUnit.FindStringSubmatch(lower); len(m) == 4 {
		val, ok := parsePTNumber(m[1])
		if !ok {
			return nil, false
		}
		from, to := normalizeUnit(m[2]), normalizeUnit(m[3])
		switch {
		case from == "km" && to == "mi":
			return utilTextResponse(fmt.Sprintf("%s km equivalem a **%s milhas**.", formatNumBR(val), formatNumBR(val*0.621371))), true
		case from == "mi" && to == "km":
			return utilTextResponse(fmt.Sprintf("%s milhas equivalem a **%s km**.", formatNumBR(val), formatNumBR(val*1.60934))), true
		case from == "c" && to == "f":
			return utilTextResponse(fmt.Sprintf("%s °C equivalem a **%s °F**.", formatNumBR(val), formatNumBR(val*9.0/5.0+32.0))), true
		case from == "f" && to == "c":
			return utilTextResponse(fmt.Sprintf("%s °F equivalem a **%s °C**.", formatNumBR(val), formatNumBR((val-32.0)*5.0/9.0))), true
		}
	}

	if m := reArith.FindStringSubmatch(lower); len(m) == 4 {
		a, ok1 := parsePTNumber(m[1])
		b, ok2 := parsePTNumber(m[3])
		if ok1 && ok2 {
			var res float64
			switch m[2] {
			case "+":
				res = a + b
			case "-":
				res = a - b
			case "*", "x":
				res = a * b
			case "/", "dividido por":
				if math.Abs(b) < 1e-12 {
					return nil, false
				}
				res = a / b
			default:
				return nil, false
			}
			return utilTextResponse(fmt.Sprintf("O resultado é **%s**.", formatNumBR(res))), true
		}
	}

	return nil, false
}

func parsePTNumber(raw string) (float64, bool) {
	s := strings.ReplaceAll(strings.TrimSpace(raw), ",", ".")
	v, err := strconv.ParseFloat(s, 64)
	return v, err == nil
}

func formatNumBR(v float64) string {
	if math.Abs(v-math.Round(v)) < 1e-6 {
		return fmt.Sprintf("%.0f", math.Round(v))
	}
	return strings.ReplaceAll(fmt.Sprintf("%.2f", v), ".", ",")
}

func normalizeUnit(u string) string {
	clean := strings.TrimSpace(strings.TrimPrefix(u, "°"))
	switch {
	case clean == "km" || strings.HasPrefix(clean, "quil"):
		return "km"
	case strings.HasPrefix(clean, "milha"):
		return "mi"
	case clean == "c":
		return "c"
	case clean == "f":
		return "f"
	default:
		return clean
	}
}

func utilTextResponse(text string) *domain.UnifiedAssistantResponse {
	return &domain.UnifiedAssistantResponse{
		Text: text,
		ToolCalls: []domain.ExecutedTool{{
			Tool:      "fastpath_calc",
			Operation: "deterministic_eval",
			Status:    "COMPLETED",
		}},
	}
}
