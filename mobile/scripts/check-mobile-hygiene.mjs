#!/usr/bin/env node
/**
 * check-mobile-hygiene.mjs — Gate leve de higiene do Plano 08 (mobile/src/).
 * Uso: node scripts/check-mobile-hygiene.mjs [--strict]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.resolve(__dirname, '../src');
const strict = process.argv.includes('--strict');
const HEX_RE = /#[0-9a-fA-F]{3,8}\b/g;

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const files = walk(srcRoot);
const gods = [];
let hexInFeatures = 0;
let panResponder = 0;
let nativeModals = 0;
let rnAnimated = 0;
let consoleLogs = 0;

for (const fp of files) {
  if (fp.includes('__tests__') || /\.(test|spec)\.(ts|tsx)$/.test(fp)) continue;
  const rel = path.relative(srcRoot, fp);
  const text = fs.readFileSync(fp, 'utf8');
  const lines = text.split('\n').length;
  if (lines > 450) gods.push({ rel, lines });
  if (rel.startsWith('features/')) {
    const m = text.match(HEX_RE);
    if (m) hexInFeatures += m.length;
  }
  panResponder += (text.match(/\bPanResponder\b/g) || []).length;
  nativeModals += (text.match(/<Modal\b/g) || []).length;
  rnAnimated += (text.match(/\bAnimated\./g) || []).length;
  if (rel !== 'utils/logger.ts') {
    consoleLogs += (text.match(/\bconsole\.log\b/g) || []).length;
  }
}

gods.sort((a, b) => b.lines - a.lines);
console.log(
  JSON.stringify(
    {
      godsOver450: gods.length,
      hexInFeatures,
      panResponder,
      nativeModals,
      rnAnimated,
      consoleLogs,
      topGods: gods.slice(0, 10),
    },
    null,
    2
  )
);

if (strict && (gods.length > 0 || consoleLogs > 0)) {
  process.exit(1);
}
