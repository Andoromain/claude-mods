import type { Brouillon, Message, TypeMessage } from '../types'
import { LIMITES, TYPES } from './config'

/** Un commentaire GitHub, réduit aux champs utiles. */
export type Commentaire = { id: number; corps: string; estCoupe: boolean; compte: string; creeLe: string; majLe: string }

type Objet = Record<string, unknown>
type Fiche = Pick<Message, 'type' | 'de' | 'cle' | 'branche' | 'fichiers'>

const SEPARATEUR = '\u200b'
const FICHE = /<!-- binome:(\{.*\}) -->\s*$/
/** La clé seule, même si du texte a été ajouté après la fiche. */
const CLE = /<!-- binome:\{[^\n]*?"cle":"([\w-]+)"/
const COMMENTAIRE_CACHE = /<!--[\s\S]*?(?:-->|$)/g
const TITRE_FICHIERS = '\n\nFichiers :\n'
/** Ce qui ne se voit pas ou retourne le sens de lecture : la personne ne peut pas l'approuver. */
const INVISIBLES = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu
/** Les seuls gardés : retour à la ligne, tabulation, et ce qui assemble un émoji. */
const GARDES = new Set(['\n', '\t', '\u200d', '\ufe0f'])
const LIANT_ISOLE = /(?<![\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f])\u200d|\u200d(?!\p{Extended_Pictographic})|(?<!\p{Emoji})\ufe0f/gu

export const estObjet = (valeur: unknown): valeur is Objet => typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur)
export const estType = (valeur: unknown): valeur is TypeMessage => typeof valeur === 'string' && Object.hasOwn(TYPES, valeur)

/** Le texte tel qu'il est montré, publié et transmis : la même forme partout. */
export const nettoyer = (texte: string): string =>
  texte
    .replace(/\r\n?|[\u2028\u2029]/g, '\n')
    .replace(INVISIBLES, un => (GARDES.has(un) ? un : ''))
    .replace(LIANT_ISOLE, '')
    // Le contenu ne peut pas fermer le cadre qui le présente à Claude.
    .replace(/<(?=\/?message_binome)/gi, '‹')
    .trim()

/** Une seule ligne, sans chevron, bornée. */
export const ligne = (valeur: unknown, max: number): string | null => {
  if (typeof valeur !== 'string') return null
  const nette = nettoyer(valeur).replace(/[\n\t<>`]+/g, ' ').trim().slice(0, max)

  return nette === '' ? null : nette
}

export const nomSur = (valeur: unknown): string | null => ligne(valeur, LIMITES.nom)

export const chemins = (valeur: unknown): string[] =>
  Array.isArray(valeur) ? valeur.flatMap(un => ligne(un, LIMITES.chemin) ?? []).slice(0, LIMITES.fichiers) : []

/** « @nom » préviendrait une vraie personne, « <!-- » cacherait la suite du texte. */
export const neutraliser = (texte: string): string =>
  texte.replace(/@(?=\w)/g, `@${SEPARATEUR}`).replaceAll('<!--', `<${SEPARATEUR}!--`)

export function rediger({ type, texte, branche, fichiers, cle, nom }: Omit<Brouillon, 'cible' | 'statut' | 'jeton' | 'erreur' | 'cle' | 'raisons'> & { cle: string | null }): string {
  // « > » codé : la fiche ne peut pas fermer le commentaire qui la contient. « @ » codé : elle ne prévient personne.
  const fiche = JSON.stringify({ v: 1, type, de: nom, cle, branche, fichiers }).replaceAll('>', '\\u003e').replaceAll('@', '\\u0040')
  const titre = `**${TYPES[type]} · ${neutraliser(nom)}**${branche === null ? '' : ` · branche \`${branche}\``}`
  const liste = fichiers.length === 0 ? '' : `${TITRE_FICHIERS}${fichiers.map(un => `- \`${un}\``).join('\n')}`

  return `${titre}\n\n${neutraliser(texte)}${liste}\n\n<!-- binome:${fiche} -->`
}

function lireFiche(corps: string): Fiche | null {
  const brute = FICHE.exec(corps)?.[1]
  if (brute === undefined) return null
  try {
    const fiche: unknown = JSON.parse(brute)
    if (!estObjet(fiche) || fiche.v !== 1 || !estType(fiche.type)) return null
    const de = nomSur(fiche.de)
    if (de === null) return null

    return { type: fiche.type, de, cle: ligne(fiche.cle, LIMITES.nom), branche: ligne(fiche.branche, LIMITES.branche), fichiers: chemins(fiche.fichiers) }
  } catch {
    return null
  }
}

/** Le texte visible seulement : un commentaire caché sur GitHub n'est ni montré ni transmis. */
function texteVisible(corps: string, fiche: Fiche | null): string {
  const visible = corps.replaceAll('\r\n', '\n').replace(COMMENTAIRE_CACHE, '').trim()
  const sansTitre = fiche === null ? visible : visible.replace(/^\*\*.*(?:\n+|$)/, '')
  const coupe = fiche !== null && fiche.fichiers.length > 0 ? sansTitre.lastIndexOf(TITRE_FICHIERS) : -1

  return nettoyer(coupe === -1 ? sansTitre : sansTitre.slice(0, coupe))
}

async function hacher(valeurs: unknown): Promise<string> {
  const octets = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(valeurs)))

  return [...new Uint8Array(octets)].map(octet => octet.toString(16).padStart(2, '0')).join('')
}

export async function lireMessage({ id, corps, estCoupe, compte, creeLe, majLe }: Commentaire): Promise<Message> {
  const lue = lireFiche(corps)
  // Un commentaire retouché à la main ne correspond plus à sa fiche cachée : seul ce qui se voit compte.
  const estFidele = lue !== null && rediger({ ...lue, nom: lue.de, texte: texteVisible(corps, lue) }) === corps.replaceAll('\r\n', '\n').trim()
  const fiche = estFidele ? lue : null
  const compteSur = /^[\w-]+(?:\[bot\])?$/.test(compte) ? compte : 'inconnu'
  const base: Fiche = fiche ?? { type: 'message', de: compteSur, cle: CLE.exec(corps)?.[1] ?? null, branche: null, fichiers: [] }
  const texte = texteVisible(corps, fiche)

  return {
    id,
    ...base,
    compte: compteSur,
    texte: texte.slice(0, LIMITES.texte),
    estCoupe: estCoupe || texte.length > LIMITES.texte,
    empreinte: await hacher([base.type, base.de, base.cle, base.branche, base.fichiers, texte]),
    creeA: Date.parse(creeLe) || 0,
    majLe,
  }
}

/** L'empreinte qu'aura ce brouillon une fois publié. */
export const empreinteDe = async (brouillon: Brouillon): Promise<string> =>
  (await lireMessage({ id: 0, corps: rediger(brouillon), estCoupe: false, compte: '', creeLe: '', majLe: '' })).empreinte

export function lireCommentaires(sortie: string): Commentaire[] {
  return sortie.split('\n').flatMap(brute => {
    if (brute.trim() === '') return []
    const lu: unknown = JSON.parse(brute)
    if (!estObjet(lu) || typeof lu.id !== 'number' || typeof lu.creeLe !== 'string' || typeof lu.majLe !== 'string') return []

    return [{ id: lu.id, corps: String(lu.corps ?? ''), estCoupe: lu.estCoupe === true, compte: String(lu.compte ?? ''), creeLe: lu.creeLe, majLe: lu.majLe }]
  })
}
