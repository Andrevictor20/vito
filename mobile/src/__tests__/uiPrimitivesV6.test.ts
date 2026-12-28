import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const SRC_ROOT = path.resolve(__dirname, '..');

function readRel(relPath: string): string {
  return fs.readFileSync(path.join(SRC_ROOT, relPath), 'utf8');
}

function listTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
      out.push(...listTsFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const REQUIRED_ICONS = [
  'expand-more',
  'expand-less',
  'account-circle',
  'arrow-downward',
  'call-split',
  'checklist',
  'control-point-duplicate',
  'delete',
  'file',
  'hub',
  'label',
  'mark-email-unread',
  'payments',
  'person',
  'person-outline',
  'replay',
  'table-chart',
  'update',
  'videocam',
];

function extractProtoIconKeys(source: string): Set<string> {
  const match = source.match(/const PATHS:\s*Record<string,\s*string\[\]>\s*=\s*\{([\s\S]*?)\n\}/);
  assert.ok(match, 'PATHS map não encontrado em ProtoUiIcons.tsx');
  const keys = new Set<string>();
  const re = /^\s*(?:'([^']+)'|([a-zA-Z0-9_-]+))\s*:/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(match[1])) !== null) {
    keys.add(m[1] ?? m[2]);
  }
  return keys;
}

test('ProtoUiIcons contém todos os 19 ícones ausentes solicitados', () => {
  const src = readRel('icons/ProtoUiIcons.tsx');
  const keys = extractProtoIconKeys(src);
  const missing = REQUIRED_ICONS.filter((name) => !keys.has(name));
  assert.deepEqual(missing, []);
});

test('zero ícones órfãos referenciados via ProtoUiIcon em mobile/src/', () => {
  const src = readRel('icons/ProtoUiIcons.tsx');
  const keys = extractProtoIconKeys(src);
  const orphans: string[] = [];
  const usageRe = /<ProtoUiIcon\s+[^>]*name="([^"]+)"/g;

  for (const file of listTsFiles(SRC_ROOT)) {
    const content = fs.readFileSync(file, 'utf8');
    let m: RegExpExecArray | null;
    while ((m = usageRe.exec(content)) !== null) {
      const iconName = m[1];
      if (!keys.has(iconName)) {
        orphans.push(`${path.relative(SRC_ROOT, file)}: ${iconName}`);
      }
    }
  }
  assert.deepEqual(orphans, []);
});

test('VitoOrgControl suporta variant segmented e underline com withSpring', () => {
  const src = readRel('components/ui/VitoOrgControl.tsx');
  assert.match(src, /variant = 'underline'/);
  assert.match(src, /if \(variant === 'segmented'\)/);
  assert.match(src, /colors\.surfaceContainerHigh/);
  assert.match(src, /withSpring/);
  assert.match(src, /showCheck/);
});

test('VitoSwipeRow, VitoMorphLoading e VitoWavyBar estão exportados em ui/index.ts', () => {
  const indexSrc = readRel('components/ui/index.ts');
  assert.match(indexSrc, /VitoSwipeRow/);
  assert.match(indexSrc, /VitoMorphLoading/);
  assert.match(indexSrc, /VitoWavyBar/);

  const swipeSrc = readRel('components/ui/VitoSwipeRow.tsx');
  assert.match(swipeSrc, /Gesture\.Pan\(\)/);
  assert.match(swipeSrc, /Concluir/);
  assert.match(swipeSrc, /Adiar/);
  assert.match(swipeSrc, /Platform\.OS === 'web'/);

  const morphSrc = readRel('components/ui/VitoMorphLoading.tsx');
  assert.match(morphSrc, /export const VitoMorphLoading/);
  assert.match(morphSrc, /export const VitoWavyBar/);
  assert.match(morphSrc, /useReduceMotion/);
  assert.ok(morphSrc.split('\n').length <= 300);
});

test('VitoSwitch, VitoFabMenu e VitoDialog não usam Animated legado do react-native', () => {
  for (const rel of [
    'components/ui/VitoSwitch.tsx',
    'components/ui/VitoFabMenu.tsx',
    'components/ui/VitoDialog.tsx',
  ]) {
    const src = readRel(rel);
    assert.match(src, /from 'react-native-reanimated'/);
    const rnImport = src.match(/import\s*\{([\s\S]*?)\}\s*from\s*'react-native'/);
    assert.doesNotMatch(rnImport?.[1] ?? '', /\bAnimated\b/);
  }
});
