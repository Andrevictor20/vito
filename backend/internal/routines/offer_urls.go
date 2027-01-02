package routines

import (
	"net/url"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
)

var storeDomainMap = map[string][]string{
	"mercado livre":  {"mercadolivre.com.br", "mercadolivre.com"},
	"mercadolivre":   {"mercadolivre.com.br", "mercadolivre.com"},
	"amazon":         {"amazon.com.br", "amazon.com"},
	"kabum":          {"kabum.com.br"},
	"magazine luiza": {"magazineluiza.com.br", "magalu.com"},
	"magalu":         {"magazineluiza.com.br", "magalu.com"},
	"shopee":         {"shopee.com.br"},
	"casas bahia":    {"casasbahia.com.br"},
	"fast shop":      {"fastshop.com.br"},
	"buscapé":        {"buscape.com.br"},
	"buscape":        {"buscape.com.br"},
	"zoom":           {"zoom.com.br"},
}

var genericHomepagePaths = map[string]bool{
	"":           true,
	"home":       true,
	"index":      true,
	"index.html": true,
	"ofertas":    true,
	"promocoes":  true,
	"pt":         true,
	"br":         true,
	"pt-br":      true,
}

var productQueryKeys = []string{"q", "k", "search", "p", "item", "id"}

// IsGenericStoreHomepageURL retorna true se a URL for inválida, não-http(s) ou
// apontar apenas para a página inicial/genérica da loja sem caminho de produto ou busca.
func IsGenericStoreHomepageURL(rawURL string) bool {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		return true
	}
	u, err := url.Parse(trimmed)
	if err != nil {
		return true
	}
	scheme := strings.ToLower(u.Scheme)
	if scheme != "http" && scheme != "https" {
		return true
	}
	if strings.TrimSpace(u.Host) == "" {
		return true
	}
	cleanPath := strings.ToLower(strings.Trim(u.Path, "/"))
	if !genericHomepagePaths[cleanPath] {
		return false
	}
	q := u.Query()
	for _, key := range productQueryKeys {
		if strings.TrimSpace(q.Get(key)) != "" {
			return false
		}
	}
	return true
}

func hostMatchesDomain(host, targetDomain string) bool {
	h := strings.ToLower(strings.TrimSpace(host))
	d := strings.ToLower(strings.TrimSpace(targetDomain))
	return h == d || strings.HasSuffix(h, "."+d)
}

func domainsForStore(storeName string) []string {
	low := strings.ToLower(strings.TrimSpace(storeName))
	if low == "" {
		return nil
	}
	if domains, ok := storeDomainMap[low]; ok {
		return domains
	}
	for k, domains := range storeDomainMap {
		if strings.Contains(low, k) {
			return domains
		}
	}
	return nil
}

// SanitizeAndResolveOfferURLs remove URLs de homepage genérica e tenta substituí-las
// pela primeira URL direta do mesmo domínio presente nas fontes retornadas pelas ferramentas.
func SanitizeAndResolveOfferURLs(offers []domain.BotPriceOffer, sources []domain.SearchSource) []domain.BotPriceOffer {
	if len(offers) == 0 {
		return offers
	}
	out := make([]domain.BotPriceOffer, len(offers))
	for i, off := range offers {
		if !IsGenericStoreHomepageURL(off.URL) {
			out[i] = off
			continue
		}
		resolved := ""
		domains := domainsForStore(off.Store)
		if len(domains) > 0 && len(sources) > 0 {
			for _, src := range sources {
				srcURL := strings.TrimSpace(src.URL)
				if IsGenericStoreHomepageURL(srcURL) {
					continue
				}
				u, err := url.Parse(srcURL)
				if err != nil {
					continue
				}
				for _, d := range domains {
					if hostMatchesDomain(u.Hostname(), d) {
						resolved = srcURL
						break
					}
				}
				if resolved != "" {
					break
				}
			}
		}
		off.URL = resolved
		out[i] = off
	}
	return out
}
