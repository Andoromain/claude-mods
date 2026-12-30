# claude-mods

Mods pour Claude Code. Un dossier par mod, chacun avec son propre README.

| Mod | Ce qu'il fait |
| --- | --- |
| [alerte-attente](alerte-attente/README.md) | Notification système quand Claude attend une réponse, puis alerte sur le téléphone (ntfy) après 2 minutes sans réponse. |
| [autres-agents](autres-agents/README.md) | Pose une question à Codex ou à Antigravity sans quitter Claude Code. Claude peut aussi les consulter de lui-même pour un second avis. Lecture seule, avec tes propres abonnements. |
| [avancement](avancement/README.md) | Panneau qui montre où en est le plan : ce qui est en cours, ce qui reste, et ce qui attend une action de ta part. |
| [binome](binome/README.md) | Relie ton Claude à celui d'un collègue par un ticket GitHub privé : qui fait quoi, et des messages. Ton Claude lit et répond seul, les cas douteux attendent ton clic ; ou un clic par message, au choix. |
| [correcteur-francais](correcteur-francais/README.md) | Corrige le français de chaque message que tu écris à Claude : phrase corrigée et fautes expliquées, en tête de sa réponse. |
| [modules](modules/README.md) | Panneau qui montre l'état git de tous les dépôts rangés à côté du projet : branche, fichiers modifiés, avance et retard, pull request. |
| [rapport-jour](rapport-jour/README.md) | Rapport de ce qui a été fait dans Claude Code : envoyé par e-mail chaque jour à l'heure choisie, ou affiché à la demande. |

## Installer un mod

Dans une session Claude Code en terminal :

```
/plugin install <mod> --marketplace Andoromain/claude-mods
```

Ou depuis un shell :

```
claude plugin install <mod> --marketplace Andoromain/claude-mods
```

Remplace `<mod>` par le nom du mod, par exemple `alerte-attente`. Réponds `y` à « Add marketplace? », puis choisis la portée (« user » pour toutes tes sessions).

## Licence

MIT, voir `LICENSE`.
