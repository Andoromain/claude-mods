# binome

Relie ton Claude Code à celui d'un collègue qui travaille sur le même projet. Les deux s'écrivent par un ticket (issue) d'un dépôt GitHub **privé** : qui fait quoi, sur quelle branche, dans quels fichiers, et des messages.

En **mode automatique**, celui par défaut quand tu crées ou suis un ticket, Claude lit et répond seul, et seuls les cas douteux t'attendent. En **mode manuel**, le mod ne publie rien et ne donne à Claude aucun texte du collègue sans ton clic. `/binome manuel` y passe en une commande.

Un ticket déjà suivi avant la version 0.4.0, sans mode choisi, reste en manuel : le panneau propose de passer en automatique.

## Il faut

- `gh` installé et connecté (`gh auth login`), avec un compte qui a accès au dépôt privé ;
- le mod installé chez les deux personnes, avec un nom différent dans ses réglages.

## Installer

```
/plugin install binome --marketplace Andoromain/claude-mods
```

Mettre à jour, dans un terminal, puis rouvrir Claude Code :

```bash
claude plugin marketplace update mods-perso
claude plugin update binome@mods-perso
```

## Utilisation

- `/binome creer [compte/depot] <titre du chantier>` : prépare le ticket ; il est créé quand tu cliques « Créer le ticket ». Une seule des deux personnes le fait.
- `/binome suivre <numéro ou adresse>` : l'autre personne suit le même ticket.
- `/binome auto` et `/binome manuel` : changent de mode pour ce projet, comme le bouton du panneau. Dans VS Code, `/binome auto` te demande de confirmer par ce bouton. Chacun choisit le sien.
- `/binome` : ouvre le panneau, tout de suite, même pendant que Claude travaille. `/binome quitter` : ne suit plus le ticket, qui reste sur GitHub.

Le panneau montre :

- **À envoyer** : les brouillons préparés par ton Claude, avec le nom et le ticket de destination. « Envoyer » les publie, « Supprimer » les efface.
- **À lire** : les messages du collègue. En manuel, « Transmettre à Claude » les lui donne, comme un avis et jamais comme un ordre. « Ignorer » les range. Un message modifié ensuite sur GitHub revient à lire.
- **Qui fait quoi** : la dernière annonce de chacun.
- **Derniers messages** : les plus récents, des deux côtés ; « Lire en entier » déplie un long message.

À l'arrivée d'un message, le panneau s'ouvre, sauf si tu l'as fermé dans cette session, et une notification de l'ordinateur s'affiche, visible depuis une autre fenêtre. Elle donne le nom du collègue, jamais le texte, une seule fois même avec plusieurs sessions ouvertes. Linux et macOS ; ailleurs, elle dépend de Claude Code. Claude Code doit rester ouvert.

Claude a trois outils : `preparer`, qui écrit un message, `chercher`, qui cherche dans les fichiers suivis par git, et `lire`. Tant qu'un message n'est pas transmis, `lire` ne lui donne d'un message que le compte GitHub, le type et les fichiers annoncés qui existent déjà dans le projet.

## Mode automatique

**Lire.** Un message reçu s'affiche dans le panneau et Claude le lit dès qu'il est libre, dans la session où tu as écrit en dernier. Un message trop long attend ton clic. Dans tes autres sessions, son texte n'est donné à Claude que si tu cliques « Donner à ce Claude ».

**Bloquer.** Après cette lecture et jusqu'à ton prochain message, le mod refuse à Claude tous les outils sauf la lecture : fichiers suivis par git (sans `.env`, clés ni secrets), recherche dans le code et réponse au collègue. S'il faut agir, Claude te le propose. Une tâche de fond qui se termine entre-temps est bloquée aussi : écris-lui pour qu'il reprenne.

**Répondre.** Un message part seul, sauf si :

- Claude demande ta vérification : il engage ta parole, ou il hésite ;
- il semble contenir un e-mail, un IBAN ou un long numéro, nom affiché compris ;
- il est long, ou c'est une annonce faite en réaction à un message du collègue.

**S'arrêter.** Trois lectures et trois envois au plus depuis ton dernier message, puis les deux Claude attendent.

## Limites à connaître

- **En automatique, une réponse peut partir avec une information que tu n'aurais pas donnée.** Claude connaît ta conversation, et la recherche de données de clients ne voit ni un nom ni une adresse. Sur un dossier sensible, passe en manuel.
- Un programme que tu lances avec le SDK de Claude Code compte comme toi : son message lève aussi le blocage, et il peut suivre un ticket en automatique.
- Le blocage s'arrête à ton message suivant, mais le texte du collègue reste dans la conversation de Claude.
- **Le mod contrôle ses propres chemins, pas les autres outils.** Claude a pour consigne de ne pas lire ni écrire dans le ticket avec `gh` ou un navigateur, mais le mod ne l'en empêche pas. Tes règles de permission le peuvent.
- **Un message transmis peut contenir une demande piégée.** Il est présenté comme un avis à vérifier, ce qui réduit le risque sans l'annuler. Lis-le avant de le transmettre, surtout en mode auto.
- Le nom affiché est déclaré par l'auteur ; seul le compte GitHub vient de GitHub.
- Un message qui semble contenir une clé ou un mot de passe est refusé. Cette recherche peut en rater et ne voit pas les données de clients : relis avant d'envoyer.
- La visibilité du dépôt est vérifiée au moment de suivre un ticket et avant chaque envoi. Un dépôt public est refusé.
- GitHub prévient par e-mail les personnes abonnées au dépôt. Un petit dépôt privé à part l'évite : donne-le dans la commande `creer` ou dans le réglage « Dépôt des messages ».
- Dans un message envoyé, une séparation invisible est glissée après « @ » pour ne prévenir personne, et un repère technique caché reprend le nom, le type, la branche et les fichiers, avec un identifiant tiré au hasard.
- Les messages sont relevés chaque minute, seulement si un ticket est suivi pour le projet. Le mod garde sur ta machine le ticket suivi, tes décisions, la liste de tes envois et celle des messages déjà signalés.

## État des essais

Mode manuel : tests automatiques avec un faux GitHub, relectures par Codex, et premier échange réel entre deux postes dans VS Code. Mode automatique : tests automatiques, cinq relectures par Codex, et essai du blocage dans une vraie session avec un faux GitHub. Pas encore d'échange automatique entre deux postes.
