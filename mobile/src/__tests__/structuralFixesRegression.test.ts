import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const srcRoot = path.resolve(__dirname, '..');

describe('Regressão estrutural — Cold start APK, Skia Canvas e cor do mascote (Dock + Perfil)', () => {
  it('AppRoot mantém árvore raiz única sem desmontar SplashScreen ao terminar carregamento de fontes', () => {
    const appRoot = fs.readFileSync(path.join(srcRoot, 'AppRoot.tsx'), 'utf8');
    const gestureRoots = appRoot.match(/<GestureHandlerRootView/g) ?? [];
    assert.equal(gestureRoots.length, 1, 'AppRoot deve montar apenas um GestureHandlerRootView para não destruir Skia/Reanimated no cold start');
    assert.ok(appRoot.includes('fontsReady={fontsReady}'), 'AppRoot deve passar fontsReady para MainNavigator');
  });

  it('MascotSkiaCanvas.native não destrói o Canvas nativo quando a cor/tema muda', () => {
    const skia = fs.readFileSync(path.join(srcRoot, 'components/mascot/MascotSkiaCanvas.native.tsx'), 'utf8');
    assert.equal(skia.includes('`${colorKey}-'), false, 'dprKey do <Canvas> não deve incluir colorKey para evitar recriação da surface EGL');
    assert.ok(skia.includes('<Group key={colorKey}'), 'Atualização de paleta deve ocorrer no <Group> interno do Canvas');
  });

  it('FloatingTabBar e ProfileUserCard usam useMascotSkin() sem inverter darkStage na dock', () => {
    const dock = fs.readFileSync(path.join(srcRoot, 'components/common/FloatingTabBar.tsx'), 'utf8');
    assert.ok(dock.includes('useMascotSkin'), 'FloatingTabBar deve ler a skin global do mascote');
    assert.ok(dock.includes('skin={skin}'), 'FloatingTabBar deve passar skin={skin} ao MascotVectorRig');
    assert.equal(dock.includes('darkStage={!isDark}'), false, 'FloatingTabBar não deve inverter darkStage={!isDark}');

    const profileCard = fs.readFileSync(path.join(srcRoot, 'features/profile/components/ProfileUserCard.tsx'), 'utf8');
    assert.ok(profileCard.includes('useMascotSkin'), 'ProfileUserCard deve ler a skin global do mascote');
    assert.ok(profileCard.includes('skin={skin}'), 'ProfileUserCard deve passar skin={skin} ao VitoMascot');
  });

  it('botão do chat na FloatingTabBar acompanha a cor da dock (dockSurfaceBg) nos temas claro, escuro e cinza', () => {
    const dock = fs.readFileSync(path.join(srcRoot, 'components/common/FloatingTabBar.tsx'), 'utf8');
    const bgMatches = dock.match(/backgroundColor:\s*dockSurfaceBg/g) ?? [];
    assert.equal(bgMatches.length, 2, 'dockPill e chatFab devem compartilhar dockSurfaceBg');
    assert.equal(dock.includes('backgroundColor: colors.primary'), false, 'chatFab não deve inverter cor usando colors.primary');
  });
});
