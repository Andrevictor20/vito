package repository

import (
	"container/list"
	"sync"
)

const defaultMemoryVecLRUCap = 2000

type vecCacheKey struct {
	userID   string
	memoryID string
}

type vecCacheEntry struct {
	key vecCacheKey
	vec []float32
}

// memoryVectorLRU mantém um cache LRU thread-safe de vetores float32 decodificados
// com teto global (default 2.000 entradas ≈ ~2 MB para 256d na Raspberry Pi).
type memoryVectorLRU struct {
	mu      sync.Mutex
	cap     int
	order   *list.List
	items   map[vecCacheKey]*list.Element
	byUser  map[string]map[vecCacheKey]struct{}
	userHit map[string]bool
}

func newMemoryVectorLRU(maxEntries int) *memoryVectorLRU {
	if maxEntries <= 0 {
		maxEntries = defaultMemoryVecLRUCap
	}
	return &memoryVectorLRU{
		cap:     maxEntries,
		order:   list.New(),
		items:   make(map[vecCacheKey]*list.Element),
		byUser:  make(map[string]map[vecCacheKey]struct{}),
		userHit: make(map[string]bool),
	}
}

func (c *memoryVectorLRU) GetUser(userID string) (map[string][]float32, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if !c.userHit[userID] {
		return nil, false
	}
	keys := c.byUser[userID]
	out := make(map[string][]float32, len(keys))
	for k := range keys {
		if el, ok := c.items[k]; ok {
			c.order.MoveToFront(el)
			out[k.memoryID] = el.Value.(*vecCacheEntry).vec
		}
	}
	return out, true
}

func (c *memoryVectorLRU) PutUser(userID string, vecs map[string][]float32) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.invalidateUserLocked(userID)
	for memID, vec := range vecs {
		if len(vec) == 0 {
			continue
		}
		c.putLocked(vecCacheKey{userID: userID, memoryID: memID}, vec)
	}
	if len(vecs) <= c.cap {
		c.userHit[userID] = true
	}
}

func (c *memoryVectorLRU) InvalidateUser(userID string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.invalidateUserLocked(userID)
}

func (c *memoryVectorLRU) Len() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.order.Len()
}

func (c *memoryVectorLRU) putLocked(key vecCacheKey, vec []float32) {
	if el, ok := c.items[key]; ok {
		el.Value.(*vecCacheEntry).vec = vec
		c.order.MoveToFront(el)
		return
	}
	for c.order.Len() >= c.cap {
		oldest := c.order.Back()
		if oldest == nil {
			break
		}
		entry := oldest.Value.(*vecCacheEntry)
		c.order.Remove(oldest)
		delete(c.items, entry.key)
		if uk := c.byUser[entry.key.userID]; uk != nil {
			delete(uk, entry.key)
			if len(uk) == 0 {
				delete(c.byUser, entry.key.userID)
			}
		}
		delete(c.userHit, entry.key.userID)
	}
	el := c.order.PushFront(&vecCacheEntry{key: key, vec: vec})
	c.items[key] = el
	if c.byUser[key.userID] == nil {
		c.byUser[key.userID] = make(map[vecCacheKey]struct{})
	}
	c.byUser[key.userID][key] = struct{}{}
}

func (c *memoryVectorLRU) invalidateUserLocked(userID string) {
	delete(c.userHit, userID)
	keys := c.byUser[userID]
	for k := range keys {
		if el, ok := c.items[k]; ok {
			c.order.Remove(el)
			delete(c.items, k)
		}
	}
	delete(c.byUser, userID)
}
