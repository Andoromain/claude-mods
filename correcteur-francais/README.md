# correcteur-francais

Mod Claude Code qui corrige ton français à chaque message.

Quand tu écris à Claude en français, il ouvre sa réponse par un court bloc de correction :

```
**Correction :**
> En fait, je t'écris en français et je veux que tu corriges aussi mon français.
- *enfaite* → **en fait** (deux mots)
- *corrige* → **corriges** (« tu » prend un -s)
```

Puis il répond normalement. Un message sans faute reçoit seulement « Français : correct. ».

Le code, les commandes, les chemins, les noms propres, le texte collé et les termes techniques courants ne sont pas corrigés.

## Fonctionnement

Le mod ajoute une consigne à la fin du prompt système (hook `prompt.compose`, section `correcteur-francais:consigne`). Il n'appelle aucun service et ne garde aucune donnée.

## Installation

```
/plugin install correcteur-francais --marketplace Andoromain/claude-mods
```

La consigne s'applique à partir d'une nouvelle conversation (ou après une compaction).
