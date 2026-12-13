package browser

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"sync"

	"github.com/andrevmp/vito/backend/internal/domain"
)

const maxConsecutivePageFailures = 2

// BrowserToolset expõe navegação web interativa via CDP agnóstico (Obscura / Lightpanda / Chromium).
type BrowserToolset struct {
	manager      *SessionManager
	cbMu         sync.Mutex
	pageFailures map[string]int
}

// NewBrowserToolset cria o toolset conectado ao SessionManager.
func NewBrowserToolset(manager *SessionManager) *BrowserToolset {
	return &BrowserToolset{
		manager:      manager,
		pageFailures: make(map[string]int),
	}
}

func (t *BrowserToolset) Name() domain.ToolsetName {
	return domain.ToolsetBrowserAutomation
}

func (t *BrowserToolset) Description() string {
	return "Navega em sites dinâmicos/SPA via CDP (abrir página, inspecionar elementos, extrair conteúdo, clicar, preencher campos e fechar sessão)."
}

func (t *BrowserToolset) BotActions() []domain.BotActionSpec {
	return []domain.BotActionSpec{
		{
			AppKey:      "browser",
			ActionKey:   "browser:read",
			Label:       "Navegar e Extrair Página Web",
			Description: "Abre URLs públicas dinâmicas e extrai texto/elementos sem executar ações destrutivas.",
			IsWrite:     false,
			AlwaysAsk:   false,
			Operations:  []string{"open", "inspect", "extract", "close"},
		},
	}
}

func (t *BrowserToolset) IsWriteOperation(operation string, rawParams json.RawMessage) (bool, bool, map[string]any) {
	op := strings.ToLower(strings.TrimSpace(operation))
	var params struct {
		ElementID   string `json:"element_id"`
		Intent      string `json:"intent"`
		ElementText string `json:"element_text"`
		ElementType string `json:"element_type"`
		Value       string `json:"value"`
		Submit      bool   `json:"submit"`
	}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &params)
	}

	switch op {
	case "click":
		sensitive := IsSensitiveInteraction(params.Intent, params.ElementText, params.ElementType)
		if sensitive {
			return true, true, map[string]any{
				"operation":  "browser_click",
				"element_id": params.ElementID,
				"intent":     params.Intent,
			}
		}
		return false, false, nil
	case "fill":
		isSensitive := IsSensitiveInteraction(params.Intent, params.ElementText, params.ElementType)
		isSearch := IsSearchField(params.ElementType, "", params.ElementText)
		if isSensitive || (params.Submit && !isSearch) {
			return true, false, map[string]any{
				"operation":  "browser_fill",
				"element_id": params.ElementID,
				"submit":     params.Submit,
			}
		}
		return false, false, nil
	default:
		return false, false, nil
	}
}

func (t *BrowserToolset) Execute(ctx context.Context, execCtx *domain.ToolExecutionContext, operation string, rawParams json.RawMessage) (*domain.ToolExecutionResult, error) {
	if t.manager == nil || !t.manager.Enabled() {
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: "Navegador interativo não configurado neste servidor (BROWSER_CDP_URL vazio). Utilize web_read_page ou web_search como alternativa.",
		}, nil
	}

	var params struct {
		URL       string `json:"url"`
		Filter    string `json:"filter"`
		Mode      string `json:"mode"`
		ElementID string `json:"element_id"`
		Intent    string `json:"intent"`
		Value     string `json:"value"`
		Submit    bool   `json:"submit"`
	}
	if len(rawParams) > 0 {
		_ = json.Unmarshal(rawParams, &params)
	}

	userID, threadID, turnID := "default", "default", ""
	if execCtx != nil {
		if strings.TrimSpace(execCtx.UserID) != "" {
			userID = execCtx.UserID
		}
		if strings.TrimSpace(execCtx.ThreadID) != "" {
			threadID = execCtx.ThreadID
		}
		turnID = strings.TrimSpace(execCtx.TurnID)
	}
	if turnID == "" {
		turnID = threadID
	}

	op := strings.ToLower(strings.TrimSpace(operation))
	switch op {
	case "open":
		return t.execOpen(ctx, userID, threadID, turnID, params.URL)
	case "inspect":
		return t.execInspect(ctx, userID, threadID, params.Filter)
	case "extract":
		return t.execExtract(ctx, userID, threadID, params.Mode)
	case "click":
		return t.execClick(ctx, userID, threadID, params.ElementID, params.Intent)
	case "fill":
		return t.execFill(ctx, userID, threadID, params.ElementID, params.Value, params.Submit)
	case "close":
		t.manager.CloseSession(userID, threadID)
		return &domain.ToolExecutionResult{
			Status:        "COMPLETED",
			SummaryForLLM: "Sessão do navegador encerrada com segurança.",
		}, nil
	default:
		return nil, fmt.Errorf("operação %q não suportada em browser_automation", operation)
	}
}

