import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Plan, Resume, Vue } from '../types'
import { COMMANDE, COMMIT, CONSIGNE, OUTIL, PANNEAU, TITRE } from './config'
import { lirePlans, modifier } from './memoire'
import { dessiner, dessinerBande } from './panneau'
import { appliquer, cleDe, cocher, enTexte, estLecture, lireDemande, planVide, resumer, type Demande } from './regles'

const VUE: Vue = { detailsOuverts: false, faitsOuverts: false, coteOuvert: false, estFerme: false, dernierCoche: null }
const SANS_PLAN: Plan | null = null
const AUCUN: Resume[] = []

// Changer l'étiquette quand la forme change : elle écarte ce qu'une version d'avant a gardé.
const planAffiche = atom({ plugin: 'avancement', key: 'plan' } as const, SANS_PLAN, { shape: 'plan-1' })
const autres = atom({ plugin: 'avancement', key: 'autres' } as const, AUCUN, { shape: 'autres-2' })
const vue = atom({ plugin: 'avancement', key: 'vue' } as const, VUE, { shape: 'vue-2' })
const commits = atom({ plugin: 'avancement', key: 'commits' } as const, 0)
const ouverture = atom({ plugin: 'avancement', key: 'ouverture' } as const, 0)
const actif = { plugin: 'avancement', key: 'actif' } as const

/** Affiche ce plan ; les autres chantiers du projet restent à un clic. */
async function afficher($: EngineInterface, plan: Plan | null, plans: readonly Plan[]): Promise<void> {
  await update($, planAffiche, () => plan)
  await update($, autres, () => plans.filter(un => un.cle !== plan?.cle).map(resumer))
  await $.state.set(actif, plan?.cle ?? null, { lasts: 'transcript' })
}

/** Relit la mémoire : le plan de cette conversation, sinon le dernier du projet. */
async function recharger($: EngineInterface): Promise<Plan | null> {
  const plans = await lirePlans($, await $.session.root())
  const { value: cle } = await $.state.get(actif)
  const plan = plans.find(un => un.cle === cle) ?? plans[0] ?? null
  await afficher($, plan, plans)

  return plan
}

/** Ouvre le panneau, puis fait redessiner la ligne de résumé, qui s'efface s'il est à l'écran. */
async function placer($: EngineInterface): Promise<boolean> {
  const { isPlaced } = await $.ui.open({ id: PANNEAU, title: TITRE })
  await update($, ouverture, n => n + 1)

  return isPlaced
}

async function ouvrir($: EngineInterface): Promise<boolean> {
  await update($, vue, avant => ({ ...avant, estFerme: false }))

  return placer($)
}

async function choisir($: EngineInterface, cle: string): Promise<void> {
  const plans = await lirePlans($, await $.session.root())
  await afficher($, plans.find(plan => plan.cle === cle) ?? null, plans)
  await update($, commits, () => 0)
  await update($, vue, avant => ({ ...avant, dernierCoche: null }))
}

/** La personne coche un point : le plan est gardé, et le modèle le saura à son prochain message. */
async function cocherPoint($: EngineInterface, id: string): Promise<void> {
  const plan = await read($, planAffiche)
  if (plan === null) return
  const maintenant = await $.clock.now()
  const apres = await modifier($, plan, avant => ({ plan: cocher(avant, id, maintenant) }))
  if ('erreur' in apres) {
    $.ui.toast(`Avancement : ${apres.erreur}`)

    return
  }
  await update($, planAffiche, () => apres.plan)
  const point = apres.plan.points.find(un => un.id === id)
  if (point === undefined) return
  await update($, vue, avant => ({ ...avant, dernierCoche: point.cocheDepuis === null ? null : id }))
  const geste = point.etat === 'fait' ? 'a coché « C’est fait » pour' : 'a annulé « C’est fait » pour'
  await $.session.append({
    message: {
      type: 'user',
      content: [{ type: 'text', text: `[Panneau Avancement] L'utilisateur ${geste} le point « ${point.titre} » ({${id}}).` }],
    },
  })
}

type Reponse = { texte: string } | { erreur: string }

