package vault

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// OAuthClientCredentials armazena client_id e client_secret para troca e refresh OAuth2 no cofre.
type OAuthClientCredentials struct {
	ClientID     string
	ClientSecret string
}

type oauthStatePayload struct {
	UserID      string `json:"u"`
	ProviderKey string `json:"p"`
	RedirectURI string `json:"r,omitempty"`
	ExpiresAt   int64  `json:"e"`
}

// SetOAuthClient registra credenciais de aplicativo OAuth2 (ex.: Microsoft Entra ID) para um provedor.
func (s *VaultService) SetOAuthClient(providerKey, clientID, clientSecret string) {
	if s.oauthClients == nil {
		s.oauthClients = make(map[string]OAuthClientCredentials)
	}
	s.oauthClients[strings.TrimSpace(providerKey)] = OAuthClientCredentials{
		ClientID:     strings.TrimSpace(clientID),
		ClientSecret: strings.TrimSpace(clientSecret),
	}
}

// StartOAuth gera a URL de autorização OAuth2 com state assinado por HMAC.
func (s *VaultService) StartOAuth(_ context.Context, userID, providerKey, redirectURI string) (string, error) {
	spec, ok := s.registry.Get(providerKey)
	if !ok {
		return "", ErrProviderNotFound
	}
	if spec.OAuthAuthURL == "" {
		return "", fmt.Errorf("provedor %s não utiliza OAuth2 genérico", providerKey)
	}

	state, err := s.signOAuthState(oauthStatePayload{
		UserID:      userID,
		ProviderKey: providerKey,
		RedirectURI: redirectURI,
		ExpiresAt:   time.Now().UTC().Add(15 * time.Minute).Unix(),
	})
	if err != nil {
		return "", err
	}

	u, err := url.Parse(spec.OAuthAuthURL)
	if err != nil {
		return "", err
	}
	q := u.Query()
	q.Set("response_type", "code")
	q.Set("state", state)
	if client, ok := s.oauthClients[providerKey]; ok && client.ClientID != "" {
		q.Set("client_id", client.ClientID)
	}
	if redirectURI != "" {
		q.Set("redirect_uri", redirectURI)
	}
	if len(spec.OAuthScopes) > 0 {
		q.Set("scope", strings.Join(spec.OAuthScopes, " "))
	}
	u.RawQuery = q.Encode()
	return u.String(), nil
}

// CompleteOAuth valida o state assinado, troca o code por access_token/refresh_token (quando configurado) e salva no cofre.
func (s *VaultService) CompleteOAuth(ctx context.Context, state, code string) (*AccountRecord, error) {
	payload, err := s.verifyOAuthState(state)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(code) == "" {
		return nil, fmt.Errorf("código OAuth ausente")
	}

	secrets := map[string]string{"auth_code": code}
	var expiresAt *time.Time

	spec, hasSpec := s.registry.Get(payload.ProviderKey)
	clientCfg := s.oauthClients[payload.ProviderKey]
	if hasSpec && spec.OAuthTokenURL != "" && clientCfg.ClientID != "" {
		tokResp, exErr := s.exchangeOAuthToken(ctx, spec.OAuthTokenURL, url.Values{
			"grant_type":    {"authorization_code"},
			"code":          {code},
			"client_id":     {clientCfg.ClientID},
			"client_secret": {clientCfg.ClientSecret},
			"redirect_uri":  {payload.RedirectURI},
		})
		if exErr != nil {
			return nil, exErr
		}
		secrets["access_token"] = tokResp.AccessToken
		if tokResp.RefreshToken != "" {
			secrets["refresh_token"] = tokResp.RefreshToken
		}
		if tokResp.ExpiresIn > 0 {
			exp := time.Now().UTC().Add(time.Duration(tokResp.ExpiresIn) * time.Second)
			expiresAt = &exp
		}
	}

	return s.SaveSecretAccount(ctx, payload.UserID, SaveSecretAccountInput{
		ProviderKey: payload.ProviderKey,
		AuthMethod:  AuthMethodOAuth2,
		Label:       "OAuth Padrão",
		Secrets:     secrets,
		ExpiresAt:   expiresAt,
	})
}