func (t *BrowserToolset) execOpen(ctx context.Context, userID, threadID, turnID, rawURL string) (*domain.ToolExecutionResult, error) {
	safeURL, err := ValidateBrowserURL(ctx, rawURL)
	if err != nil {
		return nil, fmt.Errorf("url bloqueada por segurança (SSRF): %w", err)
	}

	cbKey := turnID + "::" + strings.ToLower(safeURL)
	t.cbMu.Lock()
	if t.pageFailures[cbKey] >= maxConsecutivePageFailures {
		t.cbMu.Unlock()
		return nil, fmt.Errorf("circuit breaker aberto para %q após %d falhas consecutivas neste turno", safeURL, maxConsecutivePageFailures)
	}
	t.cbMu.Unlock()

	sess, err := t.manager.GetOrCreate(ctx, userID, threadID)
	if err != nil {
		t.recordPageFailure(cbKey)
		return nil, err
	}

	actCtx, cancel := context.WithTimeout(ctx, t.manager.ActionTimeout())
	defer cancel()

	finalURL, title, err := sess.Client.Navigate(actCtx, safeURL)
	if err != nil {
		t.recordPageFailure(cbKey)
		return nil, fmt.Errorf("falha ao navegar para %q: %w", safeURL, err)
	}
	if finalURL != "" {
		if _, vErr := ValidateBrowserURL(actCtx, finalURL); vErr != nil {
			t.manager.CloseSession(userID, threadID)
			t.recordPageFailure(cbKey)
			return nil, fmt.Errorf("redirecionamento bloqueado por segurança (SSRF): %w", vErr)
		}
	}
	t.clearPageFailure(cbKey)

	md, _ := sess.Client.ExtractMarkdown(actCtx)
	els, _ := sess.Client.ExtractSemanticTree(actCtx, "")

	sess.mu.Lock()
	sess.CurrentURL = finalURL
	sess.Title = title
	sess.Elements = make(map[string]InteractiveElement, len(els))
	for _, el := range els {
		sess.Elements[el.ID] = el
	}
	sess.mu.Unlock()

	summary := fmt.Sprintf("Página aberta: %q (%s)\nElementos interativos indexados: %d\n\n%s", title, finalURL, len(els), md)
	return &domain.ToolExecutionResult{
		Status:                "COMPLETED",
		SummaryForLLM:         summary,
		Sources:               []domain.SearchSource{{Title: title, URL: finalURL}},
		MarksContextAsTainted: true,
		TaintSourceLabel:      "browser_automation",
		Data:                  map[string]any{"url": finalURL, "title": title, "elements_count": len(els)},
	}, nil
}

func (t *BrowserToolset) execInspect(ctx context.Context, userID, threadID, filter string) (*domain.ToolExecutionResult, error) {
	sess, ok := t.manager.Get(userID, threadID)
	if !ok {
		return nil, fmt.Errorf("nenhuma sessão de navegador ativa; chame browser_open primeiro")
	}
	actCtx, cancel := context.WithTimeout(ctx, t.manager.ActionTimeout())
	defer cancel()

	els, err := sess.Client.ExtractSemanticTree(actCtx, filter)
	if err != nil {
		return nil, fmt.Errorf("falha ao inspecionar página: %w", err)
	}
	sess.mu.Lock()
	for _, el := range els {
		sess.Elements[el.ID] = el
	}
	sess.mu.Unlock()

	b, _ := json.MarshalIndent(els, "", "  ")
	return &domain.ToolExecutionResult{
		Status:                "COMPLETED",
		SummaryForLLM:         fmt.Sprintf("Elementos interativos encontrados (%d):\n%s", len(els), truncateBrowserText(string(b), DefaultMaxExtractChars)),
		MarksContextAsTainted: true,
		TaintSourceLabel:      "browser_automation",
		Data:                  els,
	}, nil
}

