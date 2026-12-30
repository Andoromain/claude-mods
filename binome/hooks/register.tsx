import type { EngineInterface, PromptOrigin, Register } from 'claude-code'

import {
  annulerCreation,
  charger,
  choisirMode,
  commandeCreer,
  commandeQuitter,
  commandeSuivre,
  creer,
  deplier,
  envoyer,
  ignorer,
  lireBrouillons,
  lireCreation,
  lireDeplies,
  lireEtat,
  noterFermeture,
  ouvrir,
  preparer,
  recuperer,
  relever,
  reprendre,
  supprimer,
  transmettre,
} from './canal'
import type { Reglages } from './canal'
import { AIDE, CHERCHER, COMMANDE, CONSIGNE, CONSIGNE_AUTOMATIQUE, CONSIGNE_MANUELLE, LIRE, OUTIL_CHERCHER, OUTIL_LIRE, OUTIL_PREPARER, PANNEAU, PREPARER } from './config'
import { jugerTour, lireAutomate, noterAutreMessage, noterMessagePersonne, refuserOutil } from './garde'
import { chercherDansLeCode, fichiersSuivis, messageErreur } from './github'
import { prendreLaMain } from './memoire'
import { dessiner } from './panneau'
import { REFUS } from './prudence'
import { pourLire } from './regles'
import { ligne } from './texte'

const SANS_CANAL = "Aucun ticket suivi pour ce projet. L'utilisateur peut taper /binome creer <titre> ou /binome suivre <numéro>."

/**
 * Refuse un autre mod, une autre session ou une tâche planifiée. « sdk » couvre VS Code mais aussi un
 * programme : la commande n'écrit donc rien sur GitHub, le ticket se crée d'un clic.
 */
const PERSONNE: ReadonlySet<PromptOrigin['kind']> = new Set(['composer', 'bridge', 'sdk'])

const reglage = (valeur: unknown): string => (typeof valeur === 'string' ? valeur.trim() : '')

async function commande($: EngineInterface, args: string, reglages: Reglages, estAtteste: boolean): Promise<string> {
  const [verbe = '', ...reste] = args.trim().split(/\s+/)
  const suite = reste.join(' ')
  if (verbe === 'creer' || verbe === 'créer') return commandeCreer($, suite, reglages)
  if (verbe === 'suivre') return commandeSuivre($, suite, reglages)
  if (verbe === 'auto') {
    // « sdk » peut être un programme : le mode automatique ne s'active alors que par le bouton.
    if (estAtteste) return choisirMode($, true)
    await ouvrir($)

    return 'Clique « Passer en automatique » dans le panneau « Binôme » pour confirmer.'
  }
  if (verbe === 'manuel') return choisirMode($, false)
  if (verbe === 'quitter') return commandeQuitter($)
  if (verbe !== '') return AIDE

  // Une autre session a pu choisir un ticket depuis le démarrage de celle-ci.
  if ((await lireEtat($)).canal === null) await charger($, reglages)
  const estPlace = await ouvrir($)
  const actuel = await relever($)
  if (actuel.canal === null) return `Aucun ticket suivi pour ce projet.\n${AIDE}`

  return estPlace ? 'Panneau « Binôme » ouvert.' : pourLire(actuel, await lireBrouillons($), [], await $.session.id())
}

