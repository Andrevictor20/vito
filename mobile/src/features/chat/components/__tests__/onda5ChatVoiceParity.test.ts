import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const MOBILE_SRC = path.resolve(__dirname, '..', '..', '..', '..')

const WAVE5_FILES = [
  'features/chat/screens/ChatScreen.tsx',
  'features/chat/components/ChatInputDock.tsx',
  'features/chat/components/ChatMessageBubble.tsx',
  'features/chat/components/ChatMessageActionBar.tsx',
  'features/chat/components/ChatHistoryDrawer.tsx',
  'features/chat/components/ChatAttachmentSheet.tsx',
  'features/chat/components/ThinkingProcessAccordion.tsx',
  'features/chat/components/SwipeableConversationRow.tsx',
  'features/chat/components/cards/BookingInlineCard.tsx',
  'features/chat/components/cards/ConflictInlineCard.tsx',
  'features/chat/components/cards/DestructiveConfirmationCard.tsx',
  'features/chat/components/cards/MeetingInlineCard.tsx',
  'features/chat/components/cards/PendingInlineCard.tsx',
  'features/chat/components/cards/WhatsAppMessageInlineCard.tsx',
  'features/chat/components/cards/GmailMessageInlineCard.tsx',
  'features/chat/overlay/VoiceFullscreenView.tsx',
  'features/auth/components/LegalDocModal.tsx',
]

test('Onda 5 — Chat, cards, voz e legal modal usam SVGs do protótipo sem @expo/vector-icons', () => {
  for (const rel of WAVE5_FILES) {
    const content = fs.readFileSync(path.join(MOBILE_SRC, rel), 'utf8')
    assert.equal(
      content.includes('@expo/vector-icons'),
      false,
      `${rel} não deve importar @expo/vector-icons`,
    )
    assert.equal(
      content.includes('MaterialIcons'),
      false,
      `${rel} não deve referenciar MaterialIcons`,
    )
  }
})

test('Onda 5 — Paridade protótipo Chat, Transcrição ao Vivo, Live Voice DS v6, Onboarding e Mascote Web', () => {
  const mascotRig = fs.readFileSync(path.join(MOBILE_SRC, 'components/mascot/MascotVectorRig.tsx'), 'utf8')
  assert.equal(mascotRig.includes('translate(${(anim.hatX.value + 332)'), true, 'hatProps Web deve usar SVG transform')
  assert.equal(mascotRig.includes('rotate(${anim.wholeRotate.value'), true, 'wholeProps Web deve usar SVG transform')

  const animBuilders = fs.readFileSync(path.join(MOBILE_SRC, 'components/mascot/mascotAnimationBuilders.ts'), 'utf8')
  const gentlemanIdx = animBuilders.indexOf("state === 'gentleman'")
  const gentlemanSlice = animBuilders.slice(gentlemanIdx, animBuilders.indexOf("if (state === 'greet')", gentlemanIdx))
  assert.equal(gentlemanSlice.includes('eyeLeftScaleY'), true, 'gentleman deve piscar os dois olhos simetricamente')
  assert.equal(gentlemanSlice.includes('eyeRightScaleY'), true, 'gentleman deve piscar os dois olhos simetricamente')

  const byok = fs.readFileSync(path.join(MOBILE_SRC, 'features/finance/components/byok/ByokTutorialCards.tsx'), 'utf8')
  assert.equal(byok.includes('LinearGradient'), false, 'ByokTutorialCards não deve ter degradê no topo')
  assert.equal(byok.includes('containerStyle={styles.ctaContainer}'), true, 'Continuar deve expandir via containerStyle')

  const pluggy = fs.readFileSync(path.join(MOBILE_SRC, 'features/finance/screens/PluggyConnectModal.tsx'), 'utf8')
  assert.equal(pluggy.includes('Compatível com Open Finance Brasil'), false, 'Bloco redundante de círculos removido')

  const inputDock = fs.readFileSync(path.join(MOBILE_SRC, 'features/chat/components/ChatInputDock.tsx'), 'utf8')
  assert.equal(inputDock.includes('liveFinalText={liveFinalText}'), true, 'Composer mantém card aberto com transcrição ao vivo')
  const voiceBar = fs.readFileSync(path.join(MOBILE_SRC, 'features/chat/components/ChatInlineVoiceBar.tsx'), 'utf8')
  assert.equal(voiceBar.includes('testID="chat-voice-live"'), true, 'ChatInlineVoiceBar deve renderizar #voiceLive')

  const voiceFull = fs.readFileSync(path.join(MOBILE_SRC, 'features/chat/overlay/VoiceFullscreenView.tsx'), 'utf8')
  assert.equal(voiceFull.includes('surfaceContainerLow'), true, 'VoiceFullscreenView deve usar superfícies DS v6')
  assert.equal(voiceFull.includes('💬'), false, 'VoiceFullscreenView não deve usar emoji no WhatsApp card')

  const voiceCompact = fs.readFileSync(path.join(MOBILE_SRC, 'features/chat/overlay/VoiceCompactView.tsx'), 'utf8')
  assert.equal(voiceCompact.includes('MulticolorGradientSvg'), false, 'VoiceCompactView não deve usar borda arco-íris')
  assert.equal(voiceCompact.includes('🔍'), false, 'VoiceCompactView não deve usar emoji de busca')
})
