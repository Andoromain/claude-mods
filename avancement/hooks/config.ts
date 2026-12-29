import type { Etat } from '../types'

export const COMMANDE = 'avancement'
export const PANNEAU = 'avancement'
export const TITRE = 'Avancement'
export const PREFIXE = 'plan:'

export const ETATS: readonly Etat[] = ['a_toi', 'en_cours', 'a_faire', 'en_attente', 'fait', 'de_cote']

export const LIBELLES: Record<Etat, string> = {
  en_cours: 'En cours',
  a_toi: 'À toi',
  a_faire: 'Reste à faire',
  en_attente: 'En attente des autres',
  fait: 'Fait',
  de_cote: 'Mis de côté',
}

/**
 * Une couleur par état. VS Code peint « warning » comme du texte ordinaire et ne connaît pas « merged » :
 * les noms simples (yellow, blue, magenta) y suivent les couleurs du terminal choisies par le thème.
 */
export const SIGNES: Record<Etat, { signe: string; couleur: 'claude' | 'yellow' | 'blue' | 'magenta' | 'inactive' | 'success' }> = {
  en_cours: { signe: '▶', couleur: 'claude' },
  a_toi: { signe: '●', couleur: 'yellow' },
  a_faire: { signe: '○', couleur: 'blue' },
  en_attente: { signe: '◷', couleur: 'magenta' },
  fait: { signe: '✓', couleur: 'success' },
  de_cote: { signe: '–', couleur: 'inactive' },
}

export const LIMITES = { points: 200, titre: 160, explication: 400, commande: 600, court: 120, id: 60 } as const

/** Une commande git qui enregistre du travail : le plan est peut-être à remettre à jour. */
export const COMMIT = /(^|[\s;&|(])git\s+(-C\s+\S+\s+)?commit\b/

export const CONSIGNE = `# Plan visible (mod « avancement »)
L'utilisateur suit le travail dans un panneau à côté du chat, rempli par l'outil mcp__avancement__plan. Ce panneau remplace la question « qu'est-ce qui reste ? » : il doit être vrai à tout moment.
- Travail à plusieurs étapes : lis le plan (appel sans point), puis écris-y toutes les étapes. Une question simple ou une petite correction isolée n'en a pas besoin.
- Mets le plan à jour dès qu'une étape commence, finit, se bloque ou s'ajoute, et avant de terminer ta réponse. N'envoie que les points qui changent.
- « fait » seulement pour ce qui est terminé et vérifié.
- Une question sans réponse, un choix ou une commande que l'utilisateur doit lancer lui-même : état « a_toi ». Ce qui dépend de quelqu'un d'autre : « en_attente » avec « qui ». Ce qu'il a refusé ou reporté : « de_cote ».
- Écris pour lui, dans sa langue et en mots simples : le titre dit le résultat attendu, l'explication dit ce que c'est et pourquoi cela reste. Ni mot de passe, ni clé, ni donnée de client.
- Un autre chantier a son propre titre : ne mélange pas deux chantiers dans un plan.`

const texte = (description: string, maxLength: number) => ({ type: 'string', description, maxLength })

export const OUTIL = {
  name: 'plan',
  title: 'Plan',
  description:
    "Lit ou met à jour le plan affiché à l'utilisateur dans le panneau « Avancement ». Sans « points » ni autre champ : renvoie le plan actuel et ses identifiants. Avec « points » : ajoute les points inconnus et change seulement les champs donnés des points connus ; les autres points restent tels quels.",
  isDeferred: false,
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      chantier: texte(
        "Titre du chantier. Un titre nouveau crée un plan à part ; un titre connu y revient. Absent : le plan affiché.",
        LIMITES.court,
      ),
      reference: texte('Référence de suivi, par exemple SP-0012.', LIMITES.court),
      lien: texte('Adresse https de la pull request ou de la page de suivi.', 300),
      points: {
        type: 'array',
        maxItems: LIMITES.points,
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['id'],
          properties: {
            id: texte('Identifiant court et stable, par exemple « export-excel ».', LIMITES.id),
            titre: texte('Obligatoire pour un nouveau point.', LIMITES.titre),
            etat: { type: 'string', enum: ETATS, description: 'a_faire par défaut.' },
            explication: texte("Ce que c'est et pourquoi cela reste, en une ou deux phrases. Vide = effacer.", LIMITES.explication),
            qui: texte("Qui doit agir, si ce n'est ni toi ni l'utilisateur. Vide = effacer.", LIMITES.court),
            commande: texte("Commande exacte que l'utilisateur doit lancer. Vide = effacer.", LIMITES.commande),
          },
        },
      },
      retirer: {
        type: 'array',
        maxItems: LIMITES.points,
        items: { type: 'string' },
        description: "Identifiants à enlever du plan : doublon ou erreur. Un point terminé passe à « fait », il n'est pas retiré.",
      },
    },
  },
} as const
