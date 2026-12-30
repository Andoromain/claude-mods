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
  /** Pourquoi il n'est pas parti seul, en mode automatique. */
  raisons: string[]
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
  /** Les sessions qui peuvent relire un message lu sans clic ; absent ou null après un clic, qui vaut pour toutes. */
  lecteurs?: string[] | null
  /** Le repère de la lecture sans clic, gardé même quand le message est redonné ailleurs. */
  repere?: string | null
}

/** Rangées par identifiant et empreinte : une décision vaut pour un contenu précis, un message modifié revient à lire. */
export type Traites = Record<string, Decision>

/** Les messages publiés depuis cette machine : identifiant GitHub et empreinte. */
export type Publies = Record<string, string>

/** Un ticket à créer, qui attend le clic de la personne. */
export type Creation = { id: string; titre: string; depot: string; jeton: string | null; erreur: string | null }

/**
 * Un message de la personne qui attend son tour. « estAvant » : écrit avant la dernière lecture sans clic.
 * « estCommande » : une commande, dont le tour commence par un autre texte que celui qui a été tapé.
 */
export type MessagePersonne = { texte: string; estAvant: boolean; estCommande: boolean }

/** Le mode automatique depuis le dernier message de la personne. */
export type Automate = {
  /** Après une lecture sans clic : seuls les outils de lecture marchent, jusqu'au tour qui répond à la personne. */
  estGarde: boolean
  /** Le ticket du message lu sans clic : une réponse automatique ne part que là. */
  ticketLu: string | null
  /** Les lectures soumises dont le tour n'a pas encore commencé. */
  attendus: { jeton: string; ticket: string }[]
  personne: MessagePersonne[]
  /** Textes venus d'ailleurs (tâche de fond, autre mod…), qui ne valent jamais un message de la personne. */
  autres: string[]
  lectures: number
  envois: number
}

export type Etat = {
  /** Lire et répondre sans clic, choisi par la personne pour ce projet. */
  estAutomatique: boolean
  /** Faux tant que la personne n'a ni choisi un mode, ni suivi un ticket avec cette version. */
  aChoisiMode: boolean
  canal: Canal | null
  nom: string
  messages: Message[]
  traites: Traites
  publies: Publies
  erreur: string | null
}

declare module 'claude-code' {
  interface PluginState {
    binome: { etat: Shaped<Etat>; brouillons: Shaped<Brouillon[]>; creation: Shaped<Creation | null>; automate: Shaped<Automate>; estFerme: boolean; deplies: number[] }
  }
}
