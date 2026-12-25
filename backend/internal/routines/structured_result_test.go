package routines

import (
	"testing"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func TestInferRoutineResultKind(t *testing.T) {
	cases := []struct {
		name string
		bot  *domain.Bot
		want string
	}{
		{
			name: "shopping/price",
			bot:  &domain.Bot{Title: "Monitor Poco X8 Pro", Category: "shopping", Goal: "Monitorar preços e quedas de preço"},
			want: "price",
		},
		{
			name: "commute by action",
			bot: &domain.Bot{
				Title:    "Hora de sair",
				Category: "geral",
				Actions:  []domain.BotAction{{ActionKey: "leave", Policy: domain.ActionPolicyAuto}},
			},
			want: "commute",
		},
		{
			name: "news",
			bot:  &domain.Bot{Title: "Resumo Tech", Category: "news", Goal: "Trazer manchetes de IA"},
			want: "news",
		},
		{
			name: "finance",
			bot:  &domain.Bot{Title: "Alerta de Fatura", Category: "finance", Goal: "Checar orçamento do mês"},
			want: "finance",
		},
		{
			name: "agenda",
			bot:  &domain.Bot{Title: "Briefing matinal", Category: "calendar", Goal: "Listar reuniões de hoje"},
			want: "agenda",
		},
	}
	for _, tc := range cases {
		if got := InferRoutineResultKind(tc.bot); got != tc.want {
			t.Errorf("%s: InferRoutineResultKind() = %q, want %q", tc.name, got, tc.want)
		}
	}
}

func TestEnrichBotRunReport_PriceWithHistoryAndOffers(t *testing.T) {
	bot := &domain.Bot{
		Title:       "Monitor Poco X8 Pro",
		Category:    "shopping",
		Goal:        "Comparar preços nas principais lojas",
		TargetValue: "2400",
	}
	rep := &domain.BotRunReport{
		Summary: "Menor preço encontrado: R$ 2.349,00 na Amazon.",
		Verified: []string{
			"Amazon: R$ 2.349,00 em 10x sem juros https://amazon.com.br/poco",
			"Mercado Livre: R$ 2.499,90",
		},
	}
	prev := []BotRunLogDTO{
		{TriggeredAt: "2026-12-12T10:00:00Z", Message: "Menor preço R$ 2.599,00"},
		{TriggeredAt: "2026-12-13T10:00:00Z", Message: "Menor preço R$ 2.490,00"},
	}

	EnrichBotRunReport(bot, rep, prev)
	if rep.Structured == nil || rep.Structured.Kind != "price" || rep.Structured.Price == nil {
		t.Fatalf("esperava structured.kind=price, veio %+v", rep.Structured)
	}
	p := rep.Structured.Price
	if p.BestStore != "Amazon" || p.BestPrice != 2349 {
		t.Fatalf("melhor oferta inesperada: store=%q price=%.2f", p.BestStore, p.BestPrice)
	}
	if len(p.Offers) != 2 {
		t.Fatalf("esperava 2 ofertas, veio %d", len(p.Offers))
	}
	if len(p.History) != 3 {
		t.Fatalf("esperava 3 pontos de histórico (2 prev + Agora), veio %d", len(p.History))
	}
}

func TestEnrichBotRunReport_NewsAndCommute(t *testing.T) {
	newsBot := &domain.Bot{Title: "Radar IA", Category: "news"}
	// Nota: usamos Title apenas para testar texto livre no Go (não está no path mobile)
	newsRep := &domain.BotRunReport{
		Summary: "Resumo de hoje",
		Verified: []string{
			"Novo modelo aberto (TechCrunch): Desempenho superior em código https://techcrunch.com/ai",
			"Apple libera atualização iOS 26.1 com melhorias no design",
		},
	}
	EnrichBotRunReport(newsBot, newsRep, nil)
	if newsRep.Structured == nil || len(newsRep.Structured.News) != 2 {
		t.Fatalf("esperava 2 notícias extraídas, veio %+v", newsRep.Structured)
	}
	if newsRep.Structured.News[0].Source != "TechCrunch" || newsRep.Structured.News[0].URL == "" {
		t.Fatalf("metadados de notícia inesperados: %+v", newsRep.Structured.News[0])
	}

	commuteBot := &domain.Bot{
		Title:    "Hora de sair",
		Category: "commute",
		Goal:     "Casa -> Escritório Paulista",
	}
	commuteRep := &domain.BotRunReport{
		Summary: "Saia às 08:15 (32 min · 14.5 km até Escritório).",
	}
	EnrichBotRunReport(commuteBot, commuteRep, nil)
	if commuteRep.Structured == nil || commuteRep.Structured.Commute == nil {
		t.Fatalf("esperava structured.commute, veio %+v", commuteRep.Structured)
	}
	cm := commuteRep.Structured.Commute
	if cm.LeaveAt != "08:15" || cm.DurationSec != 1920 || cm.DistanceMeters != 14500 {
		t.Fatalf("commute inesperado: %+v", cm)
	}
}

func TestEnrichBotRunReport_FinancePreservesMidSentenceValues(t *testing.T) {
	bot := &domain.Bot{Title: "Controle de gastos", Category: "finance"}
	rep := &domain.BotRunReport{
		Summary: "Resumo do mês: Gastos totais de R$ 3.379,94, saldo consolidado de R$ 1.235,69 e faturas abertas de R$ 1.541,51.",
		Verified: []string{
			"Gastos do mês",
			"Saldo consolidado",
			"Faturas abertas",
		},
	}
	EnrichBotRunReport(bot, rep, nil)
	if rep.Structured == nil || rep.Structured.Finance == nil {
		t.Fatalf("esperava structured.finance, veio %+v", rep.Structured)
	}
	items := rep.Structured.Finance.Items
	if len(items) != 1 {
		t.Fatalf("esperava apenas 1 item com valor real (ignorando labels vazios), veio %+v", items)
	}
	if items[0].Label != rep.Summary {
		t.Fatalf("frase completa foi corrompida: got=%q want=%q", items[0].Label, rep.Summary)
	}
	if items[0].Value != "" {
		t.Fatalf("esperava value vazio para frase com múltiplos valores, veio %q", items[0].Value)
	}
}
