import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { concentricRadius, darkColors, lightColors } from '../theme/tokens';
import { getLiquidGlassTokens, type GlassVariant } from '../theme/surfaces';
import { springs } from '../theme/motion';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SRC_DIR = path.resolve(__dirname, '..');

const REQUIRED_OPTICAL_TOKENS = [
  'glassRimTop',
  'glassRimBottom',
  'glassStroke',
  'glassTintDock',
  'glassTintHeader',
  'glassTintPill',
  'glassTintChip',
  'glassTintSheet',
  'glassTintCard',
  'glassSpecularStart',
  'glassSpecularMid',
  'glassSpecularEnd',
  'glassInnerGlow',
  'glassActivePillBg',
  'glassActivePillBorder',
] as const;

const GLASS_VARIANTS: readonly GlassVariant[] = ['dock', 'header', 'pill', 'chip', 'sheet', 'card'];

describe('Liquid Glass & Apple HIG Foundation (Fases 1 e 2)', () => {
  it('lightColors e darkColors expõem todos os tokens ópticos do Liquid Glass', () => {
    for (const token of REQUIRED_OPTICAL_TOKENS) {
      assert.strictEqual(typeof lightColors[token], 'string', `lightColors.${token} ausente`);
      assert.ok(lightColors[token].length > 0, `lightColors.${token} vazio`);
      assert.strictEqual(typeof darkColors[token], 'string', `darkColors.${token} ausente`);
      assert.ok(darkColors[token].length > 0, `darkColors.${token} vazio`);
    }
  });

  it('concentricRadius calcula raios concêntricos com clamp mínimo seguro', () => {
    assert.strictEqual(concentricRadius(22, 12), 10);
    assert.strictEqual(concentricRadius(24, 10), 14);
    assert.strictEqual(concentricRadius(14, 10), 8);
    assert.strictEqual(concentricRadius(12, 8, 6), 6);
  });

  it('getLiquidGlassTokens retorna parâmetros válidos em Light e Dark para todas as variantes', () => {
    for (const isDark of [false, true]) {
      for (const variant of GLASS_VARIANTS) {
        const cfg = getLiquidGlassTokens(isDark, variant);
        assert.ok(cfg.tintColor.startsWith('rgba('));
        assert.ok(cfg.rimTopColor.startsWith('rgba('));
        assert.ok(cfg.strokeColor.startsWith('rgba('));
        assert.strictEqual(cfg.specularColors.length, 3);
        assert.ok(cfg.specularColors.every((c) => c.startsWith('rgba(')));
        assert.ok(cfg.innerGlowColor.startsWith('rgba('));
        assert.ok(cfg.blurIntensity > 0);
        assert.ok(cfg.webBackdropFilter.includes('blur('));
        assert.ok(typeof cfg.webBoxShadow === 'string' && cfg.webBoxShadow.length > 0);
      }
    }
  });

  it('motion.ts expõe os 4 presets físicos HIG (liquidTab, tactilePress, elasticSwitch, fluidSheet)', () => {
    for (const key of ['liquidTab', 'tactilePress', 'elasticSwitch', 'fluidSheet'] as const) {
      const s = springs[key];
      assert.ok(s && typeof s.damping === 'number' && typeof s.stiffness === 'number' && typeof s.mass === 'number');
    }
  });

  it('primitivas em components/glass/ têm < 200 linhas e zero hexadecimais hardcoded', () => {
    const glassDir = path.join(SRC_DIR, 'components/glass');
    const files = fs.readdirSync(glassDir).filter((f) => f.endsWith('.tsx') || f.endsWith('.ts'));
    assert.ok(files.length >= 5);
    const hexRegex = /#[0-9a-fA-F]{3,8}\b/g;
    for (const file of files) {
      const fullPath = path.join(glassDir, file);
      const content = fs.readFileSync(fullPath, 'utf8');
      const lines = content.split('\n').length;
      assert.ok(lines < 200, `${file} excedeu 200 linhas (${lines})`);
      const nonShadowHex = (content.match(hexRegex) ?? []).filter((h) => h.toLowerCase() !== '#000000');
      assert.deepStrictEqual(nonShadowHex, [], `${file} não deve hardcodar cores fora de tokens.ts`);
    }
  });

  it('Fases 3 e 4: telas e controles adotam LiquidSegmentedControl, ScrollEdgeFade, GlassActionGroup e removem dupla borda', () => {
    const botsScreen = fs.readFileSync(path.join(SRC_DIR, 'features/bots/screens/BotsScreen.tsx'), 'utf8');
    const bookingSeg = fs.readFileSync(path.join(SRC_DIR, 'features/calendar/components/booking/BookingSegmentedControl.tsx'), 'utf8');
    const finRail = fs.readFileSync(path.join(SRC_DIR, 'features/finance/components/dashboard/FinanceHeroAndRail.tsx'), 'utf8');
    const botCard = fs.readFileSync(path.join(SRC_DIR, 'features/bots/components/BotCard.tsx'), 'utf8');
    const weekStrip = fs.readFileSync(path.join(SRC_DIR, 'features/calendar/components/AgendaWeekStrip.tsx'), 'utf8');

    assert.ok(botsScreen.includes('LiquidSegmentedControl'));
    assert.ok(bookingSeg.includes('LiquidSegmentedControl'));
    assert.ok(finRail.includes('ScrollEdgeFade'));
    assert.ok(weekStrip.includes('GlassActionGroup'));
    assert.strictEqual(botCard.includes('firstPending ? colors.orange : colors.line'), false);

    const glassSurface = fs.readFileSync(path.join(SRC_DIR, 'components/glass/VitoGlassSurface.tsx'), 'utf8');
    const segControl = fs.readFileSync(path.join(SRC_DIR, 'components/glass/LiquidSegmentedControl.tsx'), 'utf8');
    const vitoSheet = fs.readFileSync(path.join(SRC_DIR, 'components/ui/VitoSheet.tsx'), 'utf8');
    const historyDrawer = fs.readFileSync(path.join(SRC_DIR, 'features/chat/components/ChatHistoryDrawer.tsx'), 'utf8');

    assert.ok(glassSurface.includes('LinearGradient'));
    assert.ok(glassSurface.includes('innerBevel'));
    assert.ok(segControl.includes('VitoGlassSurface'));
    assert.ok(vitoSheet.includes('VitoGlassSurface'));
    assert.ok(historyDrawer.includes('VitoGlassSurface'));
    assert.ok(historyDrawer.includes("from 'react-native-reanimated'"));
    assert.strictEqual(historyDrawer.includes('useNativeDriver'), false);

    const onboarding = fs.readFileSync(path.join(SRC_DIR, 'features/auth/screens/OnboardingScreen.tsx'), 'utf8');
    const loginHeader = fs.readFileSync(path.join(SRC_DIR, 'features/auth/components/LoginHeader.tsx'), 'utf8');
    const authFooter = fs.readFileSync(path.join(SRC_DIR, 'features/auth/components/AuthActionsFooter.tsx'), 'utf8');
    const emailSheet = fs.readFileSync(path.join(SRC_DIR, 'features/auth/components/EmailSheet.tsx'), 'utf8');

    assert.ok(onboarding.includes('VitoGlassSurface'));
    assert.ok(onboarding.includes('Gesture.Pan()'));
    assert.ok(onboarding.includes('clampWithRubberBand'));
    assert.strictEqual(onboarding.includes('PanResponder'), false);
    assert.ok(loginHeader.includes('VitoGlassSurface'));
    assert.ok(authFooter.includes('VitoGlassSurface'));
    assert.ok(emailSheet.includes('VitoSheet'));

    const agendaTab = fs.readFileSync(path.join(SRC_DIR, 'navigation/AgendaTabScreen.tsx'), 'utf8');
    const profileScreen = fs.readFileSync(path.join(SRC_DIR, 'features/profile/screens/ProfileScreen.tsx'), 'utf8');
    const profileCard = fs.readFileSync(path.join(SRC_DIR, 'features/profile/components/ProfileUserCard.tsx'), 'utf8');
    const finGoals = fs.readFileSync(path.join(SRC_DIR, 'features/finance/components/dashboard/FinanceGoalsCard.tsx'), 'utf8');
    const notifCard = fs.readFileSync(path.join(SRC_DIR, 'features/notifications/components/NotificationItemCard.tsx'), 'utf8');
    const slideArt = fs.readFileSync(path.join(SRC_DIR, 'features/auth/components/OnboardingSlideArt.tsx'), 'utf8');
    const baseInline = fs.readFileSync(path.join(SRC_DIR, 'features/chat/components/cards/BaseInlineCard.tsx'), 'utf8');

    assert.ok(agendaTab.includes('LiquidSegmentedControl'));
    assert.ok(profileScreen.includes('VitoGlassSurface'));
    assert.ok(profileCard.includes('VitoGlassSurface'));
    assert.ok(botCard.includes('VitoGlassSurface'));
    assert.ok(finGoals.includes('VitoGlassSurface'));
    assert.ok(notifCard.includes('VitoGlassSurface'));
    assert.ok(slideArt.includes('VitoGlassSurface'));
    assert.ok(baseInline.includes('VitoGlassSurface'));
  });
});
