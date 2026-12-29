import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildArtifactPreviewDoc,
  parseArtifactEntry,
} from '../features/artifacts/artifactPreviewUtils';
import type { Space } from '../features/collaborations/services/collaborationsApi';

const MOBILE_SRC = path.resolve(__dirname, '..');

function read(rel: string): string {
  return fs.readFileSync(path.join(MOBILE_SRC, rel), 'utf8');
}

describe('Artefatos & Colaborações — Separação, Ícone próprio, Paridade e Prévia ao vivo', () => {
  it('parseArtifactEntry extrai prévia de slides HTML antes mesmo de abrir', () => {
    const space: Space = {
      id: 'art-1',
      slug: 'casa-inteligente',
      owner_id: 'u1',
      kind: 'custom_artifact',
      title: 'Automação Residencial (20 Slides)',
      visibility: 'private',
      artifact_code: '<section><h2>Automação Residencial</h2><p>Controle luzes e sensores com IoT.</p></section>\n---\n<section><h2>Por onde começar</h2><p>Interruptores e fechaduras.</p></section>',
      state_json: JSON.stringify({ artifact_kind: 'html', tag: 'Guia 2026' }),
      state_version: 1,
      updated_at: '2026-12-29T00:00:00Z',
    };

    const parsed = parseArtifactEntry(space);
    assert.equal(parsed.category, 'presentation');
    assert.equal(parsed.slides.length, 2);
    assert.equal(parsed.previewHeadline, 'Automação Residencial');
    assert.equal(parsed.previewExcerpt.includes('Controle luzes'), true);
    assert.equal(parsed.isHtmlRenderable, true);

    const doc = buildArtifactPreviewDoc(parsed, {
      bg: '#ffffff',
      ink: '#111113',
      muted: '#55555c',
      accent: '#0a7cff',
    });
    assert.equal(doc.includes('Automação Residencial'), true);
  });

  it('Artefatos possui símbolo próprio, ícone ao lado do sininho no Chat e prévia antes de abrir', () => {
    const icons = read('icons/ProtoUiIcons.tsx');
    assert.equal(icons.includes('artifacts: ['), true);

    const header = read('components/common/Header.tsx');
    assert.equal(header.includes('testID="c-notifs"'), true);
    assert.equal(header.includes('testID="c-artifacts"'), true);
    assert.equal(header.indexOf('c-notifs') < header.indexOf('c-artifacts'), true);

    const mainTabs = read('navigation/MainTabViews.tsx');
    assert.equal(mainTabs.includes('onPressArtifacts='), true);

    const chat = read('features/chat/screens/ChatScreen.tsx');
    assert.equal(chat.includes('<ArtifactsAreaModal'), true);
    assert.equal(chat.includes('<CollaborationsModal'), true);

    const previewCard = read('features/artifacts/ArtifactPreviewCard.tsx');
    assert.equal(previewCard.includes('previewViewport'), true);
    assert.equal(previewCard.includes('iframe'), true);
  });

  it('Colaborações está totalmente separada de Artefatos e segue cartões do protótipo', () => {
    const activeTab = read('features/collaborations/components/ActiveCollaborationsTab.tsx');
    assert.equal(activeTab.includes('privateArtifacts'), false);
    assert.equal(activeTab.includes('Artefatos ('), false);

    const collabModal = read('features/collaborations/components/CollaborationsModal.tsx');
    assert.equal(collabModal.includes('privateArtifacts'), false);
    assert.equal(collabModal.includes('Meu link'), true);
    assert.equal(collabModal.includes('<NegotiationDetailModal'), true);

    assert.equal(activeTab.includes('onOpenNegotiation'), true);
    assert.equal(activeTab.includes('styles.flatRow'), true);
    assert.equal(activeTab.includes('onlineDotSm'), true);

    const networkTab = read('features/collaborations/components/NetworkTabContent.tsx');
    assert.equal(networkTab.includes('styles.searchPill'), true);
    assert.equal(networkTab.includes('Quem pode negociar com o seu Vito'), true);

    const collabStyles = read('features/collaborations/components/CollaborationsModal.styles.ts');
    assert.equal(collabStyles.includes("textTransform: 'uppercase'"), false, 'ESSENCIAL: kickers sem caixa-alta');

    const spaceDetail = read('features/collaborations/components/SpaceDetailModal.tsx');
    assert.equal(spaceDetail.includes('<SpacePresenceBanner'), true);
    assert.equal(spaceDetail.includes('<SpacePollSection'), true);
    assert.equal(spaceDetail.includes('<SpaceChecklistSection'), true);
    assert.equal(spaceDetail.includes('Participantes'), true);
    assert.equal(spaceDetail.includes('<SpaceEditEntrySheet'), true);

    const pollSection = read('features/collaborations/components/SpacePollSection.tsx');
    assert.equal(pollSection.includes('styles.voteFillBar'), true);
    assert.equal(pollSection.includes('Seu voto'), true);

    const negDetail = read('features/collaborations/components/NegotiationDetailModal.tsx');
    assert.equal(negDetail.includes('Negociação entre Vitos'), true);
    assert.equal(negDetail.includes('Seu Vito propôs'), true);
    assert.equal(negDetail.includes('Meu link de colaboração'), true);

    const createSheet = read('features/collaborations/components/CreateCollaborationSheet.tsx');
    assert.equal(createSheet.includes('VitoSwitch'), true);
    assert.equal(createSheet.includes('VitoOrgControl'), true);

    const meuLink = read('features/collaborations/components/MyLinkSheet.tsx');
    assert.equal(meuLink.includes('Só com aprovação'), true);
  });

  it('3 pontinhos abre VitoSheet com edição/remoção e VitoOrgControl calcula offset acumulativo', () => {
    const actionSheet = read('features/collaborations/components/CollaborationActionSheet.tsx');
    assert.equal(actionSheet.includes('<VitoSheet'), true);
    assert.equal(actionSheet.includes('Editar nome'), true);
    assert.equal(actionSheet.includes('Remover colaboração'), true);
    assert.equal(actionSheet.includes('Confirmar remoção'), true);

    const activeTab = read('features/collaborations/components/ActiveCollaborationsTab.tsx');
    assert.equal(activeTab.includes('Alert.alert'), false);
    assert.equal(activeTab.includes('onOpenSpaceMenu'), true);
    assert.equal(activeTab.includes('resolveSpaceTitle'), true);

    const collabModal = read('features/collaborations/components/CollaborationsModal.tsx');
    assert.equal(collabModal.includes('<CollaborationActionSheet'), true);
    assert.equal(collabModal.includes('handleRenameSpace'), true);

    const spaceDetail = read('features/collaborations/components/SpaceDetailModal.tsx');
    assert.equal(spaceDetail.includes('<CollaborationActionSheet'), true);
    assert.equal(spaceDetail.includes('Alert.alert'), false);

    const negDetail = read('features/collaborations/components/NegotiationDetailModal.tsx');
    assert.equal(negDetail.includes('<CollaborationActionSheet'), true);
    assert.equal(negDetail.includes('Alert.alert'), false);

    const orgControl = read('components/ui/VitoOrgControl.tsx');
    assert.equal(orgControl.includes('offsetX += prevW + gap'), true);
    assert.equal(orgControl.includes("fontFamily: 'Inter_600SemiBold'"), true);
  });

  it('Artefatos hidrata artifact_code via fetchSpace, preserva app HTML completo e usa ArtifactActionSheet', () => {
    const htmlDoc: Space = {
      id: 'art-calc',
      slug: 'calc-juros',
      owner_id: 'u1',
      kind: 'custom_artifact',
      title: 'Calculadora de Juros Compostos',
      visibility: 'private',
      artifact_code: '<!doctype html><html><head><style>body{color:#111}</style></head><body><section>Form</section><section>Result</section><script>window.x=1</script></body></html>',
      state_json: JSON.stringify({ artifact_kind: 'html' }),
      state_version: 1,
      updated_at: '2026-12-29T00:00:00Z',
    };
    const parsedDoc = parseArtifactEntry(htmlDoc);
    assert.equal(parsedDoc.isHtmlRenderable, true);
    assert.equal(parsedDoc.slides.length, 1);
    assert.equal(parsedDoc.slides[0].includes('window.x=1'), true);

    const areaSrc = read('features/artifacts/ArtifactsAreaModal.tsx');
    assert.equal(areaSrc.includes('fetchSpace('), true);
    assert.equal(areaSrc.includes('<ArtifactActionSheet'), true);
    assert.equal(areaSrc.includes('Alert.alert'), false);
    assert.equal(areaSrc.includes('webOverlay:'), false);

    const sheetSrc = read('features/artifacts/ArtifactActionSheet.tsx');
    assert.equal(sheetSrc.includes('<VitoSheet'), true);
    assert.equal(sheetSrc.includes('Editar nome'), true);
    assert.equal(sheetSrc.includes('Confirmar remoção'), true);

    const viewerSrc = read('features/collaborations/components/ArtifactsViewerView.tsx');
    assert.equal(viewerSrc.includes('<VitoOrgControl'), true);
    assert.equal(viewerSrc.includes('Visualizar'), true);
  });
});
