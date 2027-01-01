/** The pieces of land kept in src/assets/relief, written by tools/fetch-relief.ts. Each is 5 degrees square. */
export const PIECE = 5;
/** Heights across a piece: one for every quarter of a minute, or 460 metres. */
export const ACROSS = PIECE * 240;
/** Colours across a piece. */
export const TINTS = PIECE * 20;

/** A height in one byte: 0 is 58 metres deep or more, 24 is the shore, and steps grow wider as the land gets higher. */
export const toByte = (metres: number): number =>
  metres > 0
    ? Math.min(255, 24 + Math.max(1, Math.round(Math.sqrt(metres * 10))))
    : Math.round(24 - Math.min(24, Math.sqrt(-metres * 10)));
export const fromByte = (byte: number): number => (byte > 24 ? 1 : -1) * ((byte - 24) ** 2 / 10);

/** Each byte as its difference from the one before it, which packs smaller. */
export const stepped = (bytes: Uint8Array): Uint8Array =>
  bytes.map((byte, i) => byte - (i > 0 ? (bytes[i - 1] as number) : 0));
export const unstepped = (steps: Uint8Array): Uint8Array => {
  const bytes = new Uint8Array(steps.length);
  for (let i = 0, sum = 0; i < steps.length; i++) {
    sum = (sum + (steps[i] as number)) & 255;
    bytes[i] = sum;
  }
  return bytes;
};

/** Named after its south-west corner. */
export const pieceName = (south: number, west: number): string =>
  `${south < 0 ? 's' : 'n'}${Math.abs(south)}${west < 0 ? 'w' : 'e'}${Math.abs(west)}`;
