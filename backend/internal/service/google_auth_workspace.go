package service

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"strings"
)

// ProviderGoogleWorkspace identifica credenciais do módulo opt-in Google Docs/Sheets/Drive.
const ProviderGoogleWorkspace = "google_workspace"

// WorkspaceTokenConnector persiste tokens OAuth do módulo Google Workspace sem ciclo de import.
type WorkspaceTokenConnector interface {
	SaveWorkspaceTokens(ctx context.Context, userID, email, accessToken, refreshToken string, expiresIn int) error
}

// WorkspaceOAuthScopes retorna os escopos mínimos para Google Drive, Docs e Sheets.
func WorkspaceOAuthScopes() string {
	return "openid email profile https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/documents https://www.googleapis.com/auth/spreadsheets"
}

// SetWorkspaceConnector injeta o armazenamento criptografado de tokens do Google Workspace.
func (s *GoogleAuthService) SetWorkspaceConnector(conn WorkspaceTokenConnector) {
	s.workspaceConn = conn
}

func (s *GoogleAuthService) handleWorkspaceCallback(
	ctx context.Context,
	userID, email, accessToken, refreshToken string,
	expiresIn int,
	redirectScheme string,
) (string, error) {
	if s.workspaceConn == nil {
		return "", errors.New("conector de Google Workspace não configurado")
	}
	if userID == "" {
		return "", errors.New("userID obrigatório para vincular Google Workspace")
	}
	if err := s.workspaceConn.SaveWorkspaceTokens(
		ctx,
		userID,
		email,
		accessToken,
		refreshToken,
		expiresIn,
	); err != nil {
		return "", fmt.Errorf("falha ao salvar integração do Google Workspace: %w", err)
	}

	sep := "?"
	if strings.Contains(redirectScheme, "?") {
		sep = "&"
	}
	deepLink := fmt.Sprintf("%s%sstatus=success&provider=workspace&email=%s",
		redirectScheme,
		sep,
		url.QueryEscape(email),
	)
	return deepLink, nil
}
