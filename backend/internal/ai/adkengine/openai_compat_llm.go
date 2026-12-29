package adkengine

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"iter"
	"net/http"
	"strings"
	"time"

	"google.golang.org/adk/v2/model"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

// defaultOpenAICompatMaxTokens evita reserva excessiva de créditos (ex.: 65535 tokens no OpenRouter)
// mantendo folga para modelos com raciocínio (ex.: nemotron-3.5-lightning) não truncarem a resposta final.
const defaultOpenAICompatMaxTokens = 2560

// OpenAICompatOption configura o adaptador OpenAICompatLLM.
type OpenAICompatOption func(*OpenAICompatLLM)

// WithOpenAIHTTPClient injeta um *http.Client (ex.: byok.NewSafeHTTPClient para custom).
func WithOpenAIHTTPClient(client *http.Client) OpenAICompatOption {
	return func(o *OpenAICompatLLM) {
		if client != nil {
			o.client = client
		}
	}
}

// WithOpenAISupportsReasoning habilita o envio de parâmetros de raciocínio (low/medium/high).
func WithOpenAISupportsReasoning(enabled bool) OpenAICompatOption {
	return func(o *OpenAICompatLLM) { o.supportsReasoning = enabled }
}

// WithOpenAISupportsTools habilita ou desabilita o envio de declarações de ferramentas.
func WithOpenAISupportsTools(enabled bool) OpenAICompatOption {
	return func(o *OpenAICompatLLM) { o.supportsTools = enabled }
}

// WithOpenAIHeaders adiciona cabeçalhos extras (ex.: HTTP-Referer / X-Title para OpenRouter).
func WithOpenAIHeaders(headers map[string]string) OpenAICompatOption {
	return func(o *OpenAICompatLLM) {
		for k, v := range headers {
			if strings.TrimSpace(k) != "" {
				o.extraHeaders[k] = v
			}
		}
	}
}

// OpenAICompatLLM implementa google.golang.org/adk/v2/model.LLM sobre endpoints /chat/completions.
type OpenAICompatLLM struct {
	providerKey, modelID, baseURL, apiKey string
	supportsReasoning, supportsTools      bool
	extraHeaders                          map[string]string
	client                                *http.Client
}

// NewOpenAICompatLLM cria um adaptador model.LLM compatível com OpenAI/Groq/OpenRouter/Custom.
func NewOpenAICompatLLM(providerKey, modelID, baseURL, apiKey string, opts ...OpenAICompatOption) *OpenAICompatLLM {
	llm := &OpenAICompatLLM{
		providerKey: strings.ToLower(strings.TrimSpace(providerKey)), modelID: strings.TrimSpace(modelID),
		baseURL: strings.TrimRight(strings.TrimSpace(baseURL), "/"), apiKey: strings.TrimSpace(apiKey),
		supportsTools: true, extraHeaders: make(map[string]string), client: httpx.ClientWithTimeout(60 * time.Second),
	}
	for _, opt := range opts {
		if opt != nil {
			opt(llm)
		}
	}
	return llm
}

// Name retorna o identificador do modelo configurado.
func (o *OpenAICompatLLM) Name() string { return o.modelID }

type oaiCompatMessage struct {
	Role       string              `json:"role"`
	Content    any                 `json:"content,omitempty"`
	ToolCalls  []oaiCompatToolCall `json:"tool_calls,omitempty"`
	ToolCallID string              `json:"tool_call_id,omitempty"`
	Name       string              `json:"name,omitempty"`
}
type oaiCompatToolCall struct {
	ID       string `json:"id"`
	Type     string `json:"type"`
	Function struct {
		Name      string `json:"name"`
		Arguments string `json:"arguments"`
	} `json:"function"`
}

// Capabilities declara as capacidades suportadas por este conector.
func (o *OpenAICompatLLM) Capabilities() model.Capabilities { return model.Capabilities{} }

