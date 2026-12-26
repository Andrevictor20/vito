export interface Env {
  LINKS_KV: KVNamespace;
  SHORTENER_TOKEN: string;
}

const VALID_KEY = /^[a-zA-Z0-9_-]{2,64}$/;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Endpoint interno usado pelo backend Go do Vito para registrar links curtos no KV.
    if (request.method === 'POST' && url.pathname === '/api/shorten') {
      const auth = request.headers.get('Authorization') || '';
      if (!env.SHORTENER_TOKEN || auth !== `Bearer ${env.SHORTENER_TOKEN}`) {
        return new Response(JSON.stringify({ error: 'unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const body = (await request.json().catch(() => ({}))) as { key?: string; target_url?: string };
      const key = (body.key || '').trim();
      const targetURL = (body.target_url || '').trim();
      if (!VALID_KEY.test(key) || !/^https?:\/\//.test(targetURL)) {
        return new Response(JSON.stringify({ error: 'invalid key or target_url' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      await env.LINKS_KV.put(key, targetURL);
      return new Response(JSON.stringify({ short_url: `${url.origin}/${key}`, key }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.pathname === '/healthz') {
      return new Response('ok', { status: 200 });
    }

    // Redirecionamento 302 ultrarrápido direto da edge.
    const slug = url.pathname.replace(/^\/+/, '').trim();
    if (!VALID_KEY.test(slug)) {
      return new Response('Not found', { status: 404 });
    }
    const dest = await env.LINKS_KV.get(slug);
    if (!dest) {
      return new Response('Link não encontrado', { status: 404 });
    }
    return Response.redirect(dest, 302);
  },
};
