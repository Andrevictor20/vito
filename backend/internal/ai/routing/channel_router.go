package routing

import (
	"regexp"
	"strings"
)

// Channel identifica o canal de origem do turno.
const (
	ChannelApp      = "app"
	ChannelVoice    = "voice"
	ChannelWhatsApp = "whatsapp"
	ChannelTelegram = "telegram"
)

// Mention representa um chip @ tipado enviado pelo composer do app/desktop.
type Mention struct {
	Kind  string `json:"kind"`  // "person" | "routine" | "app"
	Value string `json:"value"` // slug ou ID
}

// RouteRequest reúne os sinais disponíveis antes do Runner.Run (0 tokens).
type RouteRequest struct {
	UserID            string
	Channel           string
	Text              string
	Mentions          []Mention
	ScreenContext     string
	ConnectedToolkits []string
	CategoryDefaults  map[string]string // ex.: {"tasks": "linear"}
	RecentToolkits    []string
	RepliedRoutineID  string
	IsWriteIntent     bool
}

// RouteDecision é a saída determinística usada para travar o turno no ADK.
type RouteDecision struct {
	ForcedToolkit    string
	ChannelStyle     string // "" ou "voice"
	ExpressLane      bool
	RoutineID        string
	NeedsClarify     bool
	ClarifyCategory  string
	ClarifyOptions   []string
	MatchedVia       string // "mention" | "tag" | "voice_phrase" | "default" | "stickiness" | "reply" | ""
	SanitizedMessage string
}

var (
	reTagPrefix          = regexp.MustCompile(`(?i)(?:^|\s)([#!/])([a-z0-9_]+)\b`)
	reVoicePhrase        = regexp.MustCompile(`(?i)\b(?:no|na|pelo|pela|via|usando\s+o|usando\s+a)\s+(notion|linear|trello|gmail|slack|jira|github|todoist|clickup|asana|outlook|whatsapp|telegram|google\s*agenda|google\s*calendar)\b`)
	reIntegrationBracket = regexp.MustCompile(`(?i)\[Usar\s+integra[cç][aã]o:\s*([^\]]+)\]`)
	reIntegrationSlug    = regexp.MustCompile(`\(([a-zA-Z0-9_\-\s]+)\)`)
)

// ParseIntegrationMentions extrai chips @ de menção a partir do formato
// "[Usar integração: Nome (slug), ...]" injetado pelo composer.
func ParseIntegrationMentions(text string) []Mention {
	matches := reIntegrationBracket.FindAllStringSubmatch(text, -1)
	if len(matches) == 0 {
		return nil
	}
	seen := make(map[string]bool)
	var out []Mention
	for _, m := range matches {
		if len(m) < 2 {
			continue
		}
		for _, sm := range reIntegrationSlug.FindAllStringSubmatch(m[1], -1) {
			if len(sm) < 2 {
				continue
			}
			slug := normalizeToolkit(sm[1])
			if slug == "" || seen[slug] {
				continue
			}
			seen[slug] = true
			out = append(out, Mention{Kind: "app", Value: slug})
		}
	}
	return out
}

var toolkitCategories = map[string]string{
	"gmail": "email", "outlook": "email",
	"linear": "tasks", "trello": "tasks", "todoist": "tasks", "clickup": "tasks", "asana": "tasks", "jira": "tasks", "monday": "tasks", "googletasks": "tasks",
	"notion": "notes", "googledocs": "notes", "googlesheets": "files", "googleslides": "files",
	"googlecalendar": "calendar", "cal": "calendar", "calendly": "calendar",
	"googlemeet": "meetings", "circleback_mcp": "meetings", "fathom": "meetings", "zoom": "meetings", "microsoft_teams": "meetings",
	"slack": "messaging", "whatsapp": "messaging", "telegram": "messaging", "discord": "messaging",
	"github": "code", "gitlab": "code", "sentry": "code", "supabase": "code",
	"googledrive": "files", "dropbox": "files", "one_drive": "files",
	"stripe": "finance",
}