// GenerateContent executa a chamada síncrona ou SSE streaming contra /chat/completions.
func (o *OpenAICompatLLM) GenerateContent(ctx context.Context, req *model.LLMRequest, stream bool) iter.Seq2[*model.LLMResponse, error] {
	return func(yield func(*model.LLMResponse, error) bool) {
		headers := make(map[string]string, len(o.extraHeaders)+1)
		for k, v := range o.extraHeaders {
			headers[k] = v
		}
		if o.apiKey != "" {
			headers["Authorization"] = "Bearer " + o.apiKey
		}
		body, err := doProviderJSONPost(ctx, o.client, o.providerKey, o.completionsEndpoint(), headers, o.buildRequestPayload(ctx, req, stream))
		if err != nil {
			yield(nil, err)
			return
		}
		defer body.Close()

		meta := TurnExecutionMetaFromContext(ctx)
		modelName := effectiveModelName(req, o.modelID)
		if stream {
			o.consumeStream(body, meta, modelName, yield)
			return
		}
		llmResp, err := o.parseSyncResponse(body, modelName)
		if err != nil {
			yield(nil, err)
			return
		}
		updateMetaFromResponse(meta, o.providerKey, modelName, llmResp)
		yield(llmResp, nil)
	}
}
func (o *OpenAICompatLLM) completionsEndpoint() string {
	if base := strings.TrimRight(o.baseURL, "/"); strings.HasSuffix(base, "/chat/completions") {
		return base
	} else {
		return base + "/chat/completions"
	}
}
func (o *OpenAICompatLLM) buildRequestPayload(ctx context.Context, req *model.LLMRequest, stream bool) map[string]any {
	maxToks := defaultOpenAICompatMaxTokens
	if req != nil && req.Config != nil && req.Config.MaxOutputTokens > 0 {
		maxToks = int(req.Config.MaxOutputTokens)
	}
	payload := map[string]any{
		"model":      effectiveModelName(req, o.modelID),
		"stream":     stream,
		"max_tokens": maxToks,
	}
	var msgs []oaiCompatMessage
	if req != nil && req.Config != nil {
		if sys := joinSystemInstruction(req.Config.SystemInstruction); sys != "" {
			msgs = append(msgs, oaiCompatMessage{Role: "system", Content: sys})
		}
		if req.Config.Temperature != nil {
			payload["temperature"] = float64(*req.Config.Temperature)
		}
		if req.Config.ResponseSchema != nil {
			if b, err := json.Marshal(req.Config.ResponseSchema); err == nil && len(b) > 0 {
				var schemaObj any
				if json.Unmarshal(b, &schemaObj) == nil {
					payload["response_format"] = map[string]any{
						"type": "json_schema",
						"json_schema": map[string]any{
							"name":   "structured_output",
							"strict": false,
							"schema": schemaObj,
						},
					}
				}
			}
		} else if strings.EqualFold(strings.TrimSpace(req.Config.ResponseMIMEType), "application/json") {
			payload["response_format"] = map[string]any{"type": "json_object"}
		}
		if o.supportsTools {
			var tools []map[string]any
			for _, gt := range req.Config.Tools {
				if gt == nil {
					continue
				}
				for _, fd := range gt.FunctionDeclarations {
					if fd != nil {
						tools = append(tools, map[string]any{"type": "function", "function": map[string]any{"name": fd.Name, "description": fd.Description, "parameters": extractSchemaJSON(fd)}})
					}
				}
			}
			if len(tools) > 0 {
				payload["tools"] = tools
			}
		}
	}
	if o.supportsReasoning && o.providerKey != "custom" {
		if effort := resolveOpenAIReasoningEffort(ctx, req); effort != "" {
			if o.providerKey == "openrouter" {
				payload["reasoning"] = map[string]string{"effort": effort}
			} else {
				payload["reasoning_effort"] = effort
			}
		}
	}
	if req != nil {
		msgs = append(msgs, buildOpenAICompatMessages(req.Contents)...)
	}
	payload["messages"] = msgs
	return payload
}

func resolveOpenAIReasoningEffort(ctx context.Context, req *model.LLMRequest) string {
	if meta := TurnExecutionMetaFromContext(ctx); meta != nil {
		switch normalizeEffort(meta.Effort) {
		case "low", "medium", "high":
			return normalizeEffort(meta.Effort)
		case "none":
			return ""
		}
	}
	if req != nil && req.Config != nil && req.Config.ThinkingConfig != nil && req.Config.ThinkingConfig.ThinkingBudget != nil {
		b := *req.Config.ThinkingConfig.ThinkingBudget
		switch {
		case b <= 0:
			return ""
		case b <= 1024:
			return "low"
		case b <= 4096:
			return "medium"
		default:
			return "high"
		}
	}
	return ""
}

