package service

import (
	"crypto/hmac"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"strings"
	"time"
)

func (s *GoogleAuthService) isAllowedRedirectScheme(rawScheme string) bool {
	lower := strings.ToLower(strings.TrimSpace(rawScheme))
	if lower == "" {
		return false
	}
	if strings.HasPrefix(lower, "vito://") || strings.HasPrefix(lower, "exp://") {
		return true
	}
	if strings.HasPrefix(lower, "http://localhost:") || strings.HasPrefix(lower, "https://localhost:") ||
		strings.HasPrefix(lower, "http://127.0.0.1:") || strings.HasPrefix(lower, "https://127.0.0.1:") {
		return true
	}
	parsed, err := url.Parse(lower)
	if err != nil || parsed.Host == "" {
		return false
	}
	host := parsed.Hostname()
	if host == "rasppi.cloud" || strings.HasSuffix(host, ".rasppi.cloud") {
		return true
	}
	for _, origin := range s.cfg.AllowedOrigins {
		trimmed := strings.ToLower(strings.TrimSpace(origin))
		if trimmed == "" || trimmed == "*" {
			continue
		}
		if oParsed, err := url.Parse(trimmed); err == nil && oParsed.Host != "" {
			if oParsed.Hostname() == host {
				return true
			}
		} else if trimmed == host {
			return true
		}
	}
	return false
}

// GenerateState gera um token state assinado com HMAC-SHA256 anti-CSRF.
func (s *GoogleAuthService) GenerateState(mode, userID, redirectScheme string) (string, error) {
	return s.GenerateStateWithDevice(mode, userID, redirectScheme, "")
}

// GenerateStateWithDevice gera um token state assinado com HMAC-SHA256 anti-CSRF contendo o nome do dispositivo.
func (s *GoogleAuthService) GenerateStateWithDevice(mode, userID, redirectScheme, deviceName string) (string, error) {
	if !s.isAllowedRedirectScheme(redirectScheme) {
		redirectScheme = "vito://oauth/callback"
	}

	nonceBytes := make([]byte, 16)
	if _, err := rand.Read(nonceBytes); err != nil {
		return "", fmt.Errorf("falha ao gerar nonce seguro: %w", err)
	}

	state := OAuthState{
		Mode:           mode,
		UserID:         userID,
		RedirectScheme: redirectScheme,
		DeviceName:     strings.TrimSpace(deviceName),
		Timestamp:      time.Now().Unix(),
		Nonce:          hex.EncodeToString(nonceBytes),
	}

	payloadBytes, err := json.Marshal(state)
	if err != nil {
		return "", err
	}

	payloadB64 := base64.RawURLEncoding.EncodeToString(payloadBytes)
	sig := s.signHMAC(payloadB64)

	return payloadB64 + "." + sig, nil
}

// ValidateState valida a assinatura e expiração do state OAuth2.
func (s *GoogleAuthService) ValidateState(stateStr string) (*OAuthState, error) {
	parts := strings.Split(stateStr, ".")
	if len(parts) != 2 {
		return nil, errors.New("formato de state inválido")
	}

	payloadB64, sig := parts[0], parts[1]
	expectedSig := s.signHMAC(payloadB64)

	if !hmac.Equal([]byte(sig), []byte(expectedSig)) {
		return nil, errors.New("assinatura do state adulterada ou inválida")
	}

	payloadBytes, err := base64.RawURLEncoding.DecodeString(payloadB64)
	if err != nil {
		return nil, errors.New("falha ao decodificar payload do state")
	}

	var state OAuthState
	if err := json.Unmarshal(payloadBytes, &state); err != nil {
		return nil, errors.New("falha ao parsear JSON do state")
	}

	// Valida expiração de 10 minutos
	if time.Now().Unix()-state.Timestamp > 600 {
		return nil, errors.New("state expirado")
	}

	return &state, nil
}

// GetAuthURL constrói a URL oficial de consentimento do Google.
func (s *GoogleAuthService) GetAuthURL(mode, userID, redirectScheme string) (string, error) {
	return s.GetAuthURLWithDevice(mode, userID, redirectScheme, "")
}

// GetAuthURLWithDevice constrói a URL oficial de consentimento do Google preservando o dispositivo do usuário.
func (s *GoogleAuthService) GetAuthURLWithDevice(mode, userID, redirectScheme, deviceName string) (string, error) {
	if strings.TrimSpace(s.cfg.ClientID) == "" {
		return "", errors.New("GOOGLE_CLIENT_ID não configurado no servidor. Configure as credenciais Google OAuth no arquivo .env")
	}

	state, err := s.GenerateStateWithDevice(mode, userID, redirectScheme, deviceName)
	if err != nil {
		return "", err
	}

	// Solicita perfil, identificação e escopos específicos por modo (Princípio do Menor Privilégio)
	scope := "openid email profile"
	if mode == "calendar" {
		scope = "openid email profile https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/calendar.events"
	} else if mode == "gmail" {
		scope = "openid email profile https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/gmail.compose"
	} else if mode == "workspace" {
		scope = WorkspaceOAuthScopes()
	}

	params := url.Values{}
	params.Set("client_id", s.cfg.ClientID)
	params.Set("redirect_uri", s.cfg.RedirectURL)
	params.Set("response_type", "code")
	params.Set("scope", scope)
	params.Set("access_type", "offline")

	// `prompt=select_account` (nunca `consent`): o Google reaproveita as concessões já feitas
	// e só exibe a tela de consentimento quando entra um escopo novo. Com `prompt=consent`
	// o usuário recebia o e-mail "você compartilhou alguns dados" do Google toda vez que
	// conectava/reconectava a Agenda ou o Gmail.
	prompt := "select_account"
	params.Set("prompt", prompt)

	// Nos modos com escopos extras (calendar/gmail), incluímos as concessões anteriores:
	// assim o Google não reconsente o que já foi autorizado.
	if mode == "calendar" || mode == "gmail" || mode == "workspace" {
		params.Set("include_granted_scopes", "true")
	}

	params.Set("state", state)

	return s.cfg.AuthURL + "?" + params.Encode(), nil
}
