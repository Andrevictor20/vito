package meow

import (
	"context"
	"fmt"
	"strings"

	"go.mau.fi/whatsmeow"
)

// GetPairingCode inicia uma sessão não pareada, aguarda o handshake inicial do WebSocket
// e gera o código de pareamento de 8 caracteres para vincular o número informado.
func (m *Manager) GetPairingCode(ctx context.Context, instanceName, phone string) (string, error) {
	cleanPhone := digitsOnly(phone)
	if len(cleanPhone) < 10 {
		return "", fmt.Errorf("telefone inválido para pareamento whatsmeow")
	}

	client, qrCh, err := m.preparePairingSession(ctx, instanceName, cleanPhone)
	if err != nil {
		return "", err
	}

	// Aguardar o primeiro item do GetQRChannel garante que o handshake do WebSocket
	// de login já terminou antes de chamar PairPhone (exigência do protocolo WA).
	waitCtx, cancel := context.WithTimeout(ctx, m.qrWaitTimeout)
	defer cancel()

	select {
	case item, ok := <-qrCh:
		if ok && item.Error != nil {
			return "", fmt.Errorf("erro na preparação do socket whatsmeow: %w", item.Error)
		}
	case <-waitCtx.Done():
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
	}

	// Continua drenando o canal de QR em background até o fim do pareamento.
	m.drainQRChannelAsync(qrCh)

	code, err := client.PairPhone(ctx, cleanPhone, true, whatsmeow.PairClientChrome, "Chrome (Linux)")
	if err != nil {
		return "", fmt.Errorf("whatsmeow PairPhone falhou: %w", err)
	}
	return strings.TrimSpace(code), nil
}

// GetQR inicia uma sessão não pareada e retorna o canal de eventos de QR Code do whatsmeow.
func (m *Manager) GetQR(ctx context.Context, instanceName string) (<-chan whatsmeow.QRChannelItem, error) {
	_, qrCh, err := m.preparePairingSession(ctx, instanceName, "")
	if err != nil {
		return nil, err
	}
	return qrCh, nil
}

// GetFirstQRCode aguarda e retorna o primeiro código QR gerado para a instância.
func (m *Manager) GetFirstQRCode(ctx context.Context, instanceName string) (string, error) {
	qrCh, err := m.GetQR(ctx, instanceName)
	if err != nil {
		return "", err
	}
	defer m.drainQRChannelAsync(qrCh)

	waitCtx, cancel := context.WithTimeout(ctx, m.qrWaitTimeout)
	defer cancel()

	for {
		select {
		case item, ok := <-qrCh:
			if !ok {
				return "", fmt.Errorf("canal de QR Code encerrado antes de emitir código")
			}
			if item.Event == "code" && strings.TrimSpace(item.Code) != "" {
				return item.Code, nil
			}
			if item.Error != nil {
				return "", item.Error
			}
		case <-waitCtx.Done():
			return "", waitCtx.Err()
		}
	}
}

func (m *Manager) preparePairingSession(ctx context.Context, instanceName, phone string) (WAClient, <-chan whatsmeow.QRChannelItem, error) {
	if strings.TrimSpace(instanceName) == "" {
		return nil, nil, fmt.Errorf("instanceName obrigatório")
	}

	// Reutiliza sessão recém-preparada por CreateInstance (não conectada e ainda sem device ID)
	// para evitar DeleteInstance + NewDevice redundantes e acelerar a emissão do código.
	m.mu.Lock()
	if m.closed {
		m.mu.Unlock()
		return nil, nil, fmt.Errorf("manager whatsmeow encerrado")
	}
	if m.store == nil || m.store.Container() == nil {
		m.mu.Unlock()
		return nil, nil, fmt.Errorf("store whatsmeow não inicializado")
	}
	if existing := m.sessions[instanceName]; existing != nil && existing.client != nil &&
		!existing.client.IsConnected() && !existing.client.IsLoggedIn() &&
		(existing.device == nil || existing.device.ID == nil) {
		existing.phone = phone
		existing.connecting = true
		cli := existing.client
		m.mu.Unlock()
		return m.startPairingChannel(ctx, instanceName, cli)
	}
	m.mu.Unlock()

	// Limpa sessão anterior conectada/obsoleta para evitar socket zumbi.
	_ = m.DeleteInstance(ctx, instanceName)

	m.mu.Lock()
	if m.closed {
		m.mu.Unlock()
		return nil, nil, fmt.Errorf("manager whatsmeow encerrado")
	}
	dev := m.store.Container().NewDevice()
	cli := m.clientFactory(dev, m.log)
	m.attachEventHandler(instanceName, cli)
	m.sessions[instanceName] = &sessionEntry{
		instanceName: instanceName,
		phone:        phone,
		device:       dev,
		client:       cli,
		connecting:   true,
	}
	m.mu.Unlock()

	return m.startPairingChannel(ctx, instanceName, cli)
}

func (m *Manager) startPairingChannel(ctx context.Context, instanceName string, cli WAClient) (WAClient, <-chan whatsmeow.QRChannelItem, error) {
	if m.store != nil {
		_ = m.store.SaveMapping(ctx, InstanceMapping{
			InstanceName: instanceName,
			DeviceJID:    "",
		})
	}

	// GetQRChannel precisa ser chamado ANTES de Connect() (contrato do whatsmeow).
	qrCh, err := cli.GetQRChannel(m.stopCtx)
	if err != nil {
		return nil, nil, fmt.Errorf("falha ao abrir canal QR do whatsmeow: %w", err)
	}

	if err := cli.Connect(); err != nil {
		return nil, nil, fmt.Errorf("falha ao conectar socket whatsmeow: %w", err)
	}
	return cli, qrCh, nil
}

func (m *Manager) drainQRChannelAsync(qrCh <-chan whatsmeow.QRChannelItem) {
	if qrCh == nil {
		return
	}
	m.wg.Add(1)
	go func() {
		defer m.wg.Done()
		for {
			select {
			case _, ok := <-qrCh:
				if !ok {
					return
				}
			case <-m.stopCtx.Done():
				return
			}
		}
	}()
}

func digitsOnly(raw string) string {
	var b strings.Builder
	b.Grow(len(raw))
	for _, r := range raw {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}
