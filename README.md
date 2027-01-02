# False Reckoning

A short-run sailing game set in the 1490s. Find land across the Atlantic, and get home to tell of it. The chart shows only where
you think you are.

**Play:** https://milesburton.com/false-reckoning/ · **Docs:** https://milesburton.com/false-reckoning/docs/

![The view from the ship, with the old chart in the corner](docs/public/preview.png)

**Status:** all seven stages are built, but it has not been tried on a real phone. Play a whole voyage by hand, or watch an
automatic captain, on an old chart wrapped round a globe or from beside the ship on a 3D sea. The crew have tempers, wants,
friends and enemies of their own, and may turn on you. They also work the ship, among icebergs, whales, weed and fog. A chart brought home helps the next voyage, mistakes and all. You may set out from Palos, or from Bristol into fog and ice. The weather is real,
day by day, from a year you are told only at the end. Odds and prices are invented; the docs say which facts have sources. See the
[roadmap](docs/src/content/docs/reference/roadmap.md).

There is no account, server or tracking. Voyages are saved in your browser.

```bash
npm install
npm run dev        # play at the address it prints
npm run check      # lint, types and tests
npm run test:e2e   # browser test
```

The code is MIT. Weather: contains modified Copernicus Climate Change Service information 2027 (ERA5).
Neither the European Commission nor ECMWF is responsible for any use that may be made of it. The ships, crew and animals are models by seven people, under CC BY 4.0. All sources are in [credits](docs/src/content/docs/reference/credits.md).
