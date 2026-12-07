package whatsapp

import (
	"regexp"
	"strings"
	"time"
)

// vitoSignatures são as assinaturas que o próprio Vito usa nas respostas.
// Também servem para reconhecer (e arquivar) as mensagens que ele mesmo enviou.
var vitoSignatures = []string{"💼 Vito:", "🎩 Vito:", "🤖 Vito:", "Vito diz:", "Vito:"}
var reVitoSignature = regexp.MustCompile(`(?i)^[💼🎩🤖]?\s*vito(\([^)]*\))?:`)

// IsVitoMessage informa se o texto é uma resposta gerada pelo próprio Vito.
func IsVitoMessage(text string) bool {
	trimmed := strings.TrimSpace(text)
	if reVitoSignature.MatchString(trimmed) {
		return true
	}
	for _, sig := range vitoSignatures {
		if strings.HasPrefix(trimmed, sig) {
			return true
		}
	}
	return false
}

// StripVitoSignature remove a assinatura do Vito do texto e devolve o conteúdo limpo.
func StripVitoSignature(text string) (string, bool) {
	trimmed := strings.TrimSpace(text)
	if loc := reVitoSignature.FindStringIndex(trimmed); loc != nil && loc[0] == 0 {
		return strings.TrimSpace(trimmed[loc[1]:]), true
	}
	for _, sig := range vitoSignatures {
		if strings.HasPrefix(trimmed, sig) {
			return strings.TrimSpace(strings.TrimPrefix(trimmed, sig)), true
		}
	}
	return trimmed, false
}

// inboundMessage é uma mensagem recebida do WhatsApp já normalizada.
type inboundMessage struct {
	MessageID      string
	RemoteJID      string
	RawRemoteJID   string
	RemoteJIDAlt   string
	FromMe         bool
	Participant    string
	RawParticipant string
	ParticipantAlt string
	PushName       string
	MessageType    string
	Text           string
	QuotedText     string
	QuotedAuthor   string
	Timestamp      time.Time
	IsAudio        bool
	IsImage        bool
	IsReaction     bool
	ImageMime      string
	QuotedID       string
	MediaPayload   interface{}
}
