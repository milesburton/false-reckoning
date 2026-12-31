import type { Frame } from './globe.ts';

const CORNERS = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`;
/** For each pixel: which place on the globe is this, and what does the picture show there? The same sums as in globe.ts. */
const PICTURE = `#version 300 es
precision highp float;
uniform sampler2D picture;
uniform vec3 globe;
uniform float high;
uniform vec4 turn;
uniform float middle;
out vec4 colour;
const float PI = 3.14159265358979;
void main() {
  vec2 at = vec2(gl_FragCoord.x - globe.x, gl_FragCoord.y - (high - globe.y)) / globe.z;
  float out2 = dot(at, at);
  float edge = clamp((1.0 - sqrt(out2)) * globe.z + 0.5, 0.0, 1.0);
  float near = sqrt(max(0.0, 1.0 - out2));
  float towards = near * turn.y - at.y * turn.x;
  float lat = asin(clamp(at.y * turn.y + near * turn.x, -1.0, 1.0));
  float lon = middle + atan(at.x, towards);
  vec2 spot = vec2(fract(lon / (2.0 * PI) + 0.5), 0.5 - lat / PI);
  // Where the picture's two ends meet, neighbouring pixels are a whole world apart: measure from the far side instead.
  float other = fract(spot.x + 0.5);
  vec2 dx = dFdx(spot);
  vec2 dy = dFdy(spot);
  if (abs(dx.x) > 0.4) dx.x = dFdx(other);
  if (abs(dy.x) > 0.4) dy.x = dFdy(other);
  vec3 land = textureGrad(picture, spot, dx, dy).rgb;
  float light = 0.55 + 0.6 * clamp(dot(normalize(vec3(-0.35, 0.4, 0.85)), vec3(at, near)), 0.0, 1.0);
  vec3 air = vec3(0.45, 0.66, 0.95) * pow(1.0 - near, 3.0) * 0.6;
  colour = vec4((land * 1.15 * light + air) * edge, edge);
}`;

const RAD = Math.PI / 180;
export interface Earth {
  /** The picture as seen in a frame, or nothing if it cannot be shown. */
  readonly draw: (frame: Frame, ratio: number) => HTMLCanvasElement | undefined;
}

const compiled = (gl: WebGL2RenderingContext, kind: number, source: string): WebGLShader => {
  const shader = gl.createShader(kind) as WebGLShader;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
    throw new Error(gl.getShaderInfoLog(shader) ?? 'The shader would not compile');
  return shader;
};

/** Gets the satellite picture ready. Fails if it will not download or there are no 3D graphics. */
export const loadEarth = async (url: string): Promise<Earth> => {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true });
  if (!gl) throw new Error('No 3D graphics here');
  const picture = new Image();
  picture.src = url;
  await picture.decode();

  const program = gl.createProgram() as WebGLProgram;
  gl.attachShader(program, compiled(gl, gl.VERTEX_SHADER, CORNERS));
  gl.attachShader(program, compiled(gl, gl.FRAGMENT_SHADER, PICTURE));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('The shaders do not fit together');
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'corner');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, picture);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const place = (name: string) => gl.getUniformLocation(program, name);
  const [globe, high, turn, middle] = [place('globe'), place('high'), place('turn'), place('middle')];

  return {
    draw: (frame, ratio) => {
      if (gl.isContextLost()) return undefined;
      const [wide, tall] = [Math.round(frame.width * ratio), Math.round(frame.height * ratio)];
      if (canvas.width !== wide || canvas.height !== tall)
        Object.assign(canvas, { width: wide, height: tall });
      gl.viewport(0, 0, wide, tall);
      gl.uniform3f(globe, frame.middle[0] * ratio, frame.middle[1] * ratio, frame.radius * ratio);
      gl.uniform1f(high, tall);
      gl.uniform4f(turn, frame.turn.sinLat, frame.turn.cosLat, 0, 0);
      gl.uniform1f(middle, frame.at[1] * RAD);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return canvas;
    },
  };
};
