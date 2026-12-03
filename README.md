# wOOs

Jeu de soirée sur un écran partagé (PC ou télé). Un mot est tiré ; chaque joueur, à son tour, a un temps réglable (10 à 90 s, 30 s par défaut) pour citer une chanson dont les paroles contiennent ce mot exact. L'app vérifie les paroles via LRCLIB : vert = validé (+1), rouge = on retente, introuvable = les joueurs tranchent. 10, 20 ou 30 tours (20 par défaut), 1 à 8 joueurs, interface FR ou EN, mots FR, EN ou ES.

État : jouable en ligne sur https://nbillaud1.github.io/woos/ (publié le 2026-12-03), ou en local.

## Jouer

Il faut Node (testé avec 24.11.1) et une connexion internet (vérification des paroles).

```
npm install
npm run build
npm run preview   # ouvrir l'adresse affichée (http://localhost:4173 par défaut)
```

Ouvrir `dist/index.html` directement (file://) ne marche pas : passer par `npm run preview`.

Sons : effets, musique de fond et petits sons d'interface sont générés par le navigateur (Web Audio, aucun fichier). Ils démarrent au premier clic ; le bouton haut-parleur, à côté de FR/EN sur l'accueil, les coupe (choix mémorisé).

## Développer

```
npm run dev          # http://localhost:4181 en général ; en dev, ?word=ÉTÉ force le mot
npm test             # Vitest, sans réseau
npm run check:words  # valide src/data/{fr,en,es}.json
```

Paramètres d'URL : `?fps` affiche un compteur d'images par seconde, `?debug` la durée de chaque vérification LRCLIB dans la console.

## Salons en ligne (chacun sur son appareil)
Onglet « Salon » de l'accueil : un joueur crée un salon (code de 4 lettres, ou lien `?salon=CODE`), les autres le rejoignent. L'ordinateur du créateur fait tourner la partie ; le serveur (`worker/`, Cloudflare Worker + Durable Object) ne fait que relayer ; il ne garde que la liste des membres (nom, secret de reconnexion) le temps du salon.
- Reconnexion : après un rechargement de page ou une coupure réseau, l'onglet se reconnecte seul au salon (secret gardé dans `sessionStorage`, un onglet = un joueur) ; un membre absent est conservé 60 s, puis retiré (l'hôte absent 60 s ferme le salon). « Quitter » / « Fermer le salon » retirent tout de suite. Pour tester l'expiration en local : `npx wrangler dev --config worker/wrangler.toml --port 8787 --var GRACE_MS:2000` puis `GRACE_MS=2000 npm run rooms:smoke` (défaut 60000, jamais fixé dans `wrangler.toml`).
- En local : `npm run rooms:dev` (serveur sur `ws://localhost:8787`, sans compte) puis `npm run dev` ; test de fumée : `npm run rooms:smoke`.
- En production : serveur déployé sur `wss://woos-rooms.natbildev.workers.dev` (`npx wrangler deploy --config worker/wrangler.toml`) ; le workflow Pages passe `VITE_ROOMS_URL` au build. Le fichier `.env` donne cette même adresse en développement ; pour tester un worker local (`npm run rooms:dev`), mettre `VITE_ROOMS_URL=ws://localhost:8787` dans `.env.local`. Le serveur n'accepte que les origines `localhost` et `https://nbillaud1.github.io`.

## Données

Listes perso, réglages, historique (50 dernières parties) et partie en cours restent dans le localStorage du navigateur (clés `woos.v1.*`). Aucune parole n'est stockée ; seul le titre part vers `https://lrclib.net` (avec l'artiste si une suggestion a été choisie). Pendant la saisie (3 caractères et plus), le texte tapé part vers `https://itunes.apple.com` pour proposer des titres ; rien n'est conservé, et si ce service ne répond pas la saisie marche comme avant. Avec la source « Thème », le mot tapé part (seul) vers `https://fr.wiktionary.org` (thésaurus, français) ou `https://api.datamuse.com` (anglais, espagnol, secours du français) pour trouver des mots liés ; les mots gardés sont enregistrés dans les réglages locaux.

## Crédits

Paroles vérifiées avec [LRCLIB](https://lrclib.net) ; suggestions de titres par l'API de recherche iTunes d'Apple ; chanson proposée en fin de tour classée par popularité avec l'[API Deezer](https://developers.deezer.com) ; mots des thèmes tirés du thésaurus du [Wiktionnaire](https://fr.wiktionary.org) (CC BY-SA) et de l'[API Datamuse](https://www.datamuse.com/api/). wOOs est un jeu gratuit et non commercial.

## Notes techniques

- `three` est épinglé à `0.160.0` : les versions récentes de `TTFLoader` chargent opentype.js depuis un CDN.
- Polices Fredoka et Baloo 2 servies localement via `@fontsource`.
- Build J3 : JS gzip 145 ko + 52 ko (TTFLoader) + données de mots 6 ko ; CSS 16 ko.

## Plus tard

Temps de réponse réglable, thèmes générés à partir d'un mot, sons et musique, mode équipes, mise en ligne.