async function ecrirePlan($: EngineInterface, demande: Demande): Promise<Reponse> {
  const racine = await $.session.root()
  const plans = await lirePlans($, racine)
  const affiche = await read($, planAffiche)
  const cle = demande.chantier === null ? affiche?.cle : cleDe(racine, demande.chantier)
  const connu = plans.find(plan => plan.cle === cle)
  const liste = plans.map(plan => `« ${plan.titre} »`).join(', ')

  if (connu === undefined && (estLecture(demande) || demande.chantier === null)) {
    return estLecture(demande)
      ? { texte: `Aucun plan à ce titre. Chantiers de ce projet : ${liste || 'aucun'}. Donne « chantier » et « points » pour en créer un.` }
      : { erreur: `donne « chantier » pour créer un plan. Chantiers de ce projet : ${liste || 'aucun'}.` }
  }

  const depart = connu ?? planVide(racine, demande.chantier ?? '')
  if (estLecture(demande)) {
    await afficher($, depart, plans)

    return { texte: `${enTexte(depart, true)}\n\nChantiers de ce projet : ${liste}.` }
  }

  const maintenant = await $.clock.now()
  const apres = await modifier($, depart, avant => appliquer(avant, demande, maintenant))
  if ('erreur' in apres) return apres
  await afficher($, apres.plan, plans)
  await update($, commits, () => 0)
  await update($, vue, avant => ({ ...avant, dernierCoche: null }))
  if (!(await read($, vue)).estFerme) void placer($)

  return { texte: enTexte(apres.plan, true) }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: COMMANDE, description: 'Montre où en est le plan et ce qui reste à faire' })
    await $.tool.register(OUTIL)
    const plan = await recharger($)
    if (plan !== null && !(await read($, vue)).estFerme) void placer($)

    return next(e)
  })

  on('prompt.compose', async ($, e, next) => {
    const compose = await next(e)

    // Une délégation ou une session sans l'outil n'a pas à lire la consigne.
    return e.tools.includes('mcp__avancement__plan')
      ? { sections: [...compose.sections, { id: 'avancement:consigne', text: CONSIGNE, scope: 'session' }] }
      : compose
  })

  on('command.run', { command: COMMANDE }, async $ => {
    const plan = await recharger($)
    const estPlace = await ouvrir($)
    if (estPlace) return { text: 'Panneau « Avancement » ouvert.' }

    return { text: plan === null ? 'Aucun plan pour ce projet.' : enTexte(plan, false) }
  })

  on('tool.run', { tool: 'mcp__avancement__plan' }, async ($, e) => {
    const lue = lireDemande(e)
    if ('erreur' in lue) return { deny: `Plan inchangé : ${lue.erreur}` }
    const reponse = await ecrirePlan($, lue.demande)

    return 'erreur' in reponse ? { deny: `Plan inchangé : ${reponse.erreur}` } : { result: reponse.texte }
  })

  // Un commit vient d'être fait : le panneau prévient que le plan est peut-être en retard.
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const resultat = await next(e)
    if (resultat.deny === undefined && resultat.isError !== true && COMMIT.test(e.command)) {
      await update($, commits, n => n + 1)
    }

    return resultat
  })

  on('ui.close', { id: PANNEAU }, async ($, e, next) => {
    if (e.origin.kind === 'person') await update($, vue, avant => ({ ...avant, estFerme: true }))

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANNEAU }, async ($, e) =>
    dessiner(
      $.ui.resolve(e),
      {
        plan: await read($, planAffiche),
        autres: await read($, autres),
        vue: await read($, vue),
        commits: await read($, commits),
        maintenant: await $.clock.now(),
      },
      {
        cocher: id => void cocherPoint($, id),
        copier: commande => void $.ui.copy({ text: commande, surface: e.surface }),
        basculer: section => void update($, vue, avant => ({ ...avant, [section]: !avant[section] })),
        choisir: cle => void choisir($, cle),
      },
    ),
  )

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const plan = await read($, planAffiche)
    const { estFerme } = await read($, vue)
    // Lue pour redessiner la ligne quand le panneau vient d'être placé.
    await read($, ouverture)
    const estALEcran = (await $.ui.panes()).some(pane => pane.id === PANNEAU && pane.isPlaced && pane.isShown)
    if (e.props.hasSurvey || (estALEcran && !estFerme)) return next(e)

    return dessinerBande($.ui.resolve(e), plan, () => void ouvrir($))
  })
}
