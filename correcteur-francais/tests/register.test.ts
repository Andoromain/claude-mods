import { expect, test } from 'claude-code/testing'

const ARGS = {
  model: 'claude-opus-5-5',
  promptModel: 'claude-opus-5-5',
  surfaces: ['terminal'],
  tools: [],
  outputStyle: null,
  traits: [],
} as const

const MOTEUR = [
  { id: 'intro', text: 'Intro du moteur.', scope: 'shared' },
  { id: 'env_info_simple', text: 'Environnement.', scope: 'session' },
] as const

test('la consigne de correction est ajoutée en dernier, côté session', async ($, on) => {
  on('prompt.compose', () => ({ sections: MOTEUR }))

  const { sections } = await $.prompt.compose(ARGS)

  expect(sections.map((s) => s.id)).toEqual(['intro', 'env_info_simple', 'correcteur-francais:consigne'])
  const consigne = sections[sections.length - 1]
  expect(consigne.scope).toBe('session')
  expect(consigne.text).toContain('**Correction :**')
  expect(consigne.text).toContain('Français : correct.')
})

test('la consigne n’est jamais en double', async ($, on) => {
  on('prompt.compose', () => ({
    sections: [...MOTEUR, { id: 'correcteur-francais:consigne', text: 'ancienne', scope: 'session' }],
  }))

  const { sections } = await $.prompt.compose(ARGS)

  const consignes = sections.filter((s) => s.id === 'correcteur-francais:consigne')
  expect(consignes.length).toBe(1)
  expect(consignes[0].text).not.toBe('ancienne')
})
