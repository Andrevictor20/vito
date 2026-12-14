package service

import (
	"context"
	"strings"

	"github.com/andrevmp/vito/backend/internal/repository"
)

// SetEntityLinkRepository conecta o repositório de resolução cruzada de entidades ao AssistantContextEnricher.
func (e *AssistantContextEnricher) SetEntityLinkRepository(repo *repository.EntityLinkRepository) {
	e.entityLinkRepo = repo
}

func (e *AssistantContextEnricher) resolveEntityLinksInMessage(ctx context.Context, userID, userMessage string) []string {
	if e.entityLinkRepo == nil || strings.TrimSpace(userID) == "" || strings.TrimSpace(userMessage) == "" {
		return nil
	}
	return NewEntityGraphService(e.entityLinkRepo).FormatResolvedEntitiesContext(ctx, userID, userMessage)
}
