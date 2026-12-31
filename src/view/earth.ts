import { type Frame, frameOf } from './globe.ts';
import { grid, type Patch, patchesFor, SQUARES } from './mesh.ts';
import { EASIEST } from './pace.ts';
import { CLOUD_MAKER, CLOUDS, GROUND, SCREEN, SKY, SURFACE } from './shaders.ts';

export interface Earth {
  /** The Earth as seen in a frame, or nothing if it cannot be shown. See pace.ts for `ease`. */
  readonly draw: (
    frame: Frame,
    ratio: number,
    seconds: number,
    ease: number,
  ) => HTMLCanvasElement | undefined;
  /** Triangles in the last picture. */
  readonly triangles: () => number;
}
export interface EarthFiles {
  readonly picture: string;
  /** The same picture with twice the detail each way, for machines that can hold it. */
  readonly sharpPicture: string;
  readonly heights: string;
  readonly coast: string;
}
/** Heights in the file, as decided in tools/fetch-earth.ts. */
export const HEIGHTS_WIDE = 4096;
const HEIGHTS_HIGH = HEIGHTS_WIDE / 2;
const CLOUDS_WIDE = 2048;

const compiled = (gl: WebGL2RenderingContext, kind: number, source: string): WebGLShader => {
  const shader = gl.createShader(kind) as WebGLShader;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
    throw new Error(gl.getShaderInfoLog(shader) ?? 'The shader would not compile');
  return shader;
};
interface Program {
  readonly use: () => void;
  readonly at: (name: string) => WebGLUniformLocation | null;
}
/** Every program finds its inputs in the same places: `corner` first, then `patch_`. */
const programOf = (gl: WebGL2RenderingContext, vertex: string, fragment: string): Program => {
  const program = gl.createProgram() as WebGLProgram;
  gl.attachShader(program, compiled(gl, gl.VERTEX_SHADER, vertex));
  gl.attachShader(program, compiled(gl, gl.FRAGMENT_SHADER, fragment));
  gl.bindAttribLocation(program, 0, 'corner');
  gl.bindAttribLocation(program, 1, 'patch_');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(program) ?? 'The shaders do not fit together');
  const places = new Map<string, WebGLUniformLocation | null>();
  return {
    use: () => gl.useProgram(program),
    at: (name) => {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
      return places.get(name) ?? null;
    },
  };
};

const imageFrom = async (url: string): Promise<HTMLImageElement> => {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
};
/** Undoes the packing in tools/fetch-earth.ts: each height is stored as its difference from the one to its west. */
export const unpackHeights = (bytes: Uint8Array): Float32Array => {
  const heights = new Float32Array(bytes.length / 2);
  const half = heights.length;
  for (let row = 0; row < half; row += HEIGHTS_WIDE) {
    let sum = 0;
    for (let i = row; i < row + HEIGHTS_WIDE; i++) {
      sum += (((bytes[i] as number) << 8) | (bytes[half + i] as number)) - 32768;
      heights[i] = sum / 100;
    }
  }
  return heights;
};
const heightsFrom = async (url: string): Promise<Float32Array> => {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error('The heights would not download');
  const plain = response.body.pipeThrough(new DecompressionStream('gzip'));
  return unpackHeights(new Uint8Array(await new Response(plain).arrayBuffer()));
};
/** Half the size, each value the average of four. */
const halved = (from: Float32Array, wide: number, high: number): Float32Array => {
  const [w, h] = [wide / 2, high / 2];
  const to = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const at = y * 2 * wide + x * 2;
      to[y * w + x] =
        ((from[at] as number) +
          (from[at + 1] as number) +
          (from[at + wide] as number) +
          (from[at + wide + 1] as number)) /
        4;
    }
  return to;
};

/** Small screens and small machines get the lighter picture and a coarser mesh. */
const isLight = (): boolean =>
  Math.min(screen.width, screen.height) < 700 ||
  ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4;

