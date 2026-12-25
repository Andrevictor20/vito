package meow

import (
	"context"
	"fmt"
	"strings"

	"go.mau.fi/whatsmeow/store"
	"go.mau.fi/whatsmeow/types"
)

// CreateInstance prepara (ou reutiliza) a sessão de uma instância sem iniciar pareamento ainda.
func (m *Manager) CreateInstance(ctx context.Context, instanceName, phone string) error {
	if strings.TrimSpace(instanceName) == "" {
		return fmt.Errorf("instanceName obrigatório")
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.closed {
		return fmt.Errorf("manager whatsmeow encerrado")
	}
	if existing, ok := m.sessions[instanceName]; ok && existing.client != nil {
		if phone != "" {
			existing.phone = phone
		}
		return nil
	}

	dev, err := m.loadOrCreateDeviceLocked(ctx, instanceName)
	if err != nil {
		return err
	}
	cli := m.clientFactory(dev, m.log)
	m.attachEventHandler(instanceName, cli)
	m.sessions[instanceName] = &sessionEntry{
		instanceName: instanceName,
		phone:        phone,
		device:       dev,
		client:       cli,
	}
	return nil
}

func (m *Manager) loadOrCreateDeviceLocked(ctx context.Context, instanceName string) (*store.Device, error) {
	if m.store == nil || m.store.Container() == nil {
		return nil, fmt.Errorf("store whatsmeow não inicializado")
	}
	mp, err := m.store.GetMapping(ctx, instanceName)
	if err == nil && mp != nil && mp.DeviceJID != "" {
		if jid, parseErr := types.ParseJID(mp.DeviceJID); parseErr == nil {
			if dev, devErr := m.store.Container().GetDevice(ctx, jid); devErr == nil && dev != nil {
				return dev, nil
			}
		}
	}
	return m.store.Container().NewDevice(), nil
}

// GetConnectionState devolve "open", "connecting" ou "close" no contrato legado de WhatsAppService.
func (m *Manager) GetConnectionState(_ context.Context, instanceName string) (string, error) {
	m.mu.RLock()
	entry := m.sessions[instanceName]
	m.mu.RUnlock()

	if entry == nil || entry.client == nil {
		return "close", nil
	}
	if entry.client.IsLoggedIn() && entry.client.IsConnected() {
		return "open", nil
	}
	if entry.connecting || entry.client.IsConnected() {
		return "connecting", nil
	}
	return "close", nil
}

// DeleteInstance desconecta e remove os dados locais da instância sem deslogar remotamente.
func (m *Manager) DeleteInstance(ctx context.Context, instanceName string) error {
	m.mu.Lock()
	entry := m.sessions[instanceName]
	delete(m.sessions, instanceName)
	m.mu.Unlock()

	if entry != nil && entry.client != nil {
		entry.client.Disconnect()
		if entry.device != nil && entry.device.ID != nil {
			_ = entry.device.Delete(ctx)
		}
	}
	if m.store != nil {
		return m.store.DeleteMapping(ctx, instanceName)
	}
	return nil
}

// Logout desvincula o dispositivo pareado do WhatsApp e limpa o mapeamento local.
func (m *Manager) Logout(ctx context.Context, instanceName string) error {
	m.mu.Lock()
	entry := m.sessions[instanceName]
	delete(m.sessions, instanceName)
	m.mu.Unlock()

	var logoutErr error
	if entry != nil && entry.client != nil {
		if entry.client.IsLoggedIn() {
			logoutErr = entry.client.Logout(ctx)
		}
		entry.client.Disconnect()
		if entry.device != nil && entry.device.ID != nil {
			_ = entry.device.Delete(ctx)
		}
	}
	if m.store != nil {
		_ = m.store.DeleteMapping(ctx, instanceName)
	}
	return logoutErr
}

// FindOwnerJID retorna o JID canônico (sem sufixo AD de dispositivo) do dono da instância.
func (m *Manager) FindOwnerJID(_ context.Context, instanceName string) (string, error) {
	m.mu.RLock()
	entry := m.sessions[instanceName]
	m.mu.RUnlock()
	if entry == nil || entry.client == nil {
		return "", fmt.Errorf("sessão whatsmeow %s não encontrada", instanceName)
	}
	dev := entry.client.Device()
	if dev == nil || dev.ID == nil || dev.ID.IsEmpty() {
		return "", fmt.Errorf("instância %s ainda não pareada", instanceName)
	}
	return dev.ID.ToNonAD().String(), nil
}

// SessionClient retorna o cliente ativo de uma instância (helper interno).
func (m *Manager) SessionClient(instanceName string) WAClient {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if e := m.sessions[instanceName]; e != nil {
		return e.client
	}
	return nil
}