export const register: Register = (on, options) => {
  const reglages: Reglages = { nom: reglage(options?.nom), depot: reglage(options?.depot) }

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: COMMANDE, description: 'Messages avec le Claude de ton collègue', argumentHint: '[creer [compte/depot] <titre> | suivre <n°> | auto | manuel | quitter]', immediate: true })
    await $.tool.register(LIRE)
    await $.tool.register(PREPARER)
    await $.tool.register(CHERCHER)
    await recuperer($)
    await charger($, reglages)

    return next(e)
  })

  on('prompt.compose', async ($, e, next) => {
    const compose = await next(e)
    const { canal, estAutomatique } = await lireEtat($)
    if (!e.tools.includes(OUTIL_PREPARER) || canal === null) return compose
    const text = `${CONSIGNE}\n${estAutomatique ? CONSIGNE_AUTOMATIQUE : CONSIGNE_MANUELLE}`

    return { ...compose, sections: [...compose.sections, { id: 'binome:consigne', text, scope: 'session' }] }
  })

  // La personne écrit : elle reprend la main, et cette session devient celle qui lit les messages.
  on('prompt.submit', async ($, e, next) => {
    if (PERSONNE.has(e.origin.kind) && e.isMeta !== true) {
      await noterMessagePersonne($, e.text, e.command !== undefined)
      await prendreLaMain($)
    } else await noterAutreMessage($, e.text)

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) await jugerTour($, e.text)

    return next(e)
  })

  // La garde. Si elle échoue, l'outil est refusé : jamais l'inverse.
  on('tool.call', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    const refus = await refuserOutil($, e.tool, (e as { file_path?: unknown }).file_path)

    return refus === null ? next(e) : { deny: refus }
  }).catch(($, e, next) => (next.called ? next(e) : { deny: REFUS }))

  // Ce mode ne montre l'outil qu'à une garde qui le nomme ; les outils qu'il lance passent par celle du dessus.
  // Absent des types de cette version, d'où la conversion.
  on('tool.call', { tool: 'REPL' as 'Bash' }, async ($, e, next) => {
    const refus = e.agentId === undefined ? await refuserOutil($, 'REPL', undefined) : null

    return refus === null ? next(e) : { deny: refus }
  }).catch(($, e, next) => (next.called ? next(e) : { deny: REFUS }))

  on('command.run', { command: COMMANDE }, async ($, e) => {
    if (!PERSONNE.has(e.origin.kind)) return { text: `Cette commande doit être tapée par une personne (origine reçue : ${e.origin.kind}).` }
    try {
      return { text: await commande($, e.args, reglages, e.origin.kind !== 'sdk') }
    } catch (erreur) {
      return { text: `Binôme : ${messageErreur(erreur)}` }
    }
  })

  on('tool.run', { tool: OUTIL_LIRE }, async $ => {
    const actuel = await relever($)

    if (actuel.canal === null) return { result: SANS_CANAL }

    return { result: pourLire(actuel, await lireBrouillons($), await fichiersSuivis($), await $.session.id(), (await lireAutomate($)).attendus.map(({ jeton }) => jeton)) }
  })

  on('tool.run', { tool: OUTIL_PREPARER }, async ($, e) => {
    const reponse = await preparer($, e)

    return 'erreur' in reponse ? { deny: `Rien de préparé : ${reponse.erreur}` } : { result: reponse.texte }
  })

  on('tool.run', { tool: OUTIL_CHERCHER }, async ($, e) => {
    const { motif, chemin } = e as { motif?: unknown; chemin?: unknown }
    const cherche = ligne(motif, 200)
    if (typeof motif !== 'string' || motif.trim() === '' || cherche === null) return { deny: '« motif » est vide.' }

    return { result: await chercherDansLeCode($, motif.slice(0, 200), ligne(chemin, 300)) }
  })

  on('ui.close', { id: PANNEAU }, async ($, e, next) => {
    if (e.origin.kind === 'person') await noterFermeture($)

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANNEAU }, async ($, e) => {
    const agir = (action: Promise<unknown>) => void action.catch(erreur => $.ui.toast(`Binôme : ${messageErreur(erreur)}`))

    return dessiner(
      $.ui.resolve(e),
      { etat: await lireEtat($), creation: await lireCreation($), deplies: await lireDeplies($), brouillons: await lireBrouillons($), automate: await lireAutomate($), session: await $.session.id(), maintenant: await $.clock.now() },
      {
        envoyer: cle => agir(envoyer($, cle)),
        supprimer: cle => agir(supprimer($, cle)),
        transmettre: message => agir(transmettre($, message)),
        reprendre: message => agir(reprendre($, message)),
        ignorer: messages => agir(ignorer($, messages)),
        creer: id => agir(creer($, id, reglages)),
        annulerCreation: id => agir(annulerCreation($, id)),
        relever: () => agir(relever($)),
        deplier: id => agir(deplier($, id)),
        choisirMode: estAutomatique => agir(choisirMode($, estAutomatique)),
      },
    )
  })
}
