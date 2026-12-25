// Package chat consolida o vertical slice de conversação, streaming SSE e voz ao vivo.
// Reexporta gradualmente os contratos de repository/ e handler/ sem quebra
// de imports nem ciclos de dependência.
package chat

import (
	"github.com/andrevmp/vito/backend/internal/handler"
	"github.com/andrevmp/vito/backend/internal/repository"
)

type (
	ChatRepository         = repository.ChatRepositorySQLite
	ConversationStoreRepo  = repository.ConversationStoreRepository
	ChatHandler            = handler.ChatHandler
	AssistantStreamHandler = handler.AssistantStreamHandler
	VoiceStreamHandler     = handler.VoiceStreamHandler
)

var (
	NewChatRepository         = repository.NewChatRepository
	NewConversationStoreRepo  = repository.NewConversationStoreRepository
	NewChatHandler            = handler.NewChatHandler
	NewAssistantStreamHandler = handler.NewAssistantStreamHandler
	NewVoiceStreamHandler     = handler.NewVoiceStreamHandler
)
