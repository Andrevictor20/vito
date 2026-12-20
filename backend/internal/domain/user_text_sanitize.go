package domain

import (
	"regexp"
	"strings"
)

var (
	reBracketIDToken    = regexp.MustCompile(`(?i)\s*\[ID:\s*[^\]]+\]`)
	reInlineKeyID       = regexp.MustCompile(`(?i)\s*,\s*id=[0-9a-f]{8,}[0-9a-f-]*`)
	reParenOnlyKeyID    = regexp.MustCompile(`(?i)\s*\(\s*id=[0-9a-f]{8,}[0-9a-f-]*\s*\)`)
	reTrailingAccountOp = regexp.MustCompile(`,\s*(?:BANK|CREDIT|INVESTMENT|CASH)\s*\)`)
	reBulletInternalTag = regexp.MustCompile(`(?i)^(\s*[-•*]\s*)\[(?:price_tracking|reminder_request|app_features|user_routine|finance|E-MAIL|FATURA|VOO)\]\s*`)
	reMultiSpaces       = regexp.MustCompile(` {2,}`)
	reSpaceBeforePunct  = regexp.MustCompile(`\s+([:),.])`)
)

// SanitizeUserFacingText remove identificadores técnicos internos (UUIDs, [ID: ...], enums crus, tags internas)
// que nunca devem ser expostos na resposta final exibida ao usuário no chat.
func SanitizeUserFacingText(text string) string {
	if strings.TrimSpace(text) == "" {
		return text
	}
	cleaned := reBracketIDToken.ReplaceAllString(text, "")
	cleaned = reParenOnlyKeyID.ReplaceAllString(cleaned, "")
	cleaned = reInlineKeyID.ReplaceAllString(cleaned, "")
	cleaned = reTrailingAccountOp.ReplaceAllString(cleaned, ")")

	lines := strings.Split(cleaned, "\n")
	for i, line := range lines {
		line = reBulletInternalTag.ReplaceAllString(line, "$1")
		line = reSpaceBeforePunct.ReplaceAllString(line, "$1")
		line = reMultiSpaces.ReplaceAllString(line, " ")
		lines[i] = strings.TrimRight(line, " \t")
	}
	return strings.TrimSpace(strings.Join(lines, "\n"))
}
