package meow_test

import (
	"context"
	"errors"
	"path/filepath"
	"testing"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/store"
	"go.mau.fi/whatsmeow/types"
	waLog "go.mau.fi/whatsmeow/util/log"

	"github.com/andrevmp/vito/backend/internal/whatsapp/meow"
)

func TestManager_GetProfilePictureURL(t *testing.T) {
	ctx := context.Background()
	st, err := meow.OpenStore(ctx, filepath.Join(t.TempDir(), "whatsmeow.db"), nil)
	if err != nil {
		t.Fatalf("OpenStore falhou: %v", err)
	}

	var fake *fakeWAClient
	mgr := meow.NewManager(st, meow.WithClientFactory(func(dev *store.Device, _ waLog.Logger) meow.WAClient {
		fake = &fakeWAClient{device: dev, connected: true, loggedIn: true}
		return fake
	}))
	t.Cleanup(func() { _ = mgr.Close() })

	if err := mgr.CreateInstance(ctx, "inst_pic", "5511999990000"); err != nil {
		t.Fatalf("CreateInstance falhou: %v", err)
	}

	// 1. Sucesso com Preview=true
	var gotJID types.JID
	var gotPreview bool
	fake.profilePicFn = func(jid types.JID, params *whatsmeow.GetProfilePictureParams) (*types.ProfilePictureInfo, error) {
		gotJID = jid
		gotPreview = params != nil && params.Preview
		return &types.ProfilePictureInfo{URL: "https://pps.whatsapp.net/foto.jpg"}, nil
	}
	url, err := mgr.GetProfilePictureURL(ctx, "inst_pic", "5511987654321:2@s.whatsapp.net")
	if err != nil {
		t.Fatalf("erro inesperado: %v", err)
	}
	if url != "https://pps.whatsapp.net/foto.jpg" {
		t.Fatalf("url inesperada: %q", url)
	}
	if !gotPreview {
		t.Fatalf("esperava Preview=true na consulta de foto")
	}
	if gotJID.String() != "5511987654321@s.whatsapp.net" {
		t.Fatalf("esperava JID sem sufixo de device, got %q", gotJID.String())
	}

	// 2. Privacidade/sem foto -> vazio sem erro
	for _, sentinel := range []error{whatsmeow.ErrProfilePictureNotSet, whatsmeow.ErrProfilePictureUnauthorized} {
		fake.profilePicFn = func(types.JID, *whatsmeow.GetProfilePictureParams) (*types.ProfilePictureInfo, error) {
			return nil, sentinel
		}
		url, err = mgr.GetProfilePictureURL(ctx, "inst_pic", "5511987654321@s.whatsapp.net")
		if err != nil || url != "" {
			t.Fatalf("esperava ('', nil) para %v, got (%q, %v)", sentinel, url, err)
		}
	}

	// 3. Erro real é propagado
	fake.profilePicFn = func(types.JID, *whatsmeow.GetProfilePictureParams) (*types.ProfilePictureInfo, error) {
		return nil, errors.New("timeout de rede")
	}
	if _, err := mgr.GetProfilePictureURL(ctx, "inst_pic", "5511987654321@s.whatsapp.net"); err == nil {
		t.Fatalf("esperava erro propagado")
	}

	// 4. JID vazio retorna ("", nil)
	if url, err := mgr.GetProfilePictureURL(ctx, "inst_pic", "   "); err != nil || url != "" {
		t.Fatalf("esperava ('', nil) para JID vazio, got (%q, %v)", url, err)
	}
}
