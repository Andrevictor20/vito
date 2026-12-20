import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const MOBILE_SRC = path.resolve(__dirname, '..')

const WAVE9_FILES = [
  'features/profile/screens/IntegrationsScreen.tsx',
  'features/profile/components/IntegrationAppIcon.tsx',
  'features/profile/components/IntegrationDetailSheet.tsx',
  'features/profile/screens/AiProvidersScreen.tsx',
  'features/profile/screens/ProfileScreen.tsx',
  'features/profile/screens/VoiceSettingsScreen.tsx',
  'features/profile/screens/BehaviorScreen.tsx',
  'features/profile/screens/MemoryScreen.tsx',
  'features/store/screens/StoreScreen.tsx',
  'features/profile/components/ai/AiProviderLogo.tsx',
]

test('Onda 9 — Perfil e ecossistema usam BrandLogo e SVGs próprios sem @expo/vector-icons', () => {
  for (const rel of WAVE9_FILES) {
    const content = fs.readFileSync(path.join(MOBILE_SRC, rel), 'utf8')
    assert.equal(content.includes('@expo/vector-icons'), false, `${rel} não deve importar @expo/vector-icons`)
    assert.equal(content.includes('MaterialIcons'), false, `${rel} não deve referenciar MaterialIcons`)
  }
  const integrations = fs.readFileSync(path.join(MOBILE_SRC, 'features/profile/screens/IntegrationsScreen.tsx'), 'utf8')
  assert.equal(
    integrations.includes('IntegrationsDirectorySections') && integrations.includes('IntegrationDetailSheet'),
    true,
    'IntegrationsScreen deve renderizar IntegrationsDirectorySections e IntegrationDetailSheet'
  )

  const integrationIcon = fs.readFileSync(path.join(MOBILE_SRC, 'features/profile/components/IntegrationAppIcon.tsx'), 'utf8')
  assert.equal(integrationIcon.includes('BrandLogo'), true, 'IntegrationAppIcon deve usar BrandLogo')

  const aiLogo = fs.readFileSync(path.join(MOBILE_SRC, 'features/profile/components/ai/AiProviderLogo.tsx'), 'utf8')
  assert.equal(aiLogo.includes('BrandLogo'), true, 'AiProviderLogo deve delegar para BrandLogo')
})
