package meow

import (
	"context"
	"log"

	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
)

func (m *Manager) attachEventHandler(instanceName string, client WAClient) {
	if client == nil {
		return
	}
	client.AddEventHandler(func(rawEvt interface{}) {
		if evt, ok := rawEvt.(*events.Message); ok && evt != nil {
			if evt.Info.Chat.Server == types.NewsletterServer || evt.Info.Chat.Server == types.BroadcastServer {
				return
			}
		}
		switch evt := rawEvt.(type) {
		case *events.PairSuccess:
			deviceJID := evt.ID.String()
			log.Printf("✅ [Whatsmeow] Pareamento concluído (instance=%s, jid=%s, lid=%s)", instanceName, deviceJID, evt.LID.ToNonAD().String())
			if m.store != nil {
				_ = m.store.SaveMapping(context.Background(), InstanceMapping{
					InstanceName: instanceName,
					DeviceJID:    deviceJID,
				})
			}
			m.mu.Lock()
			if e, ok := m.sessions[instanceName]; ok && e.client == client {
				// Mantém connecting=true durante o restart 515 pós-pareamento até *events.Connected.
				e.connecting = true
			}
			m.mu.Unlock()
			m.notifyConnState(instanceName, "open", evt.ID.ToNonAD().String())
		case *events.Connected:
			ownerJID := ""
			if dev := client.Device(); dev != nil && dev.ID != nil {
				ownerJID = dev.ID.ToNonAD().String()
				if m.store != nil {
					_ = m.store.SaveMapping(context.Background(), InstanceMapping{
						InstanceName: instanceName,
						DeviceJID:    dev.ID.String(),
					})
				}
			}
			m.mu.Lock()
			if e, ok := m.sessions[instanceName]; ok && e.client == client {
				e.connecting = false
			}
			m.mu.Unlock()
			log.Printf("✅ [Whatsmeow] Sessão conectada (instance=%s, owner=%s)", instanceName, ownerJID)
			m.notifyConnState(instanceName, "open", ownerJID)
		case *events.Disconnected:
			m.mu.RLock()
			e := m.sessions[instanceName]
			reconnecting := e != nil && e.client == client && e.connecting
			m.mu.RUnlock()
			log.Printf("⚠️ [Whatsmeow] Sessão desconectada (instance=%s, reconnecting=%v)", instanceName, reconnecting)
			if !reconnecting {
				m.notifyConnState(instanceName, "close", "")
			}
		case *events.LoggedOut:
			log.Printf("🚪 [Whatsmeow] Sessão deslogada pelo WhatsApp (instance=%s, reason=%v)", instanceName, evt.Reason)
			if m.store != nil {
				_ = m.store.DeleteMapping(context.Background(), instanceName)
			}
			m.mu.Lock()
			delete(m.sessions, instanceName)
			m.mu.Unlock()
			m.notifyConnState(instanceName, "close", "")
		}

		m.mu.RLock()
		cb := m.onEvent
		m.mu.RUnlock()
		if cb != nil {
			cb(instanceName, rawEvt)
		}
	})
}

func (m *Manager) notifyConnState(instanceName, state, ownerJID string) {
	m.mu.RLock()
	cb := m.onConnState
	m.mu.RUnlock()
	if cb != nil {
		cb(instanceName, state, ownerJID)
	}
}
