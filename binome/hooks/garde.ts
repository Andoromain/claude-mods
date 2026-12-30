import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Automate } from '../types'
import { ECHANGES_MAX } from './config'
import { estSuivi } from './github'
import { REFUS, debuterTour, estSensible, jugerOutil, noterAutre, noterPersonne } from './prudence'

const REPOS: Automate = { estGarde: false, ticketLu: null, attendus: [], personne: [], autres: [], lectures: 0, envois: 0 }

/**
 * La garde : après une lecture sans clic, Claude ne peut que lire et répondre. Gardée par le moteur et non
 * dans une variable, pour survivre à un rechargement du mod.
 */
const automate = atom({ plugin: 'binome', key: 'automate' } as const, REPOS, { shape: 'automate-4' })

/** Un début de tour qui n'a pas pu être jugé : tout est refusé jusqu'au suivant. */
let estIncertain = false

export async function lireAutomate($: EngineInterface): Promise<Automate> {
  return read($, automate)
}

/**
 * Compte une lecture automatique et annonce son repère, avant de la soumettre : la garde le reconnaîtra au
 * début du tour, même longtemps après. Rend faux quand la limite est atteinte.
 */
export async function annoncerLecture($: EngineInterface, jeton: string, ticket: string): Promise<boolean> {
  const apres = await update($, automate, un =>
    un.lectures < ECHANGES_MAX ? { ...un, lectures: un.lectures + 1, attendus: [...un.attendus, { jeton, ticket }] } : un,
  )

  return apres.attendus.some(attendu => attendu.jeton === jeton)
}

/** Le moteur a refusé ce message : son tour ne viendra pas. La lecture reste comptée, pour ne pas insister sans fin. */
export async function oublierLecture($: EngineInterface, jeton: string): Promise<void> {
  await update($, automate, un => ({ ...un, attendus: un.attendus.filter(attendu => attendu.jeton !== jeton) }))
}

/** Réserve un envoi automatique dans la même écriture que la limite : deux envois simultanés comptent pour deux. */
export async function reserverEnvoi($: EngineInterface): Promise<boolean> {
  let estPermis = false
  await update($, automate, un => {
    estPermis = un.envois < ECHANGES_MAX

    return estPermis ? { ...un, envois: un.envois + 1 } : un
  })

  return estPermis
}

/** L'envoi réservé n'a finalement pas eu lieu. */
export async function rendreEnvoi($: EngineInterface): Promise<void> {
  await update($, automate, un => ({ ...un, envois: Math.max(0, un.envois - 1) }))
}

/** La personne a écrit. La garde ne se lève qu'au début du tour qui lui répond, pas avant. */
export async function noterMessagePersonne($: EngineInterface, texte: string, estCommande: boolean): Promise<void> {
  await update($, automate, un => noterPersonne(un, texte, estCommande))
}

/** Un prompt qui ne vient pas de la personne : son tour ne lèvera pas la garde. */
export async function noterAutreMessage($: EngineInterface, texte: string): Promise<void> {
  await update($, automate, un => noterAutre(un, texte))
}

/** Au début de chaque tour : garder, lever ou laisser. En cas d'échec, tout est refusé. */
export async function jugerTour($: EngineInterface, texte: string): Promise<void> {
  estIncertain = true
  await update($, automate, un => debuterTour(un, texte))
  estIncertain = false
}

/** Le refus à opposer à cet outil, ou null s'il peut tourner. */
export async function refuserOutil($: EngineInterface, outil: string, chemin: unknown): Promise<string | null> {
  if (estIncertain) return REFUS
  if (!(await read($, automate)).estGarde) return null
  const avis = jugerOutil(outil, chemin)
  if (avis === 'permis') return null
  if (avis === 'refus') return REFUS

  const racine = (await $.fs.stat(await $.session.root(), { resolve: true })).realPath
  const reel = (await $.fs.stat(avis.chemin, { resolve: true })).realPath
  if (racine === undefined || reel === undefined || !reel.startsWith(`${racine}/`)) return REFUS
  const relatif = reel.slice(racine.length + 1)

  return !estSensible(relatif) && (await estSuivi($, relatif)) ? null : REFUS
}
