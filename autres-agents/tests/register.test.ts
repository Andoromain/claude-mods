import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const ORIGINE = { kind: 'composer' } as const
const PRESENTATION = { isFullscreen: false, columns: 80 } as const

const codexRepond = (texte: string, fil = 'fil-1') =>
  [
    { type: 'thread.started', thread_id: fil },
    { type: 'item.completed', item: { type: 'agent_message', text: texte, phase: 'final_answer' } },
    { type: 'turn.completed' },
  ]
    .map(objet => JSON.stringify(objet))
    .join('\n')

const agyRepond = (texte: string) => JSON.stringify({ conversation_id: 'c1', status: 'SUCCESS', response: texte })

type Reponse = { stdout?: string; stderr?: string }

/** Remplace les deux programmes et garde les commandes reçues. */
function simuler(on: On, repondre: (argv: readonly string[]) => Reponse) {
  const appels: { argv: readonly string[]; input?: string }[] = []
  mock.clock(on)
  on('ui.status', () => ({ value: undefined }))
  on('process.run', () => ({
    value: { exitCode: 0, stdout: 'model = "gpt-test"', stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
  }))
  on('process.spawn', async function* (_, e) {
    appels.push({ argv: e.argv, input: e.input })
    const { stdout = '', stderr = '' } = repondre(e.argv)
    // En deux morceaux, comme une vraie sortie.
    const milieu = Math.floor(stdout.length / 2)
    if (stdout !== '') yield { stream: 'stdout' as const, text: stdout.slice(0, milieu) }
    if (stdout !== '') yield { stream: 'stdout' as const, text: stdout.slice(milieu) }
    if (stderr !== '') yield { stream: 'stderr' as const, text: stderr }

    return { value: { code: stderr === '' ? 0 : 1, signal: null } }
  })

  return appels
}

test('/gpt affiche la réponse, puis reprend la même conversation', async ($, on) => {
  const appels = simuler(on, () => ({ stdout: codexRepond('Bonjour.') }))

  const { text } = await $.command.run({ command: 'gpt', args: 'Salut', origin: ORIGINE, presentation: PRESENTATION })
  await $.command.run({ command: 'gpt', args: 'Encore', origin: ORIGINE, presentation: PRESENTATION })
  await $.command.run({ command: 'gpt', args: '--nouveau Stop', origin: ORIGINE, presentation: PRESENTATION })

  expect(text).toBe('Codex :\n\nBonjour.')
  expect(appels[0]?.argv).toContain('gpt-test')
  expect(appels[0]?.argv.includes('resume')).toBe(false)
  expect(appels[1]?.argv).toContain('fil-1')
  expect(appels[1]?.input).toBe('Encore')
  expect(appels[2]?.argv.includes('resume')).toBe(false)
})

test('une conversation disparue est recommencée une fois', async ($, on) => {
  const appels = simuler(on, argv =>
    argv.includes('resume')
      ? { stderr: 'Error: no rollout found for thread id fil-1 (code -32600)' }
      : { stdout: codexRepond('Voilà.') },
  )

  await $.command.run({ command: 'gpt', args: 'Un', origin: ORIGINE, presentation: PRESENTATION })
  const { text } = await $.command.run({ command: 'gpt', args: 'Deux', origin: ORIGINE, presentation: PRESENTATION })

  expect(appels.length).toBe(3)
  expect(text).toContain('nouvelle conversation')
  expect(text).toContain('Voilà.')
})

test('sans question, rien ne part', async ($, on) => {
  const appels = simuler(on, () => ({ stdout: agyRepond('x') }))
  const { text } = await $.command.run({ command: 'antigravity', args: ' ', origin: ORIGINE, presentation: PRESENTATION })

  expect(text).toContain('/antigravity')
  expect(appels.length).toBe(0)
})

test("l'outil interroge les deux, et garde l'avis de l'un si l'autre échoue", async ($, on) => {
  simuler(on, argv => (argv[0] === 'codex' ? { stderr: 'non connecté' } : { stdout: agyRepond('Avis.') }))
  // Un appel d'outil passe par tool.call ; le moteur, dessous, raise tool.run : on l'appelle directement.
  const reponse = await $.tool.run({ tool: 'mcp__autres-agents__demander', qui: 'les_deux', question: 'Q ?' } as never)

  expect(String(reponse.result)).toContain("Codex n'a pas répondu : non connecté")
  expect(String(reponse.result)).toContain('Antigravity :\n\nAvis.')
})

test("une limite d'usage n'est pas prise pour une mauvaise installation", async ($, on) => {
  simuler(on, () => ({ stdout: JSON.stringify({ type: 'turn.failed', error: { message: 'usage limit' } }) }))
  const { text } = await $.command.run({ command: 'gpt', args: 'Q', origin: ORIGINE, presentation: PRESENTATION })

  expect(text).toBe("Codex n'a pas répondu : usage limit")
})

test('un agent absent de la machine : la réponse dit comment l’installer', async ($, on) => {
  simuler(on, () => {
    throw new Error('ENOENT')
  })
  const { text } = await $.command.run({ command: 'antigravity', args: 'Q', origin: ORIGINE, presentation: PRESENTATION })

  expect(text).toContain('agy login')
})

test('un agent muet est arrêté après 10 minutes', async ($, on) => {
  const horloge = mock.clock(on)
  on('ui.status', () => ({ value: undefined }))
  on('process.spawn', async function* () {
    yield { stream: 'stdout' as const, text: ' ' }
    await new Promise(() => {})
  })
  const tour = $.command.run({ command: 'antigravity', args: 'Q', origin: ORIGINE, presentation: PRESENTATION })
  await horloge.advance(10 * 60 * 1000)
  const { text } = await tour

  expect(text).toContain('après 10 minutes')
  expect(text?.includes('agy login')).toBe(false)
})

test('la consigne est ajoutée en dernier, une seule fois', async ($, on) => {
  on('prompt.compose', () => ({
    sections: [
      { id: 'intro', text: 'Intro.', scope: 'shared' },
      { id: 'autres-agents:consigne', text: 'ancienne', scope: 'session' },
    ],
  }))
  const { sections } = await $.prompt.compose({
    model: 'claude-opus-5-5',
    promptModel: 'claude-opus-5-5',
    surfaces: ['terminal'],
    tools: [],
    outputStyle: null,
    traits: [],
  })

  expect(sections.map(({ id }) => id)).toEqual(['intro', 'autres-agents:consigne'])
  expect(sections.at(-1)?.text).toContain('mcp__autres-agents__demander')
})

test("l'outil refuse un agent inconnu", async ($, on) => {
  simuler(on, () => ({}))
  const reponse = await $.tool.run({ tool: 'mcp__autres-agents__demander', qui: 'toString', question: 'Q' } as never)

  expect(reponse.deny).toContain('antigravity')
})
