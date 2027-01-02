// @ts-check
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://milesburton.com',
  base: '/false-reckoning/docs',
  integrations: [
    starlight({
      title: 'False Reckoning docs',
      description: 'How the voyage works, and how to change it.',
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/milesburton/false-reckoning' }],
      locales: { root: { label: 'English', lang: 'en-GB' } },
      sidebar: [
        { label: 'Overview', slug: 'index' },
        { label: 'Guides', items: [{ label: 'Playing', slug: 'guides/playing' }, { label: 'Developing', slug: 'guides/developing' }] },
        {
          label: 'Reference',
          items: [
            { label: 'Rules of the voyage', slug: 'reference/voyage' },
            { label: 'Setting out from Bristol', slug: 'reference/bristol' },
            { label: 'The people aboard', slug: 'reference/people' },
            { label: 'The atlas', slug: 'reference/atlas' },
            { label: 'The end of a voyage', slug: 'reference/ending' },
            { label: 'The view from the ship', slug: 'reference/sea' },
            { label: 'The four ships', slug: 'reference/ships' },
            { label: 'The shores', slug: 'reference/shores' },
            { label: 'The history behind it', slug: 'reference/history' },
            { label: 'Credits and sources', slug: 'reference/credits' },
            { label: 'Roadmap', slug: 'reference/roadmap' },
          ],
        },
        {
          label: 'Decisions',
          items: [
            { label: 'Two positions, one secret', slug: 'decisions/two-positions' },
            { label: 'A globe drawn with ink', slug: 'decisions/globe' },
            { label: 'A made-up captain in the 1490s', slug: 'decisions/setting' },
          ],
        },
      ],
    }),
  ],
});
