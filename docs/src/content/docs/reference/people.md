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

A shorter count frightens them less. The bigger the lie, the likelier somebody notices, above all a pilot or a lookout. You can
then admit it, or deny it. A denial that fails costs more than twice as much trust as admitting it.

## Mutiny

It always climbs in steps, so there is always a warning.

1. **Muttering**, when a quarter of them are against you.
2. **A demand** to turn back, at least three days later, when nearly half are.
3. **An attempt**, at least three days after that.

A promise to turn back is remembered. If the crew force you round, they will not steer west again.

In a fight, those who trust you stand with you.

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

The other cards are made up.

## How automatic voyages end

From `node tools/voyages.ts 500`:

| Captain | Get home with news | Turned back | Overthrown | Lost |
| --- | --- | --- | --- | --- |
| Careful, tells them a quarter less | 59% | 20% | 19% | 2% |
| Careful, tells the truth | 56% | 22% | 20% | 2% |
| Careful, tells them half | 52% | 27% | 19% | 2% |
| Leaves with fewer stores | 44% | 10% | 43% | 3% |
| Answers cards by chance | 20% | 30% | 49% | 1% |
| Steers straight for home | 1% | 1% | 95% | 3% |
| Careless | 0% | 0% | 99% | 1% |

The gaps between the three ways of counting are small enough to be partly luck.
