---
title: The view from the ship
description: What the 3D sea shows, where it comes from, and what is made up.
---

**See from the ship** swaps the chart for the ship herself on a 3D sea. The chart stays in the corner. Click it to go back.

- Drag to look round. Scroll or pinch to move closer or further off.
- Click the sea to steer that way. The strip along the top shows the course, the wind and where land lies.

## What is real

| Seen | Comes from |
| --- | --- |
| Shape of the land | NOAA's measured heights, one every 460 m |
| Colour of the land | NASA's satellite picture of today, one colour every 5 km |
| Direction and size of the waves, set of the sails, flag | The day's recorded wind |
| How much cloud there is, and rain | The day's recorded weather |
| Sails set, their wear, the number of people on deck | The state of the ship |

## What is made up

- **The ship.** No plans of an ordinary ship of the 1490s were used. She has the general look of one, with two square-rigged masts and a
  slanting sail astern. All four kinds of ship look the same.
- **Distance.** A beach is drawn about as far off as it is, but a coast 20 miles away at little more than half the distance. Drawn
  truly, most coasts would be a thin line.
- **Height.** Land is 1.4 times as high as it should be, with trees and gullies added between the measurements.
- **Light.** The sun moves slowly between morning and evening and never sets. A day in the game lasts three seconds, and a real
  sunrise every three seconds could not be watched. It does not show the time, the season or how far north you are.
- **The shapes of clouds, and small waves.**
- **Where she floats.** The game's own land is made of squares six miles across, so the view moves her a few miles off a beach,
  or in to an anchorage.

## Keeping the secret

The view must not tell you where you are. It shows no land until the lookout has called it. What it is given is a list of heights by
direction and distance from the ship, with no place names or positions: see `src/sim/outlook.ts`. Somebody who knows the
coasts of America well might still recognise one.

The pieces of land are fetched by name as they are needed. Somebody watching the browser's network traffic could work out the position
from that, as they could from the saved game.

## How it is drawn

- `src/view/sea.ts` draws it in WebGL2, without a 3D library. `src/view/sea-shaders.ts` holds the sky, sea, land and ship shaders.
- The sea is a fan of rings round the eye, close together nearby. The Earth curves, so far coasts sink behind the horizon.
- `src/view/waves.ts` adds seven waves together. The ship rides the same waves that are drawn.
- `src/view/boat.ts` builds the ship, and builds her again when the sails, the wind or the crew change.
- Slow machines get less detail, as with the Earth at the end. People who ask their computer for less movement get a still picture.
- `node tools/fetch-relief.ts` makes the land files again. It downloads about 1 GB.
