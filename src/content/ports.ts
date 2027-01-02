import type { Place, TownId } from './places.ts';

/** Where a voyage may set out from, and what is different about it. Sources are in docs/.../reference/history.md. */
export const PORTS = {
  palos: {
    from: 'Palos, in Spain',
    about: 'South to the Canaries, then west in warm seas with the trade wind behind you',
    lastCall: 'gomera',
    /** What distances are measured from, for the screens. */
    beyond: 'the Canaries',
    /** The first and last days she may leave, counted from 1 January. */
    season: [59, 303],
    /** The coast where a returning ship is home: south, north, west and east. */
    coast: [35.9, 44.5, -11, -5.5],
    /** Water a voyage is likely to cross, so that the chart has room for it. */
    room: [
      [44, -4],
      [13, -50],
    ],
  },
  bristol: {
    from: 'Bristol, in England',
    about: 'Past Ireland and straight west. Shorter, but cold, with fog, gales, ice and the wind against you',
    lastCall: 'kinsale',
    beyond: 'Ireland',
    season: [90, 211],
    coast: [49.5, 52.2, -5.9, -3],
    room: [
      [58, -4],
      [43, -52],
    ],
  },
} as const satisfies Readonly<
  Record<
    string,
    {
      readonly from: string;
      readonly about: string;
      readonly lastCall: TownId;
      readonly beyond: string;
      readonly season: readonly [number, number];
      readonly coast: readonly [number, number, number, number];
      readonly room: readonly Place[];
    }
  >
>;
export type PortId = keyof typeof PORTS;
export const PORT_IDS = Object.keys(PORTS) as readonly PortId[];
export const isPort = (town: unknown): town is PortId =>
  typeof town === 'string' && Object.hasOwn(PORTS, town);
/** Voyages from before there was a choice all left from Palos, and say nothing of it. */
export const portOf = ({ port }: { readonly port?: PortId }): PortId => port ?? 'palos';
