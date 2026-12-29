# avancement

Panneau à côté du chat qui montre où en est le plan : ce qui attend une action de ta part, l'étape en cours, puis la suivante. « Tout voir » montre le plan entier, avec ce qui dépend de quelqu'un d'autre et les autres chantiers du projet. Quand le panneau n'est pas à l'écran, une ligne au-dessus de la saisie en donne le résumé. Plus besoin de demander « qu'est-ce qui reste ? ».

## Installation

```
/plugin install avancement --marketplace Andoromain/claude-mods
```

## Utilisation

- Claude remplit le plan lui-même, avec l'outil `mcp__avancement__plan`, à chaque étape commencée, finie ou bloquée.
- `/avancement` ouvre le panneau. Si rien ne peut l'afficher, le plan est écrit dans le chat.
- « C'est fait » coche un point qui t'attendait ; Claude en est prévenu à ton message suivant. « Annuler » revient en arrière.
- « Copier » met une commande à lancer dans le presse-papiers.
- Plusieurs chantiers d'un même projet ont chacun leur plan ; un clic passe de l'un à l'autre.

## Ce qui est gardé

Les plans sont gardés sur ta machine, par projet, dans la mémoire du mod. Claude les lit et les remplit ; le mod ne les envoie à aucun autre service. Le panneau montre ce que Claude y a noté : l'heure de la dernière mise à jour est affichée, et un avertissement paraît si un commit a été fait depuis.

## État des essais

Les tests automatiques passent et, dans un essai réel, Claude a créé puis mis à jour le plan de lui-même. Le panneau et la ligne de résumé s'affichent dans VS Code ; le terminal n'a pas été essayé.
