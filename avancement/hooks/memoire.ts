import type { EngineInterface } from 'claude-code'

import type { Plan } from '../types'
import { PREFIXE } from './config'
import { estPlan } from './regles'

const ESSAIS = 5

/** Tous les plans de ce projet, du plus récent au plus ancien. */
export async function lirePlans($: EngineInterface, racine: string): Promise<Plan[]> {
  const cles = (await $.store.keys()).filter(cle => cle.startsWith(`${PREFIXE}${racine}:`))
  const lus = await Promise.all(cles.map(cle => $.store.get(cle)))

  return lus
    .filter(estPlan)
    .filter(plan => plan.racine === racine)
    .sort((a, b) => b.majA - a.majA)
}

/**
 * Relit le plan, le change et l'écrit seulement si personne ne l'a changé entre-temps :
 * deux sessions sur le même chantier ne s'effacent pas l'une l'autre.
 */
export async function modifier(
  $: EngineInterface,
  depart: Plan,
  changer: (plan: Plan) => { plan: Plan } | { erreur: string },
): Promise<{ plan: Plan } | { erreur: string }> {
  for (let essai = 0; essai < ESSAIS; essai += 1) {
    const { value, version } = await $.store.get(depart.cle, { isVersioned: true })
    const apres = changer(estPlan(value) ? value : depart)
    if ('erreur' in apres) return apres
    const { isSet } = await $.store.set(depart.cle, apres.plan, { ifVersion: version })
    if (isSet) return apres
  }

  return { erreur: 'le plan est en cours de modification dans une autre session, réessaie.' }
}
