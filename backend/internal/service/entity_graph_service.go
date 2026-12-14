package service

import (
	"context"
	"fmt"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/repository"
)

var naturalRelationAliases = []string{
	"minha esposa", "meu marido", "esposa", "marido", "cônjuge", "conjuge",
	"meu dentista", "minha dentista", "dentista",
	"meu médico", "minha médica", "médico", "medico", "médica", "medica",
	"meu chefe", "minha chefe", "chefe", "gestor", "gestora",
	"minha mãe", "minha mae", "mãe", "mae", "meu pai", "pai",
	"meu filho", "minha filha", "irmão", "irmao", "irmã", "irma",
	"meu contador", "minha contadora", "contador", "advogado", "advogada",
}

// EntityGraphService gerencia o grafo unificado de pessoas e aliases entre WhatsApp, Gmail e Calendar (MLY-17).
type EntityGraphService struct {
	repo *repository.EntityLinkRepository
}

// NewEntityGraphService instancia o serviço de grafo de entidades sobre EntityLinkRepository.
func NewEntityGraphService(repo *repository.EntityLinkRepository) *EntityGraphService {
	return &EntityGraphService{repo: repo}
}

// ResolveNaturalAlias resolve referências naturais ("minha esposa", "o dentista") e nomes/contatos na mensagem.
func (g *EntityGraphService) ResolveNaturalAlias(ctx context.Context, userID, text string) []domain.EntityLink {
	if g == nil || g.repo == nil || strings.TrimSpace(userID) == "" || strings.TrimSpace(text) == "" {
		return nil
	}
	lower := strings.ToLower(text)
	seen := make(map[string]bool)
	var out []domain.EntityLink

	collect := func(query string) {
		links, err := g.repo.Resolve(ctx, userID, query)
		if err != nil {
			return
		}
		for _, el := range links {
			if seen[el.ID] {
				continue
			}
			seen[el.ID] = true
			out = append(out, el)
		}
	}

	for _, alias := range naturalRelationAliases {
		if strings.Contains(lower, alias) {
			collect(alias)
		}
	}

	tokens := strings.FieldsFunc(text, func(r rune) bool {
		return !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r >= 'À' && r <= 'ÿ' || r == '@' || r == '.')
	})
	for _, tok := range tokens {
		if len(tok) < 3 {
			continue
		}
		collect(tok)
		if len(out) >= 6 {
			break
		}
	}
	return out
}

// LearnOrMergeLink cria ou mescla vínculos de WhatsApp, Gmail e aliases de uma mesma pessoa no grafo.
func (g *EntityGraphService) LearnOrMergeLink(
	ctx context.Context,
	userID, canonicalName, alias, whatsappJID, email, phone string,
) error {
	if g == nil || g.repo == nil || strings.TrimSpace(userID) == "" {
		return nil
	}
	canonical := strings.TrimSpace(canonicalName)
	if canonical == "" {
		return nil
	}

	var existing *domain.EntityLink
	for _, q := range []string{canonical, email, whatsappJID, phone, alias} {
		q = strings.TrimSpace(q)
		if q == "" {
			continue
		}
		if found, err := g.repo.Resolve(ctx, userID, q); err == nil && len(found) > 0 {
			cp := found[0]
			existing = &cp
			break
		}
	}

	if existing == nil {
		existing = &domain.EntityLink{
			UserID:        userID,
			CanonicalName: canonical,
			EntityType:    "person",
			Confidence:    0.95,
		}
	}
	if strings.TrimSpace(whatsappJID) != "" {
		existing.WhatsAppJID = strings.TrimSpace(whatsappJID)
	}
	if strings.TrimSpace(email) != "" {
		existing.Email = strings.TrimSpace(email)
	}
	if strings.TrimSpace(phone) != "" {
		existing.Phone = strings.TrimSpace(phone)
	}
	if cleanAlias := strings.TrimSpace(alias); cleanAlias != "" && !containsFold(existing.Aliases, cleanAlias) {
		existing.Aliases = append(existing.Aliases, cleanAlias)
	}
	return g.repo.Upsert(ctx, existing)
}

// FormatResolvedEntitiesContext formata os contatos resolvidos para o contexto Nível 1.
func (g *EntityGraphService) FormatResolvedEntitiesContext(ctx context.Context, userID, message string) []string {
	links := g.ResolveNaturalAlias(ctx, userID, message)
	if len(links) == 0 {
		return nil
	}
	var out []string
	for _, el := range links {
		var details []string
		if len(el.Aliases) > 0 {
			details = append(details, "aliases="+strings.Join(el.Aliases, "/"))
		}
		if el.Email != "" {
			details = append(details, "email="+el.Email)
		}
		if el.WhatsAppJID != "" {
			details = append(details, "whatsapp="+el.WhatsAppJID)
		}
		if el.Phone != "" {
			details = append(details, "tel="+el.Phone)
		}
		for k, v := range el.ExternalIDs {
			if v != "" {
				details = append(details, k+"="+v)
			}
		}
		out = append(out, fmt.Sprintf("%s [%s] (%s)", el.CanonicalName, el.EntityType, strings.Join(details, ", ")))
		if len(out) >= 4 {
			break
		}
	}
	return out
}

func containsFold(items []string, target string) bool {
	for _, it := range items {
		if strings.EqualFold(strings.TrimSpace(it), strings.TrimSpace(target)) {
			return true
		}
	}
	return false
}
