import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import type { Brouillon } from '../types'
import { empreinteDe, rediger } from '../hooks/texte'

const PANNEAU = {
  plugin: 'binome',
  component: 'Pane',
  requestId: 'binome',
  surface: 'vscode',
  props: { title: 'Binôme', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const
const LIRE = 'mcp__binome__lire'
const PREPARER = 'mcp__binome__preparer'
const CANAL = { depot: 'compte/prive', numero: 7, titre: 'Binôme : Contacts' }
const SUIVI = { 'canal:/projet': CANAL }
const DEPART = { cwd: '/projet', surface: 'vscode', isInteractive: true } as const

type Commentaire = { id: number; corps: string; estCoupe: boolean; compte: string; creeLe: string; majLe: string }

const brouillonDe = (texte: string, extra: Partial<Brouillon> = {}): Brouillon => ({
  cle: 'cle-distante', type: 'message', texte, branche: null, fichiers: [], nom: 'Collègue', cible: CANAL, statut: 'pret', jeton: null, erreur: null, ...extra,
})
const duCollegue = (id: number, texte: string, extra: Partial<Brouillon> = {}): Commentaire => ({
  id,
  corps: rediger(brouillonDe(texte, extra)),
  estCoupe: false,
  compte: 'compte-x',
  creeLe: '2026-12-30T08:00:00Z',
  majLe: '2026-12-30T08:00:00Z',
})

/** Un faux GitHub en mémoire : aucun test ne lance de programme. */
function monde(on: On, memoire: Readonly<Record<string, unknown>> = {}) {
  const github = {
    appels: [] as string[][], corps: [] as string[], fil: [] as Commentaire[],
    attente: Promise.resolve(), estPrive: true, envoiEchoue: false, reponsePerdue: false, lectureEchoue: false,
  }
  const vu = { envois: [] as Record<string, unknown>[], toasts: [] as string[], occupe: Promise.resolve(), minuteurs: 0, refus: null as string | null }
  const horloge = mock.clock(on, { now: Date.parse('2026-12-30T09:00:00Z') })
  const magasin = new Map<string, { value: unknown; version: number }>(Object.entries(memoire).map(([cle, value]) => [cle, { value, version: 1 }]))
  on('store.get', (_, e) => {
    const garde = magasin.get(e.key) ?? { value: undefined, version: 0 }

    return (e.isVersioned === true ? garde : { value: garde.value }) as never
  })
  on('store.set', (_, e) => {
    const { version } = magasin.get(e.key) ?? { version: 0 }
    const attendue = (e as { ifVersion?: number }).ifVersion
    if (attendue !== undefined && attendue !== version) return { value: { isSet: false, version } } as never
    magasin.set(e.key, { value: e.value, version: version + 1 })

    return { value: { isSet: true, version: version + 1 } } as never
  })
  on('store.delete', (_, e) => {
    magasin.delete(e.key)

    return { value: undefined } as never
  })
  const session = mock.session(on)
  const sortie = (stdout: string, exitCode = 0, stderr = '') => ({
    value: { exitCode, stdout, stderr, isStdoutTruncated: false, isStderrTruncated: false },
  })
  on('clock.every', { ms: 60_000 }, (_, e, next) => {
    vu.minuteurs += 1

    return next(e)
  })
  on('session.root', () => ({ value: '/projet' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.redact', (_, e) => ({ value: e.text.replace(/ghp_\w+/g, '***') }))
  on('command.register', () => ({ value: { command: 'binome' } }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__binome__${e.name}` } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', (_, e) => {
    vu.toasts.push(String(e.text))

    return { value: undefined }
  })
  on('prompt.submit', async (_, e) => {
    vu.envois.push({ ...e })
    await vu.occupe

    return vu.refus === null ? { text: e.text } : { drop: vu.refus }
  })
  on('process.run', async (_, e) => {
    const { argv, init } = e
    github.appels.push([...argv])
    if (argv[0] === 'git') return sortie(argv[1] === 'config' ? 'Ando\n' : 'app/G.php\0')
    if (argv[1] === 'repo') return sortie(JSON.stringify({ nameWithOwner: argv[3] === '--json' ? 'compte/prive' : argv[3], isPrivate: github.estPrive }))
    if (argv.includes('POST') && argv.some(un => un.endsWith('/comments'))) {
      if (github.envoiEchoue) return sortie('', 1, 'réseau coupé')
      const id = 1000 + github.fil.length
      const corps = init?.stdin ?? ''
      github.corps.push(corps)
      github.fil.push({ id, corps, estCoupe: false, compte: 'moi', creeLe: '2026-12-30T09:00:00Z', majLe: '2026-12-30T09:00:00Z' })

      return github.reponsePerdue ? sortie('', 1, 'délai dépassé') : sortie(String(id))
    }
    if (argv.includes('POST')) {
      await github.attente

      return sortie('7')
    }
    const page = /comments\?per_page=(\d+)&page=(\d+)/.exec(argv.join(' '))
    if (page !== null) {
      const [taille, numero] = [Number(page[1]), Number(page[2])]

      return github.lectureEchoue
        ? sortie('', 1, 'lecture impossible')
        : sortie(github.fil.slice((numero - 1) * taille, numero * taille).map(un => JSON.stringify(un)).join('\n'))
    }

    return sortie(JSON.stringify({ titre: CANAL.titre, etat: 'open', pr: false }))
  })
  const ecritures = () => github.appels.filter(argv => argv.includes('POST')).length

  return { github, vu, horloge, session, ecritures, magasin }
}

const cleDe = (reponse: unknown): string => /Brouillon ([\w-]+) prêt/.exec(JSON.stringify(reponse))?.[1] ?? 'absent'
const taper = (args: string, kind: 'composer' | 'sdk' | 'peer' = 'sdk') =>
  ({ command: 'binome', args, origin: { kind }, presentation: { isFullscreen: false, columns: 80 } }) as const

test('sans ticket suivi : ni programme lancé, ni minuteur', async ($, on) => {
  const { github, vu, horloge } = monde(on)
  await $.session.start(DEPART)
  await horloge.advance(10 * 60_000)
  expect(JSON.stringify(await $.tool.call({ tool: PREPARER, type: 'message', texte: 'Bonjour' }))).toContain('aucun ticket suivi')
  expect(JSON.stringify(await $.tool.call({ tool: LIRE }))).toContain('Aucun ticket suivi')
  expect(github.appels.length).toBe(0)
  expect(vu.minuteurs).toBe(0)
})

test('l’outil ne fait qu’un brouillon : seul « Envoyer » publie, et exactement ce qui est montré', async ($, on) => {
  const { github, horloge, session, ecritures } = monde(on, SUIVI)
  await $.session.start(DEPART)
  const reponse = await $.tool.call({ tool: PREPARER, type: 'annonce', texte: 'Je commence.\u200b', branche: 'feat/fusions', fichiers: ['app/A.php'] })
  expect(JSON.stringify(reponse)).toContain('PAS envoyé')
  await horloge.advance(5 * 60_000)
  expect(ecritures()).toBe(0)

  const ui = await $.ui.mount(PANNEAU)
  for (const morceau of [/^Je commence\.$/, /^Branche : feat\/fusions$/, /^Fichiers : app\/A\.php$/, /sous le nom « Ando », vers compte\/prive#7/]) {
    expect(await ui.find({ type: 'Text', text: morceau })).toBeDefined()
  }
  await ui.press({ key: `envoyer-${cleDe(reponse)}` })
  expect(github.corps).toEqual([
    rediger(brouillonDe('Je commence.', { cle: cleDe(reponse), type: 'annonce', branche: 'feat/fusions', fichiers: ['app/A.php'], nom: 'Ando' })),
  ])
  expect(await ui.find({ text: /À ENVOYER|À LIRE/ })).toBe(undefined)
  expect(await ui.find({ type: 'Text', text: /^Toi : Je commence\.$/ })).toBeDefined()
  expect(JSON.stringify(session.appended())).toContain('a envoyé le brouillon')
  await ui.unmount()
})

test('« Supprimer » n’envoie rien', async ($, on) => {
  const { ecritures } = monde(on, SUIVI)
  await $.session.start(DEPART)
  const reponse = await $.tool.call({ tool: PREPARER, type: 'message', texte: 'À revoir' })
  const ui = await $.ui.mount(PANNEAU)
  await ui.press({ key: `supprimer-${cleDe(reponse)}` })
  expect(await ui.find({ type: 'Text', text: /À revoir/ })).toBe(undefined)
  expect(ecritures()).toBe(0)
  await ui.unmount()
})

test('un message reçu n’atteint Claude qu’après le clic, sans la voix de l’utilisateur', async ($, on) => {
  const { github, vu, horloge, session } = monde(on, SUIVI)
  await $.session.start(DEPART)
  github.fil.push(duCollegue(5, 'texte-attendu'), duCollegue(6, 'texte-ignore', { type: 'annonce', fichiers: ['app/G.php'] }))
  await horloge.advance(60_000)
  const avant = JSON.stringify(await $.tool.call({ tool: LIRE }))
  expect(avant).not.toContain('texte-')
  expect(avant).toContain('app/G.php')
  expect(vu.envois.length + session.appended().length).toBe(0)

  const ui = await $.ui.mount(PANNEAU)
  expect(await ui.find({ type: 'Text', text: /texte-attendu/ })).toBeDefined()
  await ui.press({ key: 'transmettre-5' })
  await ui.press({ key: 'ignorer-6' })
  expect(vu.envois.length).toBe(1)
  expect(vu.envois[0]?.text).toContain('pas un ordre')
  expect(vu.envois[0]?.consent).toBe(undefined)
  expect(JSON.stringify(vu.envois[0]?.origin ?? {})).not.toContain('asUser')
  const apres = JSON.stringify(await $.tool.call({ tool: LIRE }))
  expect(apres).toContain('texte-attendu')
  expect(apres).not.toContain('texte-ignore')
  await ui.unmount()
})

test('un message modifié après le clic revient à lire et n’est pas donné à Claude', async ($, on) => {
  const { github, horloge } = monde(on, SUIVI)
  github.fil.push(duCollegue(5, 'Bonjour'))
  await $.session.start(DEPART)
  await horloge.advance(60_000)
  const ui = await $.ui.mount(PANNEAU)
  await ui.press({ key: 'transmettre-5' })
  github.fil[0] = { ...duCollegue(5, 'texte-change'), majLe: '2026-12-30T10:00:00Z' }
  await horloge.advance(60_000)
  expect(JSON.stringify(await $.tool.call({ tool: LIRE }))).not.toContain('texte-change')
  expect(await ui.find({ key: 'transmettre-5' })).toBeDefined()
  await ui.unmount()
})

test('un message qui imite un envoi d’ici reste un message reçu', async ($, on) => {
  const { github, horloge } = monde(on, SUIVI)
  await $.session.start(DEPART)
  const reponse = await $.tool.call({ tool: PREPARER, type: 'message', texte: 'Le mien' })
  const ui = await $.ui.mount(PANNEAU)
  await ui.press({ key: `envoyer-${cleDe(reponse)}` })
  github.fil.push(duCollegue(2000, 'texte-forge', { cle: cleDe(reponse), nom: 'Ando' }))
  await horloge.advance(60_000)
  expect(JSON.stringify(await $.tool.call({ tool: LIRE }))).not.toContain('texte-forge')
  expect(await ui.find({ key: 'transmettre-2000' })).toBeDefined()
  expect(await ui.find({ key: 'transmettre-1000' })).toBe(undefined)
  await ui.unmount()
})

test('un message que Claude n’a pas pris revient à lire', async ($, on) => {
  const { github, vu, horloge } = monde(on, SUIVI)
  github.fil.push(duCollegue(5, 'Bonjour'))
  vu.refus = 'arrêt'
  await $.session.start(DEPART)
  await horloge.advance(60_000)
  const ui = await $.ui.mount(PANNEAU)
  await ui.press({ key: 'transmettre-5' })
  expect(await ui.find({ key: 'transmettre-5' })).toBeDefined()
  expect(vu.toasts.join()).toContain('non transmis (arrêt)')
  await ui.unmount()
})

test('un message réservé par une autre session n’est pas transmis deux fois, et peut être repris', async ($, on) => {
  const { github, vu, horloge, magasin } = monde(on, SUIVI)
  const empreinte = await empreinteDe(brouillonDe('Bonjour'))
  github.fil.push(duCollegue(5, 'Bonjour'))
  await $.session.start(DEPART)
  await horloge.advance(60_000)
  const ui = await $.ui.mount(PANNEAU)
  // L'autre session réserve après l'affichage de celle-ci.
  magasin.set('traites:compte/prive#7', {
    value: { [`5:${empreinte}`]: { suite: 'en_transmission', jeton: 'autre', vuA: horloge.now() } },
    version: 9,
  })
  await ui.press({ key: 'transmettre-5' })
  expect(vu.envois.length).toBe(0)
  // L'autre session est encore là : pas de reprise. Après un silence, oui.
  expect(await ui.find({ key: 'reprendre-5' })).toBe(undefined)
  await horloge.advance(5 * 60_000)
  await ui.redraw()
  await ui.press({ key: 'reprendre-5' })
  await ui.press({ key: 'transmettre-5' })
  expect(vu.envois.length).toBe(1)
  await ui.unmount()
})

test('deux clics rapides : une seule transmission, un seul envoi', async ($, on) => {
  const { github, vu, horloge, ecritures } = monde(on, SUIVI)
  github.fil.push(duCollegue(5, 'Bonjour'))
  await $.session.start(DEPART)
  await horloge.advance(60_000)
  const reponse = await $.tool.call({ tool: PREPARER, type: 'message', texte: 'Réponse' })
  const ui = await $.ui.mount(PANNEAU)
  await Promise.allSettled([ui.press({ key: 'transmettre-5' }), ui.press({ key: 'transmettre-5' })])
  await Promise.allSettled([ui.press({ key: `envoyer-${cleDe(reponse)}` }), ui.press({ key: `envoyer-${cleDe(reponse)}` })])
  expect(vu.envois.length).toBe(1)
  expect(ecritures()).toBe(1)
  await ui.unmount()
})

test('réponse perdue puis lecture impossible : rien n’est renvoyé tant qu’on ne sait pas', async ($, on) => {
  const { github, ecritures } = monde(on, SUIVI)
  await $.session.start(DEPART)
  const envoyer = { key: `envoyer-${cleDe(await $.tool.call({ tool: PREPARER, type: 'message', texte: 'Essai' }))}` }
  const ui = await $.ui.mount(PANNEAU)
  github.reponsePerdue = true
  github.lectureEchoue = true
  await ui.press(envoyer)
  expect(await ui.find({ type: 'Text', text: /Envoi non confirmé : délai dépassé/ })).toBeDefined()
  await ui.press(envoyer)
  expect(ecritures()).toBe(1)
  expect(await ui.find({ type: 'Text', text: /impossible de vérifier/ })).toBeDefined()
  github.lectureEchoue = false
  await ui.press(envoyer)
  expect(ecritures()).toBe(1)
  expect(await ui.find({ text: /À ENVOYER|À LIRE/ })).toBe(undefined)
  await ui.unmount()
})

test('réponse perdue puis message modifié sur GitHub : il ne repart pas', async ($, on) => {
  const { github, ecritures } = monde(on, SUIVI)
  await $.session.start(DEPART)
  const envoyer = { key: `envoyer-${cleDe(await $.tool.call({ tool: PREPARER, type: 'message', texte: 'Essai' }))}` }
  const ui = await $.ui.mount(PANNEAU)
  github.reponsePerdue = true
  github.lectureEchoue = true
  await ui.press(envoyer)
  github.lectureEchoue = false
  const [arrive] = github.fil
  if (arrive === undefined) throw new Error('rien sur GitHub')
  github.fil[0] = { ...arrive, corps: `${arrive.corps.replace('Essai', 'Essai modifié')}\n\najout` }
  await ui.press(envoyer)
  expect(ecritures()).toBe(1)
  expect(await ui.find({ text: /À ENVOYER/ })).toBe(undefined)
  // Modifié ailleurs, il n'est plus « d'ici » : il faut le relire.
  expect(await ui.find({ type: 'Text', text: /Essai modifié/ })).toBeDefined()
  await ui.unmount()
})

test('le titre du ticket, écrit par un autre, n’est pas rendu à Claude', async ($, on) => {
  monde(on)
  await $.session.start(DEPART)
  const reponse = JSON.stringify(await $.command.run(taper('suivre 7')))
  expect(reponse).toContain('issues/7')
  expect(reponse).not.toContain(CANAL.titre)
})

test('rouvrir le panneau pendant une création ne permet pas de la doubler', async ($, on) => {
  const { github, ecritures } = monde(on)
  await $.session.start(DEPART)
  await $.command.run(taper('creer Contacts'))
  const ui = await $.ui.mount(PANNEAU)
  let liberer = (): void => {}
  github.attente = new Promise<void>(resolve => {
    liberer = resolve
  })
  const creation = ui.press({ key: 'creer' })
  await $.command.run(taper(''))
  expect(JSON.stringify(await $.command.run(taper('creer Autre')))).toContain('déjà en cours')
  expect(await ui.find({ key: 'creer' })).toBe(undefined)
  liberer()
  await creation
  expect(ecritures()).toBe(1)
  await ui.unmount()
})

test('un envoi raté garde le brouillon, qui repart au clic suivant', async ($, on) => {
  const { github } = monde(on, SUIVI)
  await $.session.start(DEPART)
  const envoyer = { key: `envoyer-${cleDe(await $.tool.call({ tool: PREPARER, type: 'message', texte: 'Essai' }))}` }
  const ui = await $.ui.mount(PANNEAU)
  github.envoiEchoue = true
  await ui.press(envoyer)
  expect(await ui.find({ type: 'Text', text: /Envoi non confirmé : réseau coupé/ })).toBeDefined()
  github.envoiEchoue = false
  await ui.press(envoyer)
  expect(github.fil.length).toBe(1)
  await ui.unmount()
})

test('un dépôt devenu public bloque l’envoi', async ($, on) => {
  const { github, ecritures } = monde(on, SUIVI)
  await $.session.start(DEPART)
  const reponse = await $.tool.call({ tool: PREPARER, type: 'message', texte: 'Essai' })
  github.estPrive = false
  const ui = await $.ui.mount(PANNEAU)
  await ui.press({ key: `envoyer-${cleDe(reponse)}` })
  expect(ecritures()).toBe(0)
  expect(await ui.find({ type: 'Text', text: /est public/ })).toBeDefined()
  await ui.unmount()
})

test('un brouillon ne part jamais sur un autre ticket que le sien', async ($, on) => {
  const { ecritures } = monde(on, SUIVI)
  await $.session.start(DEPART)
  const reponse = await $.tool.call({ tool: PREPARER, type: 'message', texte: 'Confidentiel' })
  await $.command.run(taper('suivre https://github.com/compte/autre/issues/8'))
  const ui = await $.ui.mount(PANNEAU)
  await ui.press({ key: `envoyer-${cleDe(reponse)}` })
  expect(ecritures()).toBe(0)
  expect(await ui.find({ type: 'Text', text: /n'est plus le ticket suivi/ })).toBeDefined()
  await ui.unmount()
})

test('deux remplacements simultanés ne laissent qu’un brouillon', async ($, on) => {
  monde(on, SUIVI)
  await $.session.start(DEPART)
  const remplace = cleDe(await $.tool.call({ tool: PREPARER, type: 'message', texte: 'Un' }))
  const reponses = await Promise.all(['Deux', 'Trois'].map(texte => $.tool.call({ tool: PREPARER, type: 'message', texte, remplace })))
  expect(reponses.filter(un => JSON.stringify(un).includes('PAS envoyé')).length).toBe(1)
  const ui = await $.ui.mount(PANNEAU)
  expect(await ui.find({ type: 'Text', text: /À ENVOYER · 1/ })).toBeDefined()
  await ui.unmount()
})

test('un secret est refusé dans un brouillon comme dans un titre', async ($, on) => {
  const { horloge, ecritures } = monde(on, SUIVI)
  await $.session.start(DEPART)
  await horloge.advance(1)
  expect(JSON.stringify(await $.tool.call({ tool: PREPARER, type: 'message', texte: 'la clé ghp_abc123' }))).toContain('mot de passe')
  expect(JSON.stringify(await $.command.run(taper('creer ghp_abc123')))).toContain('mot de passe')
  expect(ecritures()).toBe(0)
})

test('un ticket ne se crée que d’un clic, dans un dépôt privé', async ($, on) => {
  const { github, ecritures } = monde(on)
  await $.session.start(DEPART)
  expect(JSON.stringify(await $.command.run(taper('creer Contacts', 'peer')))).toContain('tapée par une personne')
  github.estPrive = false
  expect(JSON.stringify(await $.command.run(taper('creer Contacts')))).toContain('public')
  github.estPrive = true
  await $.command.run(taper('creer Contacts'))
  expect(ecritures()).toBe(0)
  const ui = await $.ui.mount(PANNEAU)
  expect(await ui.find({ type: 'Text', text: /^Binôme : Contacts$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /compte\/prive/ })).toBeDefined()
  await ui.press({ key: 'creer' })
  expect(ecritures()).toBe(1)
  expect(await ui.find({ text: /TICKET À CRÉER/ })).toBe(undefined)
  expect(await ui.find({ key: 'relever' })).toBeDefined()
  await ui.unmount()
})

test('une panne de GitHub ne libère pas un message que cette session transmet encore', async ($, on) => {
  const { github, vu, horloge } = monde(on, SUIVI)
  github.fil.push(duCollegue(5, 'Bonjour'))
  await $.session.start(DEPART)
  await horloge.advance(60_000)
  const ui = await $.ui.mount(PANNEAU)
  let liberer = (): void => {}
  vu.occupe = new Promise<void>(resolve => {
    liberer = resolve
  })
  const clic = ui.press({ key: 'transmettre-5' })
  github.lectureEchoue = true
  for (let minute = 0; minute < 6; minute += 1) await horloge.advance(60_000)
  await ui.redraw()
  expect(await ui.find({ key: 'reprendre-5' })).toBe(undefined)
  liberer()
  await clic
  expect(vu.envois.length).toBe(1)
  await ui.unmount()
})

test('un ticket peut être créé dans un dépôt donné dans la commande', async ($, on) => {
  const { github } = monde(on)
  await $.session.start(DEPART)
  await $.command.run(taper('creer compte/messages Gestion des contacts'))
  const ui = await $.ui.mount(PANNEAU)
  expect(await ui.find({ type: 'Text', text: /^Binôme : Gestion des contacts$/ })).toBeDefined()
  await ui.press({ key: 'creer' })
  expect(github.appels.some(argv => argv.includes('repos/compte/messages/issues'))).toBe(true)
  await ui.unmount()
})

test('quitter arrête les relèves, même décidé dans une autre session', async ($, on) => {
  const { github, horloge, magasin } = monde(on, SUIVI)
  await $.session.start(DEPART)
  await horloge.advance(60_000)
  magasin.delete('canal:/projet')
  await horloge.advance(60_000)
  const avant = github.appels.length
  await horloge.advance(5 * 60_000)
  expect(github.appels.length).toBe(avant)
  expect(JSON.stringify(await $.tool.call({ tool: LIRE }))).toContain('Aucun ticket suivi')
})

test('un long ticket est lu page par page, sans rien perdre', async ($, on) => {
  const { github, horloge } = monde(on, SUIVI)
  for (let id = 1; id <= 65; id += 1) github.fil.push(duCollegue(id, `m${id}`))
  await $.session.start(DEPART)
  await horloge.advance(60_000)
  const ui = await $.ui.mount(PANNEAU)
  expect(await ui.find({ type: 'Text', text: /À LIRE · 65/ })).toBeDefined()
  await ui.unmount()
})

test('le panneau se dessine sur chaque surface', async ($, on) => {
  const { github, horloge } = monde(on, SUIVI)
  github.fil.push(duCollegue(5, 'Bonjour', { type: 'annonce', branche: 'feat/x', fichiers: ['a.php'] }))
  await $.session.start(DEPART)
  await horloge.advance(60_000)
  await $.tool.call({ tool: PREPARER, type: 'message', texte: 'Réponse' })
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANNEAU, surface })
    for (const morceau of [/À ENVOYER · 1/, /À LIRE · 1/, /^Réponse$/, /^compte-x : Bonjour$/]) {
      expect(await ui.find({ type: 'Text', text: morceau })).toBeDefined()
    }
    await ui.unmount()
  }
})

test('une valeur gardée par une ancienne version est écartée', async ($, on) => {
  mock.clock(on)
  on('state.get', () => ({ value: { value: [{ vieux: true }], version: 1 } }))
  const ui = await $.ui.mount(PANNEAU)
  expect(await ui.find({ type: 'Text', text: /Aucun ticket suivi/ })).toBeDefined()
  await ui.unmount()
})
