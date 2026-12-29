import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

const PANNEAU = {
  plugin: 'avancement',
  component: 'Pane',
  requestId: 'avancement',
  props: {
    title: 'Avancement',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

const BANDE = {
  plugin: 'avancement',
  component: 'AbovePrompt',
  requestId: 'avancement',
} as const

const OUTIL = 'mcp__avancement__plan'

/** Le monde sous le mod : une horloge, une mémoire, un projet, et ce qui a été demandé à l'écran. */
function monde(on: On, estPlace = true, memoire: Readonly<Record<string, unknown>> = {}) {
  const vu = { ouvertures: 0, copies: [] as string[] }
  mock.clock(on, { now: 1_800_000_000_000 })
  mock.store(on, memoire)
  const session = mock.session(on)
  on('session.root', () => ({ value: '/projet' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'avancement' } }))
  on('tool.register', () => ({ value: { tool: OUTIL } }))
  on('ui.open', () => {
    vu.ouvertures += 1

    return { value: estPlace ? { isPlaced: true } : { isPlaced: false, reason: 'aucune surface' } }
  })
  on('ui.copy', (_, e) => {
    vu.copies.push(e.text)

    return { value: { isCopied: true } }
  })

  return { vu, session }
}

const POINTS = [
  { id: 'export', titre: 'Export Excel', etat: 'fait' },
  { id: 'filtre', titre: 'Filtre par module', etat: 'en_cours' },
  { id: 'migrations', titre: 'Lancer les migrations', etat: 'a_toi', commande: 'php artisan migrate' },
]

test('le plan écrit par l’outil se voit sur chaque surface', async ($, on) => {
  const { vu } = monde(on)
  await $.tool.call({ tool: OUTIL, chantier: 'Contacts', points: POINTS })
  expect(vu.ouvertures).toBe(1)

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANNEAU, surface })
    expect((await ui.find({ type: 'Text', text: /Filtre par module/ }))?.text).toBe('Filtre par module')
    expect(await ui.find({ type: 'Text', text: /À TOI · 1/ })).toBeDefined()
    // Le terminé est replié tant qu'on ne l'ouvre pas.
    expect(await ui.find({ type: 'Text', text: /Export Excel/ })).toBe(undefined)
    await ui.unmount()
  }
})

test('« C’est fait » est gardé et le modèle en est prévenu', async ($, on) => {
  const { session, vu } = monde(on)
  await $.tool.call({ tool: OUTIL, chantier: 'Contacts', points: POINTS })
  const ui = await $.ui.mount({ ...PANNEAU, surface: 'vscode' })
  await ui.press({ key: 'copie-migrations' })
  expect(vu.copies.join()).toBe('php artisan migrate')
  await ui.press({ key: 'coche-migrations' })
  await ui.press({ key: 'section-fait' })
  expect(await ui.find({ type: 'Text', text: /Lancer les migrations/ })).toBeDefined()
  expect(JSON.stringify(session.appended())).toContain('Lancer les migrations')

  const lu = await $.tool.call({ tool: OUTIL })
  expect(JSON.stringify(lu)).toContain("coché par l'utilisateur")
  await ui.unmount()
})

test('deux chantiers gardent chacun leur plan, un clic passe de l’un à l’autre', async ($, on) => {
  monde(on)
  await $.tool.call({ tool: OUTIL, chantier: 'Contacts', points: POINTS })
  await $.tool.call({ tool: OUTIL, chantier: 'Pilotage', points: [{ id: 'g', titre: 'Graphiques' }] })
  const ui = await $.ui.mount({ ...PANNEAU, surface: 'vscode' })
  expect(await ui.find({ type: 'Text', text: /Graphiques/ })).toBeDefined()
  await ui.press({ key: 'chantier-plan:/projet:contacts' })
  expect(await ui.find({ type: 'Text', text: /Filtre par module/ })).toBeDefined()
  await ui.unmount()
})

test('une demande fausse est refusée et ne change rien', async ($, on) => {
  monde(on)
  await $.tool.call({ tool: OUTIL, chantier: 'Contacts', points: POINTS })
  const refus = await $.tool.call({ tool: OUTIL, points: [{ id: 'nouveau' }] })
  expect(JSON.stringify(refus)).toContain('Plan inchangé')
  expect(JSON.stringify(await $.tool.call({ tool: OUTIL }))).not.toContain('nouveau')
})

test('un commit après la mise à jour prévient, la mise à jour suivante l’efface', async ($, on) => {
  monde(on)
  on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: '', stderr: '', interrupted: false } }))
  await $.tool.call({ tool: OUTIL, chantier: 'Contacts', points: POINTS })
  await $.tool.call({ tool: 'Bash', command: 'cd /projet && git commit -m "x"' })
  const ui = await $.ui.mount({ ...PANNEAU, surface: 'vscode' })
  expect(await ui.find({ type: 'Text', text: /1 commit depuis/ })).toBeDefined()
  await $.tool.call({ tool: OUTIL, points: [{ id: 'filtre', etat: 'fait' }] })
  expect(await ui.find({ type: 'Text', text: /commit depuis/ })).toBe(undefined)
  await ui.unmount()
})

test('une nouvelle session retrouve le plan du projet', async ($, on) => {
  const plan = {
    cle: 'plan:/projet:contacts', racine: '/projet', titre: 'Contacts', reference: null, lien: null, majA: 5,
    points: [{ id: 'f', titre: 'Filtre', etat: 'a_faire', explication: null, qui: null, commande: null, cocheDepuis: null }],
  }
  const ailleurs = { ...plan, cle: 'plan:/autre:x', racine: '/autre', titre: 'Autre projet', majA: 9 }
  monde(on, true, { [plan.cle]: plan, [ailleurs.cle]: ailleurs })
  await $.session.start({ cwd: '/projet', surface: 'vscode', isInteractive: true })
  const ui = await $.ui.mount({ ...BANDE, surface: 'vscode', props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 5, bodyColumns: 80, scroll: { offset: 0, bodyRows: 5 }, view: {} } })
  expect(await ui.find({ type: 'Text', text: /Ensuite : Filtre/ })).toBeDefined()
  await ui.unmount()
})

test('sans panneau possible, /avancement écrit le plan dans le chat', async ($, on) => {
  monde(on, false)
  await $.tool.call({ tool: OUTIL, chantier: 'Contacts', points: POINTS })
  const reponse = await $.command.run({ command: 'avancement', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })
  expect(JSON.stringify(reponse)).toContain('Lancer les migrations')
})
