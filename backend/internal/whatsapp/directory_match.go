package whatsapp

import (
	"context"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// contactNameMatches compara um nome de contato com o termo pedido, ignorando
// caixa e acentos ("Isa" ≈ "isa", "José" ≈ "jose").
func contactNameMatches(name, query string) bool {
	name = strings.TrimSpace(name)
	query = strings.TrimSpace(query)
	if name == "" || query == "" {
		return false
	}
	if strings.EqualFold(name, query) {
		return true
	}
	return normalizeContactName(name) == normalizeContactName(query)
}

// normalizeContactName normaliza um nome para comparação: minúsculas e sem
// acentos (o conjunto de acentos do português).
func normalizeContactName(name string) string {
	lower := strings.ToLower(strings.TrimSpace(name))
	var b strings.Builder
	b.Grow(len(lower))
	for _, r := range lower {
		if repl, ok := contactAccents[r]; ok {
			b.WriteRune(repl)
			continue
		}
		b.WriteRune(r)
	}
	return b.String()
}

// contactAccents mapeia os acentos do português para a letra base.
var contactAccents = map[rune]rune{
	'á': 'a', 'à': 'a', 'â': 'a', 'ã': 'a', 'ä': 'a',
	'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e',
	'í': 'i', 'ì': 'i', 'î': 'i', 'ï': 'i',
	'ó': 'o', 'ò': 'o', 'ô': 'o', 'õ': 'o', 'ö': 'o',
	'ú': 'u', 'ù': 'u', 'û': 'u', 'ü': 'u',
	'ç': 'c', 'ñ': 'n',
}

// IsRealContactName verifica se o nome coincide com algum contato real (agenda ou rótulo de conversa).
func (s *WhatsAppDirectoryService) IsRealContactName(ctx context.Context, userID, name string) bool {
	name = strings.TrimSpace(name)
	if name == "" {
		return false
	}
	if s.contacts != nil && (s.contacts.HasSavedName(name) || s.contacts.HasContactNamed(name)) {
		return true
	}
	chats, err := s.Chats(ctx, userID)
	if err != nil || len(chats) == 0 {
		return false
	}
	for _, c := range chats {
		label := strings.TrimSpace(c.ChatLabel)
		if label != "" && label != "Contato" && contactNameMatches(label, name) {
			return true
		}
		if s.contacts != nil {
			if contactNameMatches(s.contacts.Name(c.ChatJID), name) ||
				contactNameMatches(s.contacts.ProfileName(c.ChatJID), name) {
				return true
			}
		}
	}
	return false
}

// SaveAlias grava um apelido aprendido (o nome que o dono usa para o contato).
func (s *WhatsAppDirectoryService) SaveAlias(ctx context.Context, userID, chatJID, alias string) error {
	if s == nil || s.repo == nil {
		return nil
	}
	alias = strings.TrimSpace(alias)
	if alias == "" {
		return nil
	}
	// NUNCA grava um apelido cujo nome já coincida com o nome salvo de outro contato real.
	if s.IsRealContactName(ctx, userID, alias) {
		return nil
	}
	return s.repo.SaveAlias(ctx, userID, chatJID, alias)
}

// aliasChats devolve as conversas que respondem a um apelido aprendido.
func (s *WhatsAppDirectoryService) aliasChats(ctx context.Context, userID, alias string) ([]domain.WhatsAppChatSummary, error) {
	if s.repo == nil {
		return nil, nil
	}
	alias = strings.TrimSpace(alias)
	if alias == "" {
		return nil, nil
	}
	// Se o apelido bate com o nome exato de um contato real já existente,
	// limpe e filtre do banco para nunca desviar consultas para contatos errados.
	if s.IsRealContactName(ctx, userID, alias) {
		_ = s.repo.DeleteAliasesByName(ctx, userID, alias)
		return nil, nil
	}
	jids, err := s.repo.AliasesByName(ctx, userID, alias)
	if err != nil || len(jids) == 0 {
		return nil, err
	}
	chats, err := s.Chats(ctx, userID)
	if err != nil {
		return nil, err
	}
	out := make([]domain.WhatsAppChatSummary, 0, len(jids))
	for _, jid := range jids {
		for i := range chats {
			if chats[i].ChatJID == jid {
				out = append(out, chats[i])
				break
			}
		}
	}
	return out, nil
}

// ambiguousError monta o erro de ambiguidade com os nomes únicos dos candidatos.
func (s *WhatsAppDirectoryService) ambiguousError(query string, matches []domain.WhatsAppChatSummary) *ErrAmbiguousChat {
	_, err := DeduplicateCandidates(query, matches, s.labelOf)
	if amb, ok := err.(*ErrAmbiguousChat); ok {
		return amb
	}
	seen := make(map[string]bool, len(matches))
	names := make([]string, 0, len(matches))
	for i := range matches {
		lbl := s.labelOf(matches[i])
		if !seen[lbl] {
			seen[lbl] = true
			names = append(names, lbl)
		}
	}
	sort.Strings(names)
	return &ErrAmbiguousChat{Query: query, Candidates: names}
}

// humanizeChatAge formata a idade da última mensagem de um jeito legível.
func humanizeChatAge(t time.Time) string {
	if t.IsZero() {
		return ""
	}
	diff := time.Since(t)
	switch {
	case diff < 2*time.Minute:
		return "agora"
	case diff < time.Hour:
		return fmt.Sprintf("há %dmin", int(diff.Minutes()))
	case diff < 24*time.Hour:
		return fmt.Sprintf("há %dh", int(diff.Hours()))
	case diff < 48*time.Hour:
		return "ontem"
	default:
		return fmt.Sprintf("há %dd", int(diff.Hours()/24))
	}
}
