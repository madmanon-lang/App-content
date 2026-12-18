=== Espace client M.AD ===
Requires at least: 6.2
Tested up to: 6.9
Requires PHP: 7.4
Stable tag: 2.8.0
License: GPLv2 or later

Espace client clair et épuré : questionnaire de démarrage, stratégie, calendrier, feed Instagram et stories à valider, programmation dans Metricool et Storrito (stories avec stickers), statistiques et bilan du mois.

== Description ==

* Un espace par client, qui ne voit que le sien. Deux types d'espace : « Maison d'édition » (Feed à valider, Stories, Calendrier) ou « Client local » (Questionnaire, Stratégie, Calendrier, Feed à valider, Stories, Statistiques). Les onglets s'ajustent client par client.
* Feed à valider : grille façon profil Instagram, validation en un clic, glisser-déposer. La fiche se ferme quand on clique sur « Enregistrer ».
* Stories : une carte 9:16 par séquence (les écrans d'une journée). Le client la regarde en entier comme sur Instagram, puis la valide d'un coup ou demande des modifications. Les stories figurent aussi dans « À valider », le calendrier et l'e-mail récapitulatif, avec une étiquette « Story ».
* Programmation dans Metricool (agence uniquement) : bouton « Programmer » sur les posts et stories validés, sur la marque Metricool de chaque espace et sur les réseaux cochés (Instagram, Facebook, TikTok…), avec légende, heure, brouillon, reprogrammation et annulation. « Programmer les validés » envoie tout le mois d'un coup.
* Stories avec stickers, programmées par Storrito (agence uniquement) : lien, mention, mention de groupe, hashtag, lieu, sondage, question, quiz, compte à rebours, curseur emoji et musique, posés écran par écran, en colonne ou à la main. Le client les voit sur sa story. Programmation, vérification de chaque écran, reprogrammation et annulation.
* Commentaires sous chaque post, écrits par l'agence comme par le client, chacun signé de son nom et d'un badge.
* Carrousels et vidéos : chaque post contient ses images (carrousel) ou sa vidéo, visibles directement dans sa fiche. Vidéos jusqu'à 300 Mo, envoyées en plusieurs morceaux.
* Import Excel ou CSV des posts (modèle fourni), sans doublons à la réimportation.
* Calendrier mensuel des posts : glisser un post sur un autre jour le range aussi dans le feed. Sur téléphone, il s'affiche en liste.
* Questionnaire de démarrage à remplir en plusieurs fois, avec enregistrement automatique.
* Stratégie en PDF, lisible dans la page et téléchargeable. Les versions précédentes sont conservées.
* Statistiques mensuelles : chiffres clés, évolution, courbe, tableau et commentaire du mois.
* Bilan du mois, rempli à la main : 6 pages à feuilleter (chiffres, évolution sur 12 mois, posts du mois, posts à la une, mot de l'agence, mois prochain), à télécharger en PDF ou en PowerPoint, publié pour le client avec un e-mail qui ouvre directement son bilan.
* E-mail récapitulatif à l'agence après chaque passage d'un client.
* Rapide : page plein écran sans le thème, données incluses dans la page, polices hébergées avec l'extension, visuels réduits avant l'envoi.

== Installation ==

1. Extensions → Ajouter une extension → Téléverser une extension → choisir feed-client.zip → Installer → Activer. Pour une mise à jour, choisir « Remplacer la version actuelle ».
2. Une page « Espace client » (adresse /espace-client/) est créée automatiquement.
3. Menu « Espace client » : créer un espace et choisir son type.
4. Comptes → Ajouter : créer le compte du client avec le rôle « Client (espace client) ».
5. Dans les réglages de l'espace, cocher le client dans « Accès client », puis enregistrer.

== Bon à savoir ==

* Les visuels et les PDF sont rangés dans la médiathèque sous un nom aléatoire, en privé : ils n'apparaissent pas dans l'API publique des médias.
* Supprimer l'extension ne supprime pas les données (tables wp_fc_*), pour éviter toute perte accidentelle.
* Metricool : l'offre doit donner accès à l'API. Le jeton reste sur le site ; les clients ne voient ni le bouton ni la programmation.
* Storrito : il faut un accès à l'API (réglages Storrito, « API Credentials ») et les comptes Instagram des clients connectés à Storrito. Le jeton reste sur le site. Un espace sans compte Storrito garde ses stories sur Metricool.
* Si les e-mails n'arrivent pas, installer une extension SMTP (par exemple WP Mail SMTP).
* Les polices Inter Tight, Instrument Serif et JetBrains Mono sont sous licence SIL Open Font License (voir assets/fonts).
* L'export PowerPoint utilise PptxGenJS 4.0.1 (licence MIT, voir assets/vendor), chargé seulement au moment de l'export.
* Bilan du mois : pour une « Maison d'édition », cocher l'onglet Statistiques dans les réglages de l'espace.

== Changelog ==

= 2.8.0 =
* Stories avec stickers par Storrito : réglages (adresse de l'API et jeton), compte Instagram, heure et story Facebook par espace.
* Éditeur de stickers dans la fiche d'une story, écran par écran : 11 types de stickers, styles, colonne en haut, au milieu ou en bas, placement à la main par glisser-déposer dans la zone visible, aperçu à l'échelle.
* Le client voit les stickers sur sa story (lecteur et fiche) ; il ne peut pas les modifier.
* Programmation Storrito : un écran par envoi, à une minute d'écart, avec Facebook en option ; « Vérifier » (état et aperçu de chaque écran), reprogrammation (l'ancienne version est retirée), annulation, retrait à la suppression.
* Vérifications avant l'envoi : story validée, date à venir, compte connecté, stickers proposés au compte, vidéo de 60 secondes au plus, compte à rebours après la publication.
* « Programmer les validés » : les stories des espaces reliés à Storrito y partent, les posts restent sur Metricool.
* Base de données : colonne « stickers » sur les écrans (version 7).

= 2.7.0 =
* Metricool : une case par réseau connecté à la marque (Instagram, Facebook, TikTok, LinkedIn, Threads, Bluesky, X). Un seul envoi pour tous les réseaux cochés ; la fiche affiche où le post est programmé.
* Le choix des réseaux est retenu par espace, à part pour les posts et pour les stories ; réglable aussi dans les réglages de l'espace (« Réseaux cochés d'office »). Au départ : Instagram seul, comme avant.
* Stories : Instagram et Facebook (story Facebook).
* Un réseau qui ne peut pas prendre le post est grisé avec la raison (TikTok, LinkedIn, Bluesky : une vidéo seule ou des images seulement ; Bluesky et X : 4 visuels ; Bluesky : 300 caractères ; Threads : 500). Le serveur vérifie aussi.
* « Programmer les validés » : réseaux choisis une fois pour le mois ; un réseau incompatible est laissé de côté pour le post concerné, et le message de fin le dit.
* Réglages : la liste des marques affiche leurs réseaux. Pinterest, YouTube et Google Business Profile restent à programmer depuis Metricool.
* Lecture des marques Metricool : réseaux lus dans la réponse actuelle de Metricool (« networksData ») comme dans l'ancienne.

= 2.6.0 =
* Bilan du mois dans l'onglet Statistiques : couverture, chiffres du mois comparés au précédent, évolution sur 12 mois, posts du mois (nombre, formats, jours de stories, miniatures), posts à la une, mot de l'agence et mois prochain.
* Saisie à la main : nouveaux champs « Le mois prochain » et « Posts à la une » (1 à 3 posts du mois, avec « Ce qui a marché »). Ce qui est tapé et pas encore enregistré est gardé quand l'onglet se met à jour.
* PDF : une diapositive par page en 16:9, polices et couleurs de l'espace. PowerPoint (agence) : fichier .pptx avec courbes modifiables, pour PowerPoint, Keynote, Google Slides ou Canva.
* Publication : brouillon jusqu'à publication ; e-mail à chaque compte client de l'espace (prénom, chiffres clés, mot de l'agence, bouton « Voir le bilan »), réponses vers l'agence, copie possible ; renvoi et retrait de la publication.
* Lien direct vers un bilan (?fc_bilan=AAAA-MM), conservé à la connexion.
* Le client ne reçoit le mois prochain et les posts à la une qu'une fois le bilan publié.
* Les messages s'affichent au-dessus des fenêtres ouvertes (fiche, import, bilan) au lieu de rester derrière.

= 2.5.4 =
* Metricool : légende obligatoire pour programmer un post. Message d'erreur rouge dans la fiche (champ « Légende » entouré, curseur dedans), refus aussi côté serveur ; dans « Programmer les validés », les posts sans légende sont signalés et ne partent pas. Les stories ne sont pas concernées.
* Fiche : un clic n'est plus perdu quand on quitte un champ en cliquant directement sur un bouton (ex. : taper la légende puis cliquer aussitôt sur « Programmer »).

= 2.5.3 =
* Lien Drive retiré : plus de champ « Lien du carrousel / Dossier » dans la fiche, plus d'icône de lien sur la grille, plus de colonne « Lien (Drive) » dans le modèle Excel (une telle colonne est ignorée à l'import). Les liens déjà saisis restent en base.

= 2.5.2 =
* Metricool : tant que le compte n'est pas connecté, la fiche d'un post affiche à l'agence le bloc « Programmation Metricool » avec un lien vers Espace client → Réglages → Metricool, au lieu de ne rien montrer.

= 2.5.1 =
* Feed : encart « À modifier » sous « À valider », affiché dès qu'il y a des demandes de modification. Chaque ligne (post ou story) montre la date, le format et le dernier message du client ; un clic ouvre la fiche.

= 2.5.0 =
* Metricool : bouton « Programmer » dans la fiche des posts et stories validés, réservé à l'agence. Le post part sur la marque Metricool de l'espace, au jour prévu, à l'heure choisie (heure par défaut réglable par espace), éventuellement en brouillon.
* Carrousel : tous les visuels dans l'ordre ; vidéo seule : Reel ; story : un écran par story, à une minute d'écart.
* Légende du post : écrite par l'agence dans la fiche, lue et validée par le client, envoyée à Metricool. Colonne « Légende » dans l'import Excel et le modèle.
* Calendrier : « Programmer les validés » envoie d'un coup les posts et stories validés du mois.
* Suivi : repère « programmé » (grille, stories, calendrier), alerte si la date, les visuels ou la légende changent après la programmation, ou si le client retire sa validation (aussi signalé dans l'e-mail). Reprogrammer, annuler, et retrait automatique de Metricool quand on supprime un post.
* Réglages : identifiant et jeton API Metricool (jeton jamais réaffiché), marque et heure par défaut dans les réglages de chaque espace.

= 2.4.0 =
* Stories : nouvel onglet, une carte 9:16 par séquence, rangée par mois. L'agence ajoute les écrans (images ou vidéos, 30 au plus) comme pour un carrousel.
* Lecteur de stories façon Instagram : barres de progression, 5 s par image, vidéo jusqu'à sa fin, toucher à droite ou à gauche, appui long pour la pause, son activable.
* Validation par séquence : à la fin, « Valider la story » ou « Demander des modifications » (le curseur va dans le commentaire).
* Les stories figurent dans la liste « À valider » du feed et dans le calendrier, avec une étiquette « Story ». L'e-mail récapitulatif les signale aussi (« dont 1 story »).
* Import Excel : « Story » dans la colonne Format crée une story. Le modèle Excel est mis à jour.
* L'onglet Stories reste caché au client tant qu'aucune story n'existe. À la mise à jour, il s'ajoute aux espaces dont les onglets avaient été choisis à la main.
* « Supprimer un mois » dans le feed n'efface plus que les posts : les stories du mois restent.

= 2.3.2 =
* Visionneuse en grand pour tous les visuels : un clic sur une image seule, une slide de carrousel ou une vidéo l'ouvre en grand. On y fait défiler le carrousel (flèches, clavier, doigt), avec « Slide 2 / 5 » en haut à gauche. Une vidéo se lance quand sa slide s'affiche et s'arrête quand on la quitte.

= 2.3.1 =
* Vidéos : la fiche n'affiche plus que l'image de couverture, avec un bouton ▶. Un clic ouvre la vidéo en grand dans une fenêtre et la lance ; rien n'est téléchargé avant, et le téléchargement s'arrête à la fermeture.

= 2.3.0 =
* Nouveau design clair : fond crème, encre noire, bleu pervenche, cartes arrondies, boutons en pilule.
* Nouvelles polices : Inter Tight (titres et textes), Instrument Serif italique (mots d'accent), JetBrains Mono (étiquettes).
* Logo affiché en noir ; page de connexion, fiche, calendrier, statistiques et e-mail récapitulatif aux nouvelles couleurs.

= 2.2.0 =
* Commentaires sous chaque post, par l'agence et par le client, signés et datés. Les remarques existantes deviennent des commentaires.
* Calendrier : changer la date d'un post le range aussi dans le feed ; garder un post sur ‹ ou › change de mois pendant le glissement.
* Sécurité : fichiers des espaces en privé (absents de /wp-json/wp/v2/media), compatibilité avec les extensions anti-force brute, limites d'envoi, vidéo vérifiée, lien de déconnexion réparé, onglets masqués sans données, profil client verrouillé, protection contre l'affichage dans un cadre.

= 2.1.0 =
* Carrousels de plusieurs images et vidéos lisibles directement dans la fiche du post (plus besoin de lien Drive).
* Ajout de plusieurs fichiers d'un coup, ordre des visuels par glisser-déposer, remplacement et retrait d'un visuel.

= 2.0.0 =
* Espaces clients par type, avec onglets : questionnaire, stratégie, calendrier, feed, statistiques.
* Import Excel ou CSV, « Ajouter un post », fiche fermée à l'enregistrement.
* Notifications par e-mail.
* Design M.AD sombre.

= 1.0.0 =
* Première version : feed à valider.
