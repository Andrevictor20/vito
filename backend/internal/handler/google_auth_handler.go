package handler

import (
	"encoding/json"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
	"net/http"
	"net/url"
	"strings"

	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/service"
)

// GoogleAuthHandler processa as requisições de início de OAuth2 e callback do Google.
type GoogleAuthHandler struct {
	googleAuthSvc *service.GoogleAuthService
	authSvc       *service.AuthService
}

// NewGoogleAuthHandler instancia o handler de autenticação Google.
func NewGoogleAuthHandler(googleAuthSvc *service.GoogleAuthService, authSvc *service.AuthService) *GoogleAuthHandler {
	return &GoogleAuthHandler{
		googleAuthSvc: googleAuthSvc,
		authSvc:       authSvc,
	}
}

// Start inicia o fluxo OAuth2 redirecionando para a tela de consentimento do Google.
func (h *GoogleAuthHandler) Start(w http.ResponseWriter, r *http.Request) {
	mode := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("mode")))
	if mode != "calendar" && mode != "gmail" && mode != "workspace" {
		mode = "login"
	}

	redirectScheme := r.URL.Query().Get("redirect_scheme")
	if redirectScheme == "" {
		redirectScheme = "vito://oauth/callback"
	}

	var userID string
	// Tenta extrair usuário do contexto autenticado via middleware
	if ctxUserID, ok := middleware.UserIDFromContext(r.Context()); ok {
		userID = ctxUserID
	}

	// Se não veio do contexto, tenta pelo parâmetro token de query ou cabeçalho Authorization
	if userID == "" {
		tokenStr := r.URL.Query().Get("token")
		if tokenStr == "" {
			authHeader := r.Header.Get("Authorization")
			if strings.HasPrefix(authHeader, "Bearer ") {
				tokenStr = strings.TrimPrefix(authHeader, "Bearer ")
			}
		}
		if tokenStr != "" && h.authSvc != nil {
			claims, err := h.authSvc.ValidateToken(tokenStr)
			if err == nil && claims != nil {
				userID = claims.UserID
			}
		}
	}

	// Se o modo for 'calendar', 'gmail' ou 'workspace', autenticação do usuário do Vito é mandatória
	if (mode == "calendar" || mode == "gmail" || mode == "workspace") && userID == "" {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnauthorized)
		_ = json.NewEncoder(w).Encode(map[string]string{
			"error": fmt.Sprintf("autenticação de usuário necessária para vincular %s", mode),
		})
		return
	}

	deviceName := strings.TrimSpace(r.URL.Query().Get("device_name"))
	if deviceName == "" {
		deviceName = resolveDeviceName("", r)
		if (deviceName == "Dispositivo Vito" || deviceName == "") && strings.HasPrefix(redirectScheme, "vito://") {
			deviceName = "Celular (Vito Mobile)"
		}
	}

	authURL, err := h.googleAuthSvc.GetAuthURLWithDevice(mode, userID, redirectScheme, deviceName)
	if err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusInternalServerError)
		_ = json.NewEncoder(w).Encode(map[string]string{
			"error": fmt.Sprintf("falha ao gerar URL de autorização: %v", err),
		})
		return
	}

	// Se cliente pedir JSON explicitamente
	if r.URL.Query().Get("json") == "true" || r.Header.Get("Accept") == "application/json" {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]string{
			"url": authURL,
		})
		return
	}

	http.Redirect(w, r, authURL, http.StatusTemporaryRedirect)
}

// Callback processa a resposta da tela de consentimento do Google e devolve para o app via Deep Link.
func (h *GoogleAuthHandler) Callback(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	googleErr := q.Get("error")
	code := q.Get("code")
	stateStr := q.Get("state")

	defaultRedirectScheme := "vito://oauth/callback"

	// Usuário cancelou ou houve erro no Google
	if googleErr != "" {
		redirectScheme := defaultRedirectScheme
		if stateStr != "" {
			if parsedState, err := h.googleAuthSvc.ValidateState(stateStr); err == nil && parsedState.RedirectScheme != "" {
				redirectScheme = parsedState.RedirectScheme
			}
		}
		sep := "?"
		if strings.Contains(redirectScheme, "?") {
			sep = "&"
		}
		errURL := fmt.Sprintf("%s%serror=%s", redirectScheme, sep, url.QueryEscape(googleErr))
		http.Redirect(w, r, errURL, http.StatusTemporaryRedirect)
		return
	}

	if code == "" || stateStr == "" {
		httpx.WriteJSONError(w, http.StatusBadRequest, "parâmetros code e state são obrigatórios")
		return
	}

	redirectURL, err := h.googleAuthSvc.HandleCallback(r.Context(), code, stateStr)
	if err != nil {
		redirectScheme := defaultRedirectScheme
		if stateStr != "" {
			if parsedState, errState := h.googleAuthSvc.ValidateState(stateStr); errState == nil && parsedState.RedirectScheme != "" {
				redirectScheme = parsedState.RedirectScheme
			}
		}
		sep := "?"
		if strings.Contains(redirectScheme, "?") {
			sep = "&"
		}
		errURL := fmt.Sprintf("%s%serror=%s", redirectScheme, sep, url.QueryEscape(err.Error()))
		http.Redirect(w, r, errURL, http.StatusTemporaryRedirect)
		return
	}

	http.Redirect(w, r, redirectURL, http.StatusTemporaryRedirect)
}

type nativeGoogleAuthRequest struct {
	IDToken    string `json:"id_token"`
	DeviceName string `json:"device_name"`
}

// NativeAuth processa a autenticação nativa do Google no mobile via ID Token do Google Play Services.
func (h *GoogleAuthHandler) NativeAuth(w http.ResponseWriter, r *http.Request) {
	var req nativeGoogleAuthRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.WriteJSONError(w, http.StatusBadRequest, "payload JSON inválido")
		return
	}

	if strings.TrimSpace(req.IDToken) == "" {
		httpx.WriteJSONError(w, http.StatusBadRequest, "id_token é obrigatório")
		return
	}

	deviceName := strings.TrimSpace(req.DeviceName)
	if deviceName == "" {
		deviceName = r.Header.Get("X-Device-Name")
	}
	if deviceName == "" {
		deviceName = r.UserAgent()
	}
	if deviceName == "" {
		deviceName = "Vito Mobile (Android)"
	}

	ipAddress := r.RemoteAddr
	if forwarded := r.Header.Get("X-Forwarded-For"); forwarded != "" {
		ipAddress = strings.Split(forwarded, ",")[0]
	}

	tokens, user, err := h.googleAuthSvc.AuthenticateNativeIDToken(r.Context(), req.IDToken, deviceName, ipAddress)
	if err != nil {
		httpx.WriteJSONError(w, http.StatusUnauthorized, err.Error())
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"data": map[string]interface{}{
			"user":       user,
			"token_pair": tokens,
		},
	})
}
