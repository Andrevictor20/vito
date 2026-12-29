import type { Space } from '../collaborations/services/collaborationsApi';
import { resolveSpaceTitle } from '../collaborations/services/collaborationsTypes';

export type ArtifactCategory = 'presentation' | 'page' | 'guide' | 'code';

export interface ArtifactEntry {
  space: Space;
  id: string;
  slug: string;
  title: string;
  kindRaw: string;
  category: ArtifactCategory;
  categoryLabel: string;
  code: string;
  description: string;
  slides: string[];
  previewTag: string;
  previewHeadline: string;
  previewExcerpt: string;
  shareLabel: string;
  metaLabel: string;
  isHtmlRenderable: boolean;
}

function splitSlides(rawCode: string, parsedSlides?: unknown): string[] {
  if (Array.isArray(parsedSlides) && parsedSlides.length > 0) {
    return parsedSlides.map((s) => {
      if (Array.isArray(s)) return s.map(String).join('\n\n');
      if (s && typeof s === 'object') {
        const obj = s as Record<string, unknown>;
        return [obj.title || obj.heading, obj.body || obj.content || obj.text]
          .filter(Boolean)
          .map(String)
          .join('\n\n');
      }
      return String(s ?? '');
    }).filter(Boolean);
  }
  const trimmed = (rawCode || '').trim();
  if (!trimmed) return [];
  const isFullHtmlDoc = /<!doctype\s+html/i.test(trimmed) || /<html[\s>]/i.test(trimmed);
  if (isFullHtmlDoc) {
    return [trimmed];
  }
  const bySection = trimmed
    .split(/(?=<section[\s>])|\n---\n/i)
    .map((s) => s.replace(/^---\s*$/gm, '').trim())
    .filter(Boolean);
  return bySection.length > 0 ? bySection : [trimmed];
}

function stripTags(input: string): string {
  return input
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractHeadlineAndExcerpt(
  title: string,
  firstSlide: string,
  description: string
): { headline: string; excerpt: string } {
  if (!firstSlide) {
    return {
      headline: title,
      excerpt: description || 'Toque para visualizar o artefato completo.',
    };
  }
  const hMatch = firstSlide.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i);
  if (hMatch) {
    const headline = stripTags(hMatch[1]) || title;
    const withoutH = firstSlide.replace(hMatch[0], '');
    const pMatch = withoutH.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
    const excerpt = pMatch ? stripTags(pMatch[1]) : stripTags(withoutH);
    return {
      headline,
      excerpt: excerpt.slice(0, 140) || description || 'Visualização interativa pronta.',
    };
  }
  const lines = firstSlide
    .split(/\n+/)
    .map((l) => l.replace(/^#+\s*/, '').trim())
    .filter(Boolean);
  const headline = stripTags(lines[0] || title) || title;
  const excerpt = stripTags(lines.slice(1).join(' ') || description).slice(0, 140);
  return {
    headline,
    excerpt: excerpt || 'Visualização interativa pronta.',
  };
}

export function parseArtifactEntry(sp: Space): ArtifactEntry {
  let state: Record<string, unknown> = {};
  try {
    state = JSON.parse(sp.state_json || '{}') as Record<string, unknown>;
  } catch {
    state = {};
  }

  const code = String(sp.artifact_code || state.artifact_code || state.code || '').trim();
  const kindRaw = String(state.artifact_kind || state.kind || 'html').toLowerCase();
  const description = String(state.description || '').trim();
  const title = resolveSpaceTitle(sp);
  const slides = splitSlides(code, state.slides);
  const titleLower = title.toLowerCase();

  let category: ArtifactCategory = 'page';
  let categoryLabel = 'Página';
  if (kindRaw === 'svg') {
    category = 'page';
    categoryLabel = 'SVG';
  } else if (
    slides.length > 1 ||
    kindRaw.includes('slide') ||
    kindRaw.includes('pres') ||
    titleLower.includes('apresenta') ||
    titleLower.includes('deck') ||
    titleLower.includes('slide')
  ) {
    category = 'presentation';
    categoryLabel = 'Apresentação';
  } else if (
    kindRaw === 'markdown' ||
    kindRaw === 'md' ||
    kindRaw.includes('guide') ||
    titleLower.includes('guia') ||
    titleLower.includes('roteiro')
  ) {
    category = 'guide';
    categoryLabel = 'Guia';
  } else if (kindRaw === 'html' || /<(html|div|section|svg|main|article)/i.test(code)) {
    category = 'page';
    categoryLabel = 'Página';
  } else {
    category = 'code';
    categoryLabel = 'Código';
  }

  const firstSlide = slides[0] || code;
  const { headline, excerpt } = extractHeadlineAndExcerpt(title, firstSlide, description);
  const membersCount = sp.members?.length ?? 1;
  const isShared = sp.visibility !== 'private' || membersCount > 1;
  const shareLabel = isShared ? `${membersCount} participante(s)` : 'Só você';
  const slidesPart = slides.length > 1 ? `${slides.length} slides` : categoryLabel;

  return {
    space: sp,
    id: sp.id,
    slug: sp.slug,
    title,
    kindRaw,
    category,
    categoryLabel,
    code,
    description,
    slides,
    previewTag: String(state.tag || categoryLabel),
    previewHeadline: headline,
    previewExcerpt: excerpt,
    shareLabel,
    metaLabel: `${slidesPart} · ${shareLabel}`,
    isHtmlRenderable: Boolean(code) && (kindRaw === 'html' || kindRaw === 'svg' || /<[a-z][\s\S]*>/i.test(code)),
  };
}

export function buildArtifactPreviewDoc(
  entry: ArtifactEntry,
  palette: { bg: string; ink: string; muted: string; accent: string }
): string {
  const first = entry.slides[0] || entry.code;
  if (entry.isHtmlRenderable) {
    if (/<html[\s>]/i.test(first) || /<!doctype html/i.test(first)) {
      return first;
    }
    if (entry.kindRaw === 'svg') {
      return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;display:flex;align-items:center;justify-content:center;background:${palette.bg};overflow:hidden}svg{max-width:92%;max-height:92%}</style></head><body>${first}</body></html>`;
    }
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;padding:16px;background:${palette.bg};color:${palette.ink};font-family:Inter,system-ui,sans-serif;overflow:hidden}h1,h2,h3{margin:0 0 8px;line-height:1.2}p{margin:0;color:${palette.muted};font-size:14px;line-height:1.45}</style></head><body>${first}</body></html>`;
  }

  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:18px;box-sizing:border-box;background:${palette.bg};color:${palette.ink};font-family:Inter,system-ui,sans-serif}.tag{color:${palette.accent};font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;margin-bottom:8px}h3{margin:0 0 6px;font-size:19px;font-weight:700;line-height:1.2}p{margin:0;font-size:13px;line-height:1.45;color:${palette.muted};max-width:300px}</style></head><body><div class="tag">${esc(entry.previewTag)}</div><h3>${esc(entry.previewHeadline)}</h3><p>${esc(entry.previewExcerpt)}</p></body></html>`;
}