// Route executa o roteamento determinístico multi-canal sem consumir tokens de LLM.
func Route(req RouteRequest) RouteDecision {
	ch := strings.ToLower(strings.TrimSpace(req.Channel))
	if ch == "" {
		ch = ChannelApp
	}
	dec := RouteDecision{SanitizedMessage: req.Text}
	if ch == ChannelVoice {
		dec.ChannelStyle = "voice"
	}
	if strings.TrimSpace(req.RepliedRoutineID) != "" {
		dec.RoutineID = strings.TrimSpace(req.RepliedRoutineID)
		dec.MatchedVia = "reply"
	}

	connected := make(map[string]bool, len(req.ConnectedToolkits))
	for _, tk := range req.ConnectedToolkits {
		connected[normalizeToolkit(tk)] = true
	}

	// Camada 1a: chips @mention explícitos do app/desktop.
	for _, m := range req.Mentions {
		if strings.EqualFold(m.Kind, "app") && strings.TrimSpace(m.Value) != "" {
			dec.ForcedToolkit = normalizeToolkit(m.Value)
			dec.ExpressLane = true
			dec.MatchedVia = "mention"
			return dec
		}
		if strings.EqualFold(m.Kind, "routine") && dec.RoutineID == "" && strings.TrimSpace(m.Value) != "" {
			dec.RoutineID = strings.TrimSpace(m.Value)
		}
	}

	// Camada 1b: tags explícitas (#notion, !notion, /notion no Telegram/WhatsApp).
	if m := reTagPrefix.FindStringSubmatch(req.Text); len(m) == 3 {
		prefix, slug := m[1], normalizeToolkit(m[2])
		if prefix != "/" || ch == ChannelTelegram || ch == ChannelWhatsApp {
			if _, known := toolkitCategories[slug]; known || connected[slug] {
				dec.ForcedToolkit = slug
				dec.ExpressLane = true
				dec.MatchedVia = "tag"
				return dec
			}
		}
	}

	// Camada 1c: menção falada no modo voz ("no Notion", "pelo WhatsApp", etc.).
	if ch == ChannelVoice {
		if m := reVoicePhrase.FindStringSubmatch(req.Text); len(m) == 2 {
			slug := normalizeToolkit(m[1])
			dec.ForcedToolkit = slug
			dec.ExpressLane = true
			dec.MatchedVia = "voice_phrase"
			return dec
		}
	}

	// Camada 2 & 4: inferência de categoria + defaults ou desambiguação em escrita.
	cat := inferCategory(req.Text)
	if cat != "" {
		if def, ok := req.CategoryDefaults[cat]; ok && strings.TrimSpace(def) != "" {
			dec.ForcedToolkit = normalizeToolkit(def)
			dec.ExpressLane = true
			dec.MatchedVia = "default"
			return dec
		}
		if req.IsWriteIntent {
			var candidates []string
			for _, tk := range req.ConnectedToolkits {
				norm := normalizeToolkit(tk)
				if toolkitCategories[norm] == cat {
					candidates = append(candidates, norm)
				}
			}
			if len(candidates) >= 2 {
				dec.NeedsClarify = true
				dec.ClarifyCategory = cat
				dec.ClarifyOptions = candidates
				return dec
			}
			if len(candidates) == 1 {
				dec.ForcedToolkit = candidates[0]
				dec.ExpressLane = true
				dec.MatchedVia = "default"
				return dec
			}
		}
	}

	// Camada 3: stickiness da sessão ativa (comandos curtos herdam o último app).
	if len(req.RecentToolkits) > 0 {
		last := normalizeToolkit(req.RecentToolkits[len(req.RecentToolkits)-1])
		if last != "" {
			dec.ForcedToolkit = last
			dec.ExpressLane = false
			dec.MatchedVia = "stickiness"
		}
	}
	return dec
}

func normalizeToolkit(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	s = strings.ReplaceAll(s, " ", "")
	if s == "googleagenda" {
		return "googlecalendar"
	}
	return s
}

func inferCategory(text string) string {
	t := strings.ToLower(text)
	switch {
	case strings.Contains(t, "e-mail") || strings.Contains(t, "email") || strings.Contains(t, "caixa de entrada"):
		return "email"
	case strings.Contains(t, "issue") || strings.Contains(t, "bug") || strings.Contains(t, "tarefa") || strings.Contains(t, "sprint") || strings.Contains(t, "card"):
		return "tasks"
	case strings.Contains(t, "nota") || strings.Contains(t, "página") || strings.Contains(t, "pagina") || strings.Contains(t, "documento") || strings.Contains(t, "ata"):
		return "notes"
	case strings.Contains(t, "reunião") || strings.Contains(t, "reuniao") || strings.Contains(t, "agenda") || strings.Contains(t, "evento"):
		return "calendar"
	case strings.Contains(t, "mensagem") || strings.Contains(t, "canal"):
		return "messaging"
	case strings.Contains(t, "pull request") || strings.Contains(t, "repositório") || strings.Contains(t, "repositorio"):
		return "code"
	default:
		return ""
	}
}
