---
title: Rules of the voyage
description: What happens each day, and which numbers are invented.
---

Every number here is invented for play unless it says otherwise. Stage 6 checks them against sources.

## Position

The simulation keeps two positions: the real one and the pilot's.

- The pilot judges speed by eye, and is wrong by the same share all voyage: usually within 8%.
- Each day adds about 7 miles of chance error each way.
- Currents carry the ship and nobody aboard can feel them.
- On a clear night the stars give the latitude to about 35 miles. They never improve east or west.
- Sighting a known coast puts everything right.

Over 500 automatic voyages the ship was inside the smudge 94% of the time.

New coast is drawn where the pilot believed it was, mistakes included.

## Wind

The belts are a simplified picture of the real ones: calms near the equator, a north-easterly trade wind, light airs around
30° north, and westerlies beyond. They shift with the seasons. Real monthly records are planned for stage 3.

She cannot sail within 50 degrees of the wind.

## Stores and health

- Everyone needs food and water daily. Short rations are three quarters, half rations a half.
- Fresh food goes off in two weeks. After five to eight weeks without any, scurvy begins.
- Water older than ten weeks makes people ill.
- Storms wear the ship, and carry people overboard, more so under more sail.

## How automatic voyages end

From `node tools/voyages.ts 500`:

| Captain | Get home |
| --- | --- |
| Careful | 94% |
| Leaves with fewer stores | 86% |
| Careful, but steers straight for home | 22% |
| Careless | 0% |

A careful captain is meant to get home about half the time once the crew can lose faith, in stage 2.
