package adkengine

import (
	"fmt"
	"strings"
	"sync"
	"time"
)

const (
	// CrossChannelTTL é a janela de continuidade curta entre canais.
	CrossChannelTTL = 30 * time.Minute
	// CrossChannelMaxEntries limita o número de turnos recentes por usuário.
	CrossChannelMaxEntries = 8
	crossChannelMaxChars   = 180
)

// Entry representa um turno recente trocado com o Vito em um canal específico.
type Entry struct {
	Channel      string
	UserMsg      string
	AssistantMsg string
	Domain       string
	Timestamp    time.Time
}

// CrossChannelShortMemory armazena contexto curto em memória para manter
// continuidade entre App, Voz, WhatsApp e Telegram.
type CrossChannelShortMemory struct {
	mu         sync.RWMutex
	entries    map[string][]Entry
	ttl        time.Duration
	maxEntries int
	now        func() time.Time
}

// NewCrossChannelShortMemory cria um store thread-safe com TTL e limite por usuário.
func NewCrossChannelShortMemory(ttl time.Duration, maxEntries int) *CrossChannelShortMemory {
	if ttl <= 0 {
		ttl = CrossChannelTTL
	}
	if maxEntries <= 0 {
		maxEntries = CrossChannelMaxEntries
	}
	return &CrossChannelShortMemory{
		entries:    make(map[string][]Entry),
		ttl:        ttl,
		maxEntries: maxEntries,
		now:        time.Now,
	}
}

var defaultCrossChannelMemory = NewCrossChannelShortMemory(CrossChannelTTL, CrossChannelMaxEntries)

// RecordCrossChannelTurn registra um turno no singleton global de continuidade entre canais.
func RecordCrossChannelTurn(userID, channel, userMsg, assistantMsg, domain string) {
	defaultCrossChannelMemory.Record(userID, channel, userMsg, assistantMsg, domain)
}

// FormatCrossChannelContext retorna contexto conciso em PT-BR com turnos recentes
// de outros canais dentro da janela de 30 minutos.
func FormatCrossChannelContext(userID, currentChannel string) string {
	return defaultCrossChannelMemory.FormatContext(userID, currentChannel)
}

// Record salva um turno recente do usuário e descarta entradas expiradas ou excedentes.
func (m *CrossChannelShortMemory) Record(userID, channel, userMsg, assistantMsg, domain string) {
	uid := strings.TrimSpace(userID)
	ch := normalizeSurfaceChannel(channel)
	if uid == "" || ch == "" {
		return
	}
	userMsg = truncateCrossChannelText(userMsg, crossChannelMaxChars)
	assistantMsg = truncateCrossChannelText(assistantMsg, crossChannelMaxChars)
	if userMsg == "" && assistantMsg == "" {
		return
	}

	now := m.now()
	cutoff := now.Add(-m.ttl)

	m.mu.Lock()
	defer m.mu.Unlock()

	kept := m.pruneLocked(uid, cutoff)
	kept = append(kept, Entry{
		Channel:      ch,
		UserMsg:      userMsg,
		AssistantMsg: assistantMsg,
		Domain:       strings.TrimSpace(domain),
		Timestamp:    now,
	})
	if len(kept) > m.maxEntries {
		kept = kept[len(kept)-m.maxEntries:]
	}
	m.entries[uid] = kept
}

// FormatContext formata turnos recentes de OUTROS canais dentro do TTL.
func (m *CrossChannelShortMemory) FormatContext(userID, currentChannel string) string {
	uid := strings.TrimSpace(userID)
	if uid == "" {
		return ""
	}
	cur := normalizeSurfaceChannel(currentChannel)
	cutoff := m.now().Add(-m.ttl)

	m.mu.RLock()
	list := m.entries[uid]
	if len(list) == 0 {
		m.mu.RUnlock()
		return ""
	}
	var lines []string
	for _, e := range list {
		if e.Timestamp.Before(cutoff) {
			continue
		}
		if cur != "" && e.Channel == cur {
			continue
		}
		label := formatChannelLabelPT(e.Channel)
		domainPart := ""
		if e.Domain != "" {
			domainPart = fmt.Sprintf(" [%s]", e.Domain)
		}
		lines = append(lines, fmt.Sprintf("- %s%s: usuário disse %q; você respondeu %q.", label, domainPart, e.UserMsg, e.AssistantMsg))
	}
	m.mu.RUnlock()

	if len(lines) == 0 {
		return ""
	}
	return "Continuidade recente de outros canais (últimos 30 min — trate como uma única conversa contínua):\n" + strings.Join(lines, "\n")
}

func (m *CrossChannelShortMemory) pruneLocked(uid string, cutoff time.Time) []Entry {
	existing := m.entries[uid]
	if len(existing) == 0 {
		return nil
	}
	out := make([]Entry, 0, len(existing))
	for _, e := range existing {
		if !e.Timestamp.Before(cutoff) {
			out = append(out, e)
		}
	}
	return out
}

func truncateCrossChannelText(s string, maxChars int) string {
	s = strings.Join(strings.Fields(strings.TrimSpace(s)), " ")
	runes := []rune(s)
	if len(runes) <= maxChars {
		return s
	}
	return string(runes[:maxChars-1]) + "…"
}

func formatChannelLabelPT(channel string) string {
	switch normalizeSurfaceChannel(channel) {
	case "whatsapp":
		return "WhatsApp"
	case "telegram":
		return "Telegram"
	case "voice":
		return "Voz"
	case "app_mobile":
		return "App Mobile"
	case "app_desktop":
		return "App Desktop"
	default:
		return channel
	}
}
