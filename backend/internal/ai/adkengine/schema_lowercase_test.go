package adkengine

import (
	"strings"
	"testing"

	"google.golang.org/genai"
)

func TestExtractSchemaJSONLowercasesTypes(t *testing.T) {
	fd := &genai.FunctionDeclaration{
		Name: "transfer_to_agent",
		Parameters: &genai.Schema{
			Type: genai.TypeObject,
			Properties: map[string]*genai.Schema{
				"agent_name": {Type: genai.TypeString},
			},
		},
	}
	got := string(extractSchemaJSON(fd))
	if strings.Contains(got, "OBJECT") || strings.Contains(got, "STRING") {
		t.Fatalf("tipos ainda em maiúsculas: %s", got)
	}
	if !strings.Contains(got, `"type":"object"`) || !strings.Contains(got, `"type":"string"`) {
		t.Fatalf("tipos minúsculos ausentes: %s", got)
	}
}
