---
title: The view from the ship
description: What the 3D sea shows, where it comes from, and what is made up.
---

**See from the ship** swaps the chart for the ship herself on a 3D sea. The chart stays in the corner. Click it to go back.

- The game goes to the ship by itself at a landfall and in a storm, and back to the chart afterwards. Go back to the chart
  yourself and it will not do so again on that voyage.
- Drag to look round. Scroll or pinch to move closer or further off.
- Click the sea to steer that way. The strip along the top shows the course, the wind and where land lies.

## What is real

| Seen | Comes from |
| --- | --- |
| Shape of the land | NOAA's measured heights, one every 460 m |
| Colour of the land | NASA's satellite picture of today, one colour every 5 km |
| Where there are woods, grass or bare ground | Worked out from that colour |
| Sand, grass, stones and cliffs close to | Photographs of real ground |
| Grain of the wood and weave of the sails | Photographs of wood and sacking |
| Height, length and direction of the waves, and how much of the sea is white | The day's recorded wind, by [the formulas below](#the-sea) |
| Set of the sails, flag | The day's recorded wind |
| How she rolls, pitches and leans | The size and shape of her hull, by [the sums below](#how-she-floats) |
| The sky | Photographs of five real skies, chosen by the day's recorded cloud and storms |
| Light and reflections | The same photographs |
| Rain | The day's recorded weather |
| Sails set, patches, new planks on the hull, casks and people on deck | The state of the ship |

## What is made up

- **Most of the ship.** No plans of an ordinary ship of the 1490s survive to copy. [The four ships](../ships/) says what is known and what
  is guessed.
- **Distance.** A beach is drawn about as far off as it is, but a coast 20 miles away at little more than half the distance. Drawn
  truly, most coasts would be a thin line.
- **Height.** Land is 1.4 times as high as it should be, with gullies added between the measurements.
- **Each tree.** Woods stand where the satellite sees woods today, which is not always where they stood in the 1490s. Palms grow within
  30 degrees of the equator, firs beyond 45 degrees, and other trees between.
- **Light.** The sun stands where it stood in the photograph, and never sets. A day in the game lasts three seconds, and a real sunrise
  every three seconds could not be watched. It does not show the time, the season or how far north you are.
- **Which clouds.** They are real clouds, but photographed over land in our own time.
- **Swell.** Every sea has 0.9 m of swell from the north-west. When the log speaks of a long swell, it is 2.4 m high and comes from the
  bad weather. Nobody recorded these heights for the game.
- **Shelter.** An anchorage gets half the wind and half the swell.
- **Where she floats.** The game's own land is made of squares six miles across, so the view moves her a few miles off a beach,
  or in to an anchorage.

## The sea

The wind is measured in metres a second, 10 m above the water. *u* is the wind and *g* is gravity.

| What | Formula |
| --- | --- |
| Height of the highest third of the waves | 0.243 *u*² / *g* |
| Seconds between the largest waves | 8.134 *u* / *g* |
| Share of the sea that is white | 2.95 × 10⁻⁶ *u*^3.52 |

- The first two are for a wind that has blown long and far enough to do all it can. They come from Carter (1982), as given in
  [a later paper](https://arxiv.org/pdf/2010.11890). That paper's other pair, for a shorter stretch of water, holds down the sea
  in the strongest winds. The game allows 500 km, which is a guess.
- The third is by Monahan and O'Muircheartaigh, as [NASA uses it](https://oceancolor.gsfc.nasa.gov/data/reprocessing/r2009/whitecap).
- So 5 metres a second raises waves of about 0.6 m, 10 raises 2.5 m, and 16 raises about 6 m.
- Each sea is ten waves that share out its energy as Pierson and Moskowitz found, and two of swell. Each moves at the speed its length gives it in
  deep water.

Ripples too small to have a shape are drawn into two squares that repeat, and grow rougher with the wind. What the water mirrors, and how the sun
glitters on it, is averaged over the slopes too small to see, as in Bruneton, Neyret and Holzschuch (2010), *Real-time Realistic Ocean Lighting using Seamless Transitions from Geometry to BRDF*.

## How she floats

Each ship is a weight on springs, and the springs are the water.

- Her weight, stiffness and time to roll come from her length, width and depth in `src/view/builds.ts`. The time to roll uses the
  [usual formula](https://en.wikipedia.org/wiki/Metacentric_height#GM_and_rolling_period).
- The wide-bodied nao takes nearly 8 seconds to roll, and the others about 5.
- Waves much shorter than she is hardly move her. Waves that keep time with her roll make it grow.
- The wind leans her over by the area and height of her sails. Crews take in sail as it gets up.
- Eating the stores leaves her a little less steady.

How full her hull is, and how low her weight lies, are guesses for round wooden ships. Nobody has measured these four. None of this
changes the voyage: it is only what you see.

## Keeping the secret

The view must not tell you where you are. It shows no land until the lookout has called it. What it is given is a list of heights by
direction and distance from the ship, the colour of the ground, and which of three kinds of tree grows there, with no place names or positions: see `src/sim/outlook.ts`. Somebody who knows the
coasts of America well might still recognise one.

The pieces of land are fetched by name as they are needed. Somebody watching the browser's network traffic could work out the position
from that, as they could from the saved game.

## How it is drawn

- `src/view/sea.ts` draws it in WebGL2, without a 3D library. `src/view/sea-shaders.ts` holds the sky, sea, land and ship shaders.
- The sea is a fan of rings round the eye, close together nearby. The Earth curves, so far coasts sink behind the horizon.
- Ground is a mixture of four photographs, chosen by height, slope and colour. They give light and dark only; the colour is the satellite's.
  `node tools/fetch-ground.ts` makes the file again.
- `src/view/trees.ts` stands up to 36,000 trees on the nearest shore, each a flat picture turned to face you. Further inland, woods are only
  a pattern on the ground.
- To take pictures on a computer without a graphics chip, add `?ease=1` to the address for full detail, however slow.
- `src/view/waves.ts` adds twelve waves together, and `src/view/float.ts` moves the ship on the same waves that are drawn.
- `src/view/boat.ts` builds the ship from the sizes in `src/view/builds.ts`, and builds her again when the sails, the wind, the crew,
  the cargo or the damage change.
- `src/view/chop.ts` makes the ripples and the lace of the foam. `src/view/skies.ts` lists the skies, and `node tools/fetch-skies.ts` makes their files
  again from about 320 MB of originals.
- Slow machines get less detail, as with the Earth at the end. People who ask their computer for less movement get a still picture.
- `node tools/fetch-relief.ts` makes the land files again. It downloads about 1 GB.
