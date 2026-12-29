import type { NomAgent } from '../types'

export const TITRES: Record<NomAgent, string> = { codex: 'Codex', antigravity: 'Antigravity' }

export const COMMANDES: Record<NomAgent, 'gpt' | 'antigravity'> = {
  codex: 'gpt',
  antigravity: 'antigravity',
}

export const INSTALLATION: Record<NomAgent, string> = {
  codex: 'Vérifie que « codex » est installé, puis lance « codex login ».',
  antigravity: 'Vérifie que « agy » est installé, puis lance « agy login ».',
}

export const OPTION_NOUVEAU = '--nouveau'

/** Au-delà, l'agent est arrêté. */
export const DELAI_MS = 10 * 60 * 1000

/** Linux refuse un argument de plus de 128 Kio, et la question d'Antigravity en est un. */
export const QUESTION_MAX_OCTETS = 100_000

/**
 * Le vrai verrou d'Antigravity. « --mode plan » n'en est pas un : il écrit dès qu'on lui dit
 * « j'approuve ». Ces règles sont à passer à chaque appel, reprise comprise.
 */
export const REFUS_ANTIGRAVITY = [
  'write_file(*)',
  'command(*)',
  'mcp(*)',
  'execute_url(*)',
  'download_url(*)',
  // Ne couvre que la racine : aucune forme essayée ne bloque aussi les sous-dossiers (agy 1.6.5).
  'read_file(.env)',
] as const

/** Ce qui échappe au bac à sable de Codex : applications connectées, extensions, navigateur, écran. */
export const FONCTIONS_COUPEES_CODEX = [
  'apps',
  'plugins',
  'hooks',
  'browser_use',
  'browser_use_external',
  'in_app_browser',
  'computer_use',
] as const

/** Placée devant la première question de chaque conversation. */
export const CONSIGNE = [
  'Tu es consulté depuis Claude Code pour donner un avis sur le projet du dossier courant.',
  "Tu es en lecture seule : n'essaie pas de modifier un fichier, réponds directement en texte.",
  'Lis seulement des fichiers du dossier courant.',
  "N'ouvre pas les fichiers de secrets (.env, clés, mots de passe).",
  'Réponds dans la langue de la question.',
].join('\n')
