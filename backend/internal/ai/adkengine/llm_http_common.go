package adkengine

import (
	"bufio"
	"encoding/json"
	"io"
	"sort"
	"strings"

	"google.golang.org/adk/v2/model"
	"google.golang.org/genai"
)

const (
	sseScannerInitBuf = 64 * 1024
	sseScannerMaxBuf  = 4 * 1024 * 1024
)

func newSSEScanner(body io.Reader) *bufio.Scanner {
	scanner := bufio.NewScanner(body)
	scanner.Buffer(make([]byte, 0, sseScannerInitBuf), sseScannerMaxBuf)
	return scanner
}

func buildModelLLMResponse(modelVer string, finish genai.FinishReason, parts []*genai.Part, inTok, outTok, totalTok int) *model.LLMResponse {
	return buildModelLLMResponseWithCache(modelVer, finish, parts, inTok, outTok, totalTok, 0)
}

func buildModelLLMResponseWithCache(modelVer string, finish genai.FinishReason, parts []*genai.Part, inTok, outTok, totalTok, cachedTok int) *model.LLMResponse {
	if totalTok == 0 {
		totalTok = inTok + outTok
	}
	return &model.LLMResponse{
		ModelVersion: modelVer,
		TurnComplete: true,
		FinishReason: finish,
		Content:      &genai.Content{Role: genai.RoleModel, Parts: parts},
		UsageMetadata: &genai.GenerateContentResponseUsageMetadata{
			PromptTokenCount:        int32(inTok),
			CachedContentTokenCount: int32(cachedTok),
			CandidatesTokenCount:    int32(outTok),
			TotalTokenCount:         int32(totalTok),
		},
	}
}

func sortedMapIndices[V any](m map[int]V) []int {
	indices := make([]int, 0, len(m))
	for idx := range m {
		indices = append(indices, idx)
	}
	sort.Ints(indices)
	return indices
}

func unmarshalToolArgs(raw string) map[string]any {
	argsMap := map[string]any{}
	if trimmed := strings.TrimSpace(raw); trimmed != "" {
		_ = json.Unmarshal([]byte(trimmed), &argsMap)
	}
	return argsMap
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if v != "" {
			return v
		}
	}
	return ""
}
