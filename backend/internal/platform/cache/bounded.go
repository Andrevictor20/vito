package cache

import (
	"container/list"
	"sync"
	"time"
)

type entry[K comparable, V any] struct {
	key       K
	val       V
	expiresAt time.Time
}

// BoundedTTL é um cache genérico LRU + TTL com teto rígido de entradas,
// projetado para evitar vazamento de memória em ambientes com pouca RAM (256 MiB).
type BoundedTTL[K comparable, V any] struct {
	mu         sync.Mutex
	maxEntries int
	defaultTTL time.Duration
	ll         *list.List
	items      map[K]*list.Element
	now        func() time.Time
}

// NewBoundedTTL cria um cache LRU+TTL limitado a maxEntries (mínimo 1).
func NewBoundedTTL[K comparable, V any](maxEntries int, defaultTTL time.Duration) *BoundedTTL[K, V] {
	if maxEntries <= 0 {
		maxEntries = 1
	}
	return &BoundedTTL[K, V]{
		maxEntries: maxEntries,
		defaultTTL: defaultTTL,
		ll:         list.New(),
		items:      make(map[K]*list.Element),
		now:        time.Now,
	}
}

// Get retorna o valor associado a key se presente e não expirado.
func (c *BoundedTTL[K, V]) Get(key K) (V, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()

	var zero V
	el, ok := c.items[key]
	if !ok {
		return zero, false
	}
	ent := el.Value.(*entry[K, V])
	if !ent.expiresAt.IsZero() && c.now().After(ent.expiresAt) {
		c.removeElement(el)
		return zero, false
	}
	c.ll.MoveToFront(el)
	return ent.val, true
}

// Set armazena key/val usando o TTL padrão do cache.
func (c *BoundedTTL[K, V]) Set(key K, val V) {
	c.SetWithTTL(key, val, c.defaultTTL)
}

// SetWithTTL armazena key/val com TTL específico e despeja o item LRU se atingir o limite.
func (c *BoundedTTL[K, V]) SetWithTTL(key K, val V, ttl time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()

	var exp time.Time
	if ttl > 0 {
		exp = c.now().Add(ttl)
	}

	if el, ok := c.items[key]; ok {
		ent := el.Value.(*entry[K, V])
		ent.val = val
		ent.expiresAt = exp
		c.ll.MoveToFront(el)
		return
	}

	if c.ll.Len() >= c.maxEntries {
		c.evictOldest()
	}

	el := c.ll.PushFront(&entry[K, V]{
		key:       key,
		val:       val,
		expiresAt: exp,
	})
	c.items[key] = el
}

// Delete remove explicitamente a chave do cache.
func (c *BoundedTTL[K, V]) Delete(key K) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if el, ok := c.items[key]; ok {
		c.removeElement(el)
	}
}

// Len retorna a quantidade atual de entradas no cache.
func (c *BoundedTTL[K, V]) Len() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.ll.Len()
}

// PurgeExpired remove todas as entradas expiradas e retorna quantas foram removidas.
func (c *BoundedTTL[K, V]) PurgeExpired() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.now()
	removed := 0
	for el := c.ll.Back(); el != nil; {
		prev := el.Prev()
		ent := el.Value.(*entry[K, V])
		if !ent.expiresAt.IsZero() && now.After(ent.expiresAt) {
			c.removeElement(el)
			removed++
		}
		el = prev
	}
	return removed
}

// Clear remove todas as entradas.
func (c *BoundedTTL[K, V]) Clear() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.ll.Init()
	clear(c.items)
}

func (c *BoundedTTL[K, V]) evictOldest() {
	if back := c.ll.Back(); back != nil {
		c.removeElement(back)
	}
}

func (c *BoundedTTL[K, V]) removeElement(el *list.Element) {
	ent := el.Value.(*entry[K, V])
	delete(c.items, ent.key)
	c.ll.Remove(el)
}
