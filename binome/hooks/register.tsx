import type { EngineInterface, PromptOrigin, Register } from 'claude-code'

import {
  annulerCreation,
  charger,
  commandeCreer,
  commandeQuitter,
  commandeSuivre,
  creer,
  envoyer,
  ignorer,
  lireBrouillons,
  lireCreation,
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
import { AIDE, COMMANDE, CONSIGNE, LIRE, OUTIL_LIRE, OUTIL_PREPARER, PANNEAU, PREPARER } from './config'
import { fichiersSuivis, messageErreur } from './github'
import { dessiner } from './panneau'
import { pourLire } from './regles'

const SANS_CANAL = "Aucun ticket suivi pour ce projet. L'utilisateur peut taper /binome creer <titre> ou /binome suivre <numéro>."

/**
 * Refuse un autre mod, une autre session ou une tâche planifiée. « sdk » couvre VS Code mais aussi un
 * programme : la commande n'écrit donc rien sur GitHub, le ticket se crée d'un clic.
 */
const PERSONNE: ReadonlySet<PromptOrigin['kind']> = new Set(['composer', 'bridge', 'sdk'])

const reglage = (valeur: unknown): string => (typeof valeur === 'string' ? valeur.trim() : '')

async function commande($: EngineInterface, args: string, reglages: Reglages): Promise<string> {
  const [verbe = '', ...reste] = args.trim().split(/\s+/)
  const suite = reste.join(' ')
  if (verbe === 'creer' || verbe === 'créer') return commandeCreer($, suite, reglages)
  if (verbe === 'suivre') return commandeSuivre($, suite, reglages)
  if (verbe === 'quitter') return commandeQuitter($)
  if (verbe !== '') return AIDE

  // Une autre session a pu choisir un ticket depuis le démarrage de celle-ci.
  if ((await lireEtat($)).canal === null) await charger($, reglages)
  const estPlace = await ouvrir($)
  const actuel = await relever($)
  if (actuel.canal === null) return `Aucun ticket suivi pour ce projet.\n${AIDE}`

  return estPlace ? 'Panneau « Binôme » ouvert.' : pourLire(actuel, await lireBrouillons($), [])
}

export const register: Register = (on, options) => {
  const reglages: Reglages = { nom: reglage(options?.nom), depot: reglage(options?.depot) }

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: COMMANDE, description: 'Messages avec le Claude de ton collègue', argumentHint: '[creer [compte/depot] <titre> | suivre <n°> | quitter]' })
    await $.tool.register(LIRE)
    await $.tool.register(PREPARER)
    await recuperer($)
    await charger($, reglages)

    return next(e)
  })

  on('prompt.compose', async ($, e, next) => {
    const compose = await next(e)
    if (!e.tools.includes(OUTIL_PREPARER) || (await lireEtat($)).canal === null) return compose

    return { ...compose, sections: [...compose.sections, { id: 'binome:consigne', text: CONSIGNE, scope: 'session' }] }
  })

  on('command.run', { command: COMMANDE }, async ($, e) => {
    if (!PERSONNE.has(e.origin.kind)) return { text: `Cette commande doit être tapée par une personne (origine reçue : ${e.origin.kind}).` }
    try {
      return { text: await commande($, e.args, reglages) }
    } catch (erreur) {
      return { text: `Binôme : ${messageErreur(erreur)}` }
    }
  })

  on('tool.run', { tool: OUTIL_LIRE }, async $ => {
    const actuel = await relever($)

    if (actuel.canal === null) return { result: SANS_CANAL }

    return { result: pourLire(actuel, await lireBrouillons($), await fichiersSuivis($)) }
  })

  on('tool.run', { tool: OUTIL_PREPARER }, async ($, e) => {
    const reponse = await preparer($, e)

    return 'erreur' in reponse ? { deny: `Rien de préparé : ${reponse.erreur}` } : { result: reponse.texte }
  })

  on('ui.close', { id: PANNEAU }, async ($, e, next) => {
    if (e.origin.kind === 'person') await noterFermeture($)

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANNEAU }, async ($, e) => {
    const agir = (action: Promise<unknown>) => void action.catch(erreur => $.ui.toast(`Binôme : ${messageErreur(erreur)}`))

    return dessiner(
      $.ui.resolve(e),
      { etat: await lireEtat($), creation: await lireCreation($), brouillons: await lireBrouillons($), maintenant: await $.clock.now() },
      {
        envoyer: cle => agir(envoyer($, cle)),
        supprimer: cle => agir(supprimer($, cle)),
        transmettre: message => agir(transmettre($, message)),
        reprendre: message => agir(reprendre($, message)),
        ignorer: messages => agir(ignorer($, messages)),
        creer: id => agir(creer($, id, reglages)),
        annulerCreation: id => agir(annulerCreation($, id)),
        relever: () => agir(relever($)),
      },
    )
  })
}
