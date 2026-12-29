# autres-agents

Mod Claude Code pour poser une question à **Codex** (OpenAI) ou à **Antigravity** (Google) sans quitter Claude Code. Il utilise les programmes `codex` et `agy` déjà installés et connectés sur ta machine, donc tes propres abonnements.

## Prérequis

- Linux (testé). macOS devrait convenir, mais n'a pas été essayé.
- Codex CLI, connecté par `codex login`.
- Antigravity CLI, connecté par `agy login`.

Un seul des deux suffit : l'autre commande affichera une erreur.

## Installation

```
/plugin install autres-agents --marketplace Andoromain/claude-mods
```

## Utilisation

```
/gpt Relis app/Services/Facture.php : vois-tu un cas oublié ?
/antigravity Même question
/gpt --nouveau Autre sujet
```

- Chaque agent garde le fil de la conversation pendant la session Claude. `--nouveau` en commence une autre.
- Une réponse peut prendre plusieurs minutes. Au bout de 10 minutes, l'agent est arrêté.

## Claude les consulte de lui-même

Claude reste l'agent principal. Il utilise l'outil `demander` quand un second avis change la décision :

| Il consulte | Il ne consulte pas |
| --- | --- |
| Relecture de sécurité, code qui touche à l'argent, aux droits ou aux données | Question simple |
| Choix d'architecture difficile à défaire | Petite modification |
| Bug dont la cause reste incertaine après une première analyse | Recherche dans le code |

Il peut interroger les deux en parallèle, avec une question différente pour chacun. Il vérifie leurs réponses, fait une seule synthèse et signale les désaccords. Lui seul modifie les fichiers.

- Pour le demander : « demande l'avis de Codex et d'Antigravity, puis fais une synthèse ».
- Pour l'éviter une fois : « sans consulter les autres agents ».
- Pour l'arrêter : désactive le réglage « Claude consulte de lui-même ».

### Avec Advisor

Le mod ne remplace pas Advisor et ne le modifie pas. Advisor relit toute la conversation et vérifie l'approche de Claude. Codex et Antigravity voient seulement la question posée et les fichiers qu'ils ouvrent : c'est un regard extérieur, d'un autre fournisseur. Sur une tâche sensible, Claude peut utiliser les deux.

## Lecture seule

| Agent | Ce qui bloque l'écriture |
| --- | --- |
| Codex | Son bac à sable `read-only`. Tes serveurs MCP, extensions, applications connectées et le contrôle du navigateur sont coupés, car ils tournent hors du bac à sable. |
| Antigravity | Des règles de refus passées à chaque appel : écriture de fichiers, commandes shell et serveurs MCP. |

Antigravity ne peut donc lancer aucune commande, pas même `git diff` : il lit seulement les fichiers du dossier courant. Codex peut lancer des commandes de lecture.

## Confidentialité

Ta question et les fichiers que l'agent ouvre partent chez OpenAI ou Google. Les deux agents reçoivent la consigne de ne pas ouvrir les fichiers de secrets. Une règle bloque aussi le `.env` à la racine du projet pour Antigravity. **Pour Codex, et pour les autres fichiers de secrets, ce n'est qu'une consigne, pas un verrou.** N'utilise pas ce mod dans un dossier dont le contenu ne doit pas sortir.

Selon ton mode de permission, Claude Code demande ton accord avant que Claude utilise l'outil. En mode automatique, l'appel peut partir sans question.

## Réglages

| Réglage | Effet |
| --- | --- |
| Claude consulte de lui-même | Activé par défaut. Désactivé : Claude ne consulte que si tu le demandes. |
| Modèle Codex | Vide : le modèle de `~/.codex/config.toml`. L'effort de raisonnement vient toujours de ce fichier. |
| Modèle Antigravity | Un nom donné par `agy models`. Vide : le modèle par défaut d'Antigravity. |

## En cas de problème

| Message | Que faire |
| --- | --- |
| `You've hit your usage limit` | Le quota de l'agent est épuisé : attends l'heure indiquée. Claude continue sans lui. |
| `accès refusé (read_file)` | Antigravity a voulu lire un fichier protégé ou hors du dossier courant. Ouvre Claude Code dans le bon projet. |
| Agent introuvable | Vérifie que `codex` ou `agy` est installé et connecté. |

## État des essais

Antigravity a été essayé de bout en bout. Pour Codex, le bac à sable en lecture seule est vérifié, mais une réponse complète passée par le mod reste à confirmer.
