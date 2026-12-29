import type { Etat, Plan, Point, Resume } from '../types'
import { ETATS, LIBELLES, LIMITES, PREFIXE, SIGNES } from './config'

export type Demande = {
  chantier: string | null
  reference: string | null
  lien: string | null
  points: readonly PointDemande[]
  retirer: readonly string[]
}

type PointDemande = {
  id: string
  titre?: string
  etat?: Etat
  explication?: string | null
  qui?: string | null
  commande?: string | null
}

type Lecture = { demande: Demande } | { erreur: string }

const estObjet = (valeur: unknown): valeur is Record<string, unknown> =>
  typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur)

const estEtat = (valeur: unknown): valeur is Etat => ETATS.some(etat => etat === valeur)

/** Un texte coupé à la limite ; vide ou absent = null. */
const court = (valeur: unknown, limite: number): string | null => {
  if (typeof valeur !== 'string') return null
  const net = valeur.trim()
  if (net === '') return null

  return net.length > limite ? `${net.slice(0, limite - 1)}…` : net
}

/** Seule une adresse https est gardée : elle devient un lien cliquable. */
const lienSur = (valeur: unknown): string | null => {
  const net = court(valeur, 300)

  return net !== null && /^https:\/\/[^\s]+$/.test(net) ? net : null
}

const lirePoint = (brut: unknown): PointDemande | string => {
  if (!estObjet(brut)) return 'chaque point est un objet avec un « id ».'
  const id = court(brut.id, LIMITES.id)
  if (id === null) return 'un point n’a pas d’« id ».'
  if (brut.etat !== undefined && !estEtat(brut.etat)) {
    return `état inconnu pour « ${id} ». États possibles : ${ETATS.join(', ')}.`
  }
  // Une commande coupée serait fausse : elle est refusée entière.
  if (typeof brut.commande === 'string' && brut.commande.trim().length > LIMITES.commande) {
    return `commande trop longue pour « ${id} » (${LIMITES.commande} caractères au plus).`
  }
  const titre = court(brut.titre, LIMITES.titre)

  return {
    id,
    ...(titre !== null && { titre }),
    ...(estEtat(brut.etat) && { etat: brut.etat }),
    ...(brut.explication !== undefined && { explication: court(brut.explication, LIMITES.explication) }),
    ...(brut.qui !== undefined && { qui: court(brut.qui, LIMITES.court) }),
    ...(brut.commande !== undefined && { commande: court(brut.commande, LIMITES.commande) }),
  }
}

/** Contrôle ce que l'outil a reçu, avant toute écriture. */
export const lireDemande = (entree: Record<string, unknown>): Lecture => {
  const bruts = entree.points ?? []
  const retirer = entree.retirer ?? []
  if (!Array.isArray(bruts)) return { erreur: '« points » est une liste.' }
  if (!Array.isArray(retirer)) return { erreur: '« retirer » est une liste d’identifiants.' }
  const lus = bruts.map(lirePoint)
  const refus = lus.find(lu => typeof lu === 'string')
  if (typeof refus === 'string') return { erreur: refus }

  return {
    demande: {
      chantier: court(entree.chantier, LIMITES.court),
      reference: court(entree.reference, LIMITES.court),
      lien: lienSur(entree.lien),
      points: lus.filter((lu): lu is PointDemande => typeof lu !== 'string'),
      retirer: retirer.filter((id): id is string => typeof id === 'string'),
    },
  }
}

export const estLecture = (demande: Demande): boolean =>
  demande.points.length === 0 &&
  demande.retirer.length === 0 &&
  demande.reference === null &&
  demande.lien === null

/** La clé d'un chantier : la même quels que soient les accents, majuscules et espaces du titre. */
export const cleDe = (racine: string, titre: string): string => {
  const slug = titre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

  return `${PREFIXE}${racine}:${slug || 'plan'}`
}

export const planVide = (racine: string, titre: string): Plan => ({
  cle: cleDe(racine, titre),
  racine,
  titre,
  reference: null,
  lien: null,
  points: [],
  majA: 0,
})

const fusionner = (avant: Point | undefined, demande: PointDemande): Point => {
  const base: Point = avant ?? {
    id: demande.id,
    titre: demande.titre ?? demande.id,
    etat: 'a_faire',
    explication: null,
    qui: null,
    commande: null,
    cocheDepuis: null,
  }

  return { ...base, ...demande, cocheDepuis: demande.etat === undefined ? base.cocheDepuis : null }
}

/** Le plan après la demande, ou la raison du refus. Rien n'est écrit à moitié. */
export const appliquer = (plan: Plan, demande: Demande, majA: number): { plan: Plan } | { erreur: string } => {
  const connus = new Set(plan.points.map(point => point.id))
  const sansTitre = demande.points.find(point => !connus.has(point.id) && point.titre === undefined)
  if (sansTitre !== undefined) return { erreur: `le nouveau point « ${sansTitre.id} » n’a pas de titre.` }

  const points = demande.points
    .reduce<readonly Point[]>((liste, voulu) => {
      const avant = liste.find(point => point.id === voulu.id)
      const apres = fusionner(avant, voulu)

      return avant === undefined ? [...liste, apres] : liste.map(point => (point.id === voulu.id ? apres : point))
    }, plan.points)
    .filter(point => !demande.retirer.includes(point.id))
  if (points.length > LIMITES.points) return { erreur: `un plan a ${LIMITES.points} points au plus.` }

  return {
    plan: {
      ...plan,
      reference: demande.reference ?? plan.reference,
      lien: demande.lien ?? plan.lien,
      points: [...points],
      majA,
    },
  }
}

