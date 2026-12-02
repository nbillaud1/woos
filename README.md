# wOOs

Jeu de soirée sur un écran partagé : un mot est tiré, chaque joueur cite à son tour une chanson dont les paroles contiennent ce mot exact (vérifié via LRCLIB). État : jalon J2 (persistance et finitions), voir `docs/JOURNAL.md`.

## Lancer

```
npm install
npm run dev       # http://localhost:4181 ; en dev, ?word=ÉTÉ affiche un autre mot
npm test          # Vitest (aucun accès réseau)
npm run build     # sortie dans dist/
npm run preview
```

## Taille du build (J0, mesurée par Vite)

J0 : JS gzip 184,74 ko au total. J2 : `index` 142,34 ko + `TTFLoader` 51,70 ko + données de mots 6,1 ko = 200,15 ko ; CSS 15,10 ko (voir `docs/JOURNAL.md`).

## Notes

- `three` est épinglé à `0.160.0` : les versions récentes de `TTFLoader` chargent opentype.js depuis un CDN.
- Polices Fredoka et Baloo 2 servies localement via `@fontsource`. Seul appel réseau prévu : `https://lrclib.net`.

`npm run check:words` valide `src/data/{fr,en,es}.json` (format, doublons, lettres seulement, longueur 2–12, minimums). `?debug` affiche dans la console la durée de chaque vérification LRCLIB.

`?fps` affiche un compteur de fps. Les listes perso, réglages, historique et partie en cours sont dans le localStorage (clés `woos.v1.*`), jamais de paroles.
