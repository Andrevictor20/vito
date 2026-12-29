import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SRC = path.resolve(__dirname, '..');

function readSrc(rel: string): string {
  return fs.readFileSync(path.join(SRC, rel), 'utf8');
}

describe('Paridade 1:1 — Tela Você (Perfil) e Subtelas vs Protótipo Reorganizado', () => {
  it('ProfileScreen organiza exatamente os 3 blocos do protótipo com MeuLinkSheet e Aparência unificada', () => {
    const profile = readSrc('features/profile/screens/ProfileScreen.tsx');
    assert.equal(profile.includes('Você'), true);
    assert.equal(profile.includes('Conta, conexões e o seu Vito'), true);
    assert.equal(profile.includes('Conta e autonomia'), true);
    assert.equal(profile.includes('Seu Vito'), true);
    assert.equal(profile.includes('Meu link'), false, 'Meu link deve ficar apenas em Colaborações');
    assert.equal(profile.includes('Voz e ativação'), true, 'Voz e ativação deve seguir sentence case');
    assert.equal(profile.includes('Tema e personalização do mascote'), true);
    assert.equal(profile.includes('ProfileSystemSection'), false, 'Seção extra Sistema não deve poluir a tela principal de Perfil');

    const account = readSrc('features/profile/components/sections/ProfileAccountSection.tsx');
    assert.equal(account.includes('Privacidade e ajuda'), true);
    assert.equal(account.includes('Sobre e termos'), true);
    assert.equal(account.includes("title: 'Ajuda'"), true);

    const card = readSrc('features/profile/components/ProfileUserCard.tsx');
    assert.equal(card.includes('width: 48'), true);
    assert.equal(card.includes('conta verificada'), true);
    assert.equal(card.includes('handleMascotPress'), true, 'Mascote no cabeçalho do perfil deve reagir ao toque');
  });

  it('MeuLinkSheet e MascotStudioModal espelham QR/@handle e Tema + Paletas dentro de Personalizar meu Vito', () => {
    const meuLink = readSrc('features/collaborations/components/MyLinkSheet.tsx');
    assert.equal(meuLink.includes('buildPublicHandleUrl'), true);
    assert.equal(meuLink.includes('Agendamento público'), true);
    assert.equal(meuLink.includes('Aparecer na busca global'), true);
    assert.equal(meuLink.includes('Encontrar por contatos'), true);

    const studio = readSrc('components/mascot/MascotStudioModal.tsx');
    assert.equal(studio.includes('VitoOrgControl'), true, 'Personalizar meu Vito deve conter seletor de Tema');
    assert.equal(studio.includes('Estilos de cores'), true);
  });

  it('Subtelas (Autonomia, Conexões, Memória, Voz, Sobre) seguem títulos, organização e barra de busca do protótipo', () => {
    const behavior = readSrc('features/profile/screens/BehaviorScreen.tsx');
    assert.equal(behavior.includes('Autonomia e comportamento'), true);
    assert.equal(behavior.includes('Quanto o Vito decide sozinho'), true);
    assert.equal(behavior.includes("navigateToScreen('voiceSettings')"), false, 'Voz não deve duplicar dentro de Autonomia e comportamento');
    assert.equal(behavior.includes("navigateToScreen('memory'"), false, 'Memória não deve duplicar dentro de Autonomia e comportamento');

    const integrations = readSrc('features/profile/screens/IntegrationsScreen.tsx');
    const intStyles = readSrc('features/profile/screens/IntegrationsScreen.styles.ts');
    assert.equal(intStyles.includes('borderRadius: 999'), true, 'Busca de Conexões deve usar cápsula pílula M3');
    assert.equal(integrations.indexOf('styles.searchBox') < integrations.indexOf('<AiSection'), true);

    const memory = readSrc('features/profile/screens/MemoryScreen.tsx');
    assert.equal(memory.includes('O que ele lembra de você · tudo editável'), true);
    assert.equal(memory.indexOf('<VitoOrgControl') < memory.indexOf("navigate('vitoMemory')"), true);

    const voice = readSrc('features/profile/screens/VoiceSettingsScreen.tsx');
    assert.equal(voice.includes('Voz e ativação'), true);
    assert.equal(voice.includes('Como o Vito fala e escuta'), true);

    const store = readSrc('features/store/screens/StoreScreen.tsx');
    assert.equal(store.includes('Sobre e termos'), true);
    const storeInfo = readSrc('features/store/components/StoreInfoViews.tsx');
    assert.equal(storeInfo.includes('onCheckUpdate'), true, 'Atualizações OTA acessíveis em Sobre e termos');
  });
});
