import { isShelved, shelve } from './sim/weather.ts';

const files = import.meta.glob<string>('./assets/weather/*.bin', {
  query: '?url',
  import: 'default',
  eager: true,
});

/**
 * Fetches a whole year of weather for the whole ocean, so that what is asked for never says where the ship is.
 * Rejects if it cannot be had.
 */
export const fetchWeather = async (year: number | undefined): Promise<void> => {
  if (year === undefined || isShelved(year)) return;
  const response = await fetch(files[`./assets/weather/${year}.bin`] ?? '');
  if (!response.ok || !response.body) throw new Error('The weather would not download');
  const plain = response.body.pipeThrough(new DecompressionStream('gzip'));
  shelve(year, new Uint8Array(await new Response(plain).arrayBuffer()));
};
