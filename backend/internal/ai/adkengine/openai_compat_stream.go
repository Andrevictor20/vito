package adkengine

import (
	"encoding/json"
	"fmt"
	"io"
	"strings"

	"google.golang.org/adk/v2/model"
	"google.golang.org/genai"
)

type oaiStreamChunk struct {
	Model   string `json:"model"`
	Choices []struct {
		FinishReason string `json:"finish_reason"`
		Delta        struct {
			Content          string `json:"content"`
			Reasoning        string `json:"reasoning"`
			ReasoningContent string `json:"reasoning_content"`
			ToolCalls        []struct {
				Index    int    `json:"index"`
				ID       string `json:"id"`
				Function struct {
					Name      string `json:"name"`
					Arguments string `json:"arguments"`
				} `json:"function"`
			} `json:"tool_calls"`
		} `json:"delta"`
	} `json:"choices"`
	Usage *struct {
		PromptTokens        int `json:"prompt_tokens"`
		CompletionTokens    int `json:"completion_tokens"`
		PromptTokensDetails *struct {
			CachedTokens int `json:"cached_tokens"`
		} `json:"prompt_tokens_details"`
	} `json:"usage"`
}

func (o *OpenAICompatLLM) consumeStream(body io.Reader, meta *TurnExecutionMeta, fallbackModel string, yield func(*model.LLMResponse, error) bool) {
	scanner, release := borrowSSEScanner(body)
	defer release()
	var textBuf, reasoningBuf strings.Builder
	toolCalls := make(map[int]*oaiCompatToolCall)
	var modelVersion, finishReason string
	var inTokens, outTokens, cachedTokens int
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if !strings.HasPrefix(line, "data:") {
			continue
		}
		data := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
		if data == "[DONE]" {
			break
		}
		var chunk oaiStreamChunk
		if err := json.Unmarshal([]byte(data), &chunk); err != nil {
			continue
		}
		if chunk.Model != "" {
			modelVersion = chunk.Model
		}
		if chunk.Usage != nil {
			inTokens, outTokens = chunk.Usage.PromptTokens, chunk.Usage.CompletionTokens
			if chunk.Usage.PromptTokensDetails != nil {
				cachedTokens = chunk.Usage.PromptTokensDetails.CachedTokens
			}
		}
		if len(chunk.Choices) == 0 {
			continue
		}
		ch := chunk.Choices[0]
		if ch.FinishReason != "" {
			finishReason = ch.FinishReason
		}
		if rc := firstNonEmpty(ch.Delta.ReasoningContent, ch.Delta.Reasoning); rc != "" {
			reasoningBuf.WriteString(rc)
			if !emitStreamPartial(meta, yield, true, rc) {
				return
			}
		}
		if ch.Delta.Content != "" {
			textBuf.WriteString(ch.Delta.Content)
			if !emitStreamPartial(meta, yield, false, ch.Delta.Content) {
				return
			}
		}
		for _, tc := range ch.Delta.ToolCalls {
			entry := toolCalls[tc.Index]
			if entry == nil {
				entry = &oaiCompatToolCall{Type: "function"}
				toolCalls[tc.Index] = entry
			}
			if tc.ID != "" {
				entry.ID = tc.ID
			}
			entry.Function.Name += tc.Function.Name
			entry.Function.Arguments += tc.Function.Arguments
		}
	}
	if err := scanner.Err(); err != nil {
		yield(nil, fmt.Errorf("erro de leitura no stream %s: %w", o.providerKey, err))
		return
	}
	var finalParts []*genai.Part
	if reasoningBuf.Len() > 0 {
		finalParts = append(finalParts, &genai.Part{Text: reasoningBuf.String(), Thought: true})
	}
	if textBuf.Len() > 0 {
		finalParts = append(finalParts, &genai.Part{Text: textBuf.String()})
	}
	indices := sortedMapIndices(toolCalls)
	ordered := make([]oaiCompatToolCall, 0, len(indices))
	for _, idx := range indices {
		ordered = append(ordered, *toolCalls[idx])
	}
	finalParts = append(finalParts, convertOpenAIToolCalls(ordered)...)
	modelVer := firstNonEmpty(modelVersion, fallbackModel)
	finalResp := buildModelLLMResponseWithCache(modelVer, mapOpenAIFinishReason(finishReason), finalParts, inTokens, outTokens, inTokens+outTokens, cachedTokens)
	updateMetaFromResponse(meta, o.providerKey, modelVer, finalResp)
	yield(finalResp, nil)
}

func convertOpenAIToolCalls(tcs []oaiCompatToolCall) []*genai.Part {
	parts := make([]*genai.Part, 0, len(tcs))
	for i, tc := range tcs {
		parts = append(parts, &genai.Part{FunctionCall: &genai.FunctionCall{
			ID:   firstNonEmpty(tc.ID, fmt.Sprintf("call_%s_%d", tc.Function.Name, i+1)),
			Name: tc.Function.Name,
			Args: unmarshalToolArgs(tc.Function.Arguments),
		}})
	}
	return parts
}

func mapOpenAIFinishReason(reason string) genai.FinishReason {
	if reason == "length" {
		return genai.FinishReasonMaxTokens
	}
	if reason == "content_filter" {
		return genai.FinishReasonSafety
	}
	return genai.FinishReasonStop
}
