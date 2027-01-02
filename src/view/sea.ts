import groundPicture from '../assets/ground.webp';
import { type Outlook, RINGS, SPOKES } from '../sim/outlook.ts';
import { angleBetween, turn } from '../sim/sphere.ts';
import { boat, type Rig } from './boat.ts';
import { BUILDS } from './builds.ts';
import { type Eye, type Sight, sightOf } from './eye.ts';
import { heelOf, hullOf, type Pose, pushOn, type Ride, ridden, settledOn } from './float.ts';
import { GROUNDS, SIDE } from './ground.ts';
import { type Program, programOf } from './program.ts';
import {
  AIR,
  AIR_VERTEX,
  CASTING,
  LAND,
  LAND_VERTEX,
  RAIN,
  SEA,
  SEA_VERTEX,
  SHIP,
  SHIP_VERTEX,
  TREE_LIT,
  TREE_VERTEX,
} from './sea-shaders.ts';
import { STRIDE } from './shape.ts';
import { drawTrees, TREE, treesOn } from './trees.ts';
import { rarely, rolled, seaAt, unevenness, wavesFor, whiteFor } from './waves.ts';

/** All that the picture from the ship is made from. It holds no places, only directions. */
export interface Scene {
  readonly course: number;
  readonly wind: {
    readonly from: number;
    readonly strength: number;
    readonly metres: number;
    readonly kind: 'calm' | 'fair' | 'storm';
    readonly cloud?: number;
    readonly rain?: number;
  };
  /** Where a long swell from bad weather runs from. */
  readonly swell?: number;
  readonly rig: Pick<Rig, 'ship' | 'canvas' | 'people' | 'sails' | 'hull' | 'cargo' | 'anchored'>;
  /** Nothing when no land is in sight, and `waiting` while its shape is on its way. */
  readonly land: Outlook | 'waiting' | undefined;
  readonly eye: Eye;
  readonly width: number;
  readonly height: number;
  readonly ratio: number;
  /** Nothing may move by itself, for people who have asked for that. */
  readonly still: boolean;
}
export interface Sea {
  readonly draw: (scene: Scene, seconds: number, ease: number) => void;
  readonly triangles: () => number;
  /** Seconds to draw a light picture, once everything has been sent to the graphics chip. */
  readonly trial: (scene: Scene) => number;
}

const SHADOW = 1536;
/** The swell of an ordinary day, and the height of a long one from bad weather. Both are made up. */
const USUAL = { from: 330, height: 0.9 };
const LONG = 2.4;
/** The share of wind and swell that gets into an anchorage. */
const SHELTER = 0.5;
/** How light the trial picture is: see pace.ts. */
const TRIAL = 8;
/** Seconds for land to come out of the haze. */
const LIFTS = 1.8;
const INPUTS = ['corner', 'faced', 'dyed', 'grained'];
const RAD = Math.PI / 180;

