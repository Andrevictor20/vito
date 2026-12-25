// Package auth consolida o vertical slice de autenticação, sessões e OAuth Google.
// Reexporta gradualmente os contratos de service/, repository/ e handler/ sem quebra
// de imports nem ciclos de dependência.
package auth

import (
	"github.com/andrevmp/vito/backend/internal/handler"
	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/andrevmp/vito/backend/internal/service"
)

type (
	AuthService       = service.AuthService
	GoogleAuthService = service.GoogleAuthService
	AuthHandler       = handler.AuthHandler
	GoogleAuthHandler = handler.GoogleAuthHandler
	UserRepository    = repository.UserRepositorySQLite
	SessionRepository = repository.SessionRepositorySQLite
	ComplianceRepo    = repository.StoreComplianceRepositorySQLite
)

var (
	NewAuthService       = service.NewAuthService
	NewGoogleAuthService = service.NewGoogleAuthService
	NewAuthHandler       = handler.NewAuthHandler
	NewGoogleAuthHandler = handler.NewGoogleAuthHandler
	NewUserRepository    = repository.NewUserRepository
	NewSessionRepository = repository.NewSessionRepository
	NewComplianceRepo    = repository.NewStoreComplianceRepository
)
