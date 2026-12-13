package utilities

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// DailyUtilitiesToolset agrupa utilitários determinísticos leves (0 MB RAM extra, 0 chave paga).
type DailyUtilitiesToolset struct {
	weather   *WeatherService
	exchange  *ExchangeService
	reminders ReminderCreator
	images    *ImageGenerator
}

// NewDailyUtilitiesToolset instancia o toolset de utilitários diários.
func NewDailyUtilitiesToolset(
	weather *WeatherService,
	exchange *ExchangeService,
	reminders ReminderCreator,
	images *ImageGenerator,
) *DailyUtilitiesToolset {
	if weather == nil {
		weather = NewWeatherService(nil)
	}
	if exchange == nil {
		exchange = NewExchangeService(nil)
	}
	if images == nil {
		images = NewImageGenerator(nil, nil)
	}
	return &DailyUtilitiesToolset{
		weather:   weather,
		exchange:  exchange,
		reminders: reminders,
		images:    images,
	}
}

func (t *DailyUtilitiesToolset) Name() domain.ToolsetName {
	return domain.ToolsetDailyUtilities
}

func (t *DailyUtilitiesToolset) Description() string {
	return "Utilitários determinísticos do dia a dia: previsão do tempo (Open-Meteo), calculadora segura, conversão de unidades/fusos, câmbio, lembrete rápido e geração de imagem BYOK."
}

func (t *DailyUtilitiesToolset) BotActions() []domain.BotActionSpec {
	return []domain.BotActionSpec{
		{
			AppKey:      "utilities",
			ActionKey:   "util:read",
			Label:       "Consultar clima e câmbio",
			Description: "Obtém previsão do tempo, câmbio ou cálculos determinísticos em rotinas.",
			IsWrite:     false,
			AlwaysAsk:   false,
			Operations:  []string{"weather", "calculate", "convert", "exchange_rate"},
		},
	}
}

func (t *DailyUtilitiesToolset) IsWriteOperation(operation string, rawParams json.RawMessage) (bool, bool, map[string]any) {
	return false, false, nil
}

func (t *DailyUtilitiesToolset) Execute(ctx context.Context, execCtx *domain.ToolExecutionContext, operation string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	var params struct {
		Location         string  `json:"location"`
		Days             int     `json:"days"`
		Expression       string  `json:"expression"`
		Value            float64 `json:"value"`
		FromUnit         string  `json:"from_unit"`
		ToUnit           string  `json:"to_unit"`
		Datetime         string  `json:"datetime"`
		Amount           float64 `json:"amount"`
		FromCurrency     string  `json:"from_currency"`
		ToCurrency       string  `json:"to_currency"`
		Message          string  `json:"message"`
		TriggerInMinutes int     `json:"trigger_in_minutes"`
		TriggerAt        string  `json:"trigger_at"`
		Prompt           string  `json:"prompt"`
		AspectRatio      string  `json:"aspect_ratio"`
	}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &params)
	}

	userID := "default"
	if execCtx != nil && strings.TrimSpace(execCtx.UserID) != "" {
		userID = execCtx.UserID
	}

	switch strings.ToLower(strings.TrimSpace(operation)) {
	case "weather":
		fc, err := t.weather.GetForecast(ctx, params.Location, params.Days)
		if err != nil {
			return nil, err
		}
		var sb strings.Builder
		sb.WriteString(fmt.Sprintf("Previsão para %s (%s): atual %.1f°C, %s, vento %.0f km/h.\n", fc.Location, fc.Country, fc.TempC, fc.Condition, fc.WindKmh))
		for _, d := range fc.Daily {
			sb.WriteString(fmt.Sprintf("- %s: %.1f°C a %.1f°C (%s, chuva %d%%)\n", d.Date, d.MinC, d.MaxC, d.Condition, d.RainProb))
		}
		return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: sb.String(), Data: fc}, nil

	case "calculate":
		val, formatted, err := EvaluateExpression(params.Expression)
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Resultado exato de %q = %s", params.Expression, formatted),
			Data:          map[string]any{"expression": params.Expression, "value": val, "formatted": formatted},
		}, nil

	case "convert":
		out, err := ConvertUnits(params.Value, params.FromUnit, params.ToUnit, params.Datetime)
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: out}, nil

	case "exchange_rate":
		converted, rate, date, err := t.exchange.ConvertCurrency(ctx, params.Amount, params.FromCurrency, params.ToCurrency)
		if err != nil {
			return nil, err
		}
		amt := params.Amount
		if amt == 0 {
			amt = 1
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("%.2f %s = %.2f %s (taxa %.4f em %s)", amt, strings.ToUpper(params.FromCurrency), converted, strings.ToUpper(params.ToCurrency), rate, date),
			Data:          map[string]any{"converted": converted, "rate": rate, "date": date},
		}, nil

	case "quick_reminder":
		todo, due, err := CreateQuickReminder(ctx, t.reminders, userID, params.Message, params.TriggerInMinutes, params.TriggerAt)
		if err != nil {
			return nil, err
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Lembrete rápido agendado para %s: %s", due.Format("02/01 15:04"), params.Message),
			Data:          todo,
			Cards: []domain.ChatCard{{
				ID:       todo.ID,
				Type:     "todo",
				Title:    todo.Title,
				Subtitle: "Lembrete às " + due.Format("15:04"),
			}},
		}, nil

	case "generate_image":
		img, notice, err := t.images.Generate(ctx, userID, params.Prompt, params.AspectRatio)
		if err != nil {
			return nil, err
		}
		if notice != "" {
			return &domain.ToolExecutionResult{Status: "COMPLETED", SummaryForLLM: notice}, nil
		}
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: fmt.Sprintf("Imagem gerada via %s BYOK para o prompt %q.", img.Provider, img.Prompt),
			Data:          img,
			Cards: []domain.ChatCard{{
				ID:          fmt.Sprintf("img_%d", len(img.Prompt)),
				Type:        "image",
				Title:       img.Prompt,
				Subtitle:    "Gerada via " + strings.ToUpper(img.Provider) + " (BYOK)",
				ActionLabel: "Abrir imagem",
				ActionValue: img.ImageURL,
			}},
		}, nil

	default:
		return nil, fmt.Errorf("operação %q não suportada em daily_utilities", operation)
	}
}
