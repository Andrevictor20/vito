package restengine

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
	"io"
	"io/fs"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
)

var placeholderRE = regexp.MustCompile(`\{\{([a-zA-Z0-9_]+)\}\}`)

// LoadManifests carrega e valida todos os manifestos *.json de um fs.FS (ex.: go:embed).
func LoadManifests(fsys fs.FS) ([]*ConnectorManifest, error) {
	entries, err := fs.ReadDir(fsys, ".")
	if err != nil {
		return nil, err
	}
	sort.Slice(entries, func(i, j int) bool { return entries[i].Name() < entries[j].Name() })
	var out []*ConnectorManifest
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".json") {
			continue
		}
		raw, err := fs.ReadFile(fsys, entry.Name())
		if err != nil {
			return nil, fmt.Errorf("erro ao ler manifesto %s: %w", entry.Name(), err)
		}
		var m ConnectorManifest
		if err := json.Unmarshal(raw, &m); err != nil {
			return nil, fmt.Errorf("erro ao decodificar manifesto %s: %w", entry.Name(), err)
		}
		if m.ProviderKey == "" || m.BaseURL == "" {
			return nil, fmt.Errorf("manifesto %s inválido: provider_key e base_url obrigatórios", entry.Name())
		}
		out = append(out, &m)
	}
	return out, nil
}

// DeclarativeToolset compila um ConnectorManifest em DomainToolset + BotCapableToolset.
type DeclarativeToolset struct {
	manifest   *ConnectorManifest
	ops        map[string]OperationSpec
	vaultSvc   *vault.VaultService
	httpClient *http.Client
}

// NewDeclarativeToolset cria o toolset declarativo para o manifesto fornecido.
func NewDeclarativeToolset(manifest *ConnectorManifest, vaultSvc *vault.VaultService, client *http.Client) *DeclarativeToolset {
	if client == nil {
		client = httpx.ClientWithTimeout(15 * time.Second)
	}
	ops := make(map[string]OperationSpec, len(manifest.Operations))
	for _, op := range manifest.Operations {
		ops[op.Name] = op
	}
	return &DeclarativeToolset{
		manifest:   manifest,
		ops:        ops,
		vaultSvc:   vaultSvc,
		httpClient: client,
	}
}

func (t *DeclarativeToolset) Name() domain.ToolsetName {
	if t.manifest.ToolsetName != "" {
		return domain.ToolsetName(t.manifest.ToolsetName)
	}
	return domain.ToolsetName(t.manifest.ProviderKey)
}

func (t *DeclarativeToolset) Description() string {
	return fmt.Sprintf("Integração declarativa %s.", t.manifest.DisplayName)
}

// Manifest retorna o manifesto subjacente (útil para inspeção no hub).
func (t *DeclarativeToolset) Manifest() *ConnectorManifest {
	return t.manifest
}

// IsWriteOperation respeita estritamente os overrides kinds (read | write | always_ask) do manifesto.
func (t *DeclarativeToolset) IsWriteOperation(operation string, rawParams json.RawMessage) (bool, bool, map[string]any) {
	op, ok := t.ops[operation]
	if !ok {
		return true, false, map[string]any{"operation": operation, "provider": t.manifest.ProviderKey}
	}
	preview := map[string]any{
		"provider":  t.manifest.ProviderKey,
		"operation": operation,
	}
	if len(rawParams) > 0 {
		var p map[string]any
		if json.Unmarshal(rawParams, &p) == nil && len(p) > 0 {
			preview["params"] = p
		}
	}
	switch op.Kind {
	case KindRead:
		return false, false, preview
	case KindAlwaysAsk:
		preview["always_ask"] = true
		return true, true, preview
	default:
		return true, false, preview
	}
}

// BotActions expõe as operações declaradas para o registro automático nos Bots.
func (t *DeclarativeToolset) BotActions() []domain.BotActionSpec {
	byKey := make(map[string]*domain.BotActionSpec)
	var keys []string
	for _, op := range t.manifest.Operations {
		if op.BotActionKey == "" {
			continue
		}
		spec, exists := byKey[op.BotActionKey]
		if !exists {
			label := op.BotLabel
			if label == "" {
				label = op.Description
			}
			spec = &domain.BotActionSpec{
				AppKey:      t.manifest.ProviderKey,
				ActionKey:   op.BotActionKey,
				Label:       label,
				Description: op.Description,
				IsWrite:     op.Kind != KindRead,
				AlwaysAsk:   op.Kind == KindAlwaysAsk,
			}
			byKey[op.BotActionKey] = spec
			keys = append(keys, op.BotActionKey)
		}
		spec.Operations = append(spec.Operations, op.Name)
	}
	out := make([]domain.BotActionSpec, 0, len(keys))
	for _, k := range keys {
		out = append(out, *byKey[k])
	}
	return out
}

