import { FURTHEST, RINGS, SPOKES } from '../sim/outlook.ts';
import { KINDS, SHAPES } from './trees.ts';
import { WAVES } from './waves.ts';

/** A beach is drawn about as far off as it is, but a coast many miles away at half the distance, or it would be a thin line. */
const NEARER = `
float drawnMiles(float miles) { return miles * (0.5 + 1.5 / (3.0 + miles)); }
float realMiles(float drawn) { return drawn - 3.0 + sqrt((drawn - 3.0) * (drawn - 3.0) + 6.0 * drawn); }
`;
/** Heights are a little more than life. */
const TALLER = '1.4';

/** Shared by everything: where the eye is, the light, and the colour of the sky in any direction. */
const COMMON = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
uniform vec3 eye;
uniform vec3 ahead;
uniform vec3 right;
uniform vec3 above;
uniform vec2 open; // half the picture's width and height, one metre away
uniform vec3 sun;
uniform float gloom;
uniform float cover;
uniform float clear; // 0 while land is hidden in haze
uniform float time;
uniform vec2 drift;
const float GLOBE = 7432800.0; // the Earth's radius, a little larger because air bends light
const float FAR = 200000.0;
float chance(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 7.13 + p.y * 3.7);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(chance(i), chance(i + vec2(1, 0)), f.x), mix(chance(i + vec2(0, 1)), chance(i + vec2(1, 1)), f.x), f.y);
}
float layers(vec2 p) {
  float sum = 0.0;
  float part = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += part * noise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.3;
    part *= 0.5;
  }
  return sum;
}
vec3 sunlight() {
  float low = smoothstep(0.45, 0.02, sun.y);
  return mix(vec3(1.0, 0.94, 0.83) * 2.9, vec3(1.0, 0.52, 0.22) * 2.1, low) * (1.0 - 0.88 * gloom);
}
vec3 skyAt(vec3 way) {
  float up = max(0.0, way.y);
  float low = smoothstep(0.4, 0.02, sun.y);
  float near = max(0.0, dot(way, sun));
  vec3 top = mix(vec3(0.085, 0.22, 0.5), vec3(0.09, 0.14, 0.3), low);
  vec3 edge = mix(vec3(0.5, 0.66, 0.8), vec3(0.62, 0.46, 0.38), low);
  edge = mix(edge, vec3(1.0, 0.5, 0.2), low * 0.75 * pow(near, 5.0));
  vec3 sky = mix(edge, top, 1.0 - exp(-up * 4.2));
  sky += sunlight() * (0.05 * pow(near, 8.0) + 0.16 * pow(near, 90.0));
  vec3 grey = mix(vec3(0.27, 0.3, 0.33), vec3(0.1, 0.115, 0.135), 1.0 - exp(-up * 3.0));
  return mix(sky, grey, gloom);
}
/** Light from the whole sky at once, which is paler than straight up. */
vec3 skylight() {
  return mix(skyAt(vec3(0.0, 1.0, 0.0)), skyAt(normalize(vec3(-sun.x, 0.15, -sun.z))), 0.6) * vec3(1.08, 1.0, 0.9);
}
vec3 hazed(vec3 colour, vec3 at, float reach) {
  vec3 way = at - eye;
  float far = length(way);
  vec3 level = normalize(vec3(way.x, max(way.y, 0.0) * 0.5, way.z));
  float through = exp(-pow(far / mix(reach, reach * 0.12, gloom), 1.25));
  return mix(skyAt(level), colour, through);
}
/** Bright light rolls off towards white, as film does. */
vec4 shown(vec3 c) {
  c *= 0.92;
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  return vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}
`;
const PLACED = `
/** Distances run from a rope to a mountain 80 km off, so depth is kept as a logarithm. */
vec4 placed(vec3 at) {
  vec3 from = at - eye;
  float deep = dot(from, ahead);
  float z = 2.0 * log2(max(1e-6, 1.0 + deep)) / log2(FAR) - 1.0;
  return vec4(dot(from, right) / open.x, dot(from, above) / open.y, z * deep, deep);
}
float drop(vec2 at) {
  vec2 from = at - eye.xz;
  return dot(from, from) / (2.0 * GLOBE);
}
`;
const SHADE = `
uniform sampler2DShadow shadows;
uniform mat4 lamp;
float lightAt(vec3 at, float lift) {
  vec3 p = (lamp * vec4(at, 1.0)).xyz * 0.5 + 0.5;
  if (any(lessThan(p, vec3(0.0))) || any(greaterThan(p, vec3(1.0)))) return 1.0;
  float sum = 0.0;
  for (int i = 0; i < 4; i++)
    sum += texture(shadows, vec3(p.xy + (vec2(i & 1, i >> 1) - 0.5) * 0.0011, p.z - lift));
  return sum * 0.25;
}
`;

export const AIR_VERTEX = `${COMMON}
in vec3 corner;
out vec3 way;
void main() {
  way = ahead + right * corner.x * open.x + above * corner.y * open.y;
  gl_Position = vec4(corner.xy, 0.0, 1.0);
}`;
export const AIR = `${COMMON}
in vec3 way;
out vec4 colour;
void main() {
  vec3 look = normalize(way);
  vec3 sky = skyAt(look);
  float disc = smoothstep(0.99989, 0.99996, dot(look, sun));
  sky += sunlight() * disc * 9.0 * (1.0 - gloom);
  if (look.y > 0.004) {
    // Clouds lie on a level ceiling that falls away towards the horizon.
    float far = 1.0 / (look.y + 0.075);
    vec2 at = look.xz * far * 1.5 + drift * 0.00022 + time * vec2(0.0011, 0.0005);
    float bend = layers(at * 0.7 + 4.0);
    float thick = layers(at * vec2(1.1, 1.5) + bend * 1.5);
    float toSun = layers((at + normalize(sun.xz + 0.001) * 0.16) * vec2(1.1, 1.5) + bend * 1.5);
    float least = mix(0.66, 0.3, max(cover, gloom));
    float cloud = smoothstep(least, least + 0.2, thick);
    float lit = clamp(0.62 + (thick - toSun) * 3.2, 0.12, 1.0);
    float low = smoothstep(0.4, 0.02, sun.y);
    vec3 white = mix(vec3(0.36, 0.43, 0.54), sunlight() * 0.42 + 0.06, lit) * mix(1.0, 0.8, low);
    white = mix(white, vec3(0.1, 0.115, 0.135) + 0.2 * lit, gloom);
    // Thin edges let the sun through.
    white += sunlight() * pow(max(0.0, dot(look, sun)), 24.0) * (1.0 - cloud) * 0.5;
    sky = mix(sky, mix(white, skyAt(look), exp(-look.y * 11.0) * 0.75), cloud * smoothstep(0.004, 0.09, look.y));
  }
  colour = shown(sky);
}`;

const SWELL = `
uniform vec4 waves[${WAVES}]; // the way it runs, how many crests to a length, and its height
uniform float phases[${WAVES}];
`;
/** A fan of rings round the eye, close together nearby and far apart at the horizon. */
export const SEA_VERTEX = `${COMMON}
${PLACED}
${SWELL}
in vec3 corner;
uniform vec2 fan; // the middle and half the width of the fan
uniform vec2 rings; // the nearest, and how fast they grow
out vec3 at;
out vec2 flat_;
void main() {
  float far = rings.x * pow(rings.y, corner.y);
  float turn = fan.x + corner.x * fan.y;
  vec2 spot = eye.xz + vec2(sin(turn), -cos(turn)) * far;
  flat_ = spot;
  float gap = max(far * (rings.y - 1.0), far * fan.y * corner.z);
  at = vec3(spot.x, 0.0, spot.y);
  for (int i = 0; i < ${WAVES}; i++) {
    vec4 w = waves[i];
    float keep = 1.0 - smoothstep(0.12, 0.34, gap * w.z / 6.2831853);
    float a = w.z * dot(w.xy, spot) + phases[i];
    at.y += w.w * keep * sin(a);
    at.xz += w.xy * w.w * keep * 0.8 * cos(a);
  }
  at.y -= drop(spot);
  gl_Position = placed(at);
}`;
export const SEA = `${COMMON}
${SWELL}
${SHADE}
in vec3 at;
in vec2 flat_;
uniform sampler2D ripples;
uniform sampler2D ground;
uniform bool land;
uniform float wind; // metres a second
uniform vec3 crests; // how uneven the sea is, how high a breaking crest is next to that, and the share of sea that is white
uniform vec2 course; // east and south
uniform float pace;
uniform vec2 rise; // how far the ship has risen, and half her length
uniform vec3 plan; // half her width, how round her bow is, and how wide her stern
out vec4 colour;
${NEARER}
float beam(float along) {
  return along > 0.1 ? plan.x * sqrt(max(0.0, 1.0 - pow((along - 0.1) / 0.9, plan.y))) : plan.x * (1.0 - (1.0 - plan.z) * pow(clamp((-along - 0.2) / 0.8, 0.0, 1.0), 2.0));
}
void main() {
  vec3 look = at - eye;
  float far = length(look);
  look /= far;
  float foot = max(length(dFdx(flat_)), length(dFdy(flat_)));
  float ahead_ = dot(at.xz, course);
  float aside = dot(at.xz, vec2(-course.y, course.x));
  float along = ahead_ / rise.y;
  // Keeps high waves out of her waist.
  if (along > -0.4 && along < 0.65 && abs(aside) < beam(along) * 0.93 && at.y - rise.x > 0.7) discard;

  vec2 slope = vec2(0.0);
  float crest = 0.0;
  float pinch = 0.0;
  float usual = 0.0001;
  for (int i = 0; i < ${WAVES}; i++) {
    vec4 w = waves[i];
    float keep = 1.0 - smoothstep(0.25, 0.9, foot * w.z / 6.2831853);
    float a = w.z * dot(w.xy, flat_) + phases[i];
    slope += w.xy * w.z * w.w * keep * cos(a);
    pinch += w.z * w.w * keep * sin(a);
    usual += pow(w.z * w.w * keep, 2.0) * 0.5;
    crest += w.w * keep * sin(a);
  }
  vec2 moving = flat_ + drift;
  vec2 blown = vec2(time * 0.7, time * 0.45);
  vec3 r1 = texture(ripples, (moving + blown) / 31.0).xyz - 0.5;
  vec3 r2 = texture(ripples, (moving.yx * vec2(1.0, -1.0) - blown * 0.6) / 11.3).xyz - 0.5;
  vec3 r3 = texture(ripples, (moving + blown * 2.0) / 173.0).xyz - 0.5;
  float rough = 0.22 + 0.78 * sqrt(min(1.6, wind / 10.0));
  // Patches of darker and smoother water, where gusts have and have not reached.
  float gusts = 0.65 + 0.7 * layers(moving / 260.0 + time * 0.01);
  vec3 r4 = texture(ripples, (moving.yx + blown * 1.4) / 4.3).xyz - 0.5;
  vec2 fine = (r1.xy * 0.42 + r2.xy * 0.3 + r3.xy * 0.3 + r4.xy * 0.26) * rough * gusts;
  vec3 n = normalize(vec3(-slope.x - fine.x, 1.0, -slope.y - fine.y));

  float shadow = far < 400.0 ? lightAt(at, 0.002) : 1.0;
  // Far water is seen only on the sides of waves that face the eye, so it never becomes a mirror.
  float facing = max(dot(n, -look), 0.03 + 0.1 * rough * smoothstep(40.0, 2500.0, far));
  float mirror = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
  vec3 bounce = reflect(look, n);
  bounce.y = abs(bounce.y) + 0.04 + 0.16 * rough * smoothstep(40.0, 3000.0, far);
  bounce = normalize(bounce);
  vec3 light = sunlight();
  vec3 above_ = skylight();
  vec3 deep = mix(vec3(0.006, 0.038, 0.068), vec3(0.016, 0.033, 0.04), gloom) * (0.5 + 1.1 * max(0.0, sun.y)) * mix(1.0, 0.75, gloom);
  float thin = clamp(crest / crests.x * 0.4 + 0.35, 0.0, 1.0);
  float through = pow(max(0.0, dot(look, normalize(vec3(sun.x, 0.0, sun.z)))), 3.0);
  vec3 water = deep + mix(vec3(0.006, 0.075, 0.075), vec3(0.014, 0.045, 0.043), gloom) * (0.25 + thin * (0.55 + 1.6 * through)) * (0.35 + 0.3 * light.g) * (0.5 + 0.5 * shadow);

  // Shallows over pale sand, and surf where the land begins.
  float foam = 0.0;
  if (land) {
    float miles = realMiles(length(at.xz) / 1852.0);
    float ring = log(miles / 0.4) / log(${FURTHEST}.0 / 0.4) * ${RINGS - 1}.0;
    float spoke = atan(at.x, -at.z) / 6.2831853;
    if (ring < ${RINGS - 1}.0) {
      vec2 spot = vec2(spoke, (max(0.0, ring) + 0.5) / ${RINGS}.0);
      float bed = -textureLod(ground, spot, 0.0).r;
      float bright = exp(-max(0.0, bed) / 7.0) * clear;
      vec3 sand = vec3(0.1, 0.36, 0.34) * (0.25 + 0.26 * light.g);
      water = mix(water, sand, bright * 0.8);
      foam += smoothstep(2.5, 0.0, bed + r3.z * 3.0) * (0.35 + 0.65 * noise(moving / 9.0 + time * 0.4)) * clear * smoothstep(0.5, 1.0, ring);
    }
  }

  vec3 all = mix(water, skyAt(bounce) * (0.8 + 0.2 * shadow), mirror);
  // The sun's path on the water.
  vec3 halfway = normalize(sun - look);
  float gloss = mix(420.0, 46.0, smoothstep(20.0, 1500.0, far));
  float glint = pow(max(0.0, dot(n, halfway)), gloss) * (gloss + 8.0) / 60.0;
  all += light * glint * mirror * 2.4 * shadow * (1.0 - gloom * 0.9);

  // Only the highest crests break, as many as the wind would make. Far off they are an even paleness.
  float froth = 0.5 + r1.z + r2.z * 0.8;
  float lace = smoothstep(0.35, 0.95, froth);
  // A crest breaks when the water in it is flung about too hard, so steepness counts as much as height.
  float high = (crest / crests.x + pinch / sqrt(usual)) * 0.56 + (froth - 0.5) * 0.9;
  float near = smoothstep(2200.0, 300.0, far);
  foam += smoothstep(crests.y - 0.1, crests.y + 0.5, high) * lace * 1.3 * near;
  // What is left behind after a crest has broken.
  foam += min(0.5, crests.z * 7.0) * smoothstep(crests.y - 2.0, crests.y, high + layers(moving * vec2(0.07, 0.09)) - 0.5) * lace * 0.5 * near;
  foam += crests.z * 1.5 * (1.0 - near);
  // A gale draws the foam out into long streaks down the wind.
  vec2 down = waves[2].xy;
  float streak = layers(vec2(dot(moving, down) / 45.0, dot(moving, vec2(-down.y, down.x)) / 3.2));
  foam += smoothstep(11.0, 20.0, wind) * smoothstep(0.5, 0.72, streak) * (0.3 + 0.7 * lace) * 0.55 * smoothstep(1500.0, 150.0, far);
  // The ship's own wake: white at the bow, a spreading V, and a smooth track astern.
  if (pace > 0.0 && far < 1200.0) {
    float back = rise.y - ahead_;
    float side = abs(aside);
    if (back > 0.0) {
      float hull = beam(clamp(along, -1.0, 1.0));
      float edge = abs(along) < 1.0 ? hull : hull * (1.0 + 0.0 * back);
      float arm = 0.6 + back * 0.24;
      float v = smoothstep(0.9 + back * 0.035, 0.0, abs(side - arm - 1.2)) * exp(-back / 46.0);
      float skirt = back < rise.y * 2.0 ? smoothstep(1.5, 0.0, side - edge) * 0.75 : 0.0;
      float trail = back > rise.y * 1.85 ? smoothstep(plan.x * 0.9 + back * 0.03, 1.0, side) * exp(-(back - rise.y * 1.85) / 70.0) : 0.0;
      // Churned water is full of holes.
      float torn = smoothstep(0.38, 0.75, 0.5 + r4.z * 0.9 + r2.z * 0.7 + 0.35 * (layers(moving * 0.8) - 0.5));
      foam += (v * 0.55 + skirt + trail * 0.7) * torn * 1.1 * pace;
    }
  }
  foam = clamp(foam, 0.0, 1.0);
  vec3 froths = light * (0.16 + 0.26 * max(0.0, sun.y)) * shadow + above_ * 0.55;
  all = mix(all, mix(froths, vec3(0.34, 0.37, 0.39), gloom), foam * 0.88);
  colour = shown(hazed(all, at, 46000.0));
}`;

/** Where the corners of the land are. The trees stand on the same ground. */
const GROUND = `
uniform sampler2D ground;
${NEARER}
float raw(int spoke, int ring) {
  return texelFetch(ground, ivec2((spoke + ${SPOKES}) % ${SPOKES}, clamp(ring, 0, ${RINGS - 1})), 0).r;
}
float milesOf(int ring) { return 0.4 * pow(${FURTHEST}.0 / 0.4, float(ring) / ${RINGS - 1}.0); }
vec3 spotOf(int spoke, int ring) {
  float far = drawnMiles(milesOf(ring)) * 1852.0;
  float turn = float(spoke) / ${SPOKES}.0 * 6.2831853;
  float metres = raw(spoke, ring);
  vec2 flat_ = vec2(sin(turn), -cos(turn)) * far;
  // The lowest ground is spread out flat as a beach, and the sea floor falls away from it.
  float tall = metres <= 0.0 ? max(metres, -9.0) - 0.4 : metres < 6.0 ? metres * metres / 6.0 : metres;
  tall *= ${TALLER};
  // Uneven ground, which the measurements are too coarse to hold.
  tall += smoothstep(4.0, 60.0, metres) * min(90.0, metres * 0.28) * (layers(flat_ / 420.0) - 0.45) * 2.0;
  return vec3(flat_.x, tall, flat_.y);
}
`;

/** The land, as a fan of rings round the ship. Each corner looks up its own height. */
export const LAND_VERTEX = `${COMMON}
${PLACED}
${GROUND}
uniform sampler2D tint;
out vec3 at;
out vec3 up;
out vec3 dye;
out float high;
void main() {
  int spoke = gl_VertexID % ${SPOKES};
  int ring = gl_VertexID / ${SPOKES};
  at = spotOf(spoke, ring);
  vec3 across = spotOf(spoke + 1, ring) - spotOf(spoke - 1, ring);
  vec3 along = spotOf(spoke, min(ring + 1, ${RINGS - 1})) - spotOf(spoke, max(ring - 1, 0));
  up = normalize(cross(across, along));
  if (up.y < 0.0) up = -up;
  dye = texelFetch(tint, ivec2(spoke, ring), 0).rgb;
  high = at.y;
  at.y -= drop(at.xz);
  gl_Position = placed(at);
}`;
/** The satellite's colours are of woods from above, and too blue. `wooded` is also in trees.ts. */
const GROWN = `
float wooded(vec3 dye) {
  float green = clamp(((dye.g - dye.r) / max(0.004, dye.g) + 0.02) / 0.2, 0.0, 1.0);
  return green * clamp((0.49 - (dye.r + dye.g + dye.b) / 3.0) / 0.196, 0.0, 1.0);
}
vec3 leaves(vec3 dye) {
  vec3 seen = pow(dye, vec3(2.1));
  return mix(seen * vec3(1.1, 1.0, 0.6), vec3(0.036, 0.056, 0.019), 0.65);
}
`;
export const LAND = `${COMMON}
${GROWN}
precision highp sampler2DArray;
uniform sampler2DArray photos;
uniform float north; // 0 where palms grow, 1 where firs do
in vec3 at;
in vec3 up;
in vec3 dye;
in float high;
out vec4 colour;
/** A photograph's light and dark, without its average colour, at two sizes so that it does not seem to repeat. */
vec3 photo(float which, vec2 p) {
  vec3 mean = textureLod(photos, vec3(0.5, 0.5, which), 9.0).rgb;
  vec3 both = (texture(photos, vec3(p, which)).rgb * 0.62 + texture(photos, vec3(p.yx * 0.19 + 0.37, which)).rgb * 0.38) / mean;
  return mix(vec3(dot(both, vec3(0.3, 0.55, 0.15))), both, 0.3);
}
/** The tops of trees: how near the middle of a crown, and how light that crown is. */
vec2 crown(vec2 p) {
  vec2 cell = floor(p);
  float near = 9.0;
  float pick = 0.0;
  for (int x = -1; x <= 1; x++)
    for (int y = -1; y <= 1; y++) {
      vec2 c = cell + vec2(x, y);
      float one = chance(c);
      vec2 from = c + 0.5 + 0.7 * (vec2(one, chance(c + 31.7)) - 0.5) - p;
      float d = dot(from, from);
      if (d < near) { near = d; pick = one; }
    }
  return vec2(clamp(1.0 - near * 1.5, 0.0, 1.0), pick);
}
void main() {
  vec3 n = normalize(up);
  float steep = smoothstep(0.82, 0.58, n.y);
  float far = length(at - eye);
  // Gullies and ridges finer than the measurements.
  vec2 wide = vec2(at.x + high * 0.7, at.z - high * 0.7);
  for (int i = 0; i < 2; i++) {
    float size = i == 0 ? 210.0 : 55.0;
    float here = layers(wide / size);
    vec2 bump = vec2(layers((wide + vec2(size * 0.12, 0.0)) / size), layers((wide + vec2(0.0, size * 0.12)) / size)) - here;
    n.xz -= bump * 3.0 * smoothstep(size * 260.0, size * 40.0, far) * smoothstep(6.0, 50.0, high);
  }
  n = normalize(n);
  float patches = layers(at.xz / 130.0);
  float broad = layers(at.xz / 900.0 + 7.0);
  float woods = wooded(dye);
  vec3 seen = pow(dye, vec3(2.1)) * 1.2;

  // Open ground: grass where it is green, and stones and moor where it is not.
  vec3 open_ = seen * mix(photo(2.0, at.xz / 70.0), photo(1.0, at.xz / 90.0), smoothstep(0.35, 0.55, patches + woods * 0.3));
  open_ *= 0.75 + 0.5 * broad;
  // Woods: single crowns nearby, and only light and dark masses far off.
  float out_ = length(at.xz);
  vec2 tops = crown(vec2(atan(at.x, -at.z) * out_, out_ + high) / 12.0);
  float single = smoothstep(9000.0, 2500.0, far);
  vec3 leafy = leaves(dye) * mix(1.0, (0.35 + 0.85 * tops.x) * (0.75 + 0.5 * tops.y), single) * (0.6 + 0.8 * patches) * (0.75 + 0.5 * broad);
  float edge = smoothstep(0.1, 0.5, woods + (patches - 0.48) * 0.9);
  vec3 base = mix(open_, leafy, edge);
  // Cliffs are seen from the side.
  vec3 side = abs(n.x) > abs(n.z) ? vec3(at.z, high, 0.0) : vec3(at.x, high, 0.0);
  vec3 stone = mix(vec3(0.2, 0.165, 0.125), vec3(0.15, 0.145, 0.14), north) * photo(3.0, side.xy / 55.0);
  float bare = steep * (1.0 - 0.75 * edge) + steep * smoothstep(16.0, 4.0, high);
  base = mix(base, stone, clamp(bare + (patches - 0.5) * steep, 0.0, 1.0));
  // The lowest strip is beach, darker where the sea has wet it.
  vec3 sand = mix(vec3(0.6, 0.51, 0.37), vec3(0.3, 0.265, 0.21), north) * photo(0.0, at.xz / 24.0);
  sand *= mix(0.5, 1.0, smoothstep(0.1, 0.9, high));
  base = mix(base, sand, smoothstep(2.4, 1.5, high + (patches - 0.5) * 1.2) * (1.0 - steep * 0.8));

  float lit = max(0.0, dot(n, sun));
  vec3 all = base * (sunlight() * lit * 0.95 + skylight() * (0.55 + 0.45 * n.y));
  vec3 level = normalize(vec3(at.x - eye.x, 0.0, at.z - eye.z));
  colour = shown(mix(skyAt(level), hazed(all, at, 34000.0), clear));
}`;

/** Trees near the shore, each a flat picture turned to face the eye. */
export const TREE_VERTEX = `${COMMON}
${PLACED}
${GROUND}
uniform sampler2D tint;
in vec3 corner;
in vec4 tree; // spoke, ring, height and which picture
out vec2 on;
out vec3 at;
out vec3 dye;
out vec3 round;
out float pick;
void main() {
  ivec2 cell = ivec2(tree.xy);
  vec2 part = tree.xy - vec2(cell);
  // The same two triangles as the ground.
  vec3 b = spotOf(cell.x + 1, cell.y);
  vec3 c = spotOf(cell.x, cell.y + 1);
  vec3 foot;
  if (part.x + part.y < 1.0) {
    vec3 a = spotOf(cell.x, cell.y);
    foot = a + (b - a) * part.x + (c - a) * part.y;
  } else {
    vec3 d = spotOf(cell.x + 1, cell.y + 1);
    foot = d + (c - d) * (1.0 - part.x) + (b - d) * (1.0 - part.y);
  }
  pick = chance(tree.xy * 3.1);
  dye = texelFetch(tint, cell, 0).rgb;
  // Trees do not stand in the sea or on the sand.
  float tall = foot.y < 1.6 ? 0.0 : tree.z * ${TALLER};
  vec3 to = normalize(vec3(foot.x - eye.x, 0.0, foot.z - eye.z));
  vec3 beside = vec3(-to.z, 0.0, to.x);
  at = foot + beside * corner.x * tall * (0.42 + 0.22 * fract(pick * 13.0)) + vec3(0.0, corner.y * tall - 0.1 * tall, 0.0);
  at.y -= drop(foot.xz);
  round = beside * corner.x * 0.9 + vec3(0.0, corner.y * 1.3 - 0.2, 0.0) - to * 0.55;
  float which = floor(tree.w + 0.5);
  float flip = pick > 0.5 ? 1.0 : -1.0;
  on = vec2((mod(which, ${SHAPES}.0) + 0.5 + corner.x * flip * 0.49) / ${SHAPES}.0, (floor(which / ${SHAPES}.0) + 1.0 - corner.y * 0.985) / ${KINDS.length}.0);
  gl_Position = placed(at);
}`;
export const TREE_LIT = `${COMMON}
${GROWN}
uniform sampler2D pictures;
uniform float solid; // the least that counts as leaf
in vec2 on;
in vec3 at;
in vec3 dye;
in vec3 round;
in float pick;
out vec4 colour;
void main() {
  vec4 leaf = texture(pictures, on);
  if (leaf.a < solid) discard;
  leaf.rgb /= leaf.a;
  vec3 base = mix(leaves(dye) * (0.75 + 0.6 * pick) * mix(vec3(1.0), vec3(1.25, 1.1, 0.8), fract(pick * 7.0)), vec3(0.13, 0.1, 0.07), leaf.b);
  // From far off, woods are an even mass and single trees are hard to pick out.
  float even = 0.25 + 0.5 * smoothstep(1200.0, 6000.0, length(at - eye));
  float lit = mix(max(0.0, dot(normalize(round), sun)), 0.55, even);
  float open_ = mix(leaf.r, 0.5, even);
  vec3 all = base * (sunlight() * lit * (0.3 + 1.0 * open_) + skylight() * (0.25 + 0.75 * open_));
  vec3 level = normalize(vec3(at.x - eye.x, 0.0, at.z - eye.z));
  colour = vec4(shown(mix(skyAt(level), hazed(all, at, 34000.0), clear)).rgb, min(1.0, leaf.a * 1.35));
}`;

export const SHIP_VERTEX = `${COMMON}
${PLACED}
in vec3 corner;
in vec3 faced;
in vec3 dyed;
in vec3 grained;
uniform mat3 hull;
uniform float rises;
uniform mat4 lamp;
uniform bool casting;
out vec3 at;
out vec3 up;
out vec3 dye;
out vec3 grain;
out vec3 aboard;
void main() {
  vec3 spot = corner;
  // Cloth shivers a little.
  if (grained.z > 2.5) spot += faced * 0.05 * sin(time * 5.0 + corner.y * 1.7 + corner.z * 2.1);
  at = hull * spot + vec3(0.0, rises, 0.0);
  aboard = corner;
  up = hull * faced;
  dye = dyed;
  grain = grained;
  gl_Position = casting ? lamp * vec4(at, 1.0) : placed(at);
}`;
export const SHIP = `${COMMON}
${SHADE}
in vec3 at;
in vec3 up;
in vec3 dye;
in vec3 grain;
in vec3 aboard;
out vec4 colour;
void main() {
  vec3 look = normalize(at - eye);
  vec3 n = normalize(up);
  if (dot(n, look) > 0.0) n = -n;
  vec3 base = dye;
  float made = floor(grain.z + 0.5);
  float fine = clamp(1.0 - fwidth(grain.x) * 1.6, 0.0, 1.0);
  if (made == 1.0 || made == 2.0) {
    float seam = smoothstep(0.1, 0.0, abs(fract(grain.x) - 0.5) - 0.4);
    float plank = floor(grain.x);
    base *= 1.0 + fine * (0.3 * chance(vec2(plank, floor(grain.y / 3.0 + plank * 0.37))) - 0.15);
    base *= 1.0 + 0.3 * fine * (noise(vec2(grain.x * 6.0, grain.y * 0.9)) - 0.5);
    base *= mix(1.0, 0.55 + 0.45 * seam, fine);
  }
  if (made == 3.0) {
    float seam = smoothstep(0.03, 0.06, abs(fract(grain.x) - 0.5));
    base *= mix(1.0, 0.84 + 0.16 * seam, fine) * (0.9 + 0.2 * noise(grain.xy * 1.3));
  }
  float shadow = lightAt(at + n * 0.06, 0.0012);
  float lit = max(0.0, dot(n, sun)) * shadow;
  if (made == 3.0) {
    // Sunlight shows through a sail from behind.
    lit = max(lit, 0.42 * max(0.0, dot(-n, sun)));
  }
  vec3 sky = skylight();
  vec3 round = mix(vec3(0.07, 0.085, 0.085) + sky * 0.25, sky * 1.15 + 0.04, 0.5 + 0.5 * n.y) * (made == 3.0 ? 1.15 : 1.0);
  // Less sky reaches the waist between the raised ends.
  float sunk = made != 3.0 && abs(aboard.z) < 3.3 && aboard.y > 0.8 && aboard.y < 3.4 ? 0.72 : 1.0;
  vec3 all = base * (sunlight() * lit * 0.85 + round * sunk);
  float wet = smoothstep(1.3, 0.2, at.y) * step(made, 1.5);
  all = mix(all, all * 0.55 + skyAt(reflect(look, n)) * 0.07, wet);
  colour = shown(hazed(all, at, 46000.0));
}`;
/** Only the depth matters. */
export const CASTING = `#version 300 es
precision mediump float;
out vec4 colour;
void main() { colour = vec4(1.0); }`;

export const RAIN = `${COMMON}
uniform float wet;
in vec3 way;
out vec4 colour;
void main() {
  float sum = 0.0;
  for (int i = 0; i < 3; i++) {
    float near = 1.0 + float(i) * 0.8;
    vec2 at = vec2(atan(way.x, -way.z) * 26.0 * near + way.y * 2.0, way.y * 2.2 * near + time * (3.4 - float(i) * 0.5));
    float column = floor(at.x * 6.0);
    float drop_ = fract(at.y + chance(vec2(column, float(i) * 7.0)) * 9.0);
    sum += smoothstep(0.9, 1.0, drop_) * step(0.55, chance(vec2(column, floor(at.y) + 3.0))) * smoothstep(0.5, 0.1, abs(fract(at.x * 6.0) - 0.5));
  }
  float thick = clamp(sum, 0.0, 1.0) * 0.16 * wet;
  colour = vec4(vec3(0.6, 0.66, 0.72) * thick, thick);
}`;
