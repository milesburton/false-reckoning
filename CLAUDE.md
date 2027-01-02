# False Reckoning

A short-run sailing game: find America from Spain or England in the 1490s and get home. Vite and TypeScript, no server. The globe is
drawn on a 2D canvas (`src/view/globe.ts`); the view from the ship and the Earth at the end are raw WebGL2. Docs (Starlight) in `docs/`. The name is a working title, read from `src/config.ts`.

- `npm run check` before every commit; conventional commits.
- `src/sim/` is pure: no DOM, `Math.random` or mutation of state. Randomness is `hash(seed, day, id, salt)` with its own salt.
- The real position never leaves `src/sim/`, nor does the true place of charted coast (`Atlas.coast`). Screens and captains get `known(voyage)` only,
  and the view from the ship also gets `outlook(voyage, relief)`: heights, colours and the kind of trees, by bearing and distance, never a place.
- Everything that changes a voyage is a `Command`. The automatic captain gets no special powers.
- Look at screenshots after changing anything visible (`node tools/shots.ts`).
- Every historical claim needs a source, checked and recorded. Never write history from memory.
- People already lived in America: say "reached", never "discovered". Taking people is never something the player can do.
- CC0, public domain, or free-with-credit data only. Record it in `docs/.../reference/credits.md` with its exact notice, and show the
  notice in the game if the licence asks for it (`WEATHER_CREDIT` in `src/ui/panels.ts`).
- The year of the weather is a secret until the voyage ends. Fetch whole years, never pieces by place.
- No sound.
- Public repository, live at https://milesburton.com/false-reckoning/. Every push to `main` deploys once CI passes.
  Keep homelab details out of it.
- Explanations go in `docs/`; code comments stay short.
