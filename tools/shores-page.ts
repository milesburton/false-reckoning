/** Writes the docs page about the shores from the game's own text. Usage: node tools/shores-page.ts */
import { writeFileSync } from 'node:fs';
import { SHORE_IDS, SHORES } from '../src/content/shores.ts';

export const PAGE = 'docs/src/content/docs/reference/shores.md';

const shore = (id: (typeof SHORE_IDS)[number]): string => {
  const { title, seen, winter, followed, more, sources } = SHORES[id];
  return [
    `## ${title}`,
    `**On landing:** ${seen}`,
    ...(winter ? [`**From November to April:** ${winter}`] : []),
    `**What followed:** ${followed}`,
    ...more,
    ...(sources.length > 0 ? [sources.map(({ name, url }) => `- [${name}](${url})`).join('\n')] : []),
  ].join('\n\n');
};
export const page = (): string => `---
title: The shores
description: Who lived where the ship can land, what followed, and the sources.
---

<!-- Written by tools/shores-page.ts from src/content/shores.ts. Change it there. -->

On landing the game shows only what a crew could see. Names, and what followed, come when the voyage is over.

${SHORE_IDS.map(shore).join('\n\n')}
`;

if (process.argv[1]?.endsWith('shores-page.ts')) writeFileSync(PAGE, page());
