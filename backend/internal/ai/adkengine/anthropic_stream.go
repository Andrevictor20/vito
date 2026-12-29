package adkengine

import (
	"encoding/json"
	"fmt"
	"io"
	"strings"

	"google.golang.org/adk/v2/model"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/ai/byok"
)

type anthropicStreamBlock struct {
	blockType, id, name       string
	text, signature, jsonArgs strings.Builder
}

type anthropicSSEEvent struct {
	Type    string `json:"type"`
	Index   int    `json:"index"`
	Message struct {
		Model string `json:"model"`
		Usage struct {
			InputTokens          int `json:"input_tokens"`
			OutputTokens         int `json:"output_tokens"`
			CacheReadInputTokens int `json:"cache_read_input_tokens"`
		} `json:"usage"`
	} `json:"message"`
	ContentBlock struct {
		Type string `json:"type"`
		ID   string `json:"id"`
		Name string `json:"name"`
	} `json:"content_block"`
	Delta struct {
		Type        string `json:"type"`
		Text        string `json:"text"`
		Thinking    string `json:"thinking"`
		Signature   string `json:"signature"`
		PartialJSON string `json:"partial_json"`
		StopReason  string `json:"stop_reason"`
	} `json:"delta"`
	Usage struct {
		OutputTokens int `json:"output_tokens"`
	} `json:"usage"`
	Error struct {
		Message string `json:"message"`
	} `json:"error"`
}

func (a *AnthropicLLM) consumeStream(body io.Reader, meta *TurnExecutionMeta, yield func(*model.LLMResponse, error) bool) {
	scanner, release := borrowSSEScanner(body)
	defer release()
	blocks := make(map[int]*anthropicStreamBlock)
	var modelVersion, stopReason, eventName string
	var inTokens, outTokens, cachedTokens int

	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" {
			eventName = ""
			continue
		}
		if strings.HasPrefix(line, "event:") {
			eventName = strings.TrimSpace(strings.TrimPrefix(line, "event:"))
			continue
		}
		if !strings.HasPrefix(line, "data:") {
			continue
		}
		data := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
		if data == "" || data == "[DONE]" {
			continue
		}
		var ev anthropicSSEEvent
		if err := json.Unmarshal([]byte(data), &ev); err != nil {
			continue
		}
		if ev.Type == "" {
			ev.Type = eventName
		}
		switch ev.Type {
		case "error":
			yield(nil, &ProviderHTTPError{Provider: "anthropic", StatusCode: 502, Body: byok.RedactSecrets(ev.Error.Message)})
			return
		case "message_start":
			modelVersion, inTokens, cachedTokens = ev.Message.Model, ev.Message.Usage.InputTokens, ev.Message.Usage.CacheReadInputTokens
			if ev.Message.Usage.OutputTokens > 0 {
				outTokens = ev.Message.Usage.OutputTokens
			}
		case "content_block_start":
			blocks[ev.Index] = &anthropicStreamBlock{blockType: ev.ContentBlock.Type, id: ev.ContentBlock.ID, name: ev.ContentBlock.Name}
		case "content_block_delta":
			blk := blocks[ev.Index]
			if blk == nil {
				blk = &anthropicStreamBlock{blockType: strings.TrimSuffix(ev.Delta.Type, "_delta")}
				blocks[ev.Index] = blk
			}
			switch ev.Delta.Type {
			case "thinking_delta":
				blk.text.WriteString(ev.Delta.Thinking)
				if !emitStreamPartial(meta, yield, true, ev.Delta.Thinking) {
					return
				}
			case "signature_delta":
				blk.signature.WriteString(ev.Delta.Signature)
			case "text_delta":
				blk.text.WriteString(ev.Delta.Text)
				if !emitStreamPartial(meta, yield, false, ev.Delta.Text) {
					return
				}
			case "input_json_delta":
				blk.jsonArgs.WriteString(ev.Delta.PartialJSON)
			}
		case "message_delta":
			if ev.Delta.StopReason != "" {
				stopReason = ev.Delta.StopReason
			}
			if ev.Usage.OutputTokens > 0 {
				outTokens = ev.Usage.OutputTokens
			}
		}
	}
	if err := scanner.Err(); err != nil {
		yield(nil, fmt.Errorf("erro de leitura no stream Anthropic: %w", err))
		return
	}
	modelVer := firstNonEmpty(modelVersion, a.modelID)
	finalResp := buildModelLLMResponseWithCache(modelVer, mapAnthropicStopReason(stopReason), finalizeAnthropicBlocks(blocks), inTokens, outTokens, inTokens+outTokens, cachedTokens)
	updateMetaFromResponse(meta, "anthropic", modelVer, finalResp)
	yield(finalResp, nil)
}

func finalizeAnthropicBlocks(blocks map[int]*anthropicStreamBlock) []*genai.Part {
	var parts []*genai.Part
	for _, idx := range sortedMapIndices(blocks) {
		blk := blocks[idx]
		switch blk.blockType {
		case "thinking":
			if blk.text.Len() > 0 {
				parts = append(parts, &genai.Part{Text: blk.text.String(), Thought: true, ThoughtSignature: []byte(blk.signature.String())})
			}
		case "text":
			if blk.text.Len() > 0 {
				parts = append(parts, &genai.Part{Text: blk.text.String()})
			}
		case "tool_use":
			parts = append(parts, &genai.Part{FunctionCall: &genai.FunctionCall{
				ID:   blk.id,
				Name: blk.name,
				Args: unmarshalToolArgs(blk.jsonArgs.String()),
			}})
		}
	}
	return parts
}

func mapAnthropicStopReason(reason string) genai.FinishReason {
	if reason == "max_tokens" {
		return genai.FinishReasonMaxTokens
	}
	return genai.FinishReasonStop
}
