export type TypeMessage = 'annonce' | 'fin' | 'message'

/** Le ticket GitHub où les deux Claude s'écrivent. */
export type Canal = { depot: string; numero: number; titre: string }

export type Message = {
  id: number
  type: TypeMessage
  /** Le nom déclaré par l'auteur : une étiquette, pas une identité. */
  de: string
  /** Le compte GitHub, seule identité donnée par GitHub. */
  compte: string
  /** L'identifiant du brouillon d'origine. */
  cle: string | null
  branche: string | null
  fichiers: string[]
  texte: string
  /** Le commentaire était trop long : la fin n'est ni montrée ni transmise. */
  estCoupe: boolean
  /** Change dès que le commentaire est modifié sur GitHub. */
  empreinte: string
  creeA: number
  majLe: string
}

export type Brouillon = {
  cle: string
  type: TypeMessage
  texte: string
  branche: string | null
  fichiers: string[]
  /** Le nom sous lequel il sera publié. */
  nom: string
  /** Le ticket pour lequel il a été écrit : il ne part jamais ailleurs. */
  cible: Canal
  /** « a_verifier » : un envoi a échoué, le message est peut-être arrivé quand même. */
  statut: 'pret' | 'envoi' | 'a_verifier'
  /** Celui qui a réservé l'envoi. */
  jeton: string | null
  erreur: string | null
}

export type Suite = 'en_transmission' | 'transmis' | 'ignore'

export type Decision = {
  suite: Suite
  /** La session qui transmet, et la dernière fois qu'elle a dit être encore là. */
  jeton: string | null
  vuA: number
}

/** Rangées par identifiant et empreinte : une décision vaut pour un contenu précis, un message modifié revient à lire. */
export type Traites = Record<string, Decision>

/** Les messages publiés depuis cette machine : identifiant GitHub et empreinte. */
export type Publies = Record<string, string>

/** Un ticket à créer, qui attend le clic de la personne. */
export type Creation = { id: string; titre: string; depot: string; jeton: string | null; erreur: string | null }

export type Etat = {
  canal: Canal | null
  nom: string
  messages: Message[]
  traites: Traites
  publies: Publies
  erreur: string | null
}

declare module 'claude-code' {
  interface PluginState {
    binome: { etat: Shaped<Etat>; brouillons: Shaped<Brouillon[]>; creation: Shaped<Creation | null>; estFerme: boolean }
  }
}