func buildOpenAICompatMessages(contents []*genai.Content) []oaiCompatMessage {
	var msgs []oaiCompatMessage
	pendingCallIDs := make(map[string][]string)
	for _, c := range contents {
		if c == nil {
			continue
		}
		if c.Role == genai.RoleModel || c.Role == "assistant" {
			var textParts []string
			var toolCalls []oaiCompatToolCall
			for i, p := range c.Parts {
				if p == nil {
					continue
				}
				if !p.Thought && p.Text != "" {
					textParts = append(textParts, p.Text)
				}
				if p.FunctionCall != nil {
					argsBytes, _ := json.Marshal(p.FunctionCall.Args)
					if len(argsBytes) == 0 || string(argsBytes) == "null" {
						argsBytes = []byte("{}")
					}
					callID := firstNonEmpty(p.FunctionCall.ID, fmt.Sprintf("call_%s_%d", p.FunctionCall.Name, i+1))
					pendingCallIDs[p.FunctionCall.Name] = append(pendingCallIDs[p.FunctionCall.Name], callID)
					tc := oaiCompatToolCall{ID: callID, Type: "function"}
					tc.Function.Name, tc.Function.Arguments = p.FunctionCall.Name, string(argsBytes)
					toolCalls = append(toolCalls, tc)
				}
			}
			if len(textParts) == 0 && len(toolCalls) == 0 {
				continue
			}
			msg := oaiCompatMessage{Role: "assistant", ToolCalls: toolCalls}
			if len(textParts) > 0 {
				msg.Content = strings.Join(textParts, "\n")
			}
			msgs = append(msgs, msg)
			continue
		}
		var textParts []string
		var imageParts []map[string]any
		for i, p := range c.Parts {
			if p == nil {
				continue
			}
			if p.FunctionResponse != nil {
				resText, _ := extractToolResultString(p.FunctionResponse.Response)
				toolCallID := p.FunctionResponse.ID
				if toolCallID == "" {
					if q := pendingCallIDs[p.FunctionResponse.Name]; len(q) > 0 {
						toolCallID = q[0]
						pendingCallIDs[p.FunctionResponse.Name] = q[1:]
					} else {
						toolCallID = fmt.Sprintf("call_%s_%d", p.FunctionResponse.Name, i+1)
					}
				}
				msgs = append(msgs, oaiCompatMessage{Role: "tool", ToolCallID: toolCallID, Name: p.FunctionResponse.Name, Content: resText})
				continue
			}
			if p.Text != "" {
				textParts = append(textParts, p.Text)
			}
			if p.InlineData != nil && len(p.InlineData.Data) > 0 {
				dataURI := fmt.Sprintf("data:%s;base64,%s", firstNonEmpty(p.InlineData.MIMEType, "image/jpeg"), base64.StdEncoding.EncodeToString(p.InlineData.Data))
				imageParts = append(imageParts, map[string]any{"type": "image_url", "image_url": map[string]string{"url": dataURI}})
			}
		}
		if len(imageParts) > 0 {
			contentArr := make([]map[string]any, 0, len(imageParts)+1)
			if len(textParts) > 0 {
				contentArr = append(contentArr, map[string]any{"type": "text", "text": strings.Join(textParts, "\n")})
			}
			msgs = append(msgs, oaiCompatMessage{Role: "user", Content: append(contentArr, imageParts...)})
		} else if len(textParts) > 0 {
			msgs = append(msgs, oaiCompatMessage{Role: "user", Content: strings.Join(textParts, "\n")})
		}
	}
	return msgs
}

func (o *OpenAICompatLLM) parseSyncResponse(body io.Reader, fallbackModel string) (*model.LLMResponse, error) {
	var parsed struct {
		Model   string `json:"model"`
		Choices []struct {
			FinishReason string `json:"finish_reason"`
			Message      struct {
				Content          string              `json:"content"`
				Reasoning        string              `json:"reasoning"`
				ReasoningContent string              `json:"reasoning_content"`
				ToolCalls        []oaiCompatToolCall `json:"tool_calls"`
			} `json:"message"`
		} `json:"choices"`
		Usage struct {
			PromptTokens        int `json:"prompt_tokens"`
			CompletionTokens    int `json:"completion_tokens"`
			TotalTokens         int `json:"total_tokens"`
			PromptTokensDetails *struct {
				CachedTokens int `json:"cached_tokens"`
			} `json:"prompt_tokens_details"`
		} `json:"usage"`
	}
	if err := json.NewDecoder(body).Decode(&parsed); err != nil {
		return nil, fmt.Errorf("erro ao decodificar resposta %s: %w", o.providerKey, err)
	}
	var parts []*genai.Part
	var finishReason genai.FinishReason
	if len(parsed.Choices) > 0 {
		ch := parsed.Choices[0]
		finishReason = mapOpenAIFinishReason(ch.FinishReason)
		if thought := firstNonEmpty(ch.Message.ReasoningContent, ch.Message.Reasoning); thought != "" {
			parts = append(parts, &genai.Part{Text: thought, Thought: true})
		}
		if ch.Message.Content != "" {
			parts = append(parts, &genai.Part{Text: ch.Message.Content})
		}
		parts = append(parts, convertOpenAIToolCalls(ch.Message.ToolCalls)...)
	}
	modelVer := firstNonEmpty(parsed.Model, fallbackModel)
	cachedTok := 0
	if parsed.Usage.PromptTokensDetails != nil {
		cachedTok = parsed.Usage.PromptTokensDetails.CachedTokens
	}
	return buildModelLLMResponseWithCache(modelVer, finishReason, parts, parsed.Usage.PromptTokens, parsed.Usage.CompletionTokens, parsed.Usage.TotalTokens, cachedTok), nil
}
