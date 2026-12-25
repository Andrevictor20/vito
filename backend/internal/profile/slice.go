// Package profile consolida o vertical slice de perfil, dispositivos e configurações de IA/BYOK.
// Reexporta gradualmente os contratos de service/, repository/ e handler/ sem quebra
// de imports nem ciclos de dependência.
package profile

import (
	"github.com/andrevmp/vito/backend/internal/handler"
	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/andrevmp/vito/backend/internal/service"
)

type (
	CoreProfileRepository = repository.CoreProfileRepository
	DeviceTokenRepository = repository.DeviceTokenRepositorySQLite
	AISettingsRepository  = repository.AISettingsRepositorySQLite
	AIProviderService     = service.AIProviderService
	AIProviderHandler     = handler.AIProviderHandler
	AISettingsHandler     = handler.AISettingsHandler
)

var (
	NewCoreProfileRepository = repository.NewCoreProfileRepository
	NewDeviceTokenRepository = repository.NewDeviceTokenRepository
	NewAISettingsRepository  = repository.NewAISettingsRepository
	NewAIProviderService     = service.NewAIProviderService
	NewAIProviderHandler     = handler.NewAIProviderHandler
	NewAISettingsHandler     = handler.NewAISettingsHandler
)
