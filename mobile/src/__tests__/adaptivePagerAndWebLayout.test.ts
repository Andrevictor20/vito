import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const readSrc = (relPath: string): string =>
  fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');

describe('Lote 1A — AdaptivePager, VitoArea, VitoSheet, Mascot SVG Web e TextInput', () => {
  it('AdaptivePager sincroniza widthSV com useWindowDimensions e desabilita Pan no web', () => {
    const src = readSrc('components/common/AdaptivePager.tsx');
    assert.ok(src.includes('useWindowDimensions'));
    assert.ok(src.includes('widthSV.value = windowWidth'));
    assert.ok(src.includes('Extrapolation.CLAMP'));
    assert.ok(src.includes("Platform.OS !== 'web'"));
  });

  it('VitoArea usa Reanimated, useWindowDimensions dinâmico e maxWidth centralizado para tablet', () => {
    const src = readSrc('components/ui/VitoArea.tsx');
    assert.ok(src.includes('react-native-reanimated'));
    assert.ok(!src.includes('Animated.timing'));
    assert.ok(!src.includes('Animated.spring'));
    assert.ok(src.includes('useWindowDimensions'));
    assert.ok(src.includes('maxWidth: 520'));
    assert.ok(src.includes("width: '100%'"));
    assert.ok(src.includes("Platform.OS !== 'web'"));
  });

  it('VitoSheet usa Reanimated, evita RN Modal na Web e respeita maxWidth em tablet', () => {
    const src = readSrc('components/ui/VitoSheet.tsx');
    assert.ok(src.includes('react-native-reanimated'));
    assert.ok(!src.includes('Animated.timing'));
    assert.ok(!src.includes('Animated.spring'));
    assert.ok(src.includes("Platform.OS === 'web'"));
    assert.ok(src.includes('webOverlay'));
    assert.ok(src.includes('maxWidth: 520'));
  });

  it('MascotVectorRig e mascotFxSvg não usam originX/originY crus no Web DOM', () => {
    const rigSrc = readSrc('components/mascot/MascotVectorRig.tsx');
    const fxSrc = readSrc('components/mascot/mascotFxSvg.tsx');
    assert.ok(!/\boriginX\s*=/.test(rigSrc));
    assert.ok(!/\boriginY\s*=/.test(rigSrc));
    assert.ok(!/\boriginX\s*=/.test(fxSrc));
    assert.ok(!/\boriginY\s*=/.test(fxSrc));
    assert.ok(rigSrc.includes('origin='));
    assert.ok(fxSrc.includes('origin='));
  });

  it('TextInput remove outline laranja padrão do browser na Web', () => {
    const src = readSrc('components/ui/TextInput.tsx');
    assert.ok(src.includes("Platform.OS === 'web'"));
    assert.ok(src.includes("outlineStyle: 'none'"));
  });
});
