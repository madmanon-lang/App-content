=== Feed Client – validation des publications ===
Requires at least: 6.2
Tested up to: 6.9
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPLv2 or later

Espace client pour faire valider un feed Instagram prévisionnel : grille par mois, validation en un clic, remarques, glisser-déposer.

== Description ==

* Une grille par client (« feed »), façon profil Instagram, avec onglets par mois.
* Le client valide en un clic ou demande des modifications avec une remarque.
* Glisser-déposer : déposer un visuel sur une case, réordonner les cases (option par feed pour le client).
* Les pages ouvertes se mettent à jour toutes seules (toutes les 10 secondes, et quand on revient sur l’onglet).
* Rapide : page plein écran sans le thème, polices hébergées avec l’extension, visuels réduits avant l’envoi, miniatures de 640 px.

== Installation ==

1. Extensions → Ajouter une extension → Téléverser une extension → choisir feed-client.zip → Installer → Activer.
2. Une page « Espace client » (adresse /espace-client/) est créée automatiquement.
3. Menu « Espace client » → créer un feed.
4. Comptes → Ajouter : créer le compte du client avec le rôle « Client (espace client) ».
5. Dans les réglages du feed, cocher le client dans « Accès client », puis enregistrer.

== Bon à savoir ==

* Les visuels sont rangés dans la médiathèque sous un nom aléatoire.
* Supprimer l’extension ne supprime pas les données (tables wp_fc_*), pour éviter toute perte accidentelle.
* Les polices Fraunces et Instrument Sans sont sous licence SIL Open Font License (voir assets/fonts).
