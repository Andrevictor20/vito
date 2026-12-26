package network

import (
	"crypto/rand"
	"fmt"
	"math/big"
	"regexp"
	"strings"
)

const (
	minHandleLen = 3
	maxHandleLen = 24
)

var (
	handlePattern  = regexp.MustCompile(`^[a-z0-9_]{3,24}$`)
	invalidCharsRe = regexp.MustCompile(`[^a-z0-9_]+`)
	multiUnderscRe = regexp.MustCompile(`_+`)
)

// reservedHandles impede colisão com @ferramenta (Composio) e áreas internas do Vito.
var reservedHandles = map[string]struct{}{
	"gmail": {}, "google": {}, "googlecalendar": {}, "googledrive": {}, "googledocs": {}, "googlesheets": {},
	"googlemeet": {}, "googlemaps": {}, "notion": {}, "linear": {}, "slack": {}, "trello": {},
	"github": {}, "gitlab": {}, "figma": {}, "jira": {}, "asana": {}, "clickup": {},
	"discord": {}, "telegram": {}, "whatsapp": {}, "spotify": {}, "stripe": {}, "hubspot": {},
	"salesforce": {}, "zendesk": {}, "airtable": {}, "dropbox": {}, "outlook": {}, "teams": {},
	"zoom": {}, "calendar": {}, "agenda": {}, "mail": {}, "email": {}, "drive": {},
	"financas": {}, "finance": {}, "planos": {}, "plans": {}, "rotinas": {}, "routines": {},
	"vito": {}, "bot": {}, "bots": {}, "admin": {}, "support": {}, "suporte": {},
	"help": {}, "ajuda": {}, "system": {}, "api": {}, "app": {}, "www": {},
	"root": {}, "owner": {}, "security": {}, "privacy": {}, "terms": {}, "billing": {},
	"pluggy": {}, "composio": {}, "feed": {}, "network": {}, "rede": {}, "spaces": {},
	"colaboracoes": {}, "home": {}, "settings": {}, "perfil": {}, "profile": {}, "login": {},
}

// IsReservedHandle verifica se o handle (já normalizado) está na blocklist.
func IsReservedHandle(normalized string) bool {
	_, blocked := reservedHandles[normalized]
	return blocked
}

// NormalizeHandle remove @ inicial, espaços e converte para minúsculas.
func NormalizeHandle(raw string) string {
	s := strings.TrimSpace(raw)
	s = strings.TrimPrefix(s, "@")
	return strings.ToLower(s)
}

// ValidateHandle valida formato e blocklist de um handle informado pelo usuário.
func ValidateHandle(raw string) (string, error) {
	norm := NormalizeHandle(raw)
	if !handlePattern.MatchString(norm) {
		return "", ErrInvalidHandle
	}
	if IsReservedHandle(norm) {
		return "", ErrReservedHandle
	}
	return norm, nil
}

// DeriveHandleBaseFromEmail gera uma base legível a partir do e-mail/Gmail.
// Ex.: "joao.silva+vito@gmail.com" -> "joao_silva".
func DeriveHandleBaseFromEmail(email string) string {
	local := strings.ToLower(strings.TrimSpace(email))
	if at := strings.IndexByte(local, '@'); at >= 0 {
		local = local[:at]
	}
	if plus := strings.IndexByte(local, '+'); plus >= 0 {
		local = local[:plus]
	}
	local = strings.ReplaceAll(local, ".", "_")
	local = strings.ReplaceAll(local, "-", "_")
	local = invalidCharsRe.ReplaceAllString(local, "_")
	local = multiUnderscRe.ReplaceAllString(local, "_")
	local = strings.Trim(local, "_")

	if local == "" {
		local = "user"
	}
	if len(local) > maxHandleLen {
		local = strings.TrimRight(local[:maxHandleLen], "_")
	}
	return local
}

// AppendRandomSuffix adiciona um sufixo curto numérico/aleatório respeitando 24 chars.
func AppendRandomSuffix(base string, digits int) string {
	if digits < 2 {
		digits = 2
	}
	maxVal := int64(1)
	for i := 0; i < digits; i++ {
		maxVal *= 10
	}
	n, err := rand.Int(rand.Reader, big.NewInt(maxVal))
	num := 0
	if err == nil {
		num = int(n.Int64())
	}
	suffix := fmt.Sprintf("_%0*d", digits, num)
	keep := maxHandleLen - len(suffix)
	b := base
	if len(b) > keep {
		b = strings.TrimRight(b[:keep], "_")
	}
	if b == "" {
		b = "u"
	}
	return b + suffix
}

// PickUniqueHandle escolhe um @handle único derivado do e-mail usando a função exists.
func PickUniqueHandle(email string, exists func(norm string) bool) string {
	base := DeriveHandleBaseFromEmail(email)
	if len(base) >= minHandleLen && !IsReservedHandle(base) && !exists(base) {
		return base
	}
	for _, digits := range []int{2, 3, 4, 5} {
		for attempt := 0; attempt < 8; attempt++ {
			candidate := AppendRandomSuffix(base, digits)
			if len(candidate) >= minHandleLen && !IsReservedHandle(candidate) && !exists(candidate) {
				return candidate
			}
		}
	}
	return AppendRandomSuffix("vito_u", 6)
}
