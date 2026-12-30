import type { EngineInterface } from 'claude-code'

import type { Canal, Publies, Traites } from '../types'
import { estPublies, estTraites } from './regles'

const ESSAIS = 5
/** Messages déjà signalés gardés en mémoire, les plus récents. */
const NOTIFIES_MAX = 200

const cleCanal = (racine: string): string => `canal:${racine}`
const cleTraites = ({ depot, numero }: Canal): string => `traites:${depot}#${numero}`
const clePublies = ({ depot, numero }: Canal): string => `publies:${depot}#${numero}`
const cleNotifies = ({ depot, numero }: Canal): string => `notifies:${depot}#${numero}`

const estCanal = (valeur: unknown): valeur is Canal => {
  const canal = valeur as Partial<Canal> | null | undefined

  return typeof canal?.depot === 'string' && typeof canal.numero === 'number' && typeof canal.titre === 'string'
}

export const memeCanal = (a: Canal | null, b: Canal | null): boolean => a?.depot === b?.depot && a?.numero === b?.numero

/** Le ticket suivi par ce projet, commun à toutes les sessions de la machine. */
export async function lireCanal($: EngineInterface): Promise<Canal | null> {
  const canal = await $.store.get(cleCanal(await $.session.root()))

  return estCanal(canal) ? canal : null
}

export async function retenirCanal($: EngineInterface, canal: Canal | null): Promise<void> {
  const cle = cleCanal(await $.session.root())
  await (canal === null ? $.store.delete(cle) : $.store.set(cle, canal))
}

export async function lireTraites($: EngineInterface, canal: Canal): Promise<Traites> {
  const lus = await $.store.get(cleTraites(canal))

  return estTraites(lus) ? lus : {}
}

export async function lirePublies($: EngineInterface, canal: Canal): Promise<Publies> {
  const lus = await $.store.get(clePublies(canal))

  return estPublies(lus) ? lus : {}
}

const OCCUPE = 'la mémoire est modifiée par une autre session, réessaie.'

/**
 * Relit les décisions et écrit seulement si aucune autre session ne les a changées entre-temps.
 * « changer » rend null pour renoncer : la décision n'est plus à prendre.
 */
export async function changerTraites($: EngineInterface, canal: Canal, changer: (avant: Traites) => Traites | null): Promise<{ traites: Traites; estFait: boolean }> {
  for (let essai = 0; essai < ESSAIS; essai += 1) {
    const { value, version } = await $.store.get(cleTraites(canal), { isVersioned: true })
    const avant = estTraites(value) ? value : {}
    const apres = changer(avant)
    if (apres === null) return { traites: avant, estFait: false }
    if ((await $.store.set(cleTraites(canal), apres, { ifVersion: version })).isSet) return { traites: apres, estFait: true }
  }
  throw new Error(OCCUPE)
}

export async function noterPublie($: EngineInterface, canal: Canal, id: number, empreinte: string): Promise<Publies> {
  for (let essai = 0; essai < ESSAIS; essai += 1) {
    const { value, version } = await $.store.get(clePublies(canal), { isVersioned: true })
    const apres = { ...(estPublies(value) ? value : {}), [id]: empreinte }
    if ((await $.store.set(clePublies(canal), apres, { ifVersion: version })).isSet) return apres
  }
  throw new Error(OCCUPE)
}

/** Parmi ces messages, ceux qu'aucune session de la machine n'a encore signalés : celle-ci s'en charge. */
export async function reserverNotifications($: EngineInterface, canal: Canal, cles: readonly string[]): Promise<number> {
  for (let essai = 0; essai < ESSAIS; essai += 1) {
    const { value, version } = await $.store.get(cleNotifies(canal), { isVersioned: true })
    const avant = Array.isArray(value) ? value.filter(une => typeof une === 'string') : []
    const neuves = cles.filter(cle => !avant.includes(cle))
    if (neuves.length === 0) return 0
    if ((await $.store.set(cleNotifies(canal), [...avant, ...neuves].slice(-NOTIFIES_MAX), { ifVersion: version })).isSet) return neuves.length
  }
  throw new Error(OCCUPE)
}

/** Le mode choisi pour ce projet, commun à toutes les sessions de la machine ; null = pas encore de choix. */
export async function lireChoixMode($: EngineInterface): Promise<boolean | null> {
  const choix = await $.store.get(`auto:${await $.session.root()}`)

  return typeof choix === 'boolean' ? choix : null
}

/** Automatique seulement s'il a été choisi ou posé en suivant un ticket : sans choix, un clic par message. */
export async function lireMode($: EngineInterface): Promise<boolean> {
  return (await lireChoixMode($)) === true
}

/** Pose l'automatique si aucun mode n'est choisi ; un choix fait au même instant dans une autre session l'emporte. */
export async function poserModeParDefaut($: EngineInterface): Promise<boolean> {
  const cle = `auto:${await $.session.root()}`
  const { value, version } = await $.store.get(cle, { isVersioned: true })

  return typeof value !== 'boolean' && (await $.store.set(cle, true, { ifVersion: version })).isSet
}

export async function retenirMode($: EngineInterface, estAutomatique: boolean): Promise<void> {
  await $.store.set(`auto:${await $.session.root()}`, estAutomatique)
}

/** La dernière session où la personne a écrit : elle seule lit les messages sans clic. */
export async function prendreLaMain($: EngineInterface): Promise<void> {
  await $.store.set(`session:${await $.session.root()}`, await $.session.id())
}

export async function aLaMain($: EngineInterface): Promise<boolean> {
  return (await $.store.get(`session:${await $.session.root()}`)) === (await $.session.id())
}
