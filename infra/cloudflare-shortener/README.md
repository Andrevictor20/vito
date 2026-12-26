# Cloudflare Shortener (Workers + KV)

Provedor principal de encurtamento de links do Vito (`service.ChainedLinkShortener`), com **Short.io** apenas como fallback.

## Limites do plano Free
- Workers: 100.000 requisições/dia (10 ms CPU/req)
- Workers KV: 100.000 leituras/dia, 1.000 gravações/dia, 1 GB

## Endpoints do Worker (`src/index.ts`)
- `POST /api/shorten` (`Authorization: Bearer <SHORTENER_TOKEN>`, `{ "key", "target_url" }`) → grava no `LINKS_KV` e retorna `{ "short_url", "key" }`.
- `GET /<key>` → redireciona `302` direto da edge.
- `GET /healthz` → `200 ok`.

## Variáveis no backend do Pi
```env
CLOUDFLARE_SHORTENER_URL=https://go.rasppi.cloud
CLOUDFLARE_SHORTENER_TOKEN=<mesmo-token-do-worker>
# Fallback opcional:
SHORTIO_API_KEY=...
SHORTIO_DOMAIN=...
```

Se `CLOUDFLARE_SHORTENER_URL`/`TOKEN` não estiverem configuradas ou falharem/derem timeout (3s), o Vito cai automaticamente no **Short.io** e, se este também não estiver disponível, devolve a URL direta `https://vito.rasppi.cloud/s/<slug>`.
