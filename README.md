# Dramacool

Dépôt GitHub public à importer : https://github.com/badoo94/dramacool.git
Importe-le en conservant tout l'existant (catalogue, lecteur, publicités, abonnements, console admin, base de données, migrations), puis implémente ce qui suit. Tout ce qui est ci-dessous a été validé par l'utilisateur.

## Verrouillé (décisions de l'utilisateur)

**1. Onglet Import DramaAPI**
- Il présente les endpoints de chaque fournisseur comme le fait l'onglet Import APIShort (ApiImportTab).
- L'admin peut saisir sa clé API DramaAPI depuis l'interface, comme dans l'onglet APIShort.

**2. Clés API (APIShort et DramaAPI)**
- L'utilisateur a choisi de stocker les clés en base de données, parce que les mises à jour automatiques doivent tourner même app fermée.
- L'admin saisit la clé dans l'onglet d'import. Elle est envoyée au serveur, chiffrée en base et jamais renvoyée en clair au frontend : on affiche seulement « clé enregistrée » (ex. ••••1234), avec Remplacer et Supprimer.
- Seul le serveur l'utilise. Ne jamais afficher une clé dans un log ou une réponse.

**3. Fournisseurs qui renvoient toute la série en un seul appel**

Ces fournisseurs ont été vérifiés par de vrais appels : la réponse contient les liens vidéo de tous les épisodes. Ce sont les 16 fournisseurs APIShort suivants :
- ShortMax, BlinkDrama, VibeShort, StoryReel, DramaRush : /alleps/{id}
- ReelShort : /allepisodes/{id}
- DramaBox : /allepisode?bookId=
- FlexTV : /allepisodes?id=
- GoodShort : /batchload/{id}. Les liens sont dans videos[].filePath, sans extension .m3u8.
- FlickReels : /batchload/{id}. Erreurs 502 intermittentes.
- StardustTV : /video/episodes?vid=. Liens sans expiration.
- DramaBite : /episodes/{id}
- CubeTV : /episodes/{id}
- RaptDrama : /episodes/{id}
- Vigloo : fiche /drama/{id}
- DramaWave : fiche /drama/{id}

Pour eux :
- **Au clic sur Play**, si la vidéo est expirée ou indisponible, le système le détecte et renouvelle TOUS les épisodes de la série en UNE seule requête API. Jamais une requête par vidéo.
- **Mise à jour automatique** : même règle, une requête par série.
- Corriger le code actuel (src/lib/video-refresh.server.ts) : il fait déjà l'appel pour toute la série, mais n'enregistre que l'épisode demandé. Il doit enregistrer tous les liens reçus.

**4. Fournisseurs qui exigent une requête par épisode**

Ce sont :
- 7 fournisseurs APIShort :
  - NetShort : la fiche ne donne que le lien de l'épisode 1, les autres via /watch/{id}/{ep}.
  - StarShort, JoyReels, ShortWave : la liste des épisodes ne contient aucun lien.
  - MicroDrama, Melolo, PineDrama : uniquement des endpoints de lecture par épisode.
- Les 22 fournisseurs DramaAPI : /episodes ne renvoie aucun lien, seul /play/{id}/{ep} en donne, et ces liens expirent au bout d'environ 1 h.

Pour eux :
- **Au clic sur Play** : l'épisode lancé est renouvelé tout de suite, puis les N épisodes suivants en arrière-plan.
- **Mise à jour automatique** : elle ne vise que les séries regardées récemment. Le serveur renouvelle les M épisodes qui suivent l'endroit où les gens se sont arrêtés. Les séries que personne ne regarde ne consomment aucune requête.
- Le code actuel se rabat sur la fiche de la série pour ces 7 fournisseurs APIShort, ce qui fait échouer leur renouvellement. Les faire passer par leur endpoint de lecture.

**5. Mise à jour automatique, gérée séparément par chaque onglet d'import**
- Chaque onglet (APIShort, DramaAPI) a son propre interrupteur pour activer ou désactiver la mise à jour automatique.
- Quand elle est activée, le système renouvelle tout seul les séries dont le délai d'expiration configuré par l'admin est atteint. Elle tourne côté serveur, même app fermée.
- Chaque API ne gère que ses propres séries.

**6. Réglages admin, pour chaque API et chaque fournisseur**
- Délai d'expiration des liens (réglé séparément).
- Nombre d'épisodes renouvelés à l'avance au clic sur Play (N, 5 par défaut).
- Nombre d'épisodes renouvelés à l'avance pour la mise à jour automatique (M, 5 par défaut).
- Interrupteur « toute la série » pour forcer le renouvellement complet d'un fournisseur, malgré le coût en quota.
- L'utilisateur veut que ce soient deux réglages séparés : un pour le clic sur Play, un pour la mise à jour automatique.
- Les trois derniers réglages ne concernent que les fournisseurs épisode par épisode.

**7. Listes de résultats, dans chaque onglet d'import**

Trois listes séparées :
- Échecs au clic sur Play (liste à part).
- Échecs de la dernière tentative automatique (liste à part).
- Réussites de la dernière tentative automatique.

Règles :
- Une série est en échec si au moins un des épisodes visés n'a pas pu être renouvelé.
- Chaque série en échec a un bouton de relance individuel, et chaque liste d'échecs a un bouton de relance global.
- Le détail d'une série en échec présente les épisodes qui ont causé l'échec, avec la raison de chacun. Chaque épisode a son bouton de relance individuel, et un bouton global relance tous les épisodes en échec de la série.
- Pour les fournisseurs « toute la série », relancer un épisode renouvelle toute la série en une requête.
- Tous les résultats automatiques, réussis ou non, disparaissent au moment d'une nouvelle tentative automatique pour laisser place aux nouveaux résultats.

## Ouvert (à décider par le builder)
- L'architecture de la tâche planifiée et sa fréquence.
- Le chiffrement des clés.
- La limite de concurrence pour rester dans les quotas : le code actuel utilise 4 appels simultanés.
- Ce qu'on appelle « regardée récemment » (par ex. 24 h).
- La gestion des erreurs 429, 502 et 503 (DramaAPI : 503 = épisode verrouillé, à sauter).
- La migration de l'actuel video_refresh_attempts / VideoRefreshTab vers ce modèle.
- Les tests.

Construis une vraie application qui fonctionne. Vérifie dans l'aperçu que les onglets d'import, les réglages et les listes s'affichent et fonctionnent. Indique ce qu'il reste à connecter, comme la saisie des clés.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://dramacool.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/d29a4caf-927b-4bf1-bd29-e47ae2f24dfa).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