/** The fan of water: how far round, how far out, and the width of a step for finding gaps. */
const fanOf = (spokes: number, rings: number) => {
  const corners = new Float32Array((spokes + 1) * (rings + 1) * 3);
  const triangles = new Uint32Array(spokes * rings * 6);
  for (let j = 0, i = 0; j <= rings; j++)
    for (let k = 0; k <= spokes; k++, i += 3) corners.set([(k / spokes) * 2 - 1, j, 2 / spokes], i);
  for (let j = 0, i = 0; j < rings; j++)
    for (let k = 0; k < spokes; k++, i += 6) {
      const at = j * (spokes + 1) + k;
      triangles.set([at, at + 1, at + spokes + 1, at + 1, at + spokes + 2, at + spokes + 1], i);
    }
  return { corners, triangles };
};
/** A patch of small ripples that repeats: its slopes, and its height. */
const ripplesOf = (size: number): Uint8Array => {
  const sets = Array.from({ length: 44 }, (_, i) => {
    const angle = i * 2.399;
    const many = 2 + (i % 22) * 1.15;
    const [x, y] = [Math.round(Math.cos(angle) * many), Math.round(Math.sin(angle) * many)];
    return { x, y, tall: 1 / (2 + Math.hypot(x, y)) ** 1.15, start: i * 1.91 };
  });
  const values = new Uint8Array(size * size * 4);
  for (let row = 0, i = 0; row < size; row++)
    for (let col = 0; col < size; col++, i += 4) {
      let [dx, dy, high] = [0, 0, 0];
      for (const { x, y, tall, start } of sets) {
        const a = ((x * col + y * row) / size) * 2 * Math.PI + start;
        const c = Math.cos(a) * tall;
        dx += c * x;
        dy += c * y;
        high += Math.sin(a) * tall;
      }
      values[i] = Math.max(0, Math.min(255, 128 + dx * 26));
      values[i + 1] = Math.max(0, Math.min(255, 128 + dy * 26));
      values[i + 2] = Math.max(0, Math.min(255, 128 + high * 95));
      values[i + 3] = 255;
    }
  return values;
};
/** Only squares with some land in them are drawn. */
export const landTriangles = (metres: Float32Array): Uint32Array => {
  const list: number[] = [];
  for (let ring = 0; ring < RINGS - 1; ring++)
    for (let spoke = 0; spoke < SPOKES; spoke++) {
      const next = (spoke + 1) % SPOKES;
      const [a, b, c, d] = [
        ring * SPOKES + spoke,
        ring * SPOKES + next,
        (ring + 1) * SPOKES + spoke,
        (ring + 1) * SPOKES + next,
      ] as const;
      if ([a, b, c, d].some((i) => (metres[i] as number) > 0)) list.push(a, b, c, b, d, c);
    }
  return new Uint32Array(list);
};

const nearer = (from: number, to: number, share: number): number => from + (to - from) * share;
const swung = (from: number, to: number, share: number): number =>
  turn(from + (turn(to - from + 180) - 180) * share);

/** The light moves slowly from morning to evening and back. It is not the ship's own clock, which runs too fast to watch. */
const sunAt = (seconds: number): readonly [number, number, number] => {
  const hour = Math.sin(seconds / 95 - 0.55);
  const [round, up] = [(180 + 78 * hour) * RAD, (7 + 40 * (1 - hour * hour)) * RAD];
  return [Math.sin(round) * Math.cos(up), Math.sin(up), -Math.cos(round) * Math.cos(up)];
};
/** A box round the ship as the sun sees it, for her shadow. */
const lampOf = (sun: readonly [number, number, number]): Float32Array => {
  const [x, y, z] = sun;
  const flat = Math.hypot(x, z) || 1;
  const right = [z / flat, 0, -x / flat] as const;
  const up = [-(x * y) / flat, flat, -(z * y) / flat] as const;
  const [half, deep] = [19, 70];
  const middle = [0, 9, 0] as const;
  const put = (axis: readonly [number, number, number], size: number) =>
    -(axis[0] * middle[0] + axis[1] * middle[1] + axis[2] * middle[2]) / size;
  // biome-ignore format: a matrix reads best as one
  return new Float32Array([
    right[0] / half, up[0] / half, -x / deep, 0,
    right[1] / half, up[1] / half, -y / deep, 0,
    right[2] / half, up[2] / half, -z / deep, 0,
    put(right, half), put(up, half), -put(sun, deep), 1,
  ]);
};
/** The ship's own directions, as a matrix: bow, up, starboard. */
const turnedBy = (course: number, { pitch, roll }: Pose): Float32Array => {
  const [s, c] = [Math.sin(course * RAD), Math.cos(course * RAD)];
  const [sp, cp, sr, cr] = [Math.sin(pitch), Math.cos(pitch), Math.sin(roll), Math.cos(roll)];
  const bow = [s * cp, sp, -c * cp];
  const top = [-s * sp, cp, c * sp];
  const side = [c, 0, s];
  const mixed = (a: readonly number[], x: number, b: readonly number[], y: number) =>
    a.map((v, i) => v * x + (b[i] as number) * y);
  return new Float32Array([...bow, ...mixed(top, cr, side, sr), ...mixed(side, cr, top, -sr)]);
};

