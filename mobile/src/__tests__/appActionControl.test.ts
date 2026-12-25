import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.resolve(__dirname, '..');

describe('Controle do app via chat (AppActionInlineCard + chatMessageBuilder)', () => {
  it('mapeia sub-telas de configuração para rotas reais via navigateToScreen/Store/Notifications', () => {
    const src = fs.readFileSync(
      path.join(rootDir, 'features/chat/components/cards/AppActionInlineCard.tsx'),
      'utf8'
    );

    assert.equal(src.includes('navigateToNotifications()'), true);
    assert.equal(src.includes("navigateToScreen('behavior')"), true);
    assert.equal(src.includes("navigateToScreen('voiceSettings')"), true);
    assert.equal(src.includes("navigateToScreen('memory')"), true);
    assert.equal(src.includes('navigateToAiProviders()'), true);
    assert.equal(src.includes("navigateToStore('notif')"), true);
    assert.equal(src.includes("navigateToStore('priv')"), true);
    assert.equal(src.includes("navigateToStore('help')"), true);
    assert.equal(src.includes("navigateToStore('pro')"), true);
    assert.equal(src.includes("navigateToStore('about')"), true);
    assert.equal(src.includes("navigateToTab('calendar')"), true);
    assert.equal(src.includes("navigateToTab('tasks')"), true);
    assert.equal(src.includes("navigateToTab('finance')"), true);
    assert.equal(src.includes("navigateToTab('triggers')"), true);
    assert.equal(src.includes("navigateToTab('booking')"), true);
    assert.equal(src.includes("navigateToTab('chat')"), true);
  });

  it('auto-executa set_theme, open_screen e open_integration connect em mensagens recentes', () => {
    const src = fs.readFileSync(
      path.join(rootDir, 'features/chat/components/cards/AppActionInlineCard.tsx'),
      'utf8'
    );

    assert.equal(src.includes("if (action === 'set_theme')"), true);
    assert.equal(src.includes("if (action === 'open_screen')"), true);
    assert.equal(src.includes("if (action === 'open_integration' && mode === 'connect')"), true);
  });

  it('possui rótulos amigáveis em português para tools app_* no chatMessageBuilder', () => {
    const src = fs.readFileSync(
      path.join(rootDir, 'features/chat/utils/chatMessageBuilder.ts'),
      'utf8'
    );

    assert.equal(src.includes('app_set_theme:'), true);
    assert.equal(src.includes('app_open_screen:'), true);
    assert.equal(src.includes('app_set_whatsapp_alias:'), true);
    assert.equal(src.includes('app_set_ai_settings:'), true);
    assert.equal(src.includes('app_set_notification_pref:'), true);
    assert.equal(src.includes('app_set_privacy_setting:'), true);
    assert.equal(src.includes('app_connect_integration:'), true);
    assert.equal(src.includes('app_disconnect_integration:'), true);
    assert.equal(src.includes('app_export_data:'), true);
  });
});
