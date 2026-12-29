package routines

import (
	"context"
	"strings"
	"time"

	"golang.org/x/sync/singleflight"

	"github.com/andrevmp/vito/backend/internal/platform/cache"
)

const (
	defaultAppCacheMaxEntries = 256
	defaultAppCacheTTL        = 10 * time.Minute
	defaultAppRefreshTimeout  = 10 * time.Second
)

// AppConnectionRefresher permite atualizar ou invalidar o cache de apps conectados.
type AppConnectionRefresher interface {
	RefreshApps(ctx context.Context, userID string) map[string]bool
	Invalidate(userID string)
}

// AppConnectionCache combina checagem local imediata com cache BoundedTTL e
// atualização remota assíncrona deduplicada via singleflight.
type AppConnectionCache struct {
	local  AppConnectionChecker
	remote AppConnectionChecker
	cache  *cache.BoundedTTL[string, map[string]bool]
	sf     singleflight.Group
}

// NewAppConnectionCache cria um cache de conexões de apps limitado a 256 usuários.
func NewAppConnectionCache(localChecker, remoteChecker AppConnectionChecker, ttl time.Duration) *AppConnectionCache {
	if ttl <= 0 {
		ttl = defaultAppCacheTTL
	}
	return &AppConnectionCache{
		local:  localChecker,
		remote: remoteChecker,
		cache:  cache.NewBoundedTTL[string, map[string]bool](defaultAppCacheMaxEntries, ttl),
	}
}

// ConnectedApps retorna o mapa em cache imediatamente se válido. Caso contrário,
// retorna o resultado local imediato e dispara refresh remoto em background sem bloquear.
func (c *AppConnectionCache) ConnectedApps(ctx context.Context, userID string) map[string]bool {
	userID = strings.TrimSpace(userID)
	if userID == "" {
		return c.callChecker(ctx, c.local, "")
	}
	if cached, ok := c.cache.Get(userID); ok {
		return cloneBoolMap(cached)
	}
	local := c.callChecker(ctx, c.local, userID)
	if c.remote != nil {
		go func(uid string) {
			bgCtx, cancel := context.WithTimeout(context.Background(), defaultAppRefreshTimeout)
			defer cancel()
			c.refreshRemote(bgCtx, uid)
		}(userID)
	}
	return local
}

// RefreshApps atualiza o cache de forma síncrona deduplicada via singleflight.
func (c *AppConnectionCache) RefreshApps(ctx context.Context, userID string) map[string]bool {
	userID = strings.TrimSpace(userID)
	if userID == "" {
		return c.callChecker(ctx, c.local, "")
	}
	return c.refreshRemote(ctx, userID)
}

// Invalidate remove a entrada de cache do usuário.
func (c *AppConnectionCache) Invalidate(userID string) {
	userID = strings.TrimSpace(userID)
	if userID == "" {
		return
	}
	c.cache.Delete(userID)
}

func (c *AppConnectionCache) refreshRemote(ctx context.Context, userID string) map[string]bool {
	v, _, _ := c.sf.Do(userID, func() (any, error) {
		merged := c.callChecker(ctx, c.local, userID)
		if c.remote != nil {
			for k, connected := range c.remote.ConnectedApps(ctx, userID) {
				if connected {
					merged[k] = true
				}
			}
		}
		c.cache.Set(userID, merged)
		return merged, nil
	})
	if m, ok := v.(map[string]bool); ok {
		return cloneBoolMap(m)
	}
	return map[string]bool{}
}

func (c *AppConnectionCache) callChecker(ctx context.Context, checker AppConnectionChecker, userID string) map[string]bool {
	out := make(map[string]bool)
	if checker == nil {
		return out
	}
	for k, v := range checker.ConnectedApps(ctx, userID) {
		if v {
			out[k] = true
		}
	}
	return out
}

func cloneBoolMap(src map[string]bool) map[string]bool {
	out := make(map[string]bool, len(src))
	for k, v := range src {
		if v {
			out[k] = true
		}
	}
	return out
}