// Execute realiza a chamada HTTP com credenciais do Vault, interpolação segura e extração JSON.
func (t *DeclarativeToolset) Execute(ctx context.Context, execCtx *domain.ToolExecutionContext, operation string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	op, ok := t.ops[operation]
	if !ok {
		return nil, fmt.Errorf("operação %q não declarada no conector %s", operation, t.manifest.ProviderKey)
	}
	if execCtx == nil || strings.TrimSpace(execCtx.UserID) == "" {
		return nil, fmt.Errorf("user_id obrigatório para executar %s.%s", t.manifest.ProviderKey, operation)
	}
	creds, err := t.vaultSvc.GetDecryptedCredentials(ctx, execCtx.UserID, t.manifest.ProviderKey)
	if err != nil {
		return nil, fmt.Errorf("conta %s não conectada ou inacessível no Vault local; se o app estiver conectado via Composio, use connected_apps_hub (discover_actions com query %q e invoke_actions com composio:COMPOSIO_MULTI_EXECUTE_TOOL): %w", t.manifest.ProviderKey, t.manifest.ProviderKey, err)
	}

	params := map[string]any{}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &params)
	}

	reqPath := interpolateEscaped(op.Path, params, url.PathEscape)
	baseURL := strings.TrimRight(t.manifest.BaseURL, "/")
	fullURL, err := url.Parse(baseURL + "/" + strings.TrimLeft(reqPath, "/"))
	if err != nil {
		return nil, err
	}

	q := fullURL.Query()
	for k, tmpl := range op.QueryParams {
		val := interpolateEscaped(tmpl, params, nil)
		if val != "" {
			q.Set(k, val)
		}
	}

	var bodyReader io.Reader
	if op.BodyTemplate != "" {
		rendered := interpolateJSON(op.BodyTemplate, params)
		bodyReader = bytes.NewBufferString(rendered)
	}

	method := strings.ToUpper(strings.TrimSpace(op.Method))
	if method == "" {
		method = http.MethodGet
	}
	req, err := http.NewRequestWithContext(ctx, method, fullURL.String(), bodyReader)
	if err != nil {
		return nil, err
	}
	if op.BodyTemplate != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	for k, v := range t.manifest.Headers {
		req.Header.Set(k, v)
	}
	for k, v := range op.Headers {
		req.Header.Set(k, v)
	}
	applyAuthBinding(req, &q, t.manifest.Auth, creds)
	req.URL.RawQuery = q.Encode()

	resp, err := t.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("API %s retornou HTTP %d: %s", t.manifest.ProviderKey, resp.StatusCode, strings.TrimSpace(string(respBytes)))
	}

	var decoded any
	if len(respBytes) > 0 {
		_ = json.Unmarshal(respBytes, &decoded)
	}
	if op.ResponseExtractPath != "" && decoded != nil {
		decoded = extractDotPath(decoded, op.ResponseExtractPath)
	}
	summaryBytes, _ := json.Marshal(decoded)
	return &domain.ToolExecutionResult{
		Status:        "COMPLETED",
		Data:          decoded,
		SummaryForLLM: string(summaryBytes),
	}, nil
}

func applyAuthBinding(req *http.Request, q *url.Values, auth CredentialBinding, creds map[string]string) {
	primary := creds[auth.SecretKey]
	switch auth.Type {
	case "bearer":
		if primary != "" {
			req.Header.Set("Authorization", "Bearer "+primary)
		}
	case "header":
		if auth.HeaderName != "" && primary != "" {
			req.Header.Set(auth.HeaderName, primary)
		}
	case "query":
		if auth.QueryParam != "" && primary != "" {
			q.Set(auth.QueryParam, primary)
		}
	case "query_pair":
		if auth.QueryParam != "" && primary != "" {
			q.Set(auth.QueryParam, primary)
		}
		if auth.SecondaryQueryParam != "" {
			if sec := creds[auth.SecondarySecretKey]; sec != "" {
				q.Set(auth.SecondaryQueryParam, sec)
			}
		}
	case "basic":
		sec := creds[auth.SecondarySecretKey]
		token := base64.StdEncoding.EncodeToString([]byte(primary + ":" + sec))
		req.Header.Set("Authorization", "Basic "+token)
	}
}

func interpolateEscaped(tmpl string, params map[string]any, esc func(string) string) string {
	return placeholderRE.ReplaceAllStringFunc(tmpl, func(match string) string {
		key := strings.TrimSuffix(strings.TrimPrefix(match, "{{"), "}}")
		v, ok := params[key]
		if !ok || v == nil {
			return ""
		}
		s := fmt.Sprint(v)
		if esc != nil {
			return esc(s)
		}
		return s
	})
}

func interpolateJSON(tmpl string, params map[string]any) string {
	return placeholderRE.ReplaceAllStringFunc(tmpl, func(match string) string {
		key := strings.TrimSuffix(strings.TrimPrefix(match, "{{"), "}}")
		v, ok := params[key]
		if !ok || v == nil {
			return ""
		}
		encoded, err := json.Marshal(fmt.Sprint(v))
		if err != nil || len(encoded) < 2 {
			return fmt.Sprint(v)
		}
		return string(encoded[1 : len(encoded)-1])
	})
}

func extractDotPath(data any, path string) any {
	cur := data
	for _, seg := range strings.Split(path, ".") {
		m, ok := cur.(map[string]any)
		if !ok {
			return cur
		}
		next, exists := m[seg]
		if !exists {
			return nil
		}
		cur = next
	}
	return cur
}
