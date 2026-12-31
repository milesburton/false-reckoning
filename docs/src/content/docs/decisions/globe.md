---
title: A globe drawn with ink
description: Why the globe is worked out by hand and drawn flat, without a 3D library.
---

**Decision.** The globe is drawn on an ordinary 2D canvas. Each point is turned on a ball of radius 1 and dropped straight onto
the screen, as if seen from very far away. Three.js, named in the plan, is not used.

**Why.** Coastlines, dotted tracks and names stay sharp at any zoom, where a picture wrapped round a ball would blur. It also
works without a 3D graphics chip, and stays at 60 frames a second with the processor slowed six times.

**Consequences.**

- Land that runs over the edge has to be cut there and closed along the rim. `outlinesOf` in `src/view/globe.ts` does this,
  and relies on coastlines running clockwise, as Natural Earth's do.
- A steady compass course is a curve on a globe, so courses are drawn in short steps.
- The Earth at the end does need 3D graphics. It is drawn as a mesh by `src/view/earth.ts` and laid over the paper and under
  the ink. It uses the same flat projection, so the tracks fit it exactly.
- `src/view/mesh.ts` chooses the pieces to draw. A piece splits in four until its squares are about three pixels wide.
- The files are fetched only once land is found or the voyage ends: about 6.5 MB, or 5 MB on a phone. Heights have to be packed
  by hand, because picture formats would blur them into steps.
