package adkengine

import (
	"encoding/base64"
	"fmt"
	"strings"

	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/platform/brparse"
)

const maxMultimodalAttachmentBytes = 10 * 1024 * 1024 // 10 MB por anexo para proteger RAM no Raspberry Pi 4

var allowedAttachmentMIMEs = map[string]bool{
	"application/pdf": true,
	"image/jpeg":      true,
	"image/jpg":       true,
	"image/png":       true,
	"image/webp":      true,
	"audio/ogg":       true,
	"audio/mpeg":      true,
	"audio/mp3":       true,
	"audio/mp4":       true,
	"audio/wav":       true,
	"audio/webm":      true,
	"text/csv":        true,
	"text/plain":      true,
}

func buildUserGenaiContent(req domain.UnifiedAssistantRequest) (*genai.Content, string) {
	var parts []*genai.Part
	msg := strings.TrimSpace(req.Message)
	if msg == "" {
		msg = "Olá"
	}
	parts = append(parts, genai.NewPartFromText(msg))

	if strings.TrimSpace(req.ImageB64) != "" {
		if rawBytes, err := decodeSafeBase64(req.ImageB64); err == nil && len(rawBytes) > 0 && len(rawBytes) <= maxMultimodalAttachmentBytes {
			mime := normalizeAttachmentMIME(req.ImageMime)
			if mime == "" {
				mime = "image/jpeg"
			}
			if allowedAttachmentMIMEs[mime] {
				parts = append(parts, genai.NewPartFromBytes(rawBytes, mime))
			}
		}
	}

	var attachmentInsights string
	parts, attachmentInsights = appendMultimodalAttachments(parts, req.Attachments)

	return &genai.Content{
		Role:  genai.RoleUser,
		Parts: parts,
	}, attachmentInsights
}

func appendMultimodalAttachments(parts []*genai.Part, attachments []domain.AssistantAttachment) ([]*genai.Part, string) {
	if len(attachments) == 0 {
		return parts, ""
	}
	var insightLines []string
	for _, att := range attachments {
		mime := normalizeAttachmentMIME(att.MimeType)
		if !allowedAttachmentMIMEs[mime] {
			continue
		}
		name := strings.TrimSpace(att.Filename)
		if name == "" {
			name = "anexo"
		}

		var textCandidate strings.Builder
		if strings.TrimSpace(att.TextExtract) != "" {
			textCandidate.WriteString(att.TextExtract)
			parts = append(parts, genai.NewPartFromText(fmt.Sprintf("[Texto extraído do anexo %s (%s)]:\n%s", name, mime, strings.TrimSpace(att.TextExtract))))
		}

		if strings.TrimSpace(att.DataB64) != "" {
			rawBytes, err := decodeSafeBase64(att.DataB64)
			if err != nil || len(rawBytes) == 0 || len(rawBytes) > maxMultimodalAttachmentBytes {
				continue
			}
			if strings.HasPrefix(mime, "text/") {
				rawText := strings.TrimSpace(string(rawBytes))
				if rawText != "" {
					textCandidate.WriteString("\n")
					textCandidate.WriteString(rawText)
					parts = append(parts, genai.NewPartFromText(fmt.Sprintf("[Conteúdo do anexo %s (%s)]:\n%s", name, mime, rawText)))
				}
			} else {
				parts = append(parts, genai.NewPartFromBytes(rawBytes, mime))
			}
		}

		if textCandidate.Len() > 0 {
			boletos := brparse.ParseBoletos(textCandidate.String())
			for _, b := range boletos {
				dueLabel := "vencimento não informado"
				if b.DueDate != nil {
					dueLabel = "vencimento " + b.DueDate.Format("02/01/2006")
				}
				insightLines = append(insightLines, fmt.Sprintf("Boleto %s validado em %s: R$ %.2f (%s) [linha: %s]", b.Type, name, b.Amount, dueLabel, b.DigitableLine))
			}
		}
	}

	if len(insightLines) == 0 {
		return parts, ""
	}
	return parts, "### DADOS DETERMINÍSTICOS EXTRAÍDOS DE ANEXOS (BRPARSE)\n- " + strings.Join(insightLines, "\n- ")
}

func decodeSafeBase64(raw string) ([]byte, error) {
	cleaned := strings.TrimSpace(raw)
	if idx := strings.Index(cleaned, ";base64,"); idx != -1 {
		cleaned = cleaned[idx+len(";base64,"):]
	}
	if data, err := base64.StdEncoding.DecodeString(cleaned); err == nil {
		return data, nil
	}
	return base64.RawStdEncoding.DecodeString(cleaned)
}

func normalizeAttachmentMIME(mime string) string {
	m := strings.ToLower(strings.TrimSpace(mime))
	if idx := strings.Index(m, ";"); idx != -1 {
		m = strings.TrimSpace(m[:idx])
	}
	if m == "image/jpg" {
		return "image/jpeg"
	}
	if m == "audio/mp3" {
		return "audio/mpeg"
	}
	return m
}
