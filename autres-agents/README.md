# autres-agents

Mod Claude Code pour poser une question à **Codex** (OpenAI) ou à **Antigravity** (Google) sans quitter Claude Code. Il utilise les programmes `codex` et `agy` déjà installés et connectés sur ta machine, donc tes propres abonnements.

## Utilisation

```
/gpt Relis app/Services/Facture.php : vois-tu un cas oublié ?
/antigravity Même question
/gpt --nouveau Autre sujet
```

- Chaque agent garde le fil de la conversation pendant la session Claude. `--nouveau` en commence une autre.
- Claude peut aussi les consulter **de lui-même**, avec l'outil `demander`, quand un second avis est utile : sécurité, architecture, données, bug difficile, relecture. Il peut confier une question différente à chacun, puis il fait la synthèse. Lui seul écrit le code.
- Tu peux le lui demander : « demande l'avis de Codex et d'Antigravity, puis fais une synthèse ». Pour l'éviter : « sans consulter les autres agents ».
- Une réponse peut prendre plusieurs minutes. Au bout de 10 minutes, l'agent est arrêté.

## Lecture seule

| Agent | Ce qui bloque l'écriture |
| --- | --- |
| Codex | Son bac à sable `read-only`. Tes serveurs MCP, extensions, applications connectées et le contrôle du navigateur sont coupés, car ils tournent hors du bac à sable. |
| Antigravity | Des règles de refus passées à chaque appel : écriture de fichiers, commandes shell et serveurs MCP. |

Antigravity ne peut donc lancer aucune commande, pas même `git diff` : il lit seulement les fichiers du dossier courant. Codex peut lancer des commandes de lecture.

## Confidentialité

Ta question et les fichiers que l'agent ouvre partent chez OpenAI ou Google. Les deux agents reçoivent la consigne de ne pas ouvrir les fichiers de secrets. Une règle bloque aussi le `.env` à la racine du projet pour Antigravity. **Pour Codex, et pour les autres fichiers de secrets, ce n'est qu'une consigne, pas un verrou.** N'utilise pas ce mod dans un dossier dont le contenu ne doit pas sortir.

Selon ton mode de permission, Claude Code demande ton accord avant que Claude utilise l'outil. En mode automatique, l'appel peut partir sans question.

## Prérequis

- Linux ou macOS.
- Codex CLI, connecté par `codex login`.
- Antigravity CLI, connecté par `agy login`.

Un seul des deux suffit : l'autre commande affichera une erreur.

## Installation

```
/plugin install autres-agents --marketplace Andoromain/claude-mods
```

## Réglages

| Réglage | Effet |
| --- | --- |
| Claude consulte de lui-même | Activé par défaut. Désactivé : Claude ne consulte que si tu le demandes. |
| Modèle Codex | Vide : le modèle de `~/.codex/config.toml`. L'effort de raisonnement vient toujours de ce fichier. |
| Modèle Antigravity | Un nom donné par `agy models`. Vide : le modèle par défaut d'Antigravity. |
