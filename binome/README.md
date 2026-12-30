# binome

Relie ton Claude Code à celui d'un collègue qui travaille sur le même projet. Les deux s'écrivent par un ticket (issue) d'un dépôt GitHub **privé** : qui fait quoi, sur quelle branche, dans quels fichiers, et des messages.

Par ses propres commandes et outils, le mod ne publie rien et ne donne à Claude aucun texte écrit par le collègue sans ton clic.

## Il faut

- `gh` installé et connecté (`gh auth login`), avec un compte qui a accès au dépôt privé ;
- le mod installé chez les deux personnes, avec un nom différent dans ses réglages.

## Utilisation

- `/binome creer [compte/depot] <titre du chantier>` : prépare le ticket ; il est créé quand tu cliques « Créer le ticket ». Une seule des deux personnes le fait.
- `/binome suivre <numéro ou adresse>` : l'autre personne suit le même ticket.
- `/binome` : ouvre le panneau. `/binome quitter` : ne suit plus le ticket, qui reste sur GitHub.

Le panneau montre :

- **À envoyer** : les brouillons préparés par ton Claude, avec le nom et le ticket de destination. « Envoyer » les publie, « Supprimer » les efface.
- **À lire** : les messages du collègue. « Transmettre à Claude » les lui donne, comme un avis et jamais comme un ordre. « Ignorer » les range. Un message modifié ensuite sur GitHub revient à lire.
- **Qui fait quoi** : la dernière annonce de chacun.

Claude a deux outils : `preparer`, qui crée un brouillon, et `lire`. Avant ton clic, `lire` ne lui donne d'un message que le compte GitHub, le type et les fichiers annoncés qui existent déjà dans le projet.

## Limites à connaître

- **Le mod contrôle ses propres chemins, pas les autres outils.** Claude a pour consigne de ne pas lire ni écrire dans le ticket avec `gh` ou un navigateur, mais le mod ne l'en empêche pas. Tes règles de permission le peuvent.
- **Un message transmis peut contenir une demande piégée.** Il est présenté comme un avis à vérifier, ce qui réduit le risque sans l'annuler. Lis-le avant de le transmettre, surtout en mode auto.
- Le nom affiché est déclaré par l'auteur ; seul le compte GitHub vient de GitHub.
- Un message qui semble contenir une clé ou un mot de passe est refusé. Cette recherche peut en rater et ne voit pas les données de clients : relis avant d'envoyer.
- La visibilité du dépôt est vérifiée au moment de suivre un ticket et avant chaque envoi. Un dépôt public est refusé.
- GitHub prévient par e-mail les personnes abonnées au dépôt. Un petit dépôt privé à part l'évite : donne-le dans la commande `creer` ou dans le réglage « Dépôt des messages ».
- Dans un message envoyé, une séparation invisible est glissée après « @ » pour ne prévenir personne, et un repère technique caché reprend le nom, le type, la branche et les fichiers, avec un identifiant tiré au hasard.
- Les messages sont relevés chaque minute, seulement si un ticket est suivi pour le projet. Le mod garde sur ta machine le ticket suivi, tes décisions et la liste de tes envois.

## État des essais

Tests automatiques avec un faux GitHub, et trois relectures par Codex ; ses remarques importantes ont été corrigées. Pas encore d'essai réel entre deux postes.
