---
title: The people aboard
description: Trust, fear, the false count, mutiny and the cards.
---

Every number here is invented and tuned for play.

## Trust and fear

Everyone has trust in you and fear of the voyage, each from 0 to 100. Someone more afraid than trusting is **against you**.

Each day both drift towards a level set by what is on that person's mind. The same list is shown beside their name.

| On their mind | Raises fear | Lowers trust |
| --- | --- | --- |
| The distance they have been **told** | Yes | |
| Days since known land | Yes | Yes |
| Stores running low | Yes | Yes |
| Short rations | Yes | Yes |
| Deaths | Yes | Yes |
| Being ill | Yes | |

Finding land lifts most of the fear. A cook and wine raise trust.

Temper decides how hard things land: the fearful frighten easily, and the proud are slow to forgive. What someone wants
matters too. Hunger is worst for those who care most about food, and time away for those with a family waiting.

## The false count

You decide what to tell the crew about each day's distance: the truth, a quarter less, or half.

A shorter count frightens them less. Doubling the lie makes it four times as likely that somebody notices, above all a pilot or a
lookout. A quarter less is found out on about a quarter of voyages, and a half on about seven in ten.

You can then admit it, or deny it. A denial that fails costs more than twice as much trust as admitting it.

## Mutiny

It always climbs in steps, so there is always a warning.

1. **Muttering**, when a quarter of them are against you.
2. **A demand** to turn back, at least three days later, when nearly half are.
3. **An attempt**, at least three days after that.

A promise to turn back is remembered. If the crew force you round, they will not steer west again.

In a fight, those who trust you stand with you.

The game's mutinies are invented. Historians [do not agree](../history/#was-there-a-mutiny) that there was one in 1492.

## The cards

Something happens every few days, and the voyage waits for your answer. Birds are drawn only when there really is unknown land
within about 200 miles, and following them steers towards it.

These cards rest on the abridged journal of Columbus's first voyage:

| Card | What the journal says |
| --- | --- |
| A different count | Two reckonings were kept, and the crew shown the shorter |
| Weed on the water | Great plenty of weed, and hopes that land was near |
| Birds | Land birds flying south-west |
| Land ho! | What was taken for land "was nothing but clouds" |
| A sea like a river | A smooth sea, in which many of the sailors bathed |
| The wind never changes | The crew dreaded never finding "a fair wind to return to Spain" |
| They want to turn back | The men "lost all patience" on 10 October |

Those from new shores and the voyage home are in [the history behind it](../history/). The rest are made up.

## How automatic voyages end

From `node tools/voyages.ts 1000`:

| Captain | Get home with news | Turned back | Overthrown | Lost |
| --- | --- | --- | --- | --- |
| Careful, tells them a quarter less | 61% | 22% | 14% | 3% |
| Leaves with fewer stores | 60% | 11% | 25% | 4% |
| Careful, tells them half | 50% | 30% | 17% | 3% |
| Careful, tells the truth | 45% | 33% | 20% | 2% |
| Never thinks before answering | 41% | 46% | 12% | 1% |
| Steers straight for home | 37% | 14% | 42% | 8% |
| Answers cards by chance | 20% | 37% | 41% | 1% |
| Careless | 1% | 3% | 92% | 4% |

These are first voyages, with no charts. Fewer stores means more mutinies but more land found, because the careful captain
turns back sooner. Gaps of three or four points are luck. Rows may not add up to 100 because of rounding.

With charts from earlier voyages, a careful captain gets home [about 68% of the time](../atlas/#how-much-it-helps).

Leaving between May and August went best, and March and October worst. The four ships do about equally well, at 59 to 63%.
