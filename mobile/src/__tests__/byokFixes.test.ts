import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const MOBILE_SRC = path.resolve(__dirname, '..');

describe('BYOK Pluggy Passport & cleanup', () => {
  it('remove código morto de WebView, widget Connect e webhooks Pluggy', () => {
    assert.equal(
      fs.existsSync(path.join(MOBILE_SRC, 'features/finance/components/byok/PluggyConnectWidgetModal.tsx')),
      false,
      'PluggyConnectWidgetModal.tsx deve ser removido',
    );
    assert.equal(
      fs.existsSync(path.join(MOBILE_SRC, 'features/finance/components/byok/PluggyConnectWidgetModal.web.tsx')),
      false,
      'PluggyConnectWidgetModal.web.tsx deve ser removido',
    );
    assert.equal(
      fs.existsSync(path.join(MOBILE_SRC, 'features/finance/components/subscreens/FinanceWebhookCard.tsx')),
      false,
      'FinanceWebhookCard.tsx deve ser removido',
    );
    assert.equal(
      fs.existsSync(path.join(MOBILE_SRC, 'features/finance/services/pluggyWebhookAuto.ts')),
      false,
      'pluggyWebhookAuto.ts deve ser removido',
    );

    const hookSrc = fs.readFileSync(path.join(MOBILE_SRC, 'features/finance/hooks/useByokSetup.ts'), 'utf8');
    assert.equal(hookSrc.includes('passport.pluggy.ai'), true, 'useByokSetup deve apontar para o Pluggy Passport');
    assert.equal(hookSrc.includes("Clipboard.setStringAsync('')"), false, 'useByokSetup nunca deve limpar o clipboard do usuário');
    assert.equal(hookSrc.includes('deleteAllConnections'), true, 'resetFromScratch deve remover bancos no servidor');
  });

  it('PluggyConnectModal usa Pluggy Passport, lista DS v6 e desconexão completa', () => {
    const modalSrc = fs.readFileSync(path.join(MOBILE_SRC, 'features/finance/screens/PluggyConnectModal.tsx'), 'utf8');
    assert.equal(
      modalSrc.includes('INSTITUIÇÕES CONECTADAS'),
      false,
      'PluggyConnectModal não deve duplicar a lista de instituições já exibida na aba Bancos',
    );
    assert.equal(modalSrc.includes('PluggyConnectWidgetModal'), false, 'PluggyConnectModal não deve renderizar widget legado');
    assert.equal(modalSrc.includes('Trocar chaves da Pluggy'), true, 'PluggyConnectModal deve expor ação para trocar chaves');
    assert.equal(modalSrc.includes('Desconectar Pluggy e remover bancos'), true);
    assert.equal(modalSrc.includes('keyboardShouldPersistTaps="always"'), true);
  });

  it('ByokSyncProgress pluga ByokQuickLimitsCard em done e usa BrandLogo', () => {
    const progSrc = fs.readFileSync(path.join(MOBILE_SRC, 'features/finance/components/byok/ByokSyncProgress.tsx'), 'utf8');
    assert.equal(progSrc.includes('ByokQuickLimitsCard'), true, 'ByokSyncProgress deve renderizar ByokQuickLimitsCard');
    assert.equal(progSrc.includes('BrandLogo'), true, 'ByokSyncProgress deve usar BrandLogo para bancos conhecidos');
    assert.equal(progSrc.includes('montserratBold'), false, 'ByokSyncProgress não deve usar fonte legada');
  });

  it('pluggySync valida saúde do item e impede falso logado', () => {
    const syncSrc = fs.readFileSync(path.join(MOBILE_SRC, 'features/finance/services/pluggySync.ts'), 'utf8');
    assert.equal(syncSrc.includes('syncAllDiscoveredItems'), true, 'pluggySync deve exportar syncAllDiscoveredItems');
    assert.equal(syncSrc.includes('inspectPluggyItemHealth'), true, 'pluggySync deve validar saúde real do item');
  });

  it('ByokStepper oferece fluxo direto do Pluggy Passport com múltiplos Item IDs e campos editáveis', () => {
    const stepperSrc = fs.readFileSync(
      path.join(MOBILE_SRC, 'features/finance/components/byok/ByokStepper.tsx'),
      'utf8',
    );
    const keyFieldSrc = fs.readFileSync(
      path.join(MOBILE_SRC, 'features/finance/components/byok/KeyPasteField.tsx'),
      'utf8',
    );
    assert.equal(stepperSrc.includes('passport.pluggy.ai') || stepperSrc.includes('Pluggy Passport'), true);
    assert.equal(stepperSrc.includes('Adicionar outro banco'), true);
    assert.equal(keyFieldSrc.includes('Inter_500Medium'), true);
    assert.equal(keyFieldSrc.includes('Limpar'), true);
  });
});
