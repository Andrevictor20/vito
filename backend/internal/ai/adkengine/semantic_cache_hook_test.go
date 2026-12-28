package adkengine

import (
	"testing"
	"time"

	"github.com/andrevmp/vito/backend/internal/ai/minilaya"
	"github.com/andrevmp/vito/backend/internal/domain"
)

type readyStubMiniLaya struct{}

func (readyStubMiniLaya) Ready() bool { return true }
func (readyStubMiniLaya) Embed(text string) []float32 {
	vec := make([]float32, 256)
	vec[0] = 1
	return vec
}
func (readyStubMiniLaya) Choose(task, text string, meta minilaya.MetaFeatures) minilaya.ChoiceResult {
	return minilaya.ChoiceResult{}
}
func (readyStubMiniLaya) Score(task, text string, meta minilaya.MetaFeatures) (float32, float32) {
	return 0, 0
}
func (readyStubMiniLaya) Decide(task, text string, meta minilaya.MetaFeatures) (bool, float32) {
	return false, 0
}
func (readyStubMiniLaya) DecideIn(headName, task, text string, meta minilaya.MetaFeatures) (bool, float32) {
	return false, 0
}

func TestSemanticCacheHook_LookupAndActionBypass(t *testing.T) {
	cache := buildMiniLayaSemanticCache(readyStubMiniLaya{})
	if cache == nil {
		t.Fatal("esperava SemanticCache inicializado quando MiniLaya está pronto")
	}

	reqRead := domain.UnifiedAssistantRequest{UserID: "u1", Message: "O que você lembra sobre meu café preferido?"}
	storeSemanticCacheIfSafe(cache, reqRead, "Você prefere café sem açúcar.", nil, false)

	resp, hit := trySemanticCacheHit(cache, reqRead, "th1", "tu1", time.Now(), nil)
	if !hit || resp == nil || resp.ModelUsed != "minilaya-semantic-cache" {
		t.Fatalf("esperava cache hit para pergunta de leitura, hit=%v resp=%+v", hit, resp)
	}

	reqAction := domain.UnifiedAssistantRequest{UserID: "u1", Message: "Cria uma tarefa para comprar café"}
	if _, actionHit := trySemanticCacheHit(cache, reqAction, "th1", "tu2", time.Now(), nil); actionHit {
		t.Fatalf("ações de escrita nunca devem acertar o cache semântico")
	}

	reqGmail := domain.UnifiedAssistantRequest{UserID: "u1", Message: "resume meus 3 últimos e-mails recebidos no Gmail"}
	storeSemanticCacheIfSafe(cache, reqGmail, "Olá, tudo bem?", nil, false)
	if _, gmailHit := trySemanticCacheHit(cache, reqGmail, "th1", "tu3", time.Now(), nil); gmailHit {
		t.Fatalf("consultas de integrações externas nunca devem acertar o cache semântico")
	}

	cacheShort := buildMiniLayaSemanticCache(readyStubMiniLaya{})
	reqShort := domain.UnifiedAssistantRequest{UserID: "u1", Message: "qual a sua opinião sobre rotina matinal?"}
	storeSemanticCacheIfSafe(cacheShort, reqShort, "Olá, tudo bem?", nil, false)
	if _, shortHit := trySemanticCacheHit(cacheShort, reqShort, "th1", "tu4", time.Now(), nil); shortHit {
		t.Fatalf("respostas curtas/genéricas (< 20 chars) nunca devem ser salvas no cache semântico")
	}

	reqThinkMore := domain.UnifiedAssistantRequest{UserID: "u1", Message: reqRead.Message, EffortOverride: "high"}
	if _, highHit := trySemanticCacheHit(cache, reqThinkMore, "th1", "tu3", time.Now(), nil); highHit {
		t.Fatalf("modo Pensar mais (effort=high) deve ignorar o cache semântico")
	}
}
