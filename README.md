# Dramacool

1-voici le projet github à importer , il est Public et après import on implémente le demande des consignes ci dessous : 
https://github.com/badoo94/dramaville.git

2- en mode écran épuré un tape à l'écran pendant que la vidéo est en play doit le met en pause une tape à l'écran pendant que la vidéo est en pause doit le met en play .

3- Que ça soit cel importer manuellement ou soit via api l'admin doit pouvoir dans le console admin accéder à tout les épisodes de chaque série pour définir cel qui doit être téléchargeable par le user .
4- si le user n'a pas de points ni abonnés a aucun plan vip alors le basculement lors du sur la lecture d'épisodes suivant qui étant bloqué ou le clic sur une épisode bloqué doit présenter un popup présentant une pub aléatoire configuré au préalable par l'admin dans le console admin : l'admin doit pouvoir configuré autant de pub via + sachant que le pub doit être au choix vidéo+ bouton cta ou soit image+ bouton cta sachant que l'admin doit pouvoir définir si le bouton cta du pub doit rediriger vers un url externe ou s'il doit ouvrir de façon natifs l'application WhatsApp ( contacter sur WhatsApp) . Le popup présentant le pub doit également présenter un bouton cta d'abonnement vip + texte rappelant au user qu'il peut supprimer la pub en passant au plan vip . Si le user à de points pouvant débloquer l'épisode alors la pub n'apparaît pas et donc le système utilise le point pour débloquer en auto l'épisode bloqué suivant sur la liste de lecture d'épisodes ou l'épisode bloqué qui est cliquer. Le système aléatoire des pub est la suivante : si le user à visionner le pub A lors  du déblocage d'une épisode le déblocage de l'épisode suivant sera fait par une autre pub de la liste aléatoire des 
5- l'admin doit pouvoir configuré dans le console admin le app name qui prendra effet sur l'accueil et sur tout les autres onglets et page fesant mention du nom de l'App également le nom drama positionnée a côté du bouton < de retour sur le lecteur vidéo doit être remplacé par le nom d'appeler qui est configuré.
6- vu qu'on n'a plusieurs fournisseurs de drama sur l'API évite de mentionner dramabox sur l'écran d'accueil a moins que si c'est inclus dans les détails du drama envoyé par dramabox eux même dans ce cas tu peux laisser apparaître .

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://dramacool.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/39aa45ce-1006-4d5c-bc26-8a85c6d632fa).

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
