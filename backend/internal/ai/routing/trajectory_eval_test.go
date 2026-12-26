package routing

import (
	"testing"

	"github.com/andrevmp/vito/backend/internal/ai/skills"
)

func TestTrajectoryEvals_30RealCases(t *testing.T) {
	reg := skills.DefaultRegistry()

	type evalCase struct {
		name           string
		req            RouteRequest
		wantToolkit    string
		wantClarify    bool
		wantVoiceStyle bool
		wantRoutineID  string
		requireSkillL2 bool
	}

	cases := []evalCase{
		// App (12)
		{"app_mention_notion", RouteRequest{Channel: ChannelApp, Text: "salva ata", Mentions: []Mention{{Kind: "app", Value: "notion"}}}, "notion", false, false, "", true},
		{"app_mention_linear", RouteRequest{Channel: ChannelApp, Text: "abre bug", Mentions: []Mention{{Kind: "app", Value: "linear"}}}, "linear", false, false, "", true},
		{"app_mention_gmail", RouteRequest{Channel: ChannelApp, Text: "busca fatura", Mentions: []Mention{{Kind: "app", Value: "gmail"}}}, "gmail", false, false, "", true},
		{"app_mention_slack", RouteRequest{Channel: ChannelApp, Text: "avisa time", Mentions: []Mention{{Kind: "app", Value: "slack"}}}, "slack", false, false, "", true},
		{"app_mention_trello", RouteRequest{Channel: ChannelApp, Text: "cria card", Mentions: []Mention{{Kind: "app", Value: "trello"}}}, "trello", false, false, "", true},
		{"app_mention_github", RouteRequest{Channel: ChannelApp, Text: "lista prs", Mentions: []Mention{{Kind: "app", Value: "github"}}}, "github", false, false, "", true},
		{"app_default_tasks", RouteRequest{Channel: ChannelApp, Text: "cria uma tarefa", CategoryDefaults: map[string]string{"tasks": "linear"}, IsWriteIntent: true}, "linear", false, false, "", true},
		{"app_default_notes", RouteRequest{Channel: ChannelApp, Text: "cria uma nota", CategoryDefaults: map[string]string{"notes": "notion"}, IsWriteIntent: true}, "notion", false, false, "", true},
		{"app_clarify_tasks", RouteRequest{Channel: ChannelApp, Text: "cria uma tarefa", ConnectedToolkits: []string{"linear", "trello"}, IsWriteIntent: true}, "", true, false, "", false},
		{"app_clarify_email", RouteRequest{Channel: ChannelApp, Text: "manda um e-mail", ConnectedToolkits: []string{"gmail", "outlook"}, IsWriteIntent: true}, "", true, false, "", false},
		{"app_sticky_linear", RouteRequest{Channel: ChannelApp, Text: "muda prioridade", RecentToolkits: []string{"linear"}}, "linear", false, false, "", true},
		{"app_mention_routine", RouteRequest{Channel: ChannelApp, Text: "status", Mentions: []Mention{{Kind: "routine", Value: "rt_10"}}}, "", false, false, "rt_10", false},

		// Voz (9)
		{"voice_notion", RouteRequest{Channel: ChannelVoice, Text: "anota isso no Notion"}, "notion", false, true, "", true},
		{"voice_linear", RouteRequest{Channel: ChannelVoice, Text: "abre issue no Linear"}, "linear", false, true, "", true},
		{"voice_gmail", RouteRequest{Channel: ChannelVoice, Text: "checa faturas no Gmail"}, "gmail", false, true, "", true},
		{"voice_slack", RouteRequest{Channel: ChannelVoice, Text: "manda no Slack"}, "slack", false, true, "", true},
		{"voice_calendar", RouteRequest{Channel: ChannelVoice, Text: "ve no Google Agenda"}, "googlecalendar", false, true, "", true},
		{"voice_trello", RouteRequest{Channel: ChannelVoice, Text: "cria cartao no Trello"}, "trello", false, true, "", true},
		{"voice_github", RouteRequest{Channel: ChannelVoice, Text: "olha os PRs no GitHub"}, "github", false, true, "", true},
		{"voice_jira", RouteRequest{Channel: ChannelVoice, Text: "cria ticket no Jira"}, "jira", false, true, "", true},
		{"voice_clarify", RouteRequest{Channel: ChannelVoice, Text: "cria uma tarefa", ConnectedToolkits: []string{"linear", "jira"}, IsWriteIntent: true}, "", true, true, "", false},

		// WhatsApp / Telegram (9)
		{"wa_hash_notion", RouteRequest{Channel: ChannelWhatsApp, Text: "#notion salva link"}, "notion", false, false, "", true},
		{"wa_bang_linear", RouteRequest{Channel: ChannelWhatsApp, Text: "!linear bug prod"}, "linear", false, false, "", true},
		{"wa_slash_gmail", RouteRequest{Channel: ChannelWhatsApp, Text: "/gmail faturas"}, "gmail", false, false, "", true},
		{"tg_slash_slack", RouteRequest{Channel: ChannelTelegram, Text: "/slack status"}, "slack", false, false, "", true},
		{"tg_hash_github", RouteRequest{Channel: ChannelTelegram, Text: "#github prs abertos"}, "github", false, false, "", true},
		{"wa_reply_routine", RouteRequest{Channel: ChannelWhatsApp, Text: "silenciar", RepliedRoutineID: "rt_99"}, "", false, false, "rt_99", false},
		{"tg_reply_routine", RouteRequest{Channel: ChannelTelegram, Text: "detalhes", RepliedRoutineID: "rt_77"}, "", false, false, "rt_77", false},
		{"wa_sticky_trello", RouteRequest{Channel: ChannelWhatsApp, Text: "move pra feito", RecentToolkits: []string{"trello"}}, "trello", false, false, "", true},
		{"wa_default_email", RouteRequest{Channel: ChannelWhatsApp, Text: "resume meu email", CategoryDefaults: map[string]string{"email": "gmail"}}, "gmail", false, false, "", true},
	}

	if len(cases) != 30 {
		t.Fatalf("suíte deve ter exatamente 30 casos reais, veio %d", len(cases))
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			dec := Route(tc.req)
			if dec.ForcedToolkit != tc.wantToolkit {
				t.Fatalf("toolkit: want %q got %q (decision=%+v)", tc.wantToolkit, dec.ForcedToolkit, dec)
			}
			if dec.NeedsClarify != tc.wantClarify {
				t.Fatalf("clarify: want %v got %v", tc.wantClarify, dec.NeedsClarify)
			}
			if tc.wantVoiceStyle && dec.ChannelStyle != "voice" {
				t.Fatalf("channel_style deveria ser voice, veio %q", dec.ChannelStyle)
			}
			if tc.wantRoutineID != "" && dec.RoutineID != tc.wantRoutineID {
				t.Fatalf("routineID: want %q got %q", tc.wantRoutineID, dec.RoutineID)
			}
			if tc.requireSkillL2 {
				if _, err := reg.LoadSkill(dec.ForcedToolkit); err != nil {
					t.Fatalf("skill L2 ausente para %q: %v", dec.ForcedToolkit, err)
				}
			}
		})
	}
}
