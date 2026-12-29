import { expect, test } from 'claude-code/testing'

import {
  argvAntigravity,
  argvCodex,
  estFilPerdu,
  lireAntigravity,
  lireCodex,
  lireConfigCodex,
  lireDemande,
  questionTropLongue,
} from '../hooks/regles'

const jsonl = (...objets: object[]) => objets.map(objet => JSON.stringify(objet)).join('\n')
const message = (text: string, phase: string) => ({
  type: 'item.completed',
  item: { type: 'agent_message', text, phase },
})

test('--nouveau est lu seulement en tête et en entier', async () => {
  expect(lireDemande('  --nouveau  Bonjour ')).toEqual({ question: 'Bonjour', nouveau: true })
  expect(lireDemande('--nouveau')).toEqual({ question: '', nouveau: true })
  expect(lireDemande('--nouveaux cas ?')).toEqual({ question: '--nouveaux cas ?', nouveau: false })
  expect(lireDemande('explique --nouveau')).toEqual({ question: 'explique --nouveau', nouveau: false })
})

test('la longueur est comptée en octets', async () => {
  expect(questionTropLongue('a'.repeat(100_000))).toBe(false)
  expect(questionTropLongue('é'.repeat(50_001))).toBe(true)
})

test('le modèle de Codex est lu avant la première section', async () => {
  const toml = 'model = "gpt-a"\nmodel_reasoning_effort = "high"\n[profiles.x]\nmodel = "gpt-b"\n'
  expect(lireConfigCodex(toml)).toEqual({ modele: 'gpt-a', effort: 'high' })
  expect(lireConfigCodex('[profiles.x]\nmodel = "gpt-b"\n')).toEqual({ modele: '', effort: '' })
  expect(lireConfigCodex('')).toEqual({ modele: '', effort: '' })
})

test('Codex est verrouillé au premier appel comme à la reprise', async () => {
  for (const fil of [null, 'fil-1']) {
    const argv = argvCodex(fil, { modele: 'm', effort: 'high' })
    expect(argv).toContain('sandbox_mode="read-only"')
    expect(argv).toContain('approval_policy="never"')
    expect(argv).toContain('--ignore-user-config')
    expect(argv.at(-1)).toBe('-')
  }
  expect(argvCodex('fil-1', { modele: '', effort: '' }).slice(0, 3)).toEqual(['codex', 'exec', 'resume'])
})

test('Antigravity est verrouillé au premier appel comme à la reprise', async () => {
  for (const fil of [null, 'fil-1']) {
    const argv = argvAntigravity('- question', fil, '')
    const { permissions } = JSON.parse(argv[argv.indexOf('--settings') + 1] ?? '{}')
    expect(permissions.deny).toContain('write_file(*)')
    expect(permissions.deny).toContain('command(*)')
    expect(permissions.deny).toContain('mcp(*)')
    expect(argv).toContain('-p=- question')
  }
})

test('Codex : réponse finale, sans les étapes ni les avertissements', async () => {
  const sortie = jsonl(
    { type: 'thread.started', thread_id: 'fil-1' },
    { type: 'item.completed', item: { type: 'error', message: 'attention', severity: 'warning' } },
    message('Je regarde.', 'commentary'),
    message('Réponse.', 'final_answer'),
    { type: 'turn.completed' },
  )
  expect(lireCodex(sortie)).toEqual({ texte: 'Réponse.', fil: 'fil-1', erreur: null })
})

test('Codex : un tour raté donne sa cause', async () => {
  const sortie = jsonl(
    { type: 'thread.started', thread_id: 'fil-1' },
    { type: 'turn.failed', error: { message: 'modèle inconnu' } },
  )
  expect(lireCodex(sortie).erreur).toBe('modèle inconnu')
})

test('Antigravity : une réponse vide après un refus est une erreur', async () => {
  const sortie = jsonl({
    conversation_id: 'c1',
    status: 'SUCCESS',
    response: '',
    denied_actions: [{ action: 'command' }],
  })
  expect(lireAntigravity(sortie).erreur).toContain('command')
  expect(lireAntigravity(jsonl({ conversation_id: 'c1', status: 'SUCCESS', response: 'OK\n' }))).toEqual({
    texte: 'OK',
    fil: 'c1',
    erreur: null,
  })
})

test('un fil perdu est reconnu chez les deux agents', async () => {
  expect(estFilPerdu('Error: thread/resume failed: no rollout found for thread id 0 (code -32600)')).toBe(true)
  expect(estFilPerdu('conversation "0" not found')).toBe(true)
  expect(estFilPerdu('fichier not found')).toBe(false)
})
