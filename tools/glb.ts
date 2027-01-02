/** Reads the parts of a GLB model that we need. */
import { readFileSync } from 'node:fs';

type Matrix = readonly number[];
interface Node {
  readonly name?: string;
  readonly mesh?: number;
  readonly skin?: number;
  readonly children?: readonly number[];
  readonly matrix?: Matrix;
  readonly translation?: readonly number[];
  readonly rotation?: readonly number[];
  readonly scale?: readonly number[];
}
interface Accessor {
  readonly bufferView: number;
  readonly byteOffset?: number;
  readonly componentType: number;
  readonly count: number;
  readonly type: string;
  readonly normalized?: boolean;
}
export interface Gltf {
  readonly nodes: readonly Node[];
  readonly scene?: number;
  readonly scenes: readonly { readonly nodes: readonly number[] }[];
  readonly meshes: readonly {
    readonly name?: string;
    readonly primitives: readonly {
      readonly attributes: Readonly<Record<string, number>>;
      readonly indices?: number;
      readonly material?: number;
    }[];
  }[];
  readonly skins?: readonly { readonly joints: readonly number[]; readonly inverseBindMatrices: number }[];
  readonly materials?: readonly {
    readonly name?: string;
    readonly pbrMetallicRoughness?: {
      readonly baseColorFactor?: readonly number[];
      readonly baseColorTexture?: { readonly index: number };
    };
    readonly extensions?: {
      readonly KHR_materials_pbrSpecularGlossiness?: {
        readonly diffuseFactor?: readonly number[];
        readonly diffuseTexture?: { readonly index: number };
      };
    };
  }[];
  readonly textures?: readonly { readonly source: number }[];
  readonly images?: readonly { readonly bufferView: number }[];
  readonly accessors: readonly Accessor[];
  readonly bufferViews: readonly {
    readonly byteOffset?: number;
    readonly byteLength: number;
    readonly byteStride?: number;
  }[];
  readonly asset: { readonly extras?: Readonly<Record<string, string>> };
}

export const IDENTITY: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** Matrices are written column by column, as the graphics chip wants them. */
export const times = (a: Matrix, b: Matrix): Matrix =>
  Array.from({ length: 16 }, (_, i) => {
    const [col, row] = [i >> 2, i & 3];
    return [0, 1, 2, 3].reduce((sum, k) => sum + (a[k * 4 + row] as number) * (b[col * 4 + k] as number), 0);
  });
const own = ({
  matrix,
  translation = [0, 0, 0],
  rotation = [0, 0, 0, 1],
  scale = [1, 1, 1],
}: Node): Matrix => {
  if (matrix) return matrix;
  const [x, y, z, w] = rotation as [number, number, number, number];
  const [a, b, c] = scale as [number, number, number];
  // biome-ignore format: a matrix reads best as one
  return [
    (1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0,
    2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0,
    2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0,
    ...(translation as [number, number, number]), 1,
  ];
};
const SIZES: Readonly<Record<string, number>> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export interface Part {
  readonly name: string;
  readonly material: number;
  /** In the model's own space, three to a corner, with where each is on its picture. */
  readonly places: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly triangles: Uint32Array;
}
export interface Model {
  readonly gltf: Gltf;
  readonly parts: readonly Part[];
  readonly picture: (material: number) => Uint8Array | undefined;
  readonly shade: (material: number) => readonly number[];
}

export const readGlb = (file: string): Model => {
  const bytes = readFileSync(file);
  const length = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + length)) as Gltf;
  const body = bytes.subarray(28 + length);
  const read = (index: number): Float32Array => {
    const {
      bufferView,
      byteOffset = 0,
      componentType,
      count,
      type,
      normalized,
    } = gltf.accessors[index] as Accessor;
    const view = gltf.bufferViews[bufferView] as Gltf['bufferViews'][number];
    const size = SIZES[type] as number;
    const wide = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[componentType] as number;
    const stride = view.byteStride ?? size * wide;
    const out = new Float32Array(count * size);
    for (let i = 0; i < count; i++)
      for (let c = 0; c < size; c++) {
        const at = (view.byteOffset ?? 0) + byteOffset + i * stride + c * wide;
        const value =
          componentType === 5126
            ? body.readFloatLE(at)
            : componentType === 5125
              ? body.readUInt32LE(at)
              : componentType === 5123
                ? body.readUInt16LE(at)
                : componentType === 5122
                  ? body.readInt16LE(at)
                  : componentType === 5121
                    ? body.readUInt8(at)
                    : body.readInt8(at);
        out[i * size + c] = normalized ? value / { 1: 255, 2: 65535, 4: 1 }[wide as 1 | 2 | 4] : value;
      }
    return out;
  };
  const parts: Part[] = [];
  const walk = (index: number, parent: Matrix): void => {
    const node = gltf.nodes[index] as Node;
    const at = times(parent, own(node));
    if (node.mesh !== undefined)
      for (const { attributes, indices, material = 0 } of gltf.meshes[node.mesh]?.primitives ?? []) {
        const places = read(attributes.POSITION as number);
        // A skin is placed by its bones and not by its node.
        if (node.skin === undefined)
          for (let i = 0; i < places.length; i += 3) {
            const [x, y, z] = [places[i], places[i + 1], places[i + 2]] as [number, number, number];
            for (let c = 0; c < 3; c++)
              places[i + c] =
                (at[c] as number) * x +
                (at[4 + c] as number) * y +
                (at[8 + c] as number) * z +
                (at[12 + c] as number);
          }
        const count = places.length / 3;
        const normals =
          attributes.NORMAL === undefined ? new Float32Array(count * 3) : read(attributes.NORMAL);
        for (let i = 0; i < normals.length; i += 3) {
          const n = [normals[i], normals[i + 1], normals[i + 2]] as [number, number, number];
          const turned =
            node.skin === undefined
              ? [0, 1, 2].map(
                  (c) =>
                    (at[c] as number) * n[0] + (at[4 + c] as number) * n[1] + (at[8 + c] as number) * n[2],
                )
              : n;
          const size = Math.hypot(...turned) || 1;
          normals.set(
            turned.map((v) => v / size),
            i,
          );
        }
        parts.push({
          name: `${node.name ?? ''} ${gltf.meshes[node.mesh]?.name ?? ''}`,
          material,
          places,
          normals,
          uvs:
            attributes.TEXCOORD_0 === undefined ? new Float32Array(count * 2) : read(attributes.TEXCOORD_0),
          triangles:
            indices === undefined
              ? Uint32Array.from({ length: count }, (_, i) => i)
              : Uint32Array.from(read(indices)),
        });
      }
    for (const child of node.children ?? []) walk(child, at);
  };
  for (const root of gltf.scenes[gltf.scene ?? 0]?.nodes ?? []) walk(root, IDENTITY);
  const look = (material: number) => {
    const found = gltf.materials?.[material];
    const old = found?.extensions?.KHR_materials_pbrSpecularGlossiness;
    return {
      texture: found?.pbrMetallicRoughness?.baseColorTexture ?? old?.diffuseTexture,
      shade: found?.pbrMetallicRoughness?.baseColorFactor ?? old?.diffuseFactor ?? [1, 1, 1, 1],
    };
  };
  return {
    gltf,
    parts,
    shade: (material) => look(material).shade,
    picture: (material) => {
      const texture = look(material).texture;
      const image = texture && gltf.images?.[gltf.textures?.[texture.index]?.source ?? -1];
      const view = image && gltf.bufferViews[image.bufferView];
      return view && body.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    },
  };
};
