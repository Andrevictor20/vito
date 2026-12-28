import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEMO_HEADLINES,
  DEMO_SCENES,
  DEMO_SCENE_COUNT,
  demoSceneById,
  nextSceneIndex,
} from '../demo/demoScenes'

describe('demoScenes — dados das quatro cenas v6 da demonstração', () => {
  it('contém exatamente quatro cenas canônicas v6', () => {
    assert.equal(DEMO_SCENE_COUNT, 4)
    assert.equal(DEMO_SCENES.length, 4)
    assert.deepEqual(
      DEMO_HEADLINES,
      [
        'cuidar das finanças',
        'ler seus e-mails',
        'automatizar rotinas',
        'organizar a agenda',
      ],
    )
    assert.equal(DEMO_SCENES[0].id, 'financas-uber')
    assert.equal(DEMO_SCENES[1].id, 'emails')
    assert.equal(DEMO_SCENES[2].id, 'rotina-manha')
    assert.equal(DEMO_SCENES[3].id, 'dentista')
  })

  it('cena 1 — cuidar das finanças: Uber + R$ 212', () => {
    const s = DEMO_SCENES[0]
    assert.equal(s.headline, 'cuidar das finanças')
    assert.equal(s.tone, 'fin')
    assert.equal(s.userText, 'Quanto gastei com Uber esse mês?')
    assert.equal(s.vitoText, 'R$ 212,40 em 14 corridas (+18% vs média).')
    assert.equal(s.card.kind, 'finance')
    assert.equal(s.card.title, 'Uber · Outubro')
    assert.equal(s.card.trailing, 'value')
    assert.equal(s.card.trailingValue, 'R$ 212')
  })

  it('cena 2 — ler seus e-mails: Ana Souza + tag Urgente', () => {
    const s = DEMO_SCENES[1]
    assert.equal(s.headline, 'ler seus e-mails')
    assert.equal(s.tone, 'red')
    assert.equal(s.userText, 'Tem algum e-mail urgente hoje?')
    assert.equal(s.vitoText, 'Sim — Ana Souza pediu retorno na proposta.')
    assert.equal(s.card.kind, 'email')
    assert.equal(s.card.title, 'Ana Souza · Proposta')
    assert.equal(s.card.tagLabel, 'Urgente')
  })

  it('cena 3 — automatizar rotinas: Resumo da manhã + Ativo', () => {
    const s = DEMO_SCENES[2]
    assert.equal(s.headline, 'automatizar rotinas')
    assert.equal(s.tone, 'orange')
    assert.equal(s.userText, 'Todo dia às 7h30, me manda um resumo do meu dia')
    assert.equal(s.card.kind, 'radar')
    assert.equal(s.card.title, 'Resumo da manhã')
    assert.equal(s.card.trailing, 'status')
    assert.equal(s.card.tagLabel, 'Ativo')
  })

  it('cena 4 — organizar a agenda: Dentista + check', () => {
    const s = DEMO_SCENES[3]
    assert.equal(s.headline, 'organizar a agenda')
    assert.equal(s.tone, 'blue')
    assert.equal(s.userText, 'Dentista terça às 15h')
    assert.equal(s.vitoText, 'Marcado. Sem conflitos na sua agenda.')
    assert.equal(s.card.kind, 'agenda')
    assert.equal(s.card.title, 'Dentista')
    assert.equal(s.card.trailing, 'check')
  })

  it('demoSceneById e nextSceneIndex funcionam para todas as 4 cenas', () => {
    assert.equal(demoSceneById('financas-uber')?.id, 'financas-uber')
    assert.equal(demoSceneById('nao-existe'), undefined)
    for (let i = 0; i < 4; i += 1) {
      assert.equal(nextSceneIndex(i), (i + 1) % 4)
    }
  })
})
