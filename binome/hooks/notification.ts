import type { EngineInterface } from 'claude-code'

import { TITRE } from './config'

const APPLICATION = 'Claude Code'
const DELAI_MS = 5000
const AFFICHAGE_MS = 10_000

/** Sous Linux, le texte d'une notification accepte des balises : « & » y ouvrirait un code. */
const sansBalise = (texte: string): string => texte.replaceAll('&', '&amp;')

/**
 * Une commande par système, essayées jusqu'à la première qui réussit. « gdbus » avant « notify-send » :
 * lancé depuis VS Code installé par snap, notify-send répond 0 et n'affiche rien.
 */
const commandes = (texte: string): readonly (readonly string[])[] => [
  [
    'gdbus', 'call', '--session', '--dest', 'org.freedesktop.Notifications', '--object-path', '/org/freedesktop/Notifications',
    '--method', 'org.freedesktop.Notifications.Notify',
    APPLICATION, '0', 'dialog-information', TITRE, sansBalise(texte), '[]', '{}', String(AFFICHAGE_MS),
  ],
  ['notify-send', `--app-name=${APPLICATION}`, TITRE, sansBalise(texte)],
  // Le texte passe en argument : il n'est jamais lu comme du code AppleScript.
  ['osascript', '-e', 'on run argv', '-e', 'display notification (item 2 of argv) with title (item 1 of argv)', '-e', 'end run', TITRE, texte],
]

async function lancer($: EngineInterface, argv: readonly string[]): Promise<boolean> {
  try {
    return (await $.process.run(argv, { timeoutMs: DELAI_MS })).exitCode === 0
  } catch {
    // Commande absente sur ce système : la suivante est essayée.
    return false
  }
}

/** Notification de l'ordinateur, visible depuis une autre fenêtre. Jamais le texte d'un message : l'écran peut être vu par d'autres. */
export async function notifier($: EngineInterface, texte: string): Promise<void> {
  for (const argv of commandes(texte)) {
    if (await lancer($, argv)) return
  }
  await $.ui.notify(texte, { title: TITRE })
}
