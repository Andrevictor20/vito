package minilaya

import (
	"regexp"
	"strings"
	"unicode"
)

var wordTokenRE = regexp.MustCompile(`r\$|\d+(?:[.,:/-]\d+)*|[a-záéíóúâêôãõçü0-9]+|[%?]`)

// TokenizePTBR replica exatamente a tokenização subword determinística do pipeline Python M2.
func TokenizePTBR(text string) []string {
	lower := strings.ToLower(strings.TrimSpace(text))
	if lower == "" {
		return []string{}
	}
	matches := wordTokenRE.FindAllString(lower, -1)
	tokens := make([]string, 0, len(matches)*2)
	for _, raw := range matches {
		tokens = append(tokens, raw)
		runes := []rune(raw)
		if len(runes) >= 5 && allUnicodeLetters(runes) {
			tokens = append(tokens, "#p:"+string(runes[:4]))
			tokens = append(tokens, "#s:"+string(runes[len(runes)-4:]))
		}
	}
	return tokens
}

func allUnicodeLetters(runes []rune) bool {
	if len(runes) == 0 {
		return false
	}
	for _, r := range runes {
		if !unicode.IsLetter(r) {
			return false
		}
	}
	return true
}
