package service

import "strings"

var politeActionSuffixes = map[string]bool{
	"":          true,
	"agora":     true,
	"por favor": true,
	"pfv":       true,
	"já":        true,
	"ja":        true,
	"logo":      true,
	"aqui":      true,
}

func normalizeConfirmationInput(text string) (lower, clean string) {
	fields := strings.Fields(strings.ToLower(strings.TrimSpace(text)))
	lower = strings.Join(fields, " ")
	clean = strings.TrimRight(lower, ".!?,;: ")
	return lower, clean
}

func matchesPhraseExactOrPolite(clean, phrase string) bool {
	if clean == phrase {
		return true
	}
	if strings.HasPrefix(clean, phrase+" ") {
		rest := strings.TrimSpace(strings.TrimPrefix(clean, phrase))
		return politeActionSuffixes[rest]
	}
	return false
}

// IsExplicitSendConfirmationText avalia se o texto em si é uma confirmação expressa (para AgentLoop / Chat / Voz).
func IsExplicitSendConfirmationText(text string) bool {
	lower, clean := normalizeConfirmationInput(text)
	if clean == "" || strings.HasSuffix(lower, "?") {
		return false
	}

	if strings.HasPrefix(lower, "enviar e-mail para ") ||
		strings.HasPrefix(lower, "enviar email para ") ||
		strings.HasPrefix(lower, "enviar mensagem whatsapp para ") ||
		strings.HasPrefix(lower, "enviar whatsapp para ") ||
		strings.HasPrefix(lower, "confirmar e enviar whatsapp para ") ||
		strings.HasPrefix(lower, "confirmar e enviar mensagem whatsapp para ") ||
		strings.HasPrefix(lower, "confirmar e enviar e-mail para ") ||
		strings.HasPrefix(lower, "confirmar e enviar email para ") ||
		strings.HasPrefix(lower, "confirmar envio de ") ||
		strings.HasPrefix(lower, "confirmar envio para ") {
		return true
	}

	actionConfirmPhrases := []string{
		"sim, pode enviar", "sim pode enviar", "pode enviar", "pode mandar",
		"pode disparar", "sim, pode mandar", "sim pode mandar", "confirmo o envio",
		"confirmar envio", "confirmar e enviar", "aprovo o envio", "aprovado, envie",
		"está aprovado, pode mandar", "envie agora", "mande agora", "dispare agora",
		"envia agora", "manda agora", "pode enviar a mensagem", "pode enviar o e-mail",
		"pode enviar o email", "pode mandar o email", "pode mandar o e-mail",
		"pode mandar a mensagem", "pode criar", "sim, pode criar", "sim pode criar",
		"cria o bot", "crie o bot", "beleza, pode criar", "ok, pode criar", "sim, cria",
	}
	for _, phrase := range actionConfirmPhrases {
		if matchesPhraseExactOrPolite(clean, phrase) {
			return true
		}
		if strings.HasPrefix(clean, phrase+" ") && len(strings.Fields(clean)) <= 8 && !strings.Contains(clean, " mas ") {
			return true
		}
	}

	shortOnlyConfirmPhrases := []string{
		"sim", "confirmo", "confirmar", "confirma",
		"manda ver", "pode ir", "beleza, manda",
		"sim, confirmo", "sim confirmo",
		"pode fazer", "sim, pode fazer", "sim pode fazer",
	}
	for _, phrase := range shortOnlyConfirmPhrases {
		if matchesPhraseExactOrPolite(clean, phrase) {
			return true
		}
	}

	if !strings.Contains(clean, "não ") && !strings.Contains(clean, "nao ") &&
		len(strings.Fields(clean)) <= 8 &&
		strings.Contains(lower, "agora") &&
		(strings.Contains(lower, "manda") || strings.Contains(lower, "envia") ||
			strings.Contains(lower, "mande") || strings.Contains(lower, "envie") ||
			strings.Contains(lower, "dispare")) {
		return true
	}

	return false
}

// IsShortConfirmationReply reconhece também respostas curtas afirmativas em PT-BR quando já há uma ação pendente aguardando confirmação.
func IsShortConfirmationReply(text string) bool {
	if IsExplicitSendConfirmationText(text) {
		return true
	}
	lower, clean := normalizeConfirmationInput(text)
	if clean == "" || strings.HasSuffix(lower, "?") {
		return false
	}
	shortReplies := map[string]bool{
		"ok": true, "okay": true, "beleza": true, "blz": true,
		"pode": true, "claro": true, "bora": true, "perfeito": true,
		"fechado": true, "isso": true, "isso mesmo": true, "exato": true,
		"faz isso": true, "faça isso": true, "faca isso": true,
		"tá bom": true, "ta bom": true, "tudo bem": true,
		"aceito": true, "autorizo": true, "pode sim": true, "sim pode": true,
		"com certeza": true, "positivo": true,
		"cria aí": true, "cria ai": true, "cria agora": true, "crie agora": true,
		"quero sim": true, "manda": true, "vai": true, "vai lá": true, "vai la": true,
	}
	return shortReplies[clean]
}

// IsExplicitSendCancellationText avalia se o usuário está cancelando a ação pendente.
func IsExplicitSendCancellationText(text string) bool {
	lower, clean := normalizeConfirmationInput(text)
	if clean == "" || strings.HasSuffix(lower, "?") {
		return false
	}
	shortOnlyCancelPhrases := []string{
		"não", "nao", "não quero", "nao quero",
		"cancela", "cancelar", "cancele",
		"esquece", "abortar",
		"não obrigado", "nao obrigado", "não, obrigado", "nao, obrigado",
		"não precisa", "nao precisa", "melhor não", "melhor nao",
		"não confirma", "nao confirma",
	}
	for _, phrase := range shortOnlyCancelPhrases {
		if matchesPhraseExactOrPolite(clean, phrase) {
			return true
		}
	}
	explicitCancelPhrases := []string{
		"cancela o envio", "cancela a exclusão", "cancela a exclusao",
		"cancela isso", "cancela tudo", "cancela essa ação", "cancela essa acao",
		"não envia", "nao envia", "não manda", "nao manda",
		"não apaga", "nao apaga", "não exclui", "nao exclui",
		"não faz", "nao faz", "deixa pra lá", "deixa pra la",
		"não quero enviar", "nao quero enviar",
		"não quero apagar", "nao quero apagar",
		"não quero excluir", "nao quero excluir",
		"pode cancelar",
		"não, cancela", "nao, cancela",
		"não, pode cancelar", "nao, pode cancelar",
	}
	for _, phrase := range explicitCancelPhrases {
		if matchesPhraseExactOrPolite(clean, phrase) {
			return true
		}
	}
	return false
}