/** La personne coche « C'est fait », ou annule. */
export const cocher = (plan: Plan, id: string, majA: number): Plan => ({
  ...plan,
  majA,
  points: plan.points.map(point => {
    if (point.id !== id) return point
    if (point.cocheDepuis !== null) return { ...point, etat: point.cocheDepuis, cocheDepuis: null }

    return point.etat === 'fait' ? point : { ...point, etat: 'fait', cocheDepuis: point.etat }
  }),
})

export const parEtat = (plan: Plan, etat: Etat): Point[] => plan.points.filter(point => point.etat === etat)

/** Ce qui est mis de côté ne compte ni comme fait, ni comme restant. */
export const compter = (plan: Plan): { faits: number; total: number } => ({
  faits: parEtat(plan, 'fait').length,
  total: plan.points.length - parEtat(plan, 'de_cote').length,
})

/** « 2 étapes faites sur 5 prévues » : pas de pourcentage, un plan peut encore changer. */
export const avancee = (plan: Plan): string => {
  const { faits, total } = compter(plan)

  return `${faits} étape${faits > 1 ? 's' : ''} faite${faits > 1 ? 's' : ''} sur ${total} prévue${total > 1 ? 's' : ''}`
}

/** Le dossier du projet : deux dépôts peuvent avoir un chantier du même nom. */
export const nomDepot = (racine: string): string => racine.split(/[\\/]/).filter(Boolean).at(-1) ?? racine

/** Un point par état utile, « À toi » d'abord ; ce qui attend un autre seulement s'il ne reste rien d'autre. */
export const apercu = (plan: Plan): Point[] => {
  const premiers = (['a_toi', 'en_cours', 'a_faire'] as const).flatMap(etat => parEtat(plan, etat).slice(0, 1))

  return premiers.length > 0 ? premiers : parEtat(plan, 'en_attente').slice(0, 1)
}

export const resumer = (plan: Plan): Resume => ({
  cle: plan.cle,
  titre: plan.titre,
  ...compter(plan),
  majA: plan.majA,
})

/** Ce que la mémoire rend est relu : une valeur d'une autre forme est ignorée. */
export const estPlan = (valeur: unknown): valeur is Plan =>
  estObjet(valeur) &&
  typeof valeur.cle === 'string' &&
  typeof valeur.racine === 'string' &&
  typeof valeur.titre === 'string' &&
  typeof valeur.majA === 'number' &&
  Array.isArray(valeur.points) &&
  valeur.points.every(point => estObjet(point) && typeof point.id === 'string' && estEtat(point.etat))

const deux = (n: number): string => String(n).padStart(2, '0')

/** « 15:42 » le jour même, « 24/12 à 15:42 » sinon. */
export const quand = (ms: number, maintenant: number): string => {
  const date = new Date(ms)
  const heure = `${deux(date.getHours())}:${deux(date.getMinutes())}`
  const memeJour = date.toDateString() === new Date(maintenant).toDateString()

  return memeJour ? `à ${heure}` : `le ${deux(date.getDate())}/${deux(date.getMonth() + 1)} à ${heure}`
}

/** Une phrase pour tout le plan : ce qui attend la personne, sinon l'étape en cours, sinon la prochaine. */
export const phrase = (plan: Plan): string => {
  const { faits, total } = compter(plan)
  const aToi = parEtat(plan, 'a_toi')
  const enCours = parEtat(plan, 'en_cours')[0]
  const suivant = parEtat(plan, 'a_faire')[0]
  if (aToi[0] !== undefined) return `À toi${aToi.length > 1 ? ` (${aToi.length})` : ''} : ${aToi[0].titre}`
  if (enCours !== undefined) return `En cours : ${enCours.titre}`
  if (suivant !== undefined) return `Ensuite : ${suivant.titre}`
  if (total > 0 && faits === total) return 'Tout est fait'

  return total === 0 ? 'Aucune étape' : 'Rien en cours'
}

const ligneTexte = (point: Point): string => {
  const suite = [
    point.qui !== null ? `(${point.qui})` : null,
    point.explication !== null ? `: ${point.explication}` : null,
    point.commande !== null ? `[commande : ${point.commande}]` : null,
    point.cocheDepuis !== null ? "[coché par l'utilisateur]" : null,
  ].filter(morceau => morceau !== null)

  return `${SIGNES[point.etat].signe} ${point.titre}${suite.length > 0 ? ` ${suite.join(' ')}` : ''}`
}

/** Le plan en texte : pour le chat quand le panneau ne s'affiche pas, ou pour le modèle avec les identifiants. */
export const enTexte = (plan: Plan, avecIds: boolean): string => {
  const sections = ETATS.flatMap(etat => {
    const points = parEtat(plan, etat)
    if (points.length === 0) return []
    // Dans le chat, le détail de ce qui est fait n'aide pas à voir ce qui reste.
    if (etat === 'fait' && !avecIds) return []
    const lignes = points.map(point => `- ${avecIds ? `{${point.id}} ` : ''}${ligneTexte(point)}`)

    return [`\n${avecIds ? `${etat} — ` : ''}${LIBELLES[etat]} (${points.length})\n${lignes.join('\n')}`]
  })

  return [`${plan.titre} — ${avancee(plan)}`, ...sections].join('\n')
}
