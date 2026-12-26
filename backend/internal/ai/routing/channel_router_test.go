package routing

import "testing"

func TestChannelRouter_MultiChannel(t *testing.T) {
	// 1. Menção @app explícita no app
	d1 := Route(RouteRequest{
		Channel:  ChannelApp,
		Text:     "cria uma nota",
		Mentions: []Mention{{Kind: "app", Value: "notion"}},
	})
	if d1.ForcedToolkit != "notion" || !d1.ExpressLane || d1.MatchedVia != "mention" {
		t.Fatalf("menção @notion inesperada: %+v", d1)
	}

	// 2. Tag #linear no WhatsApp
	d2 := Route(RouteRequest{
		Channel: ChannelWhatsApp,
		Text:    "#linear abre bug no checkout",
	})
	if d2.ForcedToolkit != "linear" || !d2.ExpressLane || d2.MatchedVia != "tag" {
		t.Fatalf("tag #linear inesperada: %+v", d2)
	}

	// 3. Voz com menção falada + channel_style = "voice"
	d3 := Route(RouteRequest{
		Channel: ChannelVoice,
		Text:    "salva essa ideia no Notion por favor",
	})
	if d3.ForcedToolkit != "notion" || d3.ChannelStyle != "voice" || d3.MatchedVia != "voice_phrase" {
		t.Fatalf("voz inesperada: %+v", d3)
	}

	// 4. Escrita ambígua com 2 concorrentes sem default -> pede desambiguação
	d4 := Route(RouteRequest{
		Channel:           ChannelApp,
		Text:              "cria uma tarefa urgente",
		ConnectedToolkits: []string{"linear", "trello"},
		IsWriteIntent:     true,
	})
	if !d4.NeedsClarify || len(d4.ClarifyOptions) != 2 {
		t.Fatalf("esperava desambiguação para escrita com linear+trello: %+v", d4)
	}

	// 5. Stickiness em comando curto
	d5 := Route(RouteRequest{
		Channel:        ChannelApp,
		Text:           "muda a prioridade da segunda",
		RecentToolkits: []string{"linear"},
	})
	if d5.ForcedToolkit != "linear" || d5.MatchedVia != "stickiness" {
		t.Fatalf("stickiness inesperada: %+v", d5)
	}

	// 6. Reply routing para rotina
	d6 := Route(RouteRequest{
		Channel:          ChannelWhatsApp,
		Text:             "pausa isso",
		RepliedRoutineID: "rt_42",
	})
	if d6.RoutineID != "rt_42" || d6.MatchedVia != "reply" {
		t.Fatalf("reply routing inesperado: %+v", d6)
	}
}
