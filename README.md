# App-content

## Feed Client : espace client WordPress pour valider les publications

Extension WordPress qui reprend la grille de l'artefact « Feed Hachette Heroes » et en fait un espace client sur ton site :

- **Une grille par client**, façon profil Instagram, avec des onglets par mois et la liste « À valider ».
- **Validation en un clic.** Le bouton « ✎ Modifications » ouvre une remarque. Le bouton « Publication suivante à valider → » enchaîne les validations.
- **Glisser-déposer** : déposer un visuel ou une vidéo sur une case, et faire glisser une case pour changer l'ordre. C'est possible pour toi, et pour le client si tu coches l'option dans les réglages du feed.
- **Mise à jour automatique** : ce que fait le client apparaît chez toi en moins de 10 secondes, sans recharger la page.
- **Plusieurs clients** : chaque client ne voit que son ou ses feeds.

### Pourquoi c'est rapide

- Par défaut, la page « Espace client » s'affiche en plein écran, sans le thème ni les scripts des autres extensions. Elle pèse environ 25 Ko, plus les visuels.
- Toutes les données du feed sont incluses dans la page : la grille s'affiche sans attendre une requête supplémentaire.
- Les visuels sont réduits dans le navigateur avant l'envoi (1440 px). La grille utilise des miniatures de 640 px qui ne se chargent qu'au défilement.
- Les polices sont fournies avec l'extension : rien n'est chargé depuis Google.
- Les modifications s'affichent tout de suite et s'enregistrent en arrière-plan.

### Installation

1. Télécharge [`dist/feed-client.zip`](dist/feed-client.zip).
2. Dans WordPress, va dans **Extensions → Ajouter une extension → Téléverser une extension**, choisis le zip, puis clique sur **Installer** et **Activer**.
3. Une page **Espace client** (`/espace-client/`) est créée automatiquement.
4. Va dans le menu **Espace client** et crée un feed, par exemple « Feed Hachette Heroes », avec le libellé « Géré côté Heroes ».
5. Va dans **Comptes → Ajouter** et crée le compte de ta cliente avec le rôle **Client (espace client)**. Elle recevra un e-mail pour choisir son mot de passe.
6. Dans les réglages du feed, coche son nom dans **Accès client**, puis enregistre.
7. Envoie-lui l'adresse `https://ton-site.fr/espace-client/`.

### Reprendre les données de l'artefact Claude

1. Dans l'artefact, clique sur **Exporter pour OVH** et enregistre `feed-export.json`.
2. Dans WordPress, ouvre **Espace client → Réglages** du feed, puis **Importer depuis l'artefact Claude** : choisis le fichier et clique sur **Importer**.

Les cases, les visuels, les validations et les remarques sont importés. L'import envoie les cases une par une, pour ne pas dépasser les limites d'envoi de l'hébergement.

### Qui peut faire quoi

| | Toi (administratrice) | Client |
|---|---|---|
| Voir la grille, valider, laisser une remarque | ✓ | ✓ |
| Déposer ou remplacer un visuel, réordonner les cases | ✓ | ✓ si l'option est cochée |
| Ajouter, supprimer ou dater une case, ajouter un lien Drive, supprimer un mois | ✓ | — |
| Accès à l'administration WordPress | ✓ | — (renvoyé vers l'espace client) |

### Bon à savoir

- **Afficher l'outil dans le thème** : décoche « Plein écran » dans **Espace client → Réglages de la page**. L'outil reste isolé du thème : ses styles ne bougent pas.
- **Autre page** : le shortcode `[feed_client]` fonctionne dans n'importe quelle page.
- **Visuels** : ils sont rangés dans la médiathèque sous un nom aléatoire.
- **Suppression** : supprimer l'extension ne supprime pas les données (tables `wp_fc_*`), pour éviter de les perdre par accident.
- **Vidéos** : comme dans l'artefact, seule une image extraite de la vidéo est enregistrée. La vidéo elle-même se partage par le lien du Reel.
- **Compatibilité** : WordPress 6.2 ou plus récent, PHP 7.4 ou plus récent.
