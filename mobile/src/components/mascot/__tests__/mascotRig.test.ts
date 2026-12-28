import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_RANDOMIZER_PALETTES,
  CANONICAL_MASCOT_POSES,
  EXTRA_RANDOM_PALETTES,
  HERO_TAP_SEQUENCE,
  MASCOT_PRESETS,
  MascotAnimationState,
  nextHeroAnimState,
  normalizeMascotState,
  parseMascotSkin,
  pickRandomMascotPreset,
  resolveSkin,
  toCanonicalMascotPose,
  voiceStateToMascotAnim,
} from '../mascotPalettes';

const MASCOT_DIR = path.resolve(__dirname, '..');
const SRC_DIR = path.resolve(__dirname, '../../..');

describe('Plano 07 — Unified Mascot Rig Mobile', () => {
  test('MAS-01/MAS-05: 10 presets canônicos + 5 extras de sorteio resolvem Light/Dark auto', () => {
    assert.equal(MASCOT_PRESETS.length, 10);
    assert.equal(EXTRA_RANDOM_PALETTES.length, 5);
    assert.equal(ALL_RANDOMIZER_PALETTES.length, 15);

    const light = resolveSkin(MASCOT_PRESETS[0], false);
    const dark = resolveSkin(MASCOT_PRESETS[0], true);
    assert.deepEqual(light, {
      preset: 'vito',
      fill: '#FFFFFF',
      stroke: '#0A0A0A',
      eyes: '#0A0A0A',
      bowtie: '#0A0A0A',
      hat: '#0A0A0A',
      band: '#FFFFFF',
    });
    assert.deepEqual(dark, {
      preset: 'vito',
      fill: '#171717',
      stroke: '#F5F5F5',
      eyes: '#F5F5F5',
      bowtie: '#F5F5F5',
      hat: '#F5F5F5',
      band: '#171717',
    });

    const randomPick = pickRandomMascotPreset('vito');
    assert.notEqual(randomPick.id, 'vito');
  });

  test('MAS-03: mapeamento de Modo Voz (#s-voice) e ciclo do Hero (.chero)', () => {
    assert.equal(voiceStateToMascotAnim('LISTENING'), 'curious');
    assert.equal(voiceStateToMascotAnim('THINKING'), 'thinking');
    assert.equal(voiceStateToMascotAnim('SPEAKING'), 'happy');
    assert.equal(voiceStateToMascotAnim('IDLE'), 'sleeping');
    assert.equal(voiceStateToMascotAnim('SPEAKING', true), 'sleeping');

    assert.deepEqual(HERO_TAP_SEQUENCE, ['gentleman', 'happy', 'curious', 'dance', 'idle']);
    assert.equal(nextHeroAnimState('idle'), 'gentleman');
    assert.equal(nextHeroAnimState('gentleman'), 'happy');
    assert.equal(normalizeMascotState('success'), 'happy');
  });

  test('parseMascotSkin aceita skin v5 e migra formato legado sem quebrar', () => {
    const legacy = JSON.stringify({
      preset: 'legacy',
      bodyColor: '#123456',
      bellyColor: '#ABCDEF',
      tentacleColor: '#111111',
      eyeColor: '#222222',
      cheekColor: '#333333',
      accentColor: '#444444',
    });
    const migrated = parseMascotSkin(legacy);
    assert.equal(migrated.fill, '#123456');
    assert.equal(migrated.stroke, '#111111');
    assert.equal(migrated.bowtie, '#444444');
  });

  test('MAS-06: MascotVectorRig 500x500 expõe todas as camadas, 10 estados, ReduceMotion e zero PNGs', () => {
    const rigSrc = fs.readFileSync(path.join(MASCOT_DIR, 'MascotVectorRig.tsx'), 'utf8');
    const hookSrc = fs.readFileSync(path.join(MASCOT_DIR, 'useMascotAnimation.ts'), 'utf8');
    const buildersSrc = fs.readFileSync(path.join(MASCOT_DIR, 'mascotAnimationBuilders.ts'), 'utf8');
    const vitoSrc = fs.readFileSync(path.join(SRC_DIR, 'components/common/VitoMascot.tsx'), 'utf8');
    const studioSrc = fs.readFileSync(path.join(SRC_DIR, 'components/mascot/MascotStudioModal.tsx'), 'utf8');

    assert.equal(vitoSrc.includes('mascot-body.png'), false);
    assert.equal(vitoSrc.includes('mascot-body-dark.png'), false);
    assert.equal(vitoSrc.includes('MascotVectorRig'), true);

    const layers = [
      'rig-whole',
      'rig-body',
      'rig-bowtie',
      'rig-eyes-group',
      'eyes-default',
      'eyes-happy',
      'eyes-sleeping',
      'rig-eye-left',
      'rig-eye-right',
      'rig-hat',
      'fx-sparkles',
      'fx-alert',
      'fx-thinking',
      'fx-zzz',
    ];
    for (const layer of layers) {
      assert.equal(rigSrc.includes(layer), true, `Faltando camada ${layer}`);
    }

    const states: MascotAnimationState[] = [
      'blink',
      'idle',
      'gentleman',
      'happy',
      'thinking',
      'curious',
      'surprised',
      'sleeping',
      'dance',
      'interactive',
    ];
    for (const st of states) {
      assert.equal(
        hookSrc.includes(`'${st}'`) || buildersSrc.includes(`'${st}'`),
        true,
        `Estado ${st} ausente em useMascotAnimation/mascotAnimationBuilders`
      );
    }

    assert.equal(hookSrc.includes('isReduceMotionEnabled'), true);
    assert.equal(rigSrc.includes('size <= 34'), true);

    const nativeGuardIdx = rigSrc.indexOf("Platform.OS !== 'web'");
    const firstAnimatedPropsIdx = rigSrc.indexOf('const wholeProps = useAnimatedProps');
    assert.ok(nativeGuardIdx > 0, 'Guarda nativo Platform.OS !== web deve existir');
    assert.ok(
      firstAnimatedPropsIdx > nativeGuardIdx,
      'MascotVectorRig deve retornar o canvas Skia nativo antes de instanciar hooks useAnimatedProps exclusivos da Web'
    );

    for (const src of [rigSrc, hookSrc, buildersSrc, vitoSrc, studioSrc]) {
      assert.ok(src.split('\n').length < 500, 'Arquivo excedeu 500 linhas');
    }
  });

  test('Plano 08 — 15 poses canônicas, aliases retrocompatíveis e 8 paletas do protótipo', () => {
    const buildersSrc = fs.readFileSync(path.join(MASCOT_DIR, 'mascotAnimationBuilders.ts'), 'utf8');
    const fxSvgSrc = fs.readFileSync(path.join(MASCOT_DIR, 'mascotFxSvg.tsx'), 'utf8');
    const fxSkiaSrc = fs.readFileSync(path.join(MASCOT_DIR, 'mascotFxSkia.native.tsx'), 'utf8');
    const rigSrc = fs.readFileSync(path.join(MASCOT_DIR, 'MascotVectorRig.tsx'), 'utf8');

    assert.equal(CANONICAL_MASCOT_POSES.length, 15);
    const expectedPoses = [
      'idle', 'greet', 'voice', 'speak', 'think',
      'work', 'celebrate', 'wink', 'sleep', 'alert',
      'doubt', 'privacy', 'error', 'fly', 'search',
    ];
    assert.deepEqual(CANONICAL_MASCOT_POSES.map((p) => p.id), expectedPoses);

    for (const pose of expectedPoses) {
      assert.equal(
        buildersSrc.includes(`'${pose}'`),
        true,
        `Pose canônica '${pose}' ausente em mascotAnimationBuilders.ts`,
      );
    }

    // Retrocompatibilidade de aliases legados
    assert.equal(toCanonicalMascotPose('happy'), 'celebrate');
    assert.equal(toCanonicalMascotPose('dance'), 'celebrate');
    assert.equal(toCanonicalMascotPose('thinking'), 'think');
    assert.equal(toCanonicalMascotPose('curious'), 'doubt');
    assert.equal(toCanonicalMascotPose('surprised'), 'alert');
    assert.equal(toCanonicalMascotPose('sleeping'), 'sleep');
    assert.equal(toCanonicalMascotPose('gentleman'), 'greet');
    assert.equal(toCanonicalMascotPose('blink'), 'idle');
    assert.equal(toCanonicalMascotPose('success'), 'celebrate');

    // Novas camadas visuais e FX
    assert.equal(rigSrc.includes('eyes-wink'), true);
    assert.equal(rigSrc.includes('eyes-oops'), true);
    assert.equal(rigSrc.includes('rig-cover-eyes'), true);
    for (const fx of ['fx-greet', 'fx-voice', 'fx-speak', 'fx-work', 'fx-doubt', 'fx-privacy', 'fx-wink', 'fx-error', 'fx-fly', 'fx-search']) {
      assert.equal(fxSvgSrc.includes(fx), true, `FX ${fx} ausente em mascotFxSvg.tsx`);
    }
    assert.ok(fxSkiaSrc.includes('MascotExtraFxSkia'));

    // Paridade das 8 paletas do Personalizar meu Vito (vito-mascote-animacoes.html)
    const protoIds = ['cyber', 'vito', 'noir', 'ocean', 'amethyst', 'coral', 'mint', 'gold'];
    for (const id of protoIds) {
      assert.ok(MASCOT_PRESETS.some((p) => p.id === id), `Paleta '${id}' ausente em MASCOT_PRESETS`);
    }
  });
});
