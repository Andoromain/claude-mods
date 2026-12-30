import { expect, test } from 'claude-code/testing'

import type { Automate } from '../types'
import { debuterTour, estSensible, jugerOutil, noterAutre, noterPersonne, raisonsDeRetenir, repere } from '../hooks/prudence'

const REPOS: Automate = { estGarde: false, ticketLu: null, attendus: [], personne: [], autres: [], lectures: 0, envois: 0 }
const raisons = (texte: string, extra: { aVerifier?: boolean; automate?: Automate; type?: 'annonce' | 'message' } = {}) =>
  raisonsDeRetenir({ nom: 'Ando', type: extra.type ?? 'message', texte, branche: null, fichiers: [] }, { aVerifier: extra.aVerifier ?? false, automate: extra.automate ?? REPOS, ticket: 'a/b#1' })

test('un message ordinaire part seul', () => {
  for (const texte of ['Je commence SP-1603, voir CreationDossier.php:155-160.', 'Fusionné le 2026-12-30 10:46:12, PR 244.', 'Étape 12, 14, 16 et 18 finies.']) {
    expect(raisons(texte)).toEqual([])
  }
})

test('ce qui ressemble à une donnée de client attend un clic', () => {
  for (const texte of ['écris à jean@exemple.fr', 'FR76 3000 6000 0112 3456 7890 189', 'SIREN 750 778 631', 'appelle le 06.12.34.56.78', 'carte 4970-1012-3456-7890', '+1 (415) 555-0123', '06  12  34  56  78', '06/12/2024/56', '06/12/2024 56', '06/12/2024 567', '06/12/2024 56:99']) {
    expect(raisons(texte).length).toBeGreaterThan(0)
  }
})

test('un doute, un message long ou une annonce en réaction attendent un clic', () => {
  expect(raisons('ok', { aVerifier: true })).toEqual(['Claude demande ta vérification'])
  expect(raisons('x'.repeat(2501))).toEqual(['message long'])
  const garde = { ...REPOS, estGarde: true, ticketLu: 'a/b#1' }
  expect(raisons('ok', { automate: { ...garde, ticketLu: 'autre/depot#2' } })).toEqual(["le message lu venait d'un autre ticket"])
  expect(raisons('ok', { automate: garde, type: 'annonce' }).length).toBe(1)
  expect(raisons('ok', { automate: garde })).toEqual([])
})

test('sous la garde, seuls les outils de lecture passent', () => {
  for (const outil of ['Bash', 'Edit', 'Write', 'Agent', 'WebFetch', 'Skill', 'Grep', 'mcp__autre__envoyer', 'CronCreate', '']) expect(jugerOutil(outil, '/projet/a')).toBe('refus')
  for (const outil of ['mcp__binome__lire', 'mcp__binome__preparer', 'mcp__binome__chercher']) expect(jugerOutil(outil, undefined)).toBe('permis')
  expect(jugerOutil('Read', '/projet/a')).toEqual({ chemin: '/projet/a' })
  expect(jugerOutil('Read', undefined)).toBe('refus')
})

test('un fichier de secrets est reconnu où qu’il soit', () => {
  for (const chemin of ['.env', 'a/.env.prod', 'cle.pem', 'x/id_rsa', 'config/secrets.php', 'storage/logs/laravel.log', 'auth.json', 'secrets/client.json', 'a/.ssh/config']) expect(estSensible(chemin)).toBe(true)
  for (const chemin of ['app/Environnement.php', 'docs/keys.md', 'package.json']) expect(estSensible(chemin)).toBe(false)
})

test('un nom qui est une adresse e-mail attend un clic', () => {
  expect(raisonsDeRetenir({ nom: 'a@b.fr', type: 'message', texte: 'ok', branche: null, fichiers: [] }, { aVerifier: false, automate: REPOS, ticket: 'a/b#1' }).length).toBe(1)
})

const attendu = { ...REPOS, attendus: [{ jeton: 'j1', ticket: 'a/b#1' }] }
const lecture = `Un mod écrit : ${repere('j1')} Bonjour`

test('la lecture mise en file est gardée même si la personne a écrit entre-temps', () => {
  const apresTourPrecedent = debuterTour(noterPersonne(attendu, 'fais la suite'), 'fais la suite')
  expect(apresTourPrecedent).toMatchObject({ estGarde: false, attendus: [{ jeton: 'j1', ticket: 'a/b#1' }] })
  expect(debuterTour(apresTourPrecedent, lecture)).toMatchObject({ estGarde: true, attendus: [] })
})

test('un message écrit avant la lecture mais traité après lève la garde', () => {
  const garde = debuterTour(noterPersonne(attendu, 'vas-y'), lecture)
  expect(garde.estGarde).toBe(true)
  expect(debuterTour(garde, 'tâche de fond finie').estGarde).toBe(true)
  expect(debuterTour(garde, 'vas-y').estGarde).toBe(false)
})

test('un tour inconnu est gardé tant qu’une lecture est attendue', () => {
  expect(debuterTour(attendu, 'texte réécrit par un autre mod').estGarde).toBe(true)
  expect(debuterTour(noterPersonne(attendu, 'oui'), 'notification : oui, fini').estGarde).toBe(true)
  expect(debuterTour(REPOS, 'tâche de fond finie').estGarde).toBe(false)
})

test('une notification passée avant « oui » ne lève pas la garde à sa place', () => {
  const garde = noterPersonne({ ...REPOS, estGarde: true }, 'oui')
  expect(debuterTour(garde, 'tâche de fond finie').estGarde).toBe(true)
  const commande = noterAutre(noterPersonne({ ...REPOS, estGarde: true }, '/relire', true), 'tâche de fond finie')
  const apres = debuterTour(commande, 'tâche de fond finie')
  expect(apres.estGarde).toBe(true)
  expect(debuterTour(apres, 'Relis en suivant…').estGarde).toBe(false)
})

test('à texte égal, un autre prompt ne passe pas pour la personne', () => {
  const garde = noterAutre(noterPersonne({ ...REPOS, estGarde: true }, 'oui'), 'oui')
  const apres = debuterTour(garde, 'oui')
  expect(apres.estGarde).toBe(true)
  expect(debuterTour(apres, 'oui').estGarde).toBe(false)
})

test('une commande dont le texte change lève quand même la garde', () => {
  const garde = { ...REPOS, estGarde: true }
  expect(debuterTour(garde, 'tâche de fond finie').estGarde).toBe(true)
  expect(debuterTour(noterPersonne(garde, '/relire 12', true), 'Relis la demande 12 en suivant…').estGarde).toBe(false)
})
