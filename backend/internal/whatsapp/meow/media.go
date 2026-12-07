package meow

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"strings"

	"go.mau.fi/whatsmeow/proto/waE2E"
	"google.golang.org/protobuf/encoding/protojson"
)

// MaxMediaDownloadBytes define o teto de 15 MB para download de mídia inbound (WM-06).
const MaxMediaDownloadBytes = 15 * 1024 * 1024

// DownloadMediaBytes baixa a mídia de uma mensagem whatsmeow aplicando o teto de 15 MB.
func (m *Manager) DownloadMediaBytes(ctx context.Context, instanceName string, msg *waE2E.Message) ([]byte, error) {
	if msg == nil {
		return nil, fmt.Errorf("mensagem de mídia vazia")
	}
	cli, err := m.requireClient(instanceName)
	if err != nil {
		return nil, err
	}

	if declaredLen := declaredMediaLength(msg); declaredLen > MaxMediaDownloadBytes {
		return nil, fmt.Errorf("mídia excede o limite de %d bytes (%d bytes)", MaxMediaDownloadBytes, declaredLen)
	}

	data, err := cli.DownloadAny(ctx, msg)
	if err != nil {
		return nil, fmt.Errorf("whatsmeow download falhou: %w", err)
	}
	if len(data) > MaxMediaDownloadBytes {
		return nil, fmt.Errorf("mídia baixada excede o limite de %d bytes (%d bytes)", MaxMediaDownloadBytes, len(data))
	}
	return data, nil
}

// GetMediaBase64 implementa o contrato de download usado por WhatsAppService e WhatsAppMediaEnricher.
// Aceita *waE2E.Message direto ou payload JSON serializado com protojson.
func (m *Manager) GetMediaBase64(ctx context.Context, instanceName string, messagePayload interface{}) (string, error) {
	waMsg, err := decodeMediaPayload(messagePayload)
	if err != nil {
		return "", err
	}
	raw, err := m.DownloadMediaBytes(ctx, instanceName, waMsg)
	if err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(raw), nil
}

// MarshalMediaPayload serializa *waE2E.Message de forma determinística para persistência no shadow inbox.
func MarshalMediaPayload(msg *waE2E.Message) string {
	if msg == nil {
		return ""
	}
	b, err := protojson.Marshal(msg)
	if err != nil {
		return ""
	}
	return string(b)
}

func decodeMediaPayload(payload interface{}) (*waE2E.Message, error) {
	switch v := payload.(type) {
	case *waE2E.Message:
		if v == nil {
			return nil, fmt.Errorf("payload *waE2E.Message nulo")
		}
		return v, nil
	case []byte:
		return unmarshalProtoMessage(v)
	case json.RawMessage:
		return unmarshalProtoMessage(v)
	case string:
		return unmarshalProtoMessage([]byte(v))
	default:
		b, err := json.Marshal(v)
		if err != nil {
			return nil, fmt.Errorf("falha ao serializar payload de mídia: %w", err)
		}
		return unmarshalProtoMessage(b)
	}
}

func unmarshalProtoMessage(raw []byte) (*waE2E.Message, error) {
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" {
		return nil, fmt.Errorf("payload de mídia vazio")
	}
	var msg waE2E.Message
	if err := (protojson.UnmarshalOptions{DiscardUnknown: true}).Unmarshal([]byte(trimmed), &msg); err != nil {
		return nil, fmt.Errorf("payload de mídia inválido para protojson: %w", err)
	}
	return &msg, nil
}

func declaredMediaLength(msg *waE2E.Message) uint64 {
	switch {
	case msg.GetImageMessage() != nil:
		return msg.GetImageMessage().GetFileLength()
	case msg.GetAudioMessage() != nil:
		return msg.GetAudioMessage().GetFileLength()
	case msg.GetVideoMessage() != nil:
		return msg.GetVideoMessage().GetFileLength()
	case msg.GetDocumentMessage() != nil:
		return msg.GetDocumentMessage().GetFileLength()
	case msg.GetStickerMessage() != nil:
		return msg.GetStickerMessage().GetFileLength()
	default:
		return 0
	}
}
