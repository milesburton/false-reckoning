/** How a model is packed: whole arrays one after the other, so that they squeeze well. */
export interface Packed {
  readonly corners: number;
  /** How many numbers are in the list of triangles, in full and for seeing from far off. */
  readonly near: number;
  readonly far: number;
  /** Metres to the furthest corner along any axis. */
  readonly reach: number;
  /** Pictures in the strip that goes with it, one above the other. */
  readonly layers: number;
}
export interface Unpacked {
  /** Metres forward, up and to starboard, or for a person forward, up and to the right. */
  readonly places: Int16Array;
  readonly normals: Int8Array;
  /** Where each corner is on its picture, as half floats. */
  readonly uvs: Uint16Array;
  readonly layers: Uint8Array;
  /** For a ship, which sail a corner turns with. For a person, which garment it is part of. */
  readonly tags: Uint8Array;
  /** Two bones, and how much of the first, out of 255. Nothing for things that do not bend. */
  readonly bones: Uint8Array;
  readonly near: Uint16Array;
  readonly far: Uint16Array;
}
/** A corner that is part of a sail, rather than of the yard it hangs from. */
export const CANVAS_TAG = 64;

const sizes = ({ corners, near, far }: Packed): readonly number[] => [
  corners * 6,
  corners * 4,
  near * 2,
  far * 2,
  corners * 3,
  corners,
  corners,
  corners * 3,
];
export const packed = (info: Packed, all: Unpacked): Uint8Array => {
  const { places, normals, uvs, layers, tags, bones, near, far } = all;
  const parts = [places, uvs, near, far, normals, layers, tags, bones];
  const out = new Uint8Array(sizes(info).reduce((a, b) => a + b, 0));
  let at = 0;
  for (const [i, part] of parts.entries()) {
    if (part.byteLength !== sizes(info)[i]) throw new Error(`Part ${i} of a model has the wrong length`);
    out.set(new Uint8Array(part.buffer, part.byteOffset, part.byteLength), at);
    at += part.byteLength;
  }
  return out;
};
export const unpackedModel = (info: Packed, bytes: Uint8Array): Unpacked => {
  const lengths = sizes(info);
  if (bytes.length !== lengths.reduce((a, b) => a + b, 0)) throw new Error('The model is damaged');
  const starts = lengths.map((_, i) => lengths.slice(0, i).reduce((a, b) => a + b, 0));
  const part = (i: number): ArrayBuffer =>
    bytes.slice(starts[i], (starts[i] as number) + (lengths[i] as number)).buffer;
  return {
    places: new Int16Array(part(0)),
    uvs: new Uint16Array(part(1)),
    near: new Uint16Array(part(2)),
    far: new Uint16Array(part(3)),
    normals: new Int8Array(part(4)),
    layers: new Uint8Array(part(5)),
    tags: new Uint8Array(part(6)),
    bones: new Uint8Array(part(7)),
  };
};

/** Sixteen-bit floats: near enough for a place on a picture. */
export const toHalf = (value: number): number => {
  const sign = value < 0 ? 0x8000 : 0;
  const size = Math.abs(value);
  if (size < 2 ** -14) return sign | Math.round(size * 2 ** 24);
  const power = Math.min(15, Math.floor(Math.log2(size)));
  return sign | Math.min(0x7bff, ((power + 15) << 10) + Math.round((size / 2 ** power - 1) * 1024));
};
export const fromHalf = (half: number): number => {
  const [power, part] = [(half >> 10) & 31, half & 1023];
  const size = power === 0 ? part * 2 ** -24 : 2 ** (power - 15) * (1 + part / 1024);
  return half & 0x8000 ? -size : size;
};