func (t *BrowserToolset) execExtract(ctx context.Context, userID, threadID, mode string) (*domain.ToolExecutionResult, error) {
	sess, ok := t.manager.Get(userID, threadID)
	if !ok {
		return nil, fmt.Errorf("nenhuma sessão de navegador ativa; chame browser_open primeiro")
	}
	actCtx, cancel := context.WithTimeout(ctx, t.manager.ActionTimeout())
	defer cancel()

	normMode := strings.ToLower(strings.TrimSpace(mode))
	if normMode == "" {
		normMode = "markdown"
	}

	var out string
	var err error
	switch normMode {
	case "links":
		out, err = sess.Client.Evaluate(actCtx, `JSON.stringify(Array.from(document.querySelectorAll('a[href]')).slice(0,50).map(a=>({text:(a.innerText||'').trim(),href:a.href})))`)
	case "structured_data":
		out, err = sess.Client.Evaluate(actCtx, `JSON.stringify({title:document.title,url:location.href,jsonld:Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map(s=>s.textContent)})`)
	default:
		out, err = sess.Client.ExtractMarkdown(actCtx)
	}
	if err != nil {
		return nil, fmt.Errorf("falha ao extrair (%s): %w", normMode, err)
	}

	sess.mu.Lock()
	curURL := sess.CurrentURL
	curTitle := sess.Title
	sess.mu.Unlock()

	return &domain.ToolExecutionResult{
		Status:                "COMPLETED",
		SummaryForLLM:         truncateBrowserText(out, DefaultMaxExtractChars),
		Sources:               []domain.SearchSource{{Title: curTitle, URL: curURL}},
		MarksContextAsTainted: true,
		TaintSourceLabel:      "browser_automation",
	}, nil
}

func (t *BrowserToolset) execClick(ctx context.Context, userID, threadID, elementID, intent string) (*domain.ToolExecutionResult, error) {
	if strings.TrimSpace(elementID) == "" {
		return nil, fmt.Errorf("element_id é obrigatório para browser_click")
	}
	sess, ok := t.manager.Get(userID, threadID)
	if !ok {
		return nil, fmt.Errorf("nenhuma sessão de navegador ativa; chame browser_open primeiro")
	}
	sess.mu.Lock()
	el := sess.Elements[strings.TrimSpace(elementID)]
	sess.mu.Unlock()

	if IsSensitiveInteraction(intent, el.Text, el.Type) && strings.TrimSpace(intent) == "" {
		return nil, fmt.Errorf("interação sensível detectada em %s (%q); confirme explicitamente com o usuário", elementID, el.Text)
	}

	actCtx, cancel := context.WithTimeout(ctx, t.manager.ActionTimeout())
	defer cancel()
	res, err := sess.Client.ClickElement(actCtx, elementID)
	if err != nil {
		return nil, fmt.Errorf("falha ao clicar em %s: %w", elementID, err)
	}
	md, _ := sess.Client.ExtractMarkdown(actCtx)
	return &domain.ToolExecutionResult{
		Status:                "COMPLETED",
		SummaryForLLM:         fmt.Sprintf("Clique executado em %s (%s).\nResultado: %s\n\n%s", elementID, el.Text, res, md),
		MarksContextAsTainted: true,
		TaintSourceLabel:      "browser_automation",
	}, nil
}

func (t *BrowserToolset) execFill(ctx context.Context, userID, threadID, elementID, value string, submit bool) (*domain.ToolExecutionResult, error) {
	if strings.TrimSpace(elementID) == "" {
		return nil, fmt.Errorf("element_id é obrigatório para browser_fill")
	}
	sess, ok := t.manager.Get(userID, threadID)
	if !ok {
		return nil, fmt.Errorf("nenhuma sessão de navegador ativa; chame browser_open primeiro")
	}
	sess.mu.Lock()
	el := sess.Elements[strings.TrimSpace(elementID)]
	sess.mu.Unlock()

	if strings.EqualFold(el.Type, "password") {
		return nil, fmt.Errorf("preenchimento de campo de senha bloqueado por segurança")
	}

	actCtx, cancel := context.WithTimeout(ctx, t.manager.ActionTimeout())
	defer cancel()
	res, err := sess.Client.FillElement(actCtx, elementID, value, submit)
	if err != nil {
		return nil, fmt.Errorf("falha ao preencher campo %s: %w", elementID, err)
	}
	return &domain.ToolExecutionResult{
		Status:                "COMPLETED",
		SummaryForLLM:         fmt.Sprintf("Campo %s preenchido (submit=%t): %s", elementID, submit, res),
		MarksContextAsTainted: true,
		TaintSourceLabel:      "browser_automation",
	}, nil
}

func (t *BrowserToolset) recordPageFailure(key string) {
	t.cbMu.Lock()
	t.pageFailures[key]++
	t.cbMu.Unlock()
}

func (t *BrowserToolset) clearPageFailure(key string) {
	t.cbMu.Lock()
	delete(t.pageFailures, key)
	t.cbMu.Unlock()
}