func (s *VaultService) ensureValidOAuthToken(ctx context.Context, acc *AccountRecord, creds map[string]string) (map[string]string, error) {
	if acc == nil || acc.AuthMethod != AuthMethodOAuth2 || acc.ExpiresAt == nil {
		return creds, nil
	}
	if time.Now().UTC().Add(2 * time.Minute).Before(*acc.ExpiresAt) {
		return creds, nil
	}
	refreshToken := strings.TrimSpace(creds["refresh_token"])
	if refreshToken == "" {
		return creds, nil
	}
	spec, hasSpec := s.registry.Get(acc.ProviderKey)
	clientCfg := s.oauthClients[acc.ProviderKey]
	if !hasSpec || spec.OAuthTokenURL == "" || clientCfg.ClientID == "" {
		return creds, nil
	}

	tokResp, err := s.exchangeOAuthToken(ctx, spec.OAuthTokenURL, url.Values{
		"grant_type":    {"refresh_token"},
		"refresh_token": {refreshToken},
		"client_id":     {clientCfg.ClientID},
		"client_secret": {clientCfg.ClientSecret},
	})
	if err != nil {
		return creds, err
	}
	creds["access_token"] = tokResp.AccessToken
	if tokResp.RefreshToken != "" {
		creds["refresh_token"] = tokResp.RefreshToken
	}
	var expiresAt *time.Time
	if tokResp.ExpiresIn > 0 {
		exp := time.Now().UTC().Add(time.Duration(tokResp.ExpiresIn) * time.Second)
		expiresAt = &exp
	}
	_, _ = s.SaveSecretAccount(ctx, acc.UserID, SaveSecretAccountInput{
		ProviderKey: acc.ProviderKey,
		AuthMethod:  AuthMethodOAuth2,
		Label:       acc.Label,
		Secrets:     creds,
		Metadata:    acc.Metadata,
		ExpiresAt:   expiresAt,
	})
	return creds, nil
}

type oauthTokenResponse struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token"`
	ExpiresIn    int    `json:"expires_in"`
}

func (s *VaultService) exchangeOAuthToken(ctx context.Context, tokenURL string, form url.Values) (*oauthTokenResponse, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, tokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := s.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("falha na troca OAuth (%d): %s", resp.StatusCode, strings.TrimSpace(string(raw)))
	}
	var tok oauthTokenResponse
	if err := json.Unmarshal(raw, &tok); err != nil || strings.TrimSpace(tok.AccessToken) == "" {
		return nil, fmt.Errorf("resposta OAuth inválida")
	}
	return &tok, nil
}

func (s *VaultService) signOAuthState(p oauthStatePayload) (string, error) {
	raw, err := json.Marshal(p)
	if err != nil {
		return "", err
	}
	b64 := base64.RawURLEncoding.EncodeToString(raw)
	mac := hmac.New(sha256.New, []byte(s.encryptionKey))
	_, _ = mac.Write([]byte(b64))
	sig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	return b64 + "." + sig, nil
}

func (s *VaultService) verifyOAuthState(token string) (*oauthStatePayload, error) {
	parts := strings.Split(token, ".")
	if len(parts) != 2 {
		return nil, ErrInvalidOAuthState
	}
	mac := hmac.New(sha256.New, []byte(s.encryptionKey))
	_, _ = mac.Write([]byte(parts[0]))
	expected := mac.Sum(nil)
	gotSig, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil || !hmac.Equal(gotSig, expected) {
		return nil, ErrInvalidOAuthState
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return nil, ErrInvalidOAuthState
	}
	var p oauthStatePayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, ErrInvalidOAuthState
	}
	if time.Now().UTC().Unix() > p.ExpiresAt {
		return nil, ErrInvalidOAuthState
	}
	return &p, nil
}