/** Gets the sea ready to draw on a canvas, and says when a better picture can be drawn. Fails if there are no 3D graphics. */
export const createSea = (canvas: HTMLCanvasElement, arrived: () => void): Sea => {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('No 3D graphics here');
  const air = programOf(gl, AIR_VERTEX, AIR);
  const water = programOf(gl, SEA_VERTEX, SEA);
  const coast = programOf(gl, LAND_VERTEX, LAND);
  const ship = programOf(gl, SHIP_VERTEX, SHIP, INPUTS);
  const casting = programOf(gl, SHIP_VERTEX, CASTING, INPUTS);
  const wood = programOf(gl, TREE_VERTEX, TREE_LIT, ['corner', 'tree']);
  const rain = programOf(gl, AIR_VERTEX, RAIN);

  const buffer = (kind: number, data: Float32Array | Uint32Array, use: number = gl.STATIC_DRAW) => {
    const made = gl.createBuffer();
    gl.bindBuffer(kind, made);
    gl.bufferData(kind, data, use);
    return made;
  };
  const shape = (corners: Float32Array, triangles?: Uint32Array) => {
    const made = gl.createVertexArray();
    gl.bindVertexArray(made);
    buffer(gl.ARRAY_BUFFER, corners);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    if (triangles) buffer(gl.ELEMENT_ARRAY_BUFFER, triangles);
    return { made, count: triangles?.length ?? 0 };
  };
  const wide = shape(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]));
  const fans = new Map<
    number,
    { readonly made: WebGLVertexArrayObject; readonly count: number; readonly rings: number }
  >();
  const fanFor = (ease: number) => {
    const have = fans.get(ease);
    if (have) return have;
    const [spokes, rings] = [Math.round(440 / ease), Math.round(440 / ease)];
    const { corners, triangles } = fanOf(spokes, rings);
    const made = { ...shape(corners, triangles), rings };
    fans.set(ease, made);
    return made;
  };
  const shipShape = gl.createVertexArray();
  gl.bindVertexArray(shipShape);
  const shipCorners = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, shipCorners);
  for (let i = 0; i < 4; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, STRIDE * 4, i * 12);
  }
  const shipTriangles = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, shipTriangles);
  const landShape = gl.createVertexArray();
  gl.bindVertexArray(landShape);
  const landList = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, landList);

  const treeShape = gl.createVertexArray();
  gl.bindVertexArray(treeShape);
  buffer(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]));
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  const treeList = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, treeList);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, TREE, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(1, 1);

  const texture = (unit: number, smooth: number, across: number): WebGLTexture => {
    const made = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, smooth);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, across);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, unit === 0 ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    return made;
  };
  texture(0, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, ripplesOf(256));
  gl.generateMipmap(gl.TEXTURE_2D);
  const sharper = gl.getExtension('EXT_texture_filter_anisotropic');
  if (sharper) gl.texParameteri(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  texture(1, gl.LINEAR, gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, 1, 1, 0, gl.RED, gl.FLOAT, new Float32Array([-60]));
  texture(2, gl.LINEAR, gl.REPEAT);
  const shadow = texture(3, gl.LINEAR, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.DEPTH_COMPONENT24,
    SHADOW,
    SHADOW,
    0,
    gl.DEPTH_COMPONENT,
    gl.UNSIGNED_INT,
    null,
  );
  /** The photographs of ground: plain grey until they arrive, so that nothing waits for them. */
  gl.activeTexture(gl.TEXTURE4);
  const photos = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, photos);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  if (sharper) gl.texParameteri(gl.TEXTURE_2D_ARRAY, sharper.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  const layered = (side: number, from: Uint8Array | ImageBitmap) => {
    const [kind, layers] = [gl.TEXTURE_2D_ARRAY, GROUNDS.length];
    const [rgba, byte] = [gl.RGBA, gl.UNSIGNED_BYTE];
    if (from instanceof Uint8Array)
      gl.texImage3D(kind, 0, gl.SRGB8_ALPHA8, side, side, layers, 0, rgba, byte, from);
    else gl.texImage3D(kind, 0, gl.SRGB8_ALPHA8, side, side, layers, 0, rgba, byte, from);
    gl.generateMipmap(kind);
  };
  layered(1, new Uint8Array(GROUNDS.length * 4).fill(128));
  fetch(groundPicture)
    .then((answer) => answer.blob())
    .then((file) => createImageBitmap(file))
    .then((picture) => {
      if (gl.isContextLost()) return;
      gl.activeTexture(gl.TEXTURE4);
      layered(SIDE, picture);
      arrived();
    })
    .catch(() => {});
  texture(5, gl.LINEAR_MIPMAP_LINEAR, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, drawTrees());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.generateMipmap(gl.TEXTURE_2D);
  /** Soft edges need more than one sample to a pixel. */
  const soft = (gl.getParameter(gl.SAMPLES) as number) > 1;

  const darkroom = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, darkroom);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadow, 0);
  gl.drawBuffers([gl.NONE]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  /** Everything that moves smoothly from one day's state to the next. */
  let now:
    | {
        readonly course: number;
        readonly from: number;
        readonly strength: number;
        readonly metres: number;
        readonly swell: number;
        readonly rolling: number;
        readonly gloom: number;
        readonly cover: number;
        readonly rain: number;
        readonly pace: number;
        readonly clear: number;
        readonly ride: Ride;
      }
    | undefined;
  let phases: readonly number[] = [];
  let drift: readonly [number, number] = [0, 0];
  let time = 0;
  let land: Outlook | undefined;
  let landCount = 0;
  let treeCount = 0;
  let rigged = '';
  let shipCount = 0;
  let drawn = 0;

  const rerig = (scene: Scene): void => {
    const { course, wind, rig } = scene;
    // Small shifts of wind do not need the yards swung again.
    const from = Math.round(turn(wind.from - course) / 6) * 6;
    const wanted: Rig = {
      ...rig,
      wind: from,
      strength: Math.round(wind.strength * 8) / 8,
      storm: wind.kind === 'storm',
      sails: Math.round(rig.sails / 10) * 10,
      hull: Math.round(rig.hull / 8) * 8,
      cargo: Math.round(rig.cargo * 8) / 8,
    };
    const name = JSON.stringify(wanted);
    if (name === rigged) return;
    rigged = name;
    const { corners, triangles } = boat(wanted);
    gl.bindVertexArray(shipShape);
    gl.bindBuffer(gl.ARRAY_BUFFER, shipCorners);
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.DYNAMIC_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, triangles, gl.DYNAMIC_DRAW);
    shipCount = triangles.length;
  };
  const raise = (next: Outlook | undefined): void => {
    land = next;
    landCount = 0;
    treeCount = 0;
    if (!next) return;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, SPOKES, RINGS, 0, gl.RED, gl.FLOAT, next.metres);
    gl.activeTexture(gl.TEXTURE2);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, SPOKES, RINGS, 0, gl.RGBA, gl.UNSIGNED_BYTE, next.colours);
    const triangles = landTriangles(next.metres);
    gl.bindVertexArray(landShape);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, triangles, gl.DYNAMIC_DRAW);
    landCount = triangles.length;
    const trees = treesOn(next);
    gl.bindBuffer(gl.ARRAY_BUFFER, treeList);
    gl.bufferData(gl.ARRAY_BUFFER, trees, gl.DYNAMIC_DRAW);
    treeCount = trees.length / TREE;
  };

  const sea: Sea = {
    triangles: () => drawn,
    trial: (scene) => {
      // Reading a pixel back waits until the picture is really finished.
      const finished = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      sea.draw(scene, 0, TRIAL);
      finished();
      const start = performance.now();
      sea.draw(scene, 0, TRIAL);
      finished();
      return (performance.now() - start) / 1000;
    },
    draw: (scene, passed, ease) => {
      if (gl.isContextLost()) return;
      const { wind, rig, eye, course, still } = scene;
      const seconds = still ? 0 : passed;
      time += seconds;
      const wanted = scene.land === 'waiting' ? undefined : scene.land;
      const share = now && !still ? 1 - Math.exp(-seconds * 1.6) : 1;
      const leeward = angleBetween(course, wind.from) < 50 ? 0.25 : 1;
      const pace = rig.anchored ? 0 : Math.min(1, 0.25 + wind.strength * 1.1) * leeward;
      // An anchorage is sheltered.
      const blowing = wind.metres * (rig.anchored ? SHELTER : 1);
      const metres = nearer(now?.metres ?? blowing, blowing, share);
      const swell = swung(now?.swell ?? scene.swell ?? USUAL.from, scene.swell ?? USUAL.from, share);
      const coming = (scene.swell === undefined ? USUAL.height : LONG) * (rig.anchored ? SHELTER : 1);
      const rolling = nearer(now?.rolling ?? coming, coming, share);
      const waves = wavesFor(swung(now?.from ?? wind.from, wind.from, share), metres, {
        from: swell,
        height: rolling,
      });
      const facing = swung(now?.course ?? course, course, share);
      const speed = 5.5 * pace;
      const going: readonly [number, number] = [
        Math.sin(facing * RAD) * speed,
        -Math.cos(facing * RAD) * speed,
      ];
      phases = rolled(phases, waves, seconds, going);
      drift = [drift[0] + going[0] * seconds, drift[1] + going[1] * seconds];
      const from = turn(wind.from - facing + 180) - 180;
      const afloat = hullOf(BUILDS[rig.ship], rig.cargo);
      // Sail is taken in as the wind gets up, and nearly all of it in a storm.
      const set =
        rig.anchored || scene.wind.kind === 'storm'
          ? 0.12
          : { easy: 0.65, plain: 0.9, press: 1.1 }[rig.canvas] * Math.min(1, 8 / Math.max(1, metres));
      const push = pushOn(afloat, waves, phases, facing, heelOf(afloat, metres, from, set));
      const ride = now && !still ? ridden(afloat, now.ride, push, seconds) : settledOn(push);
      // Land is swapped while the haze hides it.
      const cover = wind.cloud ?? 0.25 + 0.6 * wind.strength;
      // A sky more than half covered dims the light, though never as much as a storm.
      const dull =
        wind.kind === 'storm' ? 1 : Math.max(0, cover - 0.6) * (wind.cloud === undefined ? 0 : 1.6);
      const wet = wind.kind === 'storm' ? 1 : Math.min(0.8, Math.max(0, ((wind.rain ?? 0) - 2) / 12));
      const hidden = still || (now?.clear ?? 0) <= 0.02 || !land;
      if (wanted !== land && hidden) raise(wanted);
      now = {
        course: facing,
        from: swung(now?.from ?? wind.from, wind.from, share),
        strength: nearer(now?.strength ?? wind.strength, wind.strength, share),
        metres,
        swell,
        rolling,
        gloom: nearer(now?.gloom ?? 0, dull, now ? share : 1),
        cover: nearer(now?.cover ?? cover, cover, share),
        rain: nearer(now?.rain ?? wet, wet, share),
        pace: nearer(now?.pace ?? pace, pace, share),
        clear: still
          ? 1
          : wanted === land
            ? Math.min(1, (hidden ? 0 : (now?.clear ?? 0)) + seconds / LIFTS)
            : Math.max(0, (now?.clear ?? 0) - seconds * 3),
        ride,
      };
      const moment = now;
      rerig(scene);
      const build = BUILDS[rig.ship];

      const ratio = scene.ratio / ease ** 0.6;
      const [across, tall] = [
        Math.max(2, Math.round(scene.width * ratio)),
        Math.max(2, Math.round(scene.height * ratio)),
      ];
      if (canvas.width !== across || canvas.height !== tall)
        Object.assign(canvas, { width: across, height: tall });
      const sight: Sight = sightOf(eye, across, tall);
      const rough = unevenness(waves);
      // The eye keeps above whatever wave is under it.
      const under = seaAt(waves, phases, sight.at[0], sight.at[2]);
      const at = [sight.at[0], Math.max(sight.at[1], 1.8 + rough, under + 2.2), sight.at[2]] as const;
      const sun = sunAt(time);
      const lamp = lampOf(sun);
      const hull = turnedBy(moment.course, moment.ride);
      const common = (program: Program): void => {
        program.use();
        gl.uniform3f(program.at('eye'), ...at);
        gl.uniform3f(program.at('ahead'), ...sight.ahead);
        gl.uniform3f(program.at('right'), ...sight.right);
        gl.uniform3f(program.at('above'), ...sight.up);
        gl.uniform2f(program.at('open'), sight.wide, sight.high);
        gl.uniform3f(program.at('sun'), ...sun);
        gl.uniform1f(program.at('gloom'), moment.gloom);
        gl.uniform1f(program.at('cover'), moment.cover);
        gl.uniform1f(program.at('clear'), moment.clear);
        gl.uniform1f(program.at('time'), time);
        gl.uniform2f(program.at('drift'), ...drift);
        gl.uniformMatrix4fv(program.at('lamp'), false, lamp);
        for (const [unit, name] of ['ripples', 'ground', 'tint', 'shadows', 'photos', 'pictures'].entries())
          gl.uniform1i(program.at(name), unit);
      };
      const shipIn = (program: Program, casts: number): void => {
        common(program);
        gl.uniformMatrix3fv(program.at('hull'), false, hull);
        gl.uniform1f(program.at('rises'), moment.ride.rise);
        gl.uniform1i(program.at('casting'), casts);
        gl.bindVertexArray(shipShape);
        gl.drawElements(gl.TRIANGLES, shipCount, gl.UNSIGNED_INT, 0);
      };

      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      // The picture of the shadow cannot be read while it is being made.
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, darkroom);
      gl.viewport(0, 0, SHADOW, SHADOW);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      shipIn(casting, 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, shadow);

      gl.viewport(0, 0, across, tall);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.depthMask(false);
      gl.bindVertexArray(wide.made);
      common(air);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthMask(true);

      const fan = fanFor(ease);
      // The list runs from the shore inwards, so a slow machine keeps the trees that matter most.
      const shownTrees = land ? Math.round(treeCount / ease) : 0;
      if (land) {
        common(coast);
        gl.uniform1f(coast.at('north'), { palms: 0, broad: 0.5, firs: 1 }[land.growth]);
        gl.bindVertexArray(landShape);
        gl.drawElements(gl.TRIANGLES, landCount, gl.UNSIGNED_INT, 0);
        common(wood);
        gl.uniform1f(wood.at('solid'), soft ? 0.08 : 0.4);
        gl.bindVertexArray(treeShape);
        if (soft) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shownTrees);
        gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      }
      shipIn(ship, 0);

      common(water);
      waves.forEach(({ way, length, height }, i) => {
        // The shortest would look like corduroy, and the ripples stand in for them.
        const drawn = Math.max(0, Math.min(1, (length - 4) / 8));
        gl.uniform4f(water.at(`waves[${i}]`), ...way, (2 * Math.PI) / length, height * drawn);
      });
      gl.uniform1fv(water.at('phases'), new Float32Array(phases));
      const steep = Math.abs(Math.asin(sight.ahead[1])) + Math.atan(sight.high);
      const round =
        steep > 1.1 ? Math.PI : Math.min(Math.PI, Math.atan(sight.wide / Math.cos(steep)) * 1.12 + 0.05);
      gl.uniform2f(water.at('fan'), eye.facing * RAD, round);
      gl.uniform2f(water.at('rings'), 1.2, (60000 / 1.2) ** (1 / fan.rings));
      gl.uniform1i(water.at('land'), land ? 1 : 0);
      const white = whiteFor(metres);
      gl.uniform1f(water.at('wind'), metres);
      gl.uniform3f(water.at('crests'), Math.max(0.02, rough), rarely(white), white);
      gl.uniform2f(water.at('course'), Math.sin(moment.course * RAD), -Math.cos(moment.course * RAD));
      gl.uniform1f(water.at('pace'), moment.pace);
      gl.uniform2f(water.at('rise'), moment.ride.rise, build.half * 1.04);
      gl.uniform3f(water.at('plan'), build.beam, build.bluff, build.stern);
      gl.bindVertexArray(fan.made);
      gl.drawElements(gl.TRIANGLES, fan.count, gl.UNSIGNED_INT, 0);

      if (moment.rain > 0.05) {
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(wide.made);
        common(rain);
        gl.uniform1f(rain.at('wet'), moment.rain);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      drawn = (landCount + shownTrees * 6 + shipCount * 2 + fan.count) / 3;
    },
  };
  return sea;
};
