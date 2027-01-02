import type { Atlas } from './sim/atlas.ts';
import { deserialise, deserialiseAtlas, serialise, serialiseAtlas } from './sim/save.ts';
import type { Voyage } from './sim/types.ts';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const VOYAGE = 'false-reckoning-voyage';
const ATLAS = 'false-reckoning-atlas';
const ABOARD = 'false-reckoning-aboard';
const MOVING = 'false-reckoning-moving';

/** Keeps the voyage and the atlas in the browser. Storage can be full or blocked, so nothing here throws. */
export const createSaves = (store: () => Store) => {
  const read = (key: string): string => {
    try {
      return store().getItem(key) ?? '';
    } catch {
      return '';
    }
  };
  const write = (key: string, text: string): boolean => {
    try {
      store().setItem(key, text);
      return true;
    } catch {
      return false;
    }
  };
  return {
    load: (): Voyage | undefined => deserialise(read(VOYAGE)),
    save: (voyage: Voyage): boolean => write(VOYAGE, serialise(voyage)),
    loadAtlas: (): Atlas | undefined => deserialiseAtlas(read(ATLAS)),
    /** The view from the ship comes first, unless the chart was the last one looked at. */
    aboard: (): boolean => read(ABOARD) !== 'no',
    saveAboard: (aboard: boolean): boolean => write(ABOARD, aboard ? 'yes' : 'no'),
    /** Whether the player wants the sea to move. Undefined until they say, and then it follows the device. */
    moving: (): boolean | undefined => ({ yes: true, no: false })[read(MOVING)],
    saveMoving: (moving: boolean): boolean => write(MOVING, moving ? 'yes' : 'no'),
    saveAtlas: (atlas: Atlas): boolean => write(ATLAS, serialiseAtlas(atlas)),
  };
};
