# Travail demandé
- [x] Gestion globale et individuelle des séries, suppression et téléchargement des fichiers vidéo autorisés.
- [x] Tarifs consultables et éditables, liens de paiement et fenêtre intégrée avec bouton Agrandir (plein écran dans l'app).
- [x] Points exclusivement issus du parrainage et déblocage sécurisé par compte.
- [x] Catégories manuelles libres et logo administrable.
- [x] Connexion obligatoire, conservation des profils, vérification des parcours sur comptes temporaires.
- [x] Essais réels : ajout manuel, masquages, tarifs, logo, parrainage, débit unique, lecture, écran épuré, téléchargement, suppression et déconnexion ; éléments temporaires supprimés.
- [x] Écran d'authentification : seul l'e-mail/mot de passe est proposé.
- [ ] Activation automatique après paiement : attend le choix du service et sa confirmation sécurisée ; une visite des anciennes pages de succès n’accorde plus de VIP.
- [ ] Nouvel import APIShort réel : dépend d’une réponse fournisseur exploitable ; aucun appel supplémentaire effectué pendant cette demande pour préserver le quota.
- [x] Import du projet GitHub dramaville dans ce projet (code + structure des données).
- [x] Écran épuré : une tape met en pause / relance la vidéo.
- [x] Console admin : téléchargement réglable épisode par épisode, pour les séries importées ou manuelles.
- [x] Publicités (image ou vidéo, bouton lien ou WhatsApp) avant un épisode verrouillé ; points utilisés automatiquement s'ils suffisent.
- [x] Nom de l'application réglable dans la console ; plus de mention « DramaBox » dans les écrans.
- [ ] Données de l'ancienne application (séries, épisodes, comptes, fichiers envoyés) : attend les exports fournis par le propriétaire.
- [x] Console admin : une carte par endpoint de chaque fournisseur, avec ses champs et l'adresse appelée.
- [x] Import : épisodes avec vidéo enregistrés même si le nombre annoncé diffère ou vaut 0.
- [ ] Clé APIShort (APISHORT_KEY) à saisir pour relancer les imports API.
- [x] Écran épuré : deux tapes à gauche/droite reculent/avancent de 10 s ; seul le bouton œil, toujours visible, en sort.
- [x] Publicité : image ou vidéo sur tout le popup, boutons superposés ; « Regarder l'épisode » apparaît à la fin de la vidéo ou après la durée réglée pour une image.

Validation : 53 tests réussis. Téléchargement des fichiers vidéo uniquement ; les flux HLS ne sont pas exportés en fichier.
- [x] Lecteur : glisser vers le haut = épisode suivant, vers le bas = épisode précédent.
- [x] Lecteur : écran épuré automatique après la durée réglée dans la console ; une tape ramène toujours les boutons.
- [x] Accueil : sous la bannière, séries en deux colonnes au style de la capture fournie.
