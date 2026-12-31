/** Places on the ball, turned to face the viewer. The same sums as in globe.ts, so the ink lies on top exactly. */
const TURNING = `
const float RAD = 0.017453292519943295;
uniform vec4 turn; // sine and cosine of the latitude in the middle, then of its longitude
vec3 turned(vec3 v) {
  float towards = v.x * turn.w + v.y * turn.z;
  return vec3(v.y * turn.w - v.x * turn.z, v.z * turn.y - towards * turn.x, towards * turn.y + v.z * turn.x);
}
vec3 onBall(float lat, float lon) {
  return vec3(cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat));
}
`;
const NOISE = `
float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float layers(vec3 p) {
  float sum = 0.0;
  float part = 0.5;
  for (int i = 0; i < 6; i++) {
    sum += part * noise(p);
    p = p * 2.03 + 7.1;
    part *= 0.5;
  }
  return sum;
}
`;
const SUN = 'const vec3 SUN = normalize(vec3(-0.45, 0.45, 0.77));';

export const SCREEN = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`;

/** Black sky with a few stars, and air glowing round the rim. */
export const SKY = `#version 300 es
precision highp float;
uniform vec3 globe;
uniform float ratio;
out vec4 colour;
float chance(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 at = (gl_FragCoord.xy - globe.xy) / globe.z;
  float far = length(at);
  vec2 cell = floor(gl_FragCoord.xy / (22.0 * ratio));
  vec2 star = (cell + 0.2 + 0.6 * vec2(chance(cell), chance(cell + 9.0))) * 22.0 * ratio;
  float bright = pow(chance(cell + 3.0), 9.0);
  float spot = smoothstep(1.3 * ratio, 0.2 * ratio, distance(gl_FragCoord.xy, star)) * bright;
  float air = exp(-max(0.0, far - 1.0) * 26.0) * (0.55 + 0.45 * dot(at / max(far, 0.001), vec2(-0.74, 0.67)));
  colour = vec4(vec3(0.012, 0.016, 0.03) + spot + vec3(0.24, 0.48, 0.95) * air * 0.75, 1.0);
}`;

/** Each corner of the mesh is lifted to its real height, made taller than life so that it shows. */
export const GROUND = `#version 300 es
precision highp float;
in vec3 corner;
in vec3 patch_;
uniform sampler2D heights;
uniform vec3 globe;
uniform vec2 screen;
uniform float taller;
uniform float lean;
uniform float squares;
out vec2 place;
out vec3 east;
out vec3 north;
out vec3 up;
${TURNING}
void main() {
  place = patch_.xy + corner.xy * patch_.z;
  float lat = place.y * RAD;
  float lon = place.x * RAD;
  vec2 spot = vec2(place.x / 360.0 + 0.5, 0.5 - place.y / 180.0);
  float coarse = log2(max(1.0, patch_.z / squares / 360.0 * float(textureSize(heights, 0).x)));
  float high = max(0.0, textureLod(heights, spot, coarse).r) / 6371.0 * taller;
  up = turned(onBall(lat, lon));
  east = turned(vec3(-sin(lon), cos(lon), 0.0));
  north = cross(up, east);
  vec3 at = up * (1.0 + high - corner.z * patch_.z * 0.0004);
  // Leaning the mountains north shows their southern faces, without moving anything at sea level.
  at.y += high * lean;
  vec2 pixel = globe.xy + at.xy * globe.z;
  gl_Position = vec4(pixel / screen * 2.0 - 1.0, -at.z * 0.5, 1.0);
}`;

export const SURFACE = `#version 300 es
precision highp float;
in vec2 place;
in vec3 east;
in vec3 north;
in vec3 up;
uniform sampler2D picture;
uniform sampler2D heights;
uniform sampler2D coast;
uniform sampler2D clouds;
uniform vec3 globe;
uniform float taller;
uniform float time;
uniform float cover;
out vec4 colour;
${TURNING}
${NOISE}
${SUN}
void main() {
  vec2 spot = vec2(place.x / 360.0 + 0.5, 0.5 - place.y / 180.0);
  vec2 texel = 1.0 / vec2(textureSize(heights, 0));
  float flatness = max(0.05, cos(place.y * RAD));
  // Slope, measured over one step of the data or one pixel, whichever is wider.
  vec2 span = max(texel, fwidth(spot));
  float across = texture(heights, spot + vec2(span.x, 0.0)).r - texture(heights, spot - vec2(span.x, 0.0)).r;
  float along = texture(heights, spot - vec2(0.0, span.y)).r - texture(heights, spot + vec2(0.0, span.y)).r;
  vec2 slope = vec2(across / (2.0 * span.x * 40030.0 * flatness), along / (2.0 * span.y * 20015.0));
  float high = texture(heights, spot).r;
  vec3 seen = texture(picture, spot).rgb;
  vec3 viewed = normalize(up);

  float isLand = smoothstep(0.35, 0.65, texture(coast, spot).r);
  // Sea ice and ice shelves are neither land nor open water.
  float ice = smoothstep(0.55, 0.8, min(seen.r, seen.b));

  vec3 ground = normalize(up - (east * slope.x + north * slope.y) * taller * 1.1);
  float lit = max(0.0, dot(ground, SUN));
  vec3 land = pow(seen, vec3(0.86)) * (0.34 + 1.12 * lit);

  float deep = max(0.0, -high);
  vec3 water = mix(vec3(0.1, 0.34, 0.38), vec3(0.025, 0.15, 0.27), 1.0 - exp(-deep * 28.0));
  water = mix(water, vec3(0.012, 0.055, 0.14), 1.0 - exp(-deep * 1.6));
  // The sea floor, faintly, as if the water were clearer than it is.
  vec3 bed = normalize(up - (east * slope.x + north * slope.y) * 22.0);
  water *= 0.72 + 0.75 * max(0.0, dot(bed, SUN));
  vec3 ball = onBall(place.y * RAD, place.x * RAD);
  // Broad swells only: from this high up, single waves are far too small to see.
  vec3 drift = ball * 34.0 + vec3(time * 0.05, -time * 0.035, time * 0.04);
  vec3 ripple = vec3(layers(drift), layers(drift + 31.0), 0.0) - vec3(0.5, 0.5, 0.0);
  vec3 wave = normalize(up + ripple * 0.09);
  float glint = pow(max(0.0, dot(reflect(-SUN, wave), vec3(0.0, 0.0, 1.0))), 14.0);
  water = water * (0.55 + 0.6 * max(0.0, dot(viewed, SUN))) + vec3(1.0, 0.9, 0.72) * glint * 0.2;

  vec3 all = mix(water, land, max(isLand, ice));
  float shadow = texture(clouds, spot + vec2(time * 0.00006 - 0.0016, -0.0016)).r;
  all *= 1.0 - 0.45 * shadow * cover;
  // Thicker air towards the rim.
  float rim = 1.0 - clamp(viewed.z, 0.0, 1.0);
  all = mix(all, vec3(0.36, 0.58, 0.95) * (0.35 + 0.75 * max(0.0, dot(viewed, SUN))), pow(rim, 2.6) * 0.75);
  colour = vec4(all, 1.0);
}`;

/** Draws a whole sky of cloud once, to be turned round the Earth afterwards. */
export const CLOUD_MAKER = `#version 300 es
precision highp float;
uniform vec2 screen;
out vec4 colour;
${NOISE}
void main() {
  vec2 spot = gl_FragCoord.xy / screen;
  float lon = spot.x * 6.283185307;
  float lat = (0.5 - spot.y) * 3.14159265;
  vec3 p = vec3(cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat) * 1.7) + 4.0;
  vec3 bend = vec3(layers(p * 2.3), layers(p * 2.3 + 11.0), layers(p * 2.3 + 23.0));
  float thick = layers(p * 3.2 + bend * 2.6);
  // More along the equator and in the stormy latitudes, less over the deserts between.
  float belt = 0.05 * cos(lat * 6.0) + 0.03;
  colour = vec4(vec3(smoothstep(0.5 - belt, 0.78, thick)), 1.0);
}`;

export const CLOUDS = `#version 300 es
precision highp float;
uniform sampler2D clouds;
uniform vec3 globe;
uniform float time;
uniform float cover;
out vec4 colour;
uniform vec4 turn;
${SUN}
const float PI = 3.14159265358979;
void main() {
  vec2 at = (gl_FragCoord.xy - globe.xy) / globe.z / 1.006;
  float out2 = dot(at, at);
  if (out2 >= 1.0) discard;
  float near = sqrt(1.0 - out2);
  float towards = near * turn.y - at.y * turn.x;
  float lat = asin(clamp(at.y * turn.y + near * turn.x, -1.0, 1.0));
  float lon = atan(turn.z, turn.w) + atan(at.x, towards);
  vec2 spot = vec2(fract(lon / (2.0 * PI) + 0.5 + time * 0.00006), 0.5 - lat / PI);
  // Where the picture's two ends meet, neighbouring pixels are a whole world apart: measure from the far side instead.
  float other = fract(spot.x + 0.5);
  vec2 dx = dFdx(spot);
  vec2 dy = dFdy(spot);
  if (abs(dx.x) > 0.4) dx.x = dFdx(other);
  if (abs(dy.x) > 0.4) dy.x = dFdy(other);
  float thick = textureGrad(clouds, spot, dx, dy).r * cover * smoothstep(0.0, 0.25, near);
  vec3 white = vec3(0.62, 0.67, 0.76) + vec3(0.5, 0.45, 0.36) * max(0.0, dot(vec3(at, near), SUN));
  colour = vec4(white * thick, thick);
}`;
