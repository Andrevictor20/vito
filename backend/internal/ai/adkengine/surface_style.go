package adkengine

import "strings"

func normalizeSurfaceChannel(channel string) string {
	ch := strings.ToLower(strings.TrimSpace(channel))
	switch ch {
	case "voz", "audio", "voice":
		return "voice"
	case "mobile", "app_mobile":
		return "app_mobile"
	case "desktop", "web", "app_desktop":
		return "app_desktop"
	case "whatsapp", "telegram":
		return ch
	default:
		return ch
	}
}

// BuildSurfaceAdaptationHint retorna diretrizes curtas de formatação e ritmo
// de acordo com a superfície onde o usuário está falando com o Vito.
func BuildSurfaceAdaptationHint(channel string) string {
	switch normalizeSurfaceChannel(channel) {
	case "app_mobile", "whatsapp", "telegram":
		return "Adaptação de superfície (mobile/chat): responda com texto curto, escaneável e cartões práticos para uso com uma mão."
	case "voice":
		return "Adaptação de superfície (voz): zero listas longas; use frases curtas e naturais para fala e confirme ações de forma simples."
	case "app_desktop":
		return "Adaptação de superfície (desktop): você pode usar visão comparativa mais rica e artefatos interativos lado a lado."
	default:
		return ""
	}
}
