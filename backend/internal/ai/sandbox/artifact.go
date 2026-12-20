package sandbox

import (
	"fmt"
	"regexp"
	"strings"
	"unicode"

	"github.com/andrevmp/vito/backend/internal/domain"
)

const maxArtifactBytes = 200 * 1024

var nonSlugChars = regexp.MustCompile(`[^a-z0-9-]+`)

// ArtifactInput define os parâmetros para criar ou atualizar um artefato visual no chat.
type ArtifactInput struct {
	ArtifactID  string `json:"artifact_id,omitempty"`
	Title       string `json:"title"`
	Kind        string `json:"kind,omitempty"` // "html" | "svg" | "mermaid" | "markdown"
	Code        string `json:"code"`
	Description string `json:"description,omitempty"`
	Version     int    `json:"version,omitempty"`
}

func normalizeArtifactKind(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "svg":
		return "svg"
	case "mermaid":
		return "mermaid"
	case "markdown", "md":
		return "markdown"
	default:
		return "html"
	}
}

func slugifyArtifactID(title string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(strings.TrimSpace(title)) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			if r <= unicode.MaxASCII {
				b.WriteRune(r)
			}
		} else if r == ' ' || r == '-' || r == '_' {
			b.WriteByte('-')
		}
	}
	s := strings.Trim(nonSlugChars.ReplaceAllString(b.String(), "-"), "-")
	if len(s) > 40 {
		s = strings.Trim(s[:40], "-")
	}
	if s == "" {
		return "artefato"
	}
	return s
}

// BuildArtifactCard valida e empacota um artefato interativo como domain.ChatCard (type: "artifact").
func BuildArtifactCard(in ArtifactInput) (domain.ChatCard, error) {
	title := strings.TrimSpace(in.Title)
	if title == "" {
		return domain.ChatCard{}, fmt.Errorf("parâmetro 'title' obrigatório")
	}
	code := strings.TrimSpace(in.Code)
	if code == "" {
		return domain.ChatCard{}, fmt.Errorf("parâmetro 'code' obrigatório")
	}
	if len(code) > maxArtifactBytes {
		return domain.ChatCard{}, fmt.Errorf("código do artefato excede o limite de 200 KB (%d bytes)", len(code))
	}
	kind := normalizeArtifactKind(in.Kind)
	version := in.Version
	if version <= 0 {
		version = 1
	}
	artifactID := strings.TrimSpace(in.ArtifactID)
	if artifactID == "" {
		artifactID = slugifyArtifactID(title)
	}
	desc := strings.TrimSpace(in.Description)
	subtitle := desc
	if subtitle == "" {
		subtitle = fmt.Sprintf("Artefato %s · v%d", strings.ToUpper(kind), version)
	}
	return domain.ChatCard{
		ID:       "artifact-" + artifactID,
		Type:     "artifact",
		Title:    title,
		Subtitle: subtitle,
		Data: map[string]any{
			"artifact_id": artifactID,
			"title":       title,
			"kind":        kind,
			"code":        code,
			"version":     version,
			"description": desc,
		},
	}, nil
}
