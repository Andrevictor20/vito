import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ONBOARDING_SLIDES } from '../utils/onboardingSlides'
import { LEGAL_DOCS } from '../utils/legalDocs'
import {
  DEFAULT_PERM_PREFS,
  ONBOARDING_SEEN_KEY,
  POST_LOGIN_PERMS_PROMPTED_KEY,
} from '../utils/onboardingStorage'
import { requestFirstLoginNativePermissions } from '../services/nativePermissionsBootstrap'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const mobileSrc = path.resolve(__dirname, '../../..')

describe('Plano 09 Onda V3 — Splash, Onboarding, Login v5 e Permissões (Mobile)', () => {
  it('Onboarding possui exatamente 5 slides na ordem canônica com balões contextuais', () => {
    assert.equal(ONBOARDING_SLIDES.length, 5)
    assert.deepEqual(
      ONBOARDING_SLIDES.map((s) => s.title),
      [
        'Oi, eu sou o Vito.',
        'Seu dia se organiza sozinho.',
        'Eu acompanho por você.',
        'Seu dinheiro, sem susto.',
        'Planos que andam em grupo.',
      ],
    )
    assert.deepEqual(
      ONBOARDING_SLIDES.map((s) => s.bubble),
      [
        'Oi! Eu sou o Vito',
        'Deixa comigo',
        'Eu vigio pra você',
        'Sem susto',
        'Chama a galera',
      ],
    )
  })

  it('Documentos legais possuem Termos de Uso (13+) e Política de Privacidade', () => {
    assert.equal(LEGAL_DOCS.terms.title, 'Termos de Uso')
    assert.equal(LEGAL_DOCS.priv.title, 'Política de Privacidade')
    assert.ok(LEGAL_DOCS.terms.sections.some((s) => s.body.includes('13 anos')))
    assert.ok(LEGAL_DOCS.priv.sections.some((s) => s.body.includes('vito.assistant.notify@gmail.com')))
  })

  it('Chaves e preferências padrão de onboarding e permissões pós-login estão definidas', () => {
    assert.equal(ONBOARDING_SEEN_KEY, '@vito_onboarding_seen')
    assert.equal(POST_LOGIN_PERMS_PROMPTED_KEY, '@vito_post_login_perms_prompted')
    assert.deepEqual(DEFAULT_PERM_PREFS, { notif: true, cal: true, mic: false })
  })

  it('Splash, Onboarding, Login e PostLoginPermissions respeitam todos os requisitos estruturais e < 500 linhas', () => {
    const files = [
      'features/auth/screens/SplashScreen.tsx',
      'features/auth/screens/OnboardingScreen.tsx',
      'features/auth/screens/LoginScreen.tsx',
      'features/auth/components/LoginHeader.tsx',
      'features/auth/demo/DemoStage.tsx',
      'features/auth/demo/DemoActionCard.tsx',
      'features/auth/components/AuthActionsFooter.tsx',
      'features/auth/components/EmailSheet.tsx',
      'features/auth/components/LegalDocModal.tsx',
      'features/auth/components/OnboardingSlideArt.tsx',
      'features/auth/utils/loginPalette.ts',
      'features/auth/demo/demoScenes.ts',
      'features/auth/services/nativePermissionsBootstrap.ts',
      'features/auth/utils/onboardingStorage.ts',
    ]

    for (const rel of files) {
      const content = fs.readFileSync(path.join(mobileSrc, rel), 'utf8')
      const lines = content.split('\n').length
      assert.ok(lines < 500, `${rel} excede 500 linhas (${lines})`)
      assert.ok(!content.includes('as any'), `${rel} não deve conter "as any"`)
      assert.ok(!content.includes('@ts-ignore'), `${rel} não deve conter "@ts-ignore"`)
    }

    const splashSrc = fs.readFileSync(path.join(mobileSrc, 'features/auth/screens/SplashScreen.tsx'), 'utf8')
    assert.ok(splashSrc.includes('state="gentleman"'))
    assert.ok(splashSrc.includes('size={SPLASH_MASCOT_SIZE}'))
    assert.ok(splashSrc.includes('speed={1.45}'))
    assert.ok(splashSrc.includes('fontSize: SPLASH_WORD_SIZE'))

    const loginFooterSrc = fs.readFileSync(
      path.join(mobileSrc, 'features/auth/components/AuthActionsFooter.tsx'),
      'utf8',
    )
    assert.ok(loginFooterSrc.includes('Continuar com Google'))
    assert.ok(loginFooterSrc.includes('WhatsApp'))
    assert.ok(loginFooterSrc.includes('E-mail'))
    assert.ok(loginFooterSrc.includes('Termos de Uso'))
    assert.ok(loginFooterSrc.includes('Política de Privacidade'))
    assert.ok(loginFooterSrc.includes('13 anos'))

    const appRootSrc = fs.readFileSync(path.join(mobileSrc, 'AppRoot.tsx'), 'utf8')
    assert.equal(appRootSrc.includes('PostLoginPermissionsSheet'), false, 'AppRoot não deve renderizar sheet intermediário de permissões')
    assert.ok(appRootSrc.includes('requestFirstLoginNativePermissions'), 'AppRoot deve solicitar permissões nativas diretamente')
  })

  it('requestFirstLoginNativePermissions solicita notificações e calendário nativos em sequência sem falhar em erro parcial', async () => {
    const order: string[] = []
    let savedPrefs: unknown = null

    const result = await requestFirstLoginNativePermissions({
      requestNotifications: async () => {
        order.push('notifications')
        return { granted: true }
      },
      syncPushToken: async () => {
        order.push('syncPush')
      },
      requestCalendar: async () => {
        order.push('calendar')
        throw new Error('denied')
      },
      markPrompted: async (prefs) => {
        order.push('markPrompted')
        savedPrefs = prefs
      },
    })

    assert.deepEqual(order, ['notifications', 'syncPush', 'calendar', 'markPrompted'])
    assert.deepEqual(result, { notif: true, cal: false, mic: false })
    assert.deepEqual(savedPrefs, { notif: true, cal: false, mic: false })
  })

  it('Onboarding segue paridade 1:1 com o protótipo reorganizado (palco contínuo, mascote viajante e 5 cenas)', () => {
    const onbSrc = fs.readFileSync(path.join(mobileSrc, 'features/auth/screens/OnboardingScreen.tsx'), 'utf8')
    assert.ok(onbSrc.includes('OB_ANCHOR'), 'Onboarding deve interpolar âncoras OB_ANCHOR do mascote no palco')
    assert.ok(onbSrc.includes('de 5'), 'Onboarding deve exibir contador X de 5 junto à barra segmentada')
    assert.ok(onbSrc.includes('Arraste para o lado ou toque em Continuar'))
    assert.ok(onbSrc.includes('ob-back'), 'Botão voltar deve permanecer montado desde a primeira cena')

    const artSrc = fs.readFileSync(path.join(mobileSrc, 'features/auth/components/OnboardingSlideArt.tsx'), 'utf8')
    for (const marker of [
      'Me lembra de pagar o boleto sexta e resume meus e-mails',
      'Pronto, organizado',
      'Sexta · 3 planos',
      'Rotinas de hoje',
      'Saldo livre estimado',
      'Fatura fecha amanhã',
      '3 online agora',
      'Viagem em grupo',
      'Praia',
      'Serra',
    ]) {
      assert.ok(artSrc.includes(marker), `OnboardingSlideArt deve conter "${marker}" do protótipo`)
    }
  })
})
