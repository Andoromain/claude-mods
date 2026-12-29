import { FONCTIONS_COUPEES_CODEX, OPTION_NOUVEAU, QUESTION_MAX_OCTETS, REFUS_ANTIGRAVITY } from './config'

export type Demande = { question: string; nouveau: boolean }

export type Reponse = {
  texte: string | null
  fil: string | null
  erreur: string | null
}

export type ReglagesCodex = { modele: string; effort: string }

type Objet = Record<string, unknown>

const estObjet = (valeur: unknown): valeur is Objet =>
  typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur)

const texteDe = (valeur: unknown): string | null =>
  typeof valeur === 'string' && valeur.trim() !== '' ? valeur.trim() : null

/** Les objets JSON d'une sortie, une ligne chacun ; les autres lignes sont des avertissements. */
function lignesJson(sortie: string): Objet[] {
  return sortie.split('\n').flatMap(ligne => {
    if (!ligne.startsWith('{')) return []
    try {
      const objet: unknown = JSON.parse(ligne)

      return estObjet(objet) ? [objet] : []
    } catch {
      return []
    }
  })
}

export function lireDemande(args: string): Demande {
  const texte = args.trim()
  const nouveau = texte === OPTION_NOUVEAU || texte.startsWith(`${OPTION_NOUVEAU} `)

  return { question: nouveau ? texte.slice(OPTION_NOUVEAU.length).trim() : texte, nouveau }
}

export function questionTropLongue(question: string): boolean {
  return new TextEncoder().encode(question).length > QUESTION_MAX_OCTETS
}

/** Le modèle et l'effort choisis dans config.toml, avant la première section. */
export function lireConfigCodex(toml: string): ReglagesCodex {
  const entete = toml.split(/^\s*\[/m)[0] ?? ''
  const valeur = (cle: string) => new RegExp(`^\\s*${cle}\\s*=\\s*"([^"]*)"`, 'm').exec(entete)?.[1] ?? ''

  return { modele: valeur('model'), effort: valeur('model_reasoning_effort') }
}

/** La question passe par l'entrée standard (« - »). */
export function argvCodex(fil: string | null, reglages: ReglagesCodex): string[] {
  return [
    'codex',
    'exec',
    ...(fil === null ? [] : ['resume']),
    '--json',
    '--skip-git-repo-check',
    // Écarte aussi les serveurs MCP de l'utilisateur, qui tournent hors du bac à sable.
    '--ignore-user-config',
    ...FONCTIONS_COUPEES_CODEX.flatMap(fonction => ['--disable', fonction]),
    // « resume » ne connaît pas --sandbox : la même forme sert donc aux deux.
    '-c',
    'sandbox_mode="read-only"',
    '-c',
    'approval_policy="never"',
    ...(reglages.modele === '' ? [] : ['--model', reglages.modele]),
    ...(reglages.effort === '' ? [] : ['--effort', reglages.effort]),
    ...(fil === null ? [] : [fil]),
    '-',
  ]
}

export function argvAntigravity(question: string, fil: string | null, modele: string): string[] {
  return [
    'agy',
    // Collée au drapeau, une question qui commence par « - » n'est pas prise pour une option.
    `-p=${question}`,
    '--output-format',
    'json',
    // Sans serveur partagé, arrêter le processus arrête bien le travail.
    '--no-server',
    '--settings',
    JSON.stringify({ permissions: { deny: REFUS_ANTIGRAVITY } }),
    ...(modele === '' ? [] : ['--model', modele]),
    ...(fil === null ? [] : ['--conversation', fil]),
  ]
}

export function lireCodex(sortie: string): Reponse {
  const evenements = lignesJson(sortie)
  const messages = evenements.flatMap(({ type, item }) =>
    type === 'item.completed' && estObjet(item) && item.type === 'agent_message' ? [item] : [],
  )
  const finals = messages.filter(({ phase }) => phase === 'final_answer')
  const erreurs = evenements.flatMap(({ type, message, error }) => {
    if (type === 'error') return [texteDe(message) ?? 'erreur inconnue']
    if (type === 'turn.failed') return [texteDe(estObjet(error) ? error.message : null) ?? 'erreur inconnue']

    return []
  })
  // Une erreur suivie d'une fin normale a été rattrapée par Codex (reconnexion, par exemple).
  const estFini = evenements.some(({ type }) => type === 'turn.completed')

  return {
    texte: texteDe((finals.at(-1) ?? messages.at(-1))?.text),
    fil: texteDe(evenements.find(({ type }) => type === 'thread.started')?.thread_id),
    erreur: estFini ? null : (erreurs.at(-1) ?? null),
  }
}

export function lireAntigravity(sortie: string): Reponse {
  const resultat = lignesJson(sortie).findLast(({ status }) => typeof status === 'string')
  if (resultat === undefined) return { texte: null, fil: null, erreur: null }

  const texte = texteDe(resultat.response)
  const refus = Array.isArray(resultat.denied_actions)
    ? resultat.denied_actions.filter(estObjet).map(({ action }) => String(action))
    : []
  const erreurDeRefus =
    texte === null && refus.length > 0 ? `accès refusé (${refus.join(', ')}) : hors du dossier courant, fichier protégé ou lecture seule.` : null

  return {
    texte,
    fil: texteDe(resultat.conversation_id),
    erreur: resultat.status === 'SUCCESS' ? erreurDeRefus : (texteDe(resultat.error) ?? 'erreur inconnue'),
  }
}

/** La conversation à reprendre n'existe plus chez l'agent. */
export function estFilPerdu(message: string): boolean {
  return /no rollout found|conversation "[^"]*" not found/i.test(message)
}

/** La dernière ligne utile des messages d'un programme, courte. */
export function derniereLigne(texte: string): string {
  return (texte.trim().split('\n').at(-1) ?? '').slice(0, 300)
}
