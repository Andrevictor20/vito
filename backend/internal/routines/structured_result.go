package routines

import (
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

var (
	reBRLPrice    = regexp.MustCompile(`R\$\s*([\d.]+(?:,\d{1,2})?)`)
	reInstallment = regexp.MustCompile(`(?i)(\d{1,2}x\s*(?:de\s*R\$\s*[\d.,]+|sem juros))`)
	reURL         = regexp.MustCompile(`https?://[^\s)\]]+`)
	reTimeHHMM    = regexp.MustCompile(`\b([01]?\d|2[0-3]):([0-5]\d)\b`)
	reDuration    = regexp.MustCompile(`(?i)\b(\d{1,3})\s*min`)
	reDistanceKm  = regexp.MustCompile(`(?i)\b(\d+(?:[.,]\d+)?)\s*km`)
)

var knownStores = []string{
	"Amazon",
	"Mercado Livre",
	"Magazine Luiza",
	"Magalu",
	"Buscapé",
	"Zoom",
	"Casas Bahia",
	"KaBuM",
	"Shopee",
	"Fast Shop",
}

// InferRoutineResultKind determina o formato visual adequado para uma rotina.
func InferRoutineResultKind(bot *domain.Bot) string {
	if bot == nil {
		return "general"
	}
	if bot.ConditionType == string(domain.ConditionPriceAbove) || bot.ConditionType == string(domain.ConditionPriceBelow) {
		return "price"
	}
	for _, act := range bot.Actions {
		switch act.ActionKey {
		case "route", "leave":
			return "commute"
		case "spend":
			return "finance"
		}
	}
	haystack := strings.ToLower(strings.Join([]string{bot.TemplateKey, bot.Category, bot.Title, bot.Goal}, " "))
	switch {
	case containsAny(haystack, "preço", "preco", "price", "oferta", "shopping", "promo", "celular", "smartphone", "notebook", "voo", "passagem"):
		return "price"
	case containsAny(haystack, "trânsito", "transito", "commute", "rota", "route", "hora de sair", "aeroporto", "deslocamento", "tráfego", "trafego"):
		return "commute"
	case containsAny(haystack, "notícia", "noticia", "news", "manchete", "tech", "mercado financeiro", "resumo diário", "newsletter"):
		return "news"
	case containsAny(haystack, "finança", "financa", "finance", "gasto", "fatura", "orçamento", "orcamento", "pix", "banco", "saldo", "despesa"):
		return "finance"
	case containsAny(haystack, "agenda", "reunião", "reuniao", "calendar", "compromisso", "e-mail", "email"):
		return "agenda"
	default:
		return "general"
	}
}

// EnrichBotRunReport garante que rep.Structured esteja preenchido e enriquecido com histórico anterior.
func EnrichBotRunReport(bot *domain.Bot, rep *domain.BotRunReport, previousLogs []BotRunLogDTO) {
	EnrichBotRunReportWithSources(bot, rep, previousLogs, nil)
}

// EnrichBotRunReportWithSources enriquece o relatório estruturado usando também as fontes reais retornadas pelas ferramentas.
func EnrichBotRunReportWithSources(bot *domain.Bot, rep *domain.BotRunReport, previousLogs []BotRunLogDTO, sources []domain.SearchSource) {
	if rep == nil {
		return
	}
	kind := InferRoutineResultKind(bot)
	if rep.Structured != nil && strings.TrimSpace(rep.Structured.Kind) != "" {
		kind = rep.Structured.Kind
	} else {
		rep.Structured = &domain.BotStructuredResult{
			Kind:      kind,
			UpdatedAt: time.Now().UTC().Format(time.RFC3339),
		}
	}

	switch kind {
	case "price":
		enrichPriceResult(bot, rep, previousLogs, sources)
	case "news":
		enrichNewsResult(rep)
	case "commute":
		enrichCommuteResult(bot, rep)
	case "finance":
		enrichFinanceResult(rep)
	case "agenda":
		enrichAgendaResult(rep)
	}
}

func enrichPriceResult(bot *domain.Bot, rep *domain.BotRunReport, previousLogs []BotRunLogDTO, sources []domain.SearchSource) {
	if rep.Structured.Price == nil {
		rep.Structured.Price = &domain.BotPriceResult{Currency: "BRL"}
	}
	pr := rep.Structured.Price
	if pr.Currency == "" {
		pr.Currency = "BRL"
	}
	if pr.ItemName == "" && bot != nil {
		pr.ItemName = strings.TrimSpace(bot.Title)
	}
	if pr.TargetPrice == 0 && bot != nil && bot.TargetValue != "" {
		if t, ok := ParseMoneyValue(bot.TargetValue); ok {
			pr.TargetPrice = t
			pr.TargetDisplay = formatBRL(t)
		}
	}

	lines := collectReportLines(rep)
	if len(pr.Offers) == 0 {
		pr.Offers = extractPriceOffers(lines)
	}
	if len(pr.Offers) > 0 {
		pr.Offers = SanitizeAndResolveOfferURLs(pr.Offers, sources)
	}
	if pr.BestPrice == 0 {
		for _, off := range pr.Offers {
			if off.Price > 0 && (pr.BestPrice == 0 || off.Price < pr.BestPrice) {
				pr.BestPrice = off.Price
				pr.BestDisplay = off.Display
				pr.BestStore = off.Store
			}
		}
	}
	if pr.BestPrice == 0 {
		if val, disp, ok := findFirstPrice(strings.Join(lines, " ")); ok {
			pr.BestPrice = val
			pr.BestDisplay = disp
		}
	}
	if pr.BestPrice > 0 && pr.BestDisplay == "" {
		pr.BestDisplay = formatBRL(pr.BestPrice)
	}
	if pr.BestPrice > 0 && pr.TargetPrice > 0 && pr.DeltaPercent == 0 {
		pr.DeltaPercent = math.Round(((pr.BestPrice-pr.TargetPrice)/pr.TargetPrice)*1000) / 10
	}
	if len(pr.History) == 0 {
		pr.History = buildPriceHistory(pr.BestPrice, previousLogs)
	}
}

func enrichNewsResult(rep *domain.BotRunReport) {
	if len(rep.Structured.News) > 0 {
		return
	}
	var lines []string
	addLines := func(src string) {
		for _, part := range strings.Split(src, "\n") {
			p := strings.TrimSpace(part)
			if p != "" {
				lines = append(lines, p)
			}
		}
	}
	for _, v := range rep.Verified {
		addLines(v)
	}
	if len(lines) == 0 && strings.TrimSpace(rep.Summary) != "" {
		addLines(rep.Summary)
	}
	items := make([]domain.BotNewsItem, 0, len(lines))
	for _, line := range lines {
		clean := strings.TrimSpace(strings.TrimLeft(line, "•-* "))
		if clean == "" || strings.EqualFold(clean, botSilentSummary) {
			continue
		}
		url := reURL.FindString(clean)
		textWithoutURL := strings.TrimSpace(strings.ReplaceAll(clean, url, ""))
		title := textWithoutURL
		summary := ""
		if idx := strings.Index(textWithoutURL, ": "); idx > 8 && idx < 90 {
			title = strings.TrimSpace(textWithoutURL[:idx])
			summary = strings.TrimSpace(textWithoutURL[idx+2:])
		}
		source := extractParentheticalSource(title)
		items = append(items, domain.BotNewsItem{
			Title:   title,
			Source:  source,
			Summary: summary,
			URL:     url,
		})
		if len(items) >= 6 {
			break
		}
	}
	rep.Structured.News = items
}

func enrichCommuteResult(bot *domain.Bot, rep *domain.BotRunReport) {
	if rep.Structured.Commute == nil {
		rep.Structured.Commute = &domain.BotCommuteResult{}
	}
	cm := rep.Structured.Commute
	allText := strings.Join(collectReportLines(rep), " · ")
	if cm.Summary == "" {
		cm.Summary = strings.TrimSpace(rep.Summary)
	}
	if cm.DurationSec == 0 {
		if m := reDuration.FindStringSubmatch(allText); len(m) == 2 {
			if mins, err := strconv.Atoi(m[1]); err == nil {
				cm.DurationSec = mins * 60
			}
		}
	}
	if cm.DistanceMeters == 0 {
		if m := reDistanceKm.FindStringSubmatch(allText); len(m) == 2 {
			numStr := strings.ReplaceAll(m[1], ",", ".")
			if km, err := strconv.ParseFloat(numStr, 64); err == nil {
				cm.DistanceMeters = int(math.Round(km * 1000))
			}
		}
	}
	if cm.LeaveAt == "" {
		if m := reTimeHHMM.FindString(allText); m != "" {
			cm.LeaveAt = m
		}
	}
	if (cm.Origin == "" || cm.Destination == "") && bot != nil {
		orig, dest := inferRouteEndpoints(bot.Goal + " " + rep.Summary)
		if cm.Origin == "" {
			cm.Origin = orig
		}
		if cm.Destination == "" {
			cm.Destination = dest
		}
	}
}

func enrichFinanceResult(rep *domain.BotRunReport) {
	if rep.Structured.Finance == nil {
		rep.Structured.Finance = &domain.BotFinanceResult{}
	}
	fn := rep.Structured.Finance
	lines := collectReportLines(rep)
	if fn.HeadlineValue == "" {
		if _, disp, ok := findFirstPrice(strings.Join(lines, " ")); ok {
			fn.HeadlineLabel = "Total monitorado"
			fn.HeadlineValue = disp
		}
	}
	if len(fn.Items) == 0 {
		for _, line := range lines {
			clean := strings.TrimSpace(strings.TrimLeft(line, "•-* "))
			if clean == "" {
				continue
			}
			_, disp, ok := findFirstPrice(clean)
			if !ok {
				continue
			}
			label := clean
			if strings.HasSuffix(clean, disp) {
				label = strings.TrimSpace(strings.TrimSuffix(clean, disp))
				label = strings.TrimRight(label, ":- ")
				if label == "" {
					label = "Resumo"
				}
				fn.Items = append(fn.Items, domain.BotFinanceMetric{Label: label, Value: disp, Tone: "neutral"})
			} else {
				// Não remover valores do meio de frases completas para não corromper o texto.
				fn.Items = append(fn.Items, domain.BotFinanceMetric{Label: clean, Value: "", Tone: "neutral"})
			}
			if len(fn.Items) >= 5 {
				break
			}
		}
	}
}

func enrichAgendaResult(rep *domain.BotRunReport) {
	if len(rep.Structured.Agenda) > 0 {
		return
	}
	for _, line := range collectReportLines(rep) {
		clean := strings.TrimSpace(strings.TrimLeft(line, "•-* "))
		if clean == "" {
			continue
		}
		tm := reTimeHHMM.FindString(clean)
		title := strings.TrimSpace(strings.TrimPrefix(strings.Replace(clean, tm, "", 1), "-"))
		title = strings.TrimSpace(strings.TrimPrefix(title, "às"))
		if title == "" {
			title = clean
		}
		rep.Structured.Agenda = append(rep.Structured.Agenda, domain.BotAgendaItem{
			Time:  tm,
			Title: title,
		})
		if len(rep.Structured.Agenda) >= 6 {
			break
		}
	}
}

func collectReportLines(rep *domain.BotRunReport) []string {
	var out []string
	addSplit := func(s string) {
		for _, part := range strings.Split(s, "\n") {
			p := strings.TrimSpace(part)
			if p != "" {
				out = append(out, p)
			}
		}
	}
	for _, v := range rep.Verified {
		addSplit(v)
	}
	if len(out) == 0 || rep.Summary != "" {
		addSplit(rep.Summary)
	}
	for _, d := range rep.Did {
		addSplit(d)
	}
	return out
}

func extractPriceOffers(lines []string) []domain.BotPriceOffer {
	offers := make([]domain.BotPriceOffer, 0, len(lines))
	seenStore := make(map[string]bool)
	for _, line := range lines {
		val, disp, ok := findFirstPrice(line)
		if !ok {
			continue
		}
		store := ""
		lower := strings.ToLower(line)
		for _, cand := range knownStores {
			if strings.Contains(lower, strings.ToLower(cand)) {
				store = cand
				break
			}
		}
		if store == "" || seenStore[store] {
			continue
		}
		seenStore[store] = true
		inst := ""
		if m := reInstallment.FindString(line); m != "" {
			inst = m
		}
		offers = append(offers, domain.BotPriceOffer{
			Store:       store,
			Price:       val,
			Display:     disp,
			Installment: inst,
			URL:         reURL.FindString(line),
		})
	}
	return offers
}

func buildPriceHistory(currentBest float64, previousLogs []BotRunLogDTO) []domain.BotPricePoint {
	points := make([]domain.BotPricePoint, 0, len(previousLogs)+1)
	for i := len(previousLogs) - 1; i >= 0; i-- {
		lg := previousLogs[i]
		val := 0.0
		if lg.Report != nil {
			if lg.Report.Structured != nil && lg.Report.Structured.Price != nil && lg.Report.Structured.Price.BestPrice > 0 {
				val = lg.Report.Structured.Price.BestPrice
			} else {
				val, _, _ = findFirstPrice(lg.Report.Summary + " " + strings.Join(lg.Report.Verified, " "))
			}
		} else {
			val, _, _ = findFirstPrice(lg.Message)
		}
		if val <= 0 {
			continue
		}
		points = append(points, domain.BotPricePoint{
			Label: shortDateLabel(lg.TriggeredAt),
			Value: val,
			At:    lg.TriggeredAt,
		})
	}
	if currentBest > 0 {
		points = append(points, domain.BotPricePoint{
			Label: "Agora",
			Value: currentBest,
		})
	}
	return points
}

func findFirstPrice(text string) (float64, string, bool) {
	m := reBRLPrice.FindStringSubmatch(text)
	if len(m) != 2 {
		return 0, "", false
	}
	val, ok := ParseMoneyValue(m[1])
	if !ok || val <= 0 {
		return 0, "", false
	}
	return val, "R$ " + m[1], true
}

func formatBRL(v float64) string {
	whole := int64(math.Round(v * 100))
	reais := whole / 100
	cents := whole % 100
	raw := strconv.FormatInt(reais, 10)
	var b strings.Builder
	for i, ch := range raw {
		if i > 0 && (len(raw)-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteRune(ch)
	}
	return fmt.Sprintf("R$ %s,%02d", b.String(), cents)
}

func shortDateLabel(iso string) string {
	if t, err := time.Parse(time.RFC3339, iso); err == nil {
		return t.Local().Format("02/01")
	}
	if len(iso) >= 10 && iso[4] == '-' && iso[7] == '-' {
		return iso[8:10] + "/" + iso[5:7]
	}
	return "Ant."
}

func extractParentheticalSource(s string) string {
	start := strings.LastIndex(s, "(")
	end := strings.LastIndex(s, ")")
	if start > 0 && end > start+1 && end-start < 28 {
		return strings.TrimSpace(s[start+1 : end])
	}
	return ""
}

func inferRouteEndpoints(text string) (string, string) {
	reArrow := regexp.MustCompile(`(?i)([A-Za-zÀ-ÿ0-9 ,.-]{3,40})\s*(?:->|→|até|para)\s*([A-Za-zÀ-ÿ0-9 ,.-]{3,40})`)
	if m := reArrow.FindStringSubmatch(text); len(m) == 3 {
		return strings.TrimSpace(m[1]), strings.TrimSpace(m[2])
	}
	return "", ""
}

func containsAny(haystack string, terms ...string) bool {
	for _, t := range terms {
		if strings.Contains(haystack, t) {
			return true
		}
	}
	return false
}
