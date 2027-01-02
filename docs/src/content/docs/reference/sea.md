---
title: The view from the ship
description: What the 3D sea shows, where it comes from, and what is made up.
---

**See from the ship** swaps the chart for the ship herself on a 3D sea. The chart stays in the corner. Click it to go back.

- A voyage starts on the ship. A day lasts two and a half times as long there as on the chart, four times as long with ice, a ship or whales in
  sight, and five times as long with land in sight. The view turns towards them until you look round for yourself.
- From the chart, the game goes to the ship by itself at a landfall and in a storm, and back to the chart afterwards. Go back to the chart
  yourself and it will not do so again on that voyage.
- Drag to look round. Scroll or pinch to move closer or further off, near enough to watch the crew at work.
- **Hold still** stops all movement, and **Set the sea moving** starts it. Until you choose, the game does what your device asks for:
  if it is set to reduce motion, the ship keeps still.
- Click the sea to steer that way. The strip along the top shows the course, the wind and where land lies.

## What is real

| Seen | Comes from |
| --- | --- |
| Shape of the land | NOAA's measured heights, one every 460 m |
| Colour of the land | NASA's satellite picture of today, one colour every 5 km |
| Where there are woods, grass or bare ground | Worked out from that colour |
| Sand, grass, stones and cliffs close to | Photographs of real ground |
| Grain of the wood and weave of the sails | Photographs of wood and sacking |
| Direction of the waves, and which days are rougher | The day's recorded wind, by [the formulas below](#the-sea) |
| Set of the sails, flag | The day's recorded wind |
| How she rolls, pitches and leans | The size and shape of her hull, by [the sums below](#how-she-floats) |
| The sky | Photographs of twelve real skies, chosen by the day's recorded cloud and storms |
| Light and reflections | The same photographs |
| Rain | The day's recorded weather |
| Long swell | The strongest recorded wind within 550 miles |
| Where there may be icebergs, fog and floating weed, and when | [Counts and reports](#what-else-is-out-there) of our own time |
| The ships, the crew, whales and gulls | [Models made by other people](../credits/#models) |
| Sails set, stains on the sails and the wood, and the number of people on deck | The state of the ship |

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
- **Height of the swell.** It is 0.38 of the height the sea would have under that distant wind. Nobody recorded swell for the game.
- **How rough it looks.** The waves are much higher and steeper than that day's average wind would raise. Drawn truly, half of all days
  had waves under 1 m, and the sea looked flat.
- **Icebergs on the way home.** Strays have drifted to about 31° north, but very rarely. In the game most ships coming home
  at 31 to 54° north meet one, in any month.
- **Each iceberg, whale, ship and bird.** Chance decides, by place and season. Ice can [strike the ship](../bristol/#what-is-different) north of 42 degrees. The rest
  change nothing in the voyage.
- **What the crew are doing.** They steer, keep watch, haul on ropes, walk about and scrub the deck, whatever the panel says of them.
- **Gusts, banks of fog and passing showers** within a day.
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
- The *u* used for the waves is 4.5 + 1.15 times the day's wind, and the wind's own waves are 2.3 times shorter than the formulas give, as in a young,
  steep sea. An anchorage uses the day's wind as it is.
- So 5 metres a second raises waves of about 0.6 m, 10 raises 2.5 m, and 16 raises about 6 m.
- Each sea is ten waves that share out its energy as Pierson and Moskowitz found, and two of swell. Each moves at the speed its length gives it in
  deep water.

Ripples too small to have a shape are drawn into two squares that repeat, and grow rougher with the wind. What the water mirrors, and how the sun
glitters on it, is averaged over the slopes too small to see, as in Bruneton, Neyret and Holzschuch (2010), *Real-time Realistic Ocean Lighting using Seamless Transitions from Geometry to BRDF*.

## What else is out there

| Seen | Where and when | Rests on |
| --- | --- | --- |
| Icebergs | Off Newfoundland and Labrador, most in April and May, and off Greenland all year | The [Ice Patrol's counts](https://apps.dtic.mil/sti/citations/ADA149595) south of 48° north, 1946 to 1982: 272 in February, 1,172 in March, 3,131 in April, 2,993 in May, 1,865 in June, 489 in July |
| Fog | Anywhere, but worst off Newfoundland in July, with a light wind from the south | Up to 45% of ships' reports there in summer [tell of fog](https://escholarship.org/uc/item/7gj4s4k8) |
| Floating weed | The [Sargasso Sea](https://en.wikipedia.org/wiki/Sargasso_Sea), 20 to 35° north and 40 to 70° west | In the journal, on 21 September 1492 weed covered the sea |
| Whales, dolphins and birds | Anywhere, with more birds near land | The journal has whales and birds far out at sea |
| Other ships | Only near the coasts and islands that Europe knew | Nobody from Europe is known to have sailed beyond them in those years |

- The ice was counted in the twentieth century. Nobody counted it in the 1490s, when it may have been different.
- How often a whale, a ship or a bird comes by is a guess.
- The shapes of icebergs are made up: flat-topped, blocky or worn to peaks, 14 to 62 m high.

### How far the lookout sees

- In clear air, a low coast is seen from 22 miles.
- The high islands that Europe already knew, such as Tenerife and Madeira, are seen from 42 miles. No other mountain is, because that
  would change how hard the new land is to find.
- Haze and rain shorten this. In fog the lookout sees less than 2 miles, but hears the surf at 7.

## How she floats

Each ship is a weight on springs, and the springs are the water.

- Her weight, stiffness and time to roll come from her length, width and depth in `src/view/builds.ts`. The time to roll uses the
  [usual formula](https://en.wikipedia.org/wiki/Metacentric_height#GM_and_rolling_period).
- The wide-bodied nao takes nearly 8 seconds to roll, and the others about 5.
- With the sea on her side she usually rolls about 11 degrees each way in a fresh wind, and can reach 24 in a gale. The further she
  rolls, the harder the water holds her back.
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
- `src/view/models.ts` fetches the model of a ship, swings her yards and furls her sails. Until it arrives, or if it never does,
  `src/view/boat.ts` draws a simpler ship from the sizes in `src/view/builds.ts`. Those sizes also decide how she floats.
- `tools/fetch-models.ts` finds the clear strips of deck on each model, and `src/view/crew.ts` walks people along them. Each has 16 joints.
- `src/sim/company.ts` decides what is out there, and `src/view/company.ts` moves it. `src/view/beasts.ts` makes the icebergs, the dolphins
  and the small birds.
- `src/view/chop.ts` makes the ripples and the lace of the foam. `src/view/skies.ts` lists the skies, and `node tools/fetch-skies.ts` makes their files
  again from about 320 MB of originals.
- Slow machines get less detail, as with the Earth at the end. People who ask their computer for less movement get a still picture, unless they choose otherwise.
- `node tools/fetch-relief.ts` makes the land files again. It downloads about 1 GB.
