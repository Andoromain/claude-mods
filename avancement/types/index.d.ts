export type Etat = 'en_cours' | 'a_toi' | 'a_faire' | 'en_attente' | 'fait' | 'de_cote'

export type Point = {
  id: string
  titre: string
  etat: Etat
  /** Ce que c'est et pourquoi il reste, en mots simples. */
  explication: string | null
  /** Qui doit agir, quand ce n'est ni Claude ni la personne. */
  qui: string | null
  /** La commande que la personne doit lancer elle-même. */
  commande: string | null
  /** L'état d'avant, quand la personne a coché elle-même « C'est fait » ; sinon null. */
  cocheDepuis: Etat | null
}

export type Plan = {
  /** Clé du plan dans la mémoire du mod : une par projet et par chantier. */
  cle: string
  racine: string
  titre: string
  reference: string | null
  lien: string | null
  points: Point[]
  /** Heure de la dernière mise à jour, en millisecondes. */
  majA: number
}

export type Resume = { cle: string; titre: string; faits: number; total: number; majA: number }

export type Vue = {
  /** Tout le plan est montré ; sinon seulement l'essentiel. */
  detailsOuverts: boolean
  faitsOuverts: boolean
  coteOuvert: boolean
  /** La personne a fermé le panneau : il ne se rouvre plus tout seul. */
  estFerme: boolean
  /** Le dernier point coché par la personne, pour pouvoir l'annuler sans ouvrir le détail. */
  dernierCoche: string | null
}

declare module 'claude-code' {
  interface PluginState {
    avancement: {
      plan: Shaped<Plan | null>
      autres: Shaped<Resume[]>
      vue: Shaped<Vue>
      /** Commits faits depuis la dernière mise à jour du plan. */
      commits: number
      /** Change quand le panneau vient d'être placé : la ligne de résumé se redessine. */
      ouverture: number
      /** Le plan suivi par cette conversation, retrouvé à la reprise. */
      actif: string | null
    }
  }
}
