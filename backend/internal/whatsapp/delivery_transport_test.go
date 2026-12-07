package whatsapp_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
)

type testHTTPTransport struct {
	baseURL string
	client  *http.Client
}

func (t *testHTTPTransport) doJSON(ctx context.Context, method, path string, body interface{}) (int, []byte, error) {
	var r io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return 0, nil, err
		}
		r = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, t.baseURL+path, r)
	if err != nil {
		return 0, nil, err
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := t.client.Do(req)
	if err != nil {
		return 0, nil, err
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, raw, nil
}

func (t *testHTTPTransport) CreateInstance(context.Context, string, string) error { return nil }
func (t *testHTTPTransport) GetPairingCode(context.Context, string, string) (string, error) {
	return "", nil
}
func (t *testHTTPTransport) GetConnectionState(context.Context, string) (string, error) {
	return "open", nil
}
func (t *testHTTPTransport) DeleteInstance(context.Context, string) error { return nil }
func (t *testHTTPTransport) Logout(context.Context, string) error         { return nil }
func (t *testHTTPTransport) SendText(ctx context.Context, instanceName, to, text string) error {
	return t.SendTextWithQuotedRef(ctx, instanceName, to, text, domain.QuotedMessageRef{})
}
func (t *testHTTPTransport) SendTextWithQuoted(ctx context.Context, instanceName, to, text, quotedID string) error {
	return t.SendTextWithQuotedRef(ctx, instanceName, to, text, domain.QuotedMessageRef{ID: quotedID, RemoteJID: to})
}
func (t *testHTTPTransport) SendTextWithQuotedRef(ctx context.Context, instanceName, to, text string, quoted domain.QuotedMessageRef) error {
	number := strings.TrimSpace(to)
	if strings.HasSuffix(number, "@lid") {
		return fmt.Errorf("destino @lid não resolvido: %s", number)
	}
	if strings.HasSuffix(number, "@s.whatsapp.net") {
		number = strings.Split(strings.Split(number, "@")[0], ":")[0]
	}
	payload := map[string]interface{}{"number": number, "text": text}
	if quoted.ID != "" {
		payload["quoted"] = map[string]interface{}{
			"key":     map[string]interface{}{"id": quoted.ID, "remoteJid": quoted.RemoteJID, "fromMe": quoted.FromMe},
			"message": map[string]interface{}{"conversation": quoted.Text},
		}
	}
	code, raw, err := t.doJSON(ctx, http.MethodPost, "/message/sendText/"+instanceName, payload)
	if err != nil {
		return err
	}
	if code < 200 || code >= 300 {
		return fmt.Errorf("status %d: %s", code, string(raw))
	}
	return nil
}
func (t *testHTTPTransport) GetMediaBase64(context.Context, string, interface{}) (string, error) {
	return "", nil
}
func (t *testHTTPTransport) FindContacts(context.Context, string) ([]domain.WhatsAppContact, error) {
	return nil, nil
}
func (t *testHTTPTransport) SendReaction(ctx context.Context, instanceName, remoteJID, messageID, reaction string, fromMe bool) error {
	_, _, err := t.doJSON(ctx, http.MethodPost, "/message/sendReaction/"+instanceName, map[string]interface{}{
		"key":      map[string]interface{}{"remoteJid": remoteJID, "fromMe": fromMe, "id": messageID},
		"reaction": reaction,
	})
	return err
}
func (t *testHTTPTransport) FindMessages(context.Context, domain.WhatsAppFindMessagesInput) ([]domain.WhatsAppChatMessage, error) {
	return nil, nil
}
func (t *testHTTPTransport) FindGroups(context.Context, string) ([]domain.WhatsAppGroup, error) {
	return nil, nil
}
func (t *testHTTPTransport) FindParticipants(ctx context.Context, instanceName, groupJID string) ([]string, error) {
	code, raw, err := t.doJSON(ctx, http.MethodGet, "/group/participants/"+instanceName+"?groupJid="+groupJID, nil)
	if err != nil || code >= 300 {
		return nil, err
	}
	var parsed struct {
		Participants []struct {
			ID string `json:"id"`
		} `json:"participants"`
	}
	_ = json.Unmarshal(raw, &parsed)
	out := make([]string, 0, len(parsed.Participants))
	for _, p := range parsed.Participants {
		out = append(out, p.ID)
	}
	return out, nil
}
func (t *testHTTPTransport) FindOwnerJID(context.Context, string) (string, error) { return "", nil }
