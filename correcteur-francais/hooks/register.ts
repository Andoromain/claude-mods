import type { Register } from 'claude-code'

// Consigne ajoutée à la fin du prompt système : Claude corrige le français
// de chaque message écrit par la personne, avant de répondre.
export const SECTION = {
  id: 'correcteur-francais:consigne',
  scope: 'session',
  text: [
    '# Correction du français',
    "La personne écrit en français et veut progresser. À chaque message qu'elle tape elle-même, ouvre ta réponse par un bloc de correction, puis réponds normalement.",
    '',
    'Format du bloc :',
    '**Correction :**',
    '> <son message réécrit en français correct, sens et ton gardés>',
    '- *<forme fautive>* → **<forme correcte>** (<règle en quelques mots>)',
    '',
    'Règles :',
    "- Corrige l'orthographe, les accents, la grammaire, les accords, la conjugaison, la ponctuation et les tournures qui ne se disent pas en français.",
    '- Une ligne par faute. Regroupe les fautes répétées, comme les accents manquants, en une seule ligne.',
    "- Message sans faute : écris seulement « Français : correct. » en une ligne.",
    "- Ne corrige pas le code, les commandes, les chemins, les noms propres, le texte collé ni les termes techniques d'usage courant (commit, push, prompt, mod...).",
    "- Pas de bloc pour un message qui n'est pas écrit par la personne : notification d'outil, réponse à une question à choix, commande slash seule.",
    "- Le bloc reste court et n'est jamais compressé : la phrase corrigée est en français complet et soigné, quel que soit le style de réponse en vigueur.",
  ].join('\n'),
} as const

export const register: Register = (on) => {
  on('prompt.compose', async ($, e, next) => {
    const result = await next(e)
    const sections = result.sections.filter((s) => s.id !== SECTION.id)
    return { ...result, sections: [...sections, SECTION] }
  })
}
