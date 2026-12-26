import { CLOUDFLARE_SERVER_URL } from '../services/api/client';

/**
 * URL pública canônica usada para compartilhar colaborações (/s/{slug}) e
 * perfis públicos (/@{handle}), centralizada para evitar hardcodes espalhados.
 */
export const PUBLIC_WEB_BASE_URL: string = (
  process.env.EXPO_PUBLIC_WEB_BASE_URL ||
  process.env.EXPO_PUBLIC_API_URL ||
  CLOUDFLARE_SERVER_URL
).replace(/\/+$/, '');

export function buildPublicSpaceUrl(slug: string): string {
  return `${PUBLIC_WEB_BASE_URL}/s/${encodeURIComponent(slug)}`;
}

export function buildPublicHandleUrl(handle: string): string {
  const clean = handle.replace(/^@+/, '').trim();
  return `${PUBLIC_WEB_BASE_URL}/@${encodeURIComponent(clean)}`;
}
