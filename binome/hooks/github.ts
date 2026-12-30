import type { EngineInterface } from 'claude-code'

import type { Canal, Message } from '../types'
import { CORPS_MAX, CORPS_TICKET, DELAI_GH_MS, LIGNES_MAX, PAGE } from './config'
import { lireMode } from './memoire'
import { estSensible } from './prudence'
import { lireCommentaires, lireMessage } from './texte'

const CHAMPS = `.[] | {id, corps: (.body // "")[0:${CORPS_MAX}], estCoupe: ((.body // "") | length > ${CORPS_MAX}), compte: .user.login, creeLe: .created_at, majLe: .updated_at} | tojson`

/** Lance « gh » sans passer par un shell : aucun texte n'est lu comme une commande. */
async function gh($: EngineInterface, args: string[], stdin?: string): Promise<string> {
  const { exitCode, stdout, stderr, isStdoutTruncated } = await $.process.run(['gh', ...args], {
    cwd: await $.session.root(),
    timeoutMs: DELAI_GH_MS,
    ...(stdin === undefined ? {} : { stdin }),
  })
  if (exitCode !== 0) {
    throw new Error((stderr.trim().split('\n').at(-1) ?? '').slice(0, 200) || `gh s'est arrêté (code ${exitCode})`)
  }
  if (isStdoutTruncated) throw new Error('la réponse de GitHub est trop longue.')

  return stdout
}

export const messageErreur = (erreur: unknown): string => (erreur instanceof Error ? erreur.message : String(erreur))

/** Le dépôt des tickets. Un dépôt public est refusé : tout le monde lirait les messages. */
export async function lireDepot($: EngineInterface, depot: string | null): Promise<string> {
  const sortie = await gh($, ['repo', 'view', ...(depot === null ? [] : [depot]), '--json', 'nameWithOwner,isPrivate'])
  const lu = JSON.parse(sortie) as { nameWithOwner: string; isPrivate: boolean }
  if (lu.isPrivate !== true) throw new Error(`${lu.nameWithOwner} est public : les messages seraient lisibles par tous.`)

  return lu.nameWithOwner
}

export async function lireTicketGithub($: EngineInterface, depot: string, numero: number): Promise<Canal> {
  const sortie = await gh($, ['api', `repos/${depot}/issues/${numero}`, '--jq', '{titre: .title, etat: .state, pr: (.pull_request != null)} | tojson'])
  const lu = JSON.parse(sortie) as { titre: string; etat: string; pr: boolean }
  if (lu.pr) throw new Error(`#${numero} est une pull request, pas un ticket.`)
  if (lu.etat !== 'open') throw new Error(`le ticket #${numero} est fermé.`)

  return { depot, numero, titre: lu.titre }
}

export async function creerTicket($: EngineInterface, depot: string, titre: string): Promise<Canal> {
  await lireDepot($, depot)
  const sortie = await gh(
    $,
    ['api', '--method', 'POST', `repos/${depot}/issues`, '-f', `title=${titre}`, '-F', 'body=@-', '--jq', '.number'],
    CORPS_TICKET,
  )

  return { depot, numero: Number(sortie.trim()), titre }
}

/** Page par page : un ticket long ne dépasse pas la taille d'une réponse. */
export async function releverMessages($: EngineInterface, canal: Canal, depuis: string | null): Promise<Message[]> {
  const suite = depuis === null ? '' : `&since=${encodeURIComponent(depuis)}`
  const recus: Message[] = []
  for (let page = 1; ; page += 1) {
    const adresse = `repos/${canal.depot}/issues/${canal.numero}/comments?per_page=${PAGE}&page=${page}${suite}`
    const lus = lireCommentaires(await gh($, ['api', adresse, '--jq', CHAMPS]))
    recus.push(...(await Promise.all(lus.map(lireMessage))))
    if (lus.length < PAGE) return recus
  }
}

/** Publie et rend l'identifiant GitHub. La visibilité du dépôt est revue à chaque envoi. */
export async function publier($: EngineInterface, canal: Canal, corps: string, estSeul: boolean): Promise<number> {
  await lireDepot($, canal.depot)
  // Relu en dernier : la vérification du dépôt peut durer, et la personne repasser en manuel.
  if (estSeul && !(await lireMode($))) throw new Error('tu es repassé en manuel avant son départ.')
  const sortie = await gh($, ['api', '--method', 'POST', `repos/${canal.depot}/issues/${canal.numero}/comments`, '-F', 'body=@-', '--jq', '.id'], corps)

  return Number(sortie.trim())
}

/** Les fichiers suivis par git dans le projet ; vide hors d'un dépôt. */
export async function fichiersSuivis($: EngineInterface): Promise<string[]> {
  const { exitCode, stdout } = await $.process.run(['git', 'ls-files', '-z'], { cwd: await $.session.root() })

  return exitCode === 0 ? stdout.split('\0').filter(un => un !== '') : []
}

/** « --literal-pathspecs » : un chemin reste un chemin, jamais un motif de git. */
export async function estSuivi($: EngineInterface, relatif: string): Promise<boolean> {
  const { exitCode, stdout } = await $.process.run(['git', '--literal-pathspecs', 'ls-files', '-z', '--', relatif], { cwd: await $.session.root() })

  return exitCode === 0 && stdout.split('\0').includes(relatif)
}

/** Cherche un texte dans les fichiers suivis par git, sans les fichiers sensibles. */
export async function chercherDansLeCode($: EngineInterface, motif: string, chemin: string | null): Promise<string> {
  // Le projet peut être un sous-dossier d'un dépôt plus grand : on n'en sort pas.
  if (chemin !== null && (chemin.startsWith('/') || chemin.split('/').includes('..'))) throw new Error('« chemin » doit rester dans le projet.')
  const { exitCode, stdout, stderr } = await $.process.run(
    ['git', '--literal-pathspecs', 'grep', '-n', '-z', '-I', '-i', '-F', '--no-recurse-submodules', '-e', motif, '--', chemin ?? '.'],
    { cwd: await $.session.root(), timeoutMs: DELAI_GH_MS },
  )
  if (exitCode > 1) throw new Error(stderr.trim().split('\n').at(-1) || 'recherche impossible')
  const lignes = stdout.split('\n').flatMap(brute => {
    const [fichier = '', numero = '', ...texte] = brute.split('\0')

    return fichier === '' || estSensible(fichier) ? [] : [`${fichier}:${numero}: ${texte.join(' ').slice(0, 300)}`]
  })
  if (lignes.length === 0) return 'Aucun résultat dans les fichiers suivis par git.'
  const reste = lignes.length - LIGNES_MAX

  return [...lignes.slice(0, LIGNES_MAX), ...(reste > 0 ? [`… et ${reste} autres lignes : précise le motif ou le chemin.`] : [])].join('\n')
}