/** Gets the Earth ready. Fails if a file will not download or there are no 3D graphics. */
export const loadEarth = async (files: EarthFiles): Promise<Earth> => {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', {
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
  });
  if (!gl) throw new Error('No 3D graphics here');
  const light = isLight() || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 8192;
  const [picture, coast, heights] = await Promise.all([
    imageFrom(light ? files.picture : files.sharpPicture),
    imageFrom(files.coast),
    heightsFrom(files.heights),
  ]);

  const [sky, ground, clouds, maker] = [
    programOf(gl, SCREEN, SKY),
    programOf(gl, GROUND, SURFACE),
    programOf(gl, SCREEN, CLOUDS),
    programOf(gl, SCREEN, CLOUD_MAKER),
  ];
  /** Each picture keeps its own unit for good. */
  const texture = (unit: number, fill: () => void, mips = true): WebGLTexture => {
    const made = gl.createTexture() as WebGLTexture;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, made);
    fill();
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return made;
  };
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const wideScreen = gl.createVertexArray();
  gl.bindVertexArray(wideScreen);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const cloudSky = texture(3, () =>
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      CLOUDS_WIDE,
      CLOUDS_WIDE / 2,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    ),
  );
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cloudSky, 0);
  gl.viewport(0, 0, CLOUDS_WIDE, CLOUDS_WIDE / 2);
  maker.use();
  gl.uniform2f(maker.at('screen'), CLOUDS_WIDE, CLOUDS_WIDE / 2);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.generateMipmap(gl.TEXTURE_2D);

  texture(0, () => {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, picture);
    const sharper = gl.getExtension('EXT_texture_filter_anisotropic');
    if (sharper) gl.texParameteri(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  });
  texture(2, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, coast));
  texture(
    1,
    () => {
      let level = heights;
      for (let i = 0, wide = HEIGHTS_WIDE, high = HEIGHTS_HIGH; ; i++, wide /= 2, high /= 2) {
        gl.texImage2D(gl.TEXTURE_2D, i, gl.R16F, wide, high, 0, gl.RED, gl.FLOAT, level);
        if (high === 1) {
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, i);
          return;
        }
        level = halved(level, wide, high);
      }
    },
    false,
  );

  const { corners, triangles } = grid();
  const mesh = gl.createVertexArray();
  gl.bindVertexArray(mesh);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, triangles, gl.STATIC_DRAW);
  const patchBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, patchBuffer);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(1, 1);

  let shown: readonly Patch[] = [];
  let last = '';
  const earth: Earth = {
    triangles: () => (shown.length * triangles.length) / 3,
    draw: (frame, fullRatio, seconds, ease) => {
      const ratio = fullRatio / ease;
      if (gl.isContextLost()) return undefined;
      // A slow machine draws the Earth again only when the view has changed.
      const now =
        ease < EASIEST ? '' : [frame.width, frame.height, frame.radius, frame.middle, frame.at].join(' ');
      if (now && now === last) return canvas;
      last = now;
      const [wide, tall] = [Math.round(frame.width * ratio), Math.round(frame.height * ratio)];
      if (canvas.width !== wide || canvas.height !== tall)
        Object.assign(canvas, { width: wide, height: tall });
      const size = (frame.radius * 2) / Math.min(frame.width, frame.height);
      const [taller, lean] = [
        Math.max(9, 16 / Math.sqrt(Math.max(1, size))),
        Math.min(0.9, (size - 1) * 0.25),
      ];
      const cover = 0.75 * Math.min(1, Math.max(0, (5 - size) / 3.5));
      const { turn, middle, radius } = frame;
      const common = (program: Program): void => {
        program.use();
        gl.uniform3f(program.at('globe'), middle[0] * ratio, tall - middle[1] * ratio, radius * ratio);
        gl.uniform4f(program.at('turn'), turn.sinLat, turn.cosLat, turn.sinLon, turn.cosLon);
        gl.uniform1f(program.at('time'), seconds);
        gl.uniform1f(program.at('cover'), cover);
        for (const [unit, name] of ['picture', 'heights', 'coast', 'clouds'].entries())
          gl.uniform1i(program.at(name), unit);
      };
      gl.viewport(0, 0, wide, tall);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.bindVertexArray(wideScreen);
      common(sky);
      gl.uniform1f(sky.at('ratio'), ratio);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      shown = patchesFor(frame, (light ? 4 : 3) * ease);
      gl.enable(gl.DEPTH_TEST);
      gl.bindVertexArray(mesh);
      gl.bindBuffer(gl.ARRAY_BUFFER, patchBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(shown.flat()), gl.DYNAMIC_DRAW);
      common(ground);
      gl.uniform2f(ground.at('screen'), wide, tall);
      gl.uniform1f(ground.at('taller'), taller);
      gl.uniform1f(ground.at('lean'), Math.max(0, lean));
      gl.uniform1f(ground.at('squares'), SQUARES);
      gl.drawElementsInstanced(gl.TRIANGLES, triangles.length, gl.UNSIGNED_SHORT, 0, shown.length);

      if (cover > 0) {
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(wideScreen);
        common(clouds);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      return canvas;
    },
  };
  // The first picture is slow while everything is sent to the graphics chip, so draw a tiny one where nobody sees it.
  earth.draw(
    frameOf({ width: 64, height: 64, left: 0, top: 0, bottom: 0 }, { at: [0, 0], size: 1 }),
    1,
    0,
    1,
  );
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  return earth;
};
