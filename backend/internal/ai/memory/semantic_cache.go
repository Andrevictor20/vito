package memory

import (
	"context"
	"strings"
	"sync"
	"time"

	"github.com/andrevmp/vito/backend/internal/ai/minilaya"
	"github.com/andrevmp/vito/backend/internal/repository"
)

const (
	// MiniLayaEmbeddingModelID versiona os vetores 256d locais em memory_embeddings (ML-03).
	MiniLayaEmbeddingModelID       = "minilaya-256d-v1"
	DefaultSemanticCacheThreshold  = float32(0.94)
	defaultSemanticCacheTTL        = 15 * time.Minute
	defaultSemanticCacheMaxEntries = 256
)

// NewMiniLayaEmbedder adapta o Mini-Laya Go (256d local, 0ms rede) como EmbedderFunc do SQLiteMemoryService.
func NewMiniLayaEmbedder(eng minilaya.DecisionEngine) repository.EmbedderFunc {
	return func(ctx context.Context, text string) ([]float32, error) {
		if eng != nil && eng.Ready() {
			return eng.Embed(text), nil
		}
		return DefaultSemanticEmbedder(ctx, text)
	}
}

type cacheEntry struct {
	userID    string
	vec       []float32
	response  string
	expiresAt time.Time
}

// SemanticCache armazena respostas recentes indexadas pelos embeddings 256d locais do Mini-Laya.
type SemanticCache struct {
	mu        sync.RWMutex
	engine    minilaya.DecisionEngine
	threshold float32
	ttl       time.Duration
	maxItems  int
	entries   []cacheEntry
}

// NewSemanticCache instancia o cache semântico local de respostas.
func NewSemanticCache(eng minilaya.DecisionEngine, threshold float32, ttl time.Duration, maxItems int) *SemanticCache {
	if threshold <= 0 {
		threshold = DefaultSemanticCacheThreshold
	}
	if ttl <= 0 {
		ttl = defaultSemanticCacheTTL
	}
	if maxItems <= 0 {
		maxItems = defaultSemanticCacheMaxEntries
	}
	return &SemanticCache{
		engine:    eng,
		threshold: threshold,
		ttl:       ttl,
		maxItems:  maxItems,
	}
}

// Put registra uma resposta em cache associada ao embedding 256d da consulta.
func (c *SemanticCache) Put(userID, query, response string) {
	if c == nil || c.engine == nil || !c.engine.Ready() {
		return
	}
	if strings.TrimSpace(query) == "" || strings.TrimSpace(response) == "" {
		return
	}
	vec := c.engine.Embed(query)
	now := time.Now()

	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.entries) >= c.maxItems {
		c.entries = c.entries[1:]
	}
	c.entries = append(c.entries, cacheEntry{
		userID:    userID,
		vec:       vec,
		response:  response,
		expiresAt: now.Add(c.ttl),
	})
}

// Lookup procura resposta semanticamente equivalente (cosseno >= threshold) dentro do TTL para o usuário.
func (c *SemanticCache) Lookup(userID, query string) (string, float32, bool) {
	if c == nil || c.engine == nil || !c.engine.Ready() || strings.TrimSpace(query) == "" {
		return "", 0, false
	}
	qVec := c.engine.Embed(query)
	now := time.Now()

	c.mu.RLock()
	defer c.mu.RUnlock()

	var bestResp string
	var bestSim float32
	for _, item := range c.entries {
		if item.userID != userID || now.After(item.expiresAt) {
			continue
		}
		sim := minilaya.CosineSimilarity(qVec, item.vec)
		if sim >= c.threshold && sim > bestSim {
			bestSim = sim
			bestResp = item.response
		}
	}
	if bestSim >= c.threshold {
		return bestResp, bestSim, true
	}
	return "", 0, false
}
