import { ACROSS, fromByte, PIECE, pieceName, TINTS, unstepped } from './relief-format.ts';
import type { Relief } from './sim/outlook.ts';

const files = import.meta.glob<string>('./assets/relief/*.bin', {
  query: '?url',
  import: 'default',
  eager: true,
});

interface Piece {
  readonly heights: Uint8Array;
  readonly tints: readonly Uint8Array[];
}
const METRES = Float32Array.from({ length: 256 }, (_, byte) => fromByte(byte));

export const unpackPiece = (bytes: Uint8Array): Piece => {
  const [area, spots] = [ACROSS * ACROSS, TINTS * TINTS];
  return {
    heights: unstepped(bytes.subarray(0, area)),
    tints: [0, 1, 2].map((i) => unstepped(bytes.subarray(area + i * spots, area + (i + 1) * spots))),
  };
};
const fetched = async (url: string): Promise<Piece> => {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error('The land would not download');
  const plain = response.body.pipeThrough(new DecompressionStream('gzip'));
  return unpackPiece(new Uint8Array(await new Response(plain).arrayBuffer()));
};

/** Pieces kept in memory. Six are more than any one view needs. */
const MOST = 12;

/** Fetches the land a piece at a time, when it is first asked about, and says when another has come. */
export const createRelief = (arrived: () => void): Relief => {
  const pieces = new Map<string, Piece | 'sea' | 'coming'>();
  const pieceAt = (lat: number, lon: number): Piece | 'sea' | 'coming' => {
    const name = pieceName(Math.floor(lat / PIECE) * PIECE, Math.floor(lon / PIECE) * PIECE);
    const have = pieces.get(name);
    if (have) return have;
    const url = files[`./assets/relief/${name}.bin`];
    pieces.set(name, url ? 'coming' : 'sea');
    if (!url) return 'sea';
    if (pieces.size > MOST) for (const old of [...pieces.keys()].slice(0, -MOST)) pieces.delete(old);
    fetched(url)
      .catch((): 'sea' => 'sea')
      .then((piece) => {
        pieces.set(name, piece);
        arrived();
      });
    return 'coming';
  };
  // Neighbouring questions are nearly always about the same piece.
  let last: { readonly south: number; readonly west: number; readonly piece: Piece } | undefined;
  const find = (lat: number, lon: number): Piece | 'sea' | 'coming' => {
    if (last && lat >= last.south && lat < last.south + PIECE && lon >= last.west && lon < last.west + PIECE)
      return last.piece;
    const piece = pieceAt(lat, lon);
    if (typeof piece !== 'string')
      last = { south: Math.floor(lat / PIECE) * PIECE, west: Math.floor(lon / PIECE) * PIECE, piece };
    return piece;
  };
  return {
    metres: (lat, lon) => {
      const piece = find(lat, lon);
      if (piece === 'coming') return undefined;
      if (piece === 'sea') return -60;
      const x = Math.max(0, Math.min(ACROSS - 1.001, ((((lon / PIECE) % 1) + 1) % 1) * ACROSS - 0.5));
      const y = Math.max(0, Math.min(ACROSS - 1.001, (1 - ((((lat / PIECE) % 1) + 1) % 1)) * ACROSS - 0.5));
      const [col, row] = [x | 0, y | 0];
      const [u, v] = [x - col, y - row];
      const i = row * ACROSS + col;
      const at = (j: number) => METRES[piece.heights[j] as number] as number;
      return (
        (at(i) * (1 - u) + at(i + 1) * u) * (1 - v) + (at(i + ACROSS) * (1 - u) + at(i + ACROSS + 1) * u) * v
      );
    },
    colour: (lat, lon) => {
      const piece = find(lat, lon);
      if (typeof piece === 'string') return 0x46502f;
      const x = Math.min(TINTS - 1, Math.floor(((((lon / PIECE) % 1) + 1) % 1) * TINTS));
      const y = Math.min(TINTS - 1, Math.floor((1 - ((((lat / PIECE) % 1) + 1) % 1)) * TINTS));
      const [r, g, b] = piece.tints.map((tint) => tint[y * TINTS + x] as number) as [number, number, number];
      return (r << 16) | (g << 8) | b;
    },
  };
};
