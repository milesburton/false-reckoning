---
title: Developing
description: Running, testing and looking at the game.
---

| Command | What it does |
| --- | --- |
| `npm run dev -- --port 4640` | Runs the game and reloads it as you edit |
| `npm run check` | Lint, types and tests. Runs before every commit |
| `npm run test:e2e` | Plays the built game in a browser |
| `npm run assets` | Downloads the coastlines, checks them, and fetches the satellite picture and the winds. The winds can take half an hour, but finished pieces are kept |
| `node tools/fetch-weather.ts` | Downloads the recorded weather again: about 1,000 requests and half a minute or more for each year |
| `node tools/fetch-models.ts [folder]` | Downloads the ships, the crew and the animals again, and packs them |
| `node tools/shots.ts <url> <folder>` | Takes pictures of every screen, on a laptop and a phone |
| `node tools/voyages.ts 500` | Sails 500 voyages with each kind of captain and reports how they went |

Add `?seed=7` to the address to replay a voyage, and `&pace=20` to run it twenty times faster.

- `src/content/` holds goods, places and names.
- `src/sim/` holds the rules. It is pure: the same inputs always give the same voyage.
- `src/sim/known.ts` decides what the people aboard can know. Screens and captains get nothing else.
- `src/view/` draws the globe. `src/ui/` writes the panels as text, so they can be tested without a browser.
