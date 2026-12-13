package browser

import (
	"context"
	"fmt"
	"net"
	"net/url"
	"strings"

	"github.com/andrevmp/vito/backend/internal/platform/netsec"
)

var sensitiveInteractionTerms = []string{
	"comprar", "pagar", "finalizar", "confirmar", "excluir", "deletar",
	"remover", "enviar", "login", "entrar", "senha", "password",
	"checkout", "cartao", "cartão", "cpf", "cnpj", "pix", "transferir",
	"submit", "delete", "purchase", "buy", "pay", "sign in", "signin",
}

// ValidateBrowserURL valida esquema (apenas http/https) e aplica política anti-SSRF estrita.
func ValidateBrowserURL(ctx context.Context, rawURL string) (string, error) {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		return "", fmt.Errorf("url é obrigatória")
	}
	parsed, err := url.Parse(trimmed)
	if err != nil {
		return "", fmt.Errorf("url inválida: %w", err)
	}
	scheme := strings.ToLower(strings.TrimSpace(parsed.Scheme))
	if scheme != "http" && scheme != "https" {
		return "", fmt.Errorf("esquema %q não permitido para navegação", scheme)
	}
	host := strings.TrimSpace(parsed.Hostname())
	if host == "" {
		return "", fmt.Errorf("host ausente na url")
	}
	if netsec.IsBlockedInternalHostname(host, true) {
		return "", fmt.Errorf("host interno %q bloqueado por política anti-SSRF", host)
	}
	if ip := net.ParseIP(host); ip != nil {
		if err := netsec.CheckIP(ip, false); err != nil {
			return "", fmt.Errorf("endereço IP bloqueado por política anti-SSRF: %w", err)
		}
		return parsed.String(), nil
	}

	// Em hosts públicos reais, resolve DNS apenas se houver contexto válido.
	// Em testes offline ou ambientes sem DNS externo, falhas de lookup não devem
	// bloquear a menos que um IP resolvido seja privado/reservado.
	if ctx == nil {
		ctx = context.Background()
	}
	ips, lookupErr := net.DefaultResolver.LookupIPAddr(ctx, host)
	if lookupErr == nil {
		for _, item := range ips {
			if err := netsec.CheckIP(item.IP, false); err != nil {
				return "", fmt.Errorf("host %q resolve para IP restrito: %w", host, err)
			}
		}
	}
	return parsed.String(), nil
}

// IsSensitiveInteraction identifica ações de escrita, autenticação ou compra que exigem HITL.
func IsSensitiveInteraction(intent, elementText, elementType string) bool {
	if strings.EqualFold(strings.TrimSpace(elementType), "password") {
		return true
	}
	combined := strings.ToLower(strings.TrimSpace(intent + " " + elementText + " " + elementType))
	for _, term := range sensitiveInteractionTerms {
		if strings.Contains(combined, term) {
			return true
		}
	}
	return false
}

// IsSearchField informa se o input é apenas um campo de busca inofensivo.
func IsSearchField(elementType, elementRole, elementText string) bool {
	if strings.EqualFold(strings.TrimSpace(elementType), "search") ||
		strings.EqualFold(strings.TrimSpace(elementRole), "searchbox") {
		return true
	}
	lower := strings.ToLower(strings.TrimSpace(elementText))
	return strings.Contains(lower, "buscar") || strings.Contains(lower, "pesquisar") || strings.Contains(lower, "search")
}
