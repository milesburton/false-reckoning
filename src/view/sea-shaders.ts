import { FURTHEST, RINGS, SPOKES } from '../sim/outlook.ts';
import { CHOPS, TILES } from './chop.ts';
import { BONE_COUNT } from './crew.ts';
import { BRIGHTEST, SKY_BEND } from './skies.ts';
import { KINDS, SHAPES } from './trees.ts';
import { WAVES } from './waves.ts';

/** A beach is drawn about as far off as it is, but a coast many miles away at half the distance, or it would be a thin line. */
const NEARER = `
float drawnMiles(float miles) { return miles * (0.5 + 1.5 / (3.0 + miles)); }
float realMiles(float drawn) { return drawn - 3.0 + sqrt((drawn - 3.0) * (drawn - 3.0) + 6.0 * drawn); }
`;
/** Heights are a little more than life. */
const TALLER = '1.4';

/** Ice and ships on the water that it must mirror. */
export const FLOATS = 6;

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
uniform sampler2D skyA;
uniform sampler2D skyB;
uniform vec3 turned; // how far round each photograph is turned, and how much of the second shows
uniform vec3 sunlit; // what the sun gives a surface that faces it
uniform float wide_open; // how far the eye has opened for a dull day
uniform vec3 skylit; // what the whole sky gives level ground
uniform float cover;
uniform float clear; // 0 while land is hidden in haze
uniform float time;
uniform vec2 drift;
uniform float murk; // how much light a metre of fog or rain takes away
uniform vec3 fogged; // the colour of the fog itself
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
vec3 sunlight() { return sunlit; }
/** Light from the whole sky at once. */
vec3 skylight() { return skylit; }
vec3 photographed(sampler2D sky, float at, float up, float blur) {
  vec3 c = textureLod(sky, vec2(at, up), blur).rgb;
  return c * c * ${BRIGHTEST}.0;
}
/** The sky in a direction, from the photographs. Each step of blur doubles how much of it is averaged. */
vec3 skyAt(vec3 way, float blur) {
  float up = 1.0 - pow(clamp(asin(clamp(way.y, 0.0, 1.0)) / 1.5707963, 0.0, 1.0), ${SKY_BEND});
  float round_ = atan(way.x, -way.z) / 6.2831853;
  vec3 first = photographed(skyA, round_ + turned.x, up, blur);
  vec3 sky = turned.z <= 0.0 ? first : mix(first, photographed(skyB, round_ + turned.y, up, blur), turned.z);
  // Fog lies in a layer, so more of it is in the way near the horizon than overhead.
  return mix(fogged, sky, exp(-murk * 170.0 / (max(way.y, 0.0) + 0.02)));
}
vec3 skyAt(vec3 way) { return skyAt(way, 6.0); }
vec3 hazed(vec3 colour, vec3 at, float reach) {
  vec3 way = at - eye;
  float far = length(way);
  vec3 level = normalize(vec3(way.x, max(way.y, 0.0) * 0.5, way.z));
  float through = exp(-pow(far / mix(reach, reach * 0.12, gloom), 1.25) - murk * far);
  return mix(skyAt(level), colour, through);
}
/** Bright light rolls off towards white, as film does. */
vec4 shown(vec3 c) {
  c *= wide_open;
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
  // The lamp lights only so much round the ship, and its edge must not show.
  vec2 side = abs(p.xy - 0.5) * 2.0;
  float edge = max(max(side.x, side.y), abs(p.z - 0.5) * 2.0);
  if (edge >= 1.0) return 1.0;
  float sum = 0.0;
  for (int i = 0; i < 4; i++)
    sum += texture(shadows, vec3(p.xy + (vec2(i & 1, i >> 1) - 0.5) * 0.0011, p.z - lift));
  return mix(sum * 0.25, 1.0, smoothstep(0.8, 1.0, edge));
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
  vec3 sky = skyAt(look, 0.0);
  float near = max(0.0, dot(look, sun));
  sky += sunlit * exp(-murk * 170.0 / (sun.y + 0.02)) * (4.0 * smoothstep(0.99985, 0.99997, near) + 0.05 * pow(near, 400.0));
  colour = shown(sky);
}`;

/** Draws the small waves into a square: their slopes, and the squares of those, so that far off they still count as rough. */
export const CHOP_VERTEX = `#version 300 es
in vec3 corner;
out vec2 on;
void main() {
  on = corner.xy * 0.5 + 0.5;
  gl_Position = vec4(corner.xy, 0.0, 1.0);
}`;
export const CHOP = `#version 300 es
precision highp float;
uniform vec4 chops[${CHOPS}];
in vec2 on;
out vec4 slope;
void main() {
  vec2 s = vec2(0.0);
  for (int i = 0; i < ${CHOPS}; i++) {
    vec4 w = chops[i];
    float a = 6.2831853 * dot(w.xy, on) + w.z;
    // Crests are sharper than hollows.
    s += normalize(w.xy) * w.w * (cos(a) + 0.25 * sin(2.0 * a));
  }
  slope = vec4(s, s * s);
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
uniform sampler2D lace;
uniform sampler2D chopA;
uniform sampler2D chopB;
uniform sampler2D ground;
uniform bool land;
uniform float wind; // metres a second
uniform vec3 crests; // how uneven the sea is, how high a breaking crest is next to that, and the share of sea that is white
uniform vec2 course; // east and south
uniform float pace;
uniform vec2 rise; // how far the ship has risen, and half her length
uniform vec3 plan; // half her width, how round her bow is, and how wide her stern
uniform int floatCount;
uniform vec4 floats[${FLOATS}]; // east, south, metres from the middle to the edge, and metres high
uniform vec4 floated[${FLOATS}]; // the colour it is in the water, and 1 for ice
uniform float weed;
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
  // Waves too far off to be seen one by one still make the water rough.
  float unseen = 0.0;
  for (int i = 0; i < ${WAVES}; i++) {
    vec4 w = waves[i];
    float keep = 1.0 - smoothstep(0.25, 0.9, foot * w.z / 6.2831853);
    float a = w.z * dot(w.xy, flat_) + phases[i];
    float steep = w.z * w.w;
    slope += w.xy * steep * keep * cos(a);
    pinch += steep * keep * sin(a);
    usual += pow(steep * keep, 2.0) * 0.5;
    unseen += steep * steep * 0.5 * (1.0 - keep * keep);
    crest += w.w * keep * sin(a);
  }
  vec2 moving = flat_ + drift;
  // Gusts ruffle some patches more than others, which also hides that the small waves repeat.
  float gusts = 0.72 + 0.62 * layers(moving / 140.0 + time * 0.012);
  vec4 a1 = texture(chopA, moving / ${TILES[0].size}.0);
  vec2 over = mat2(0.8, 0.6, -0.6, 0.8) * moving;
  vec4 b1 = texture(chopB, over / ${TILES[1].size});
  vec2 fine = (a1.xy + b1.xy * mat2(0.8, 0.6, -0.6, 0.8)) * gusts;
  float rough2 = (dot(a1.zw - a1.xy * a1.xy, vec2(0.5)) + dot(b1.zw - b1.xy * b1.xy, vec2(0.5))) * gusts * gusts + unseen * 0.5;
  rough2 = max(rough2, 0.00012);
  float rough = sqrt(rough2);
  vec2 s = slope + fine;
  vec3 n = normalize(vec3(-s.x, 1.0, -s.y));

  float shadow = far < 400.0 ? lightAt(at, 0.002) : 1.0;
  vec3 light = sunlight() * shadow;
  vec3 falls = light * max(0.0, sun.y) + skylight() * mix(0.6, 1.0, shadow);

  // How much is mirror and how much is window, averaged over the slopes in one pixel (after Bruneton and others, 2010).
  float facing = clamp(dot(n, -look), 0.0, 1.0);
  float mirror = 0.02 + 0.98 * pow(1.0 - facing, 5.0 * exp(-2.69 * rough)) / (1.0 + 22.7 * pow(rough, 1.5));
  vec3 bounce = reflect(look, n);
  // Slopes that face away are hidden behind those that do not, so rough water mirrors higher sky.
  bounce.y = abs(bounce.y) + rough * (1.0 - facing) * 1.3;
  bounce = normalize(bounce);
  vec3 mirrored = skyAt(bounce, log2(1.0 + 2200.0 * rough));
  // The ship in the water.
  if (far < 400.0) {
    vec2 side = vec2(-course.y, course.x);
    float across = dot(bounce.xz, side);
    float t = -aside / (abs(across) < 0.001 ? 0.001 : across);
    vec3 hit = at + bounce * t;
    float place = dot(hit.xz, course) / rise.y;
    // Small waves break up the edges of what they mirror.
    place += (fine.x + fine.y) * 1.1;
    float soft = 0.16 + rough * 1.6;
    float in_ = t > 0.0 ? smoothstep(1.0 + soft, 1.0 - soft, abs(place)) : 0.0;
    float up = hit.y - rise.x;
    mirrored = mix(mirrored, falls * vec3(0.07, 0.05, 0.035), in_ * smoothstep(3.4 + soft * 8.0, 2.6 - soft * 8.0, up));
    mirrored = mix(mirrored, falls * vec3(0.42, 0.39, 0.33), 0.45 * in_ * smoothstep(0.75, 0.55, abs(place)) * smoothstep(3.0, 5.0, up) * smoothstep(15.0, 11.0, up));
  }

  float melt = 0.0;
  float surf_ = 0.0;
  for (int i = 0; i < floatCount; i++) {
    vec4 f = floats[i];
    vec2 to = f.xy - at.xz;
    float gap_ = length(to);
    float away = dot(to, normalize(bounce.xz));
    if (away > 0.0 && gap_ < f.w * 14.0 + f.z) {
      float beside = abs(dot(to, vec2(-bounce.z, bounce.x)) / length(bounce.xz)) + (fine.x - fine.y) * away * 0.5;
      float up = bounce.y / max(0.001, length(bounce.xz)) * away;
      float soft = 0.12 + rough * 1.5;
      float wide_ = f.z * (1.0 - 0.45 * clamp(up / f.w, 0.0, 1.0));
      float seen = smoothstep(1.0 + soft, 1.0 - soft, beside / wide_) * smoothstep(1.0 + soft, 1.0 - soft, up / f.w);
      mirrored = mix(mirrored, hazed(floated[i].rgb * falls, vec3(f.x, 0.0, f.y), 46000.0), seen * 0.85);
    }
    float shore = gap_ / f.z;
    melt = max(melt, floated[i].w * smoothstep(1.55, 0.8, shore));
    surf_ = max(surf_, smoothstep(f.z * 0.22 + 2.5, 0.0, abs(gap_ - f.z * 0.95)) * (0.25 + 0.75 * floated[i].w));
  }

  // Light that comes back up out of deep, clear water, and through the thin tops of waves.
  vec3 deep = mix(vec3(0.0035, 0.0165, 0.031), vec3(0.008, 0.02, 0.025), gloom);
  float lifted = clamp(crest / crests.x * 0.35 + 0.2, 0.0, 1.0);
  float through = pow(max(0.0, dot(look, normalize(vec3(sun.x, 0.0, sun.z)))), 3.0);
  vec3 water = deep * falls + vec3(0.004, 0.022, 0.02) * lifted * (falls * 0.45 + light * through * 0.9) * smoothstep(0.05, 0.3, length(s));

  // Ice goes on down under the water, and shines up through it.
  water = mix(water, vec3(0.03, 0.21, 0.24) * falls, melt * 0.75);

  // Shallows over pale sand, and surf where the land begins.
  float foam = surf_ * (0.25 + 0.75 * noise(moving / 5.0 + time * 0.3)) * smoothstep(1.0, 9.0, wind);
  float holes = texture(lace, moving / 7.3).r * 0.6 + texture(lace, over / 2.9).r * 0.4;
  if (land) {
    float miles = realMiles(length(at.xz) / 1852.0);
    float ring = log(miles / 0.4) / log(${FURTHEST}.0 / 0.4) * ${RINGS - 1}.0;
    float spoke = atan(at.x, -at.z) / 6.2831853;
    if (ring < ${RINGS - 1}.0) {
      vec2 spot = vec2(spoke, (max(0.0, ring) + 0.5) / ${RINGS}.0);
      float bed = -textureLod(ground, spot, 0.0).r;
      float bright = exp(-max(0.0, bed) / 7.0) * clear;
      water = mix(water, vec3(0.05, 0.2, 0.19) * falls, bright * 0.8);
      foam += smoothstep(2.5, 0.0, bed + (noise(moving / 23.0) - 0.5) * 2.0) * (0.35 + 0.65 * noise(moving / 9.0 + time * 0.4)) * clear * smoothstep(0.5, 1.0, ring);
    }
  }
  vec3 all = water * (1.0 - mirror) + mirrored * mirror;
  // The sun's glitter: the share of slopes that throw it at the eye.
  vec3 halfway = normalize(sun - look);
  vec2 wanted = -halfway.xz / halfway.y;
  float spread2 = rough2 + 0.0006;
  float share = exp(-dot(wanted - s, wanted - s) / (2.0 * spread2)) / (6.2831853 * spread2);
  float glass = 0.02 + 0.98 * pow(1.0 - clamp(dot(halfway, -look), 0.0, 1.0), 5.0);
  all += min(vec3(14.0), light * 3.1416 * glass * share / (4.0 * max(0.08, facing) * pow(halfway.y, 4.0)));

  // Only the highest and steepest crests break, as many as the wind would make. Far off they are an even paleness.
  float near = smoothstep(2200.0, 300.0, far);
  float high = (crest / crests.x + pinch / sqrt(usual)) * 0.56 + (layers(moving / 3.0) - 0.5) * 1.6;
  foam += smoothstep(crests.y - 0.15, crests.y + 0.75, high) * near * mix(1.0, 0.35, smoothstep(80.0, 500.0, far));
  // What is left behind after a crest has broken.
  foam += min(0.34, crests.z * 7.0) * smoothstep(crests.y - 2.2, crests.y, high) * near;
  foam += crests.z * 1.5 * (1.0 - near);
  // A gale draws the foam out into long streaks down the wind.
  vec2 down = waves[2].xy;
  float streak = layers(vec2(dot(moving, down) / 45.0, dot(moving, vec2(-down.y, down.x)) / 3.2));
  foam += smoothstep(11.0, 20.0, wind) * smoothstep(0.5, 0.72, streak) * 0.42 * smoothstep(1500.0, 150.0, far);
  // The ship's own wake: white at the bow, a spreading V, and a smooth track astern.
  if (pace > 0.0 && far < 1200.0) {
    float back = rise.y - ahead_;
    float out_ = abs(aside);
    if (back > 0.0) {
      float wall = beam(clamp(along, -1.0, 1.0));
      float arm = 0.6 + back * 0.24;
      float v = smoothstep(1.1 + back * 0.035, 0.0, abs(out_ - arm - 1.2)) * exp(-back / 30.0);
      float skirt = back < rise.y * 2.0 ? smoothstep(1.1, 0.0, out_ - wall) : 0.0;
      float trail = back > rise.y * 1.85 ? smoothstep(plan.x * 0.9 + back * 0.03, 0.4, out_) * exp(-(back - rise.y * 1.85) / 45.0) : 0.0;
      foam += (v * 0.4 + skirt * 0.62 + trail * 0.62) * (0.55 + 0.9 * layers(moving * 0.6)) * pace;
    }
  }
  foam = clamp(foam, 0.0, 1.0);
  // Floating weed gathers in long lines down the wind, and lies in rafts where there is most.
  if (weed > 0.0 && far < 3000.0) {
    vec2 lined = vec2(dot(moving, down) / 95.0, dot(moving, vec2(-down.y, down.x)) / 17.0);
    float raft = layers(lined) * 0.62 + layers(moving / 7.0 + 31.0) * 0.38;
    float thick = smoothstep(0.73 - 0.25 * weed, 0.79 - 0.25 * weed, raft);
    float sprigs = texture(lace, moving / 1.9).r * 0.55 + texture(lace, over / 0.83).r * 0.45;
    float close_ = smoothstep(160.0, 30.0, far);
    float here = thick * mix(0.72, smoothstep(0.3, 0.52, sprigs + thick * 0.16), close_) * (1.0 - foam * 0.7);
    vec3 plant = mix(vec3(0.19, 0.105, 0.022), vec3(0.36, 0.235, 0.05), sprigs) * (0.6 + 0.7 * noise(moving * 1.7));
    all = mix(all, plant * falls * 1.1 + mirrored * 0.02, here * 0.92);
  }
  // Thin foam is lace, and thick foam is white nearly all over. Far off only its average is seen.
  float torn = smoothstep(1.0 - foam, 1.25 - foam * 0.75, holes + 0.12);
  float white = mix(torn, foam, smoothstep(60.0, 500.0, far)) * smoothstep(0.0, 0.08, foam);
  all = mix(all, falls * (0.62 + 0.25 * holes), white * 0.9);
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

const body = (bends: boolean) => `${COMMON}
${PLACED}
in vec3 corner;
in vec3 faced;
in vec3 dyed;
in vec3 grained;
${
  bends
    ? `in vec3 bone;
uniform vec4 bones[${BONE_COUNT * 3}];
uniform vec3 garb[5];`
    : ''
}
uniform mat3 hull;
uniform vec3 stands; // where its middle is
uniform vec3 flaps; // how far on a wing or a tail is in its beat, how far it goes, and 1 for a wing or 2 for a tail
uniform mat4 lamp;
uniform bool casting;
out vec3 at;
out vec3 up;
out vec3 dye;
out vec3 grain;
out vec3 aboard;
void main() {
  vec3 spot = corner;
  vec3 way = faced;
  dye = dyed;
${
  bends
    ? `
  int a = int(bone.x + 0.5) * 3;
  int b = int(bone.y + 0.5) * 3;
  float part = bone.z / 255.0;
  vec4 from = vec4(corner, 1.0);
  spot = vec3(dot(bones[a], from), dot(bones[a + 1], from), dot(bones[a + 2], from)) * part
    + vec3(dot(bones[b], from), dot(bones[b + 1], from), dot(bones[b + 2], from)) * (1.0 - part);
  way = vec3(dot(bones[a].xyz, faced), dot(bones[a + 1].xyz, faced), dot(bones[a + 2].xyz, faced)) * part
    + vec3(dot(bones[b].xyz, faced), dot(bones[b + 1].xyz, faced), dot(bones[b + 2].xyz, faced)) * (1.0 - part);
  dye = garb[int(dyed.x + 0.5)];`
    : `
  // Cloth shivers a little.
  if (grained.z > 2.5 && grained.z < 3.5) spot += faced * 0.05 * sin(time * 5.0 + corner.y * 1.7 + corner.z * 2.1);
  if (flaps.z > 1.5) {
    // A tail beats up and down, more towards its end.
    float back = max(0.0, 1.5 - corner.x);
    spot.y += flaps.y * back * back * 0.012 * sin(flaps.x - back * 0.35);
  } else if (flaps.z > 0.5) {
    // A wing bends at the wrist, and its tip comes after the rest.
    float out_ = abs(corner.z);
    float turn = flaps.y * sin(flaps.x) * smoothstep(0.04, 0.14, out_);
    float tip = flaps.y * 0.9 * sin(flaps.x - 0.9) * smoothstep(0.25, 0.5, out_);
    spot.y += sin(turn) * out_ + sin(tip) * max(0.0, out_ - 0.28);
    spot.z *= cos(turn);
  }`
}
  at = hull * spot + stands;
  if (!casting) at.y -= drop(at.xz);
  aboard = corner;
  up = hull * way;
  grain = grained;
  gl_Position = casting ? lamp * vec4(at, 1.0) : placed(at);
}`;
export const SHIP_VERTEX = body(false);
/** People, whose arms and legs bend. */
export const CREW_VERTEX = body(true);
export const SHIP = `${COMMON}
${SHADE}
precision highp sampler2DArray;
uniform sampler2DArray photos;
uniform sampler2DArray art; // the pictures that came with a model
in vec3 at;
in vec3 up;
in vec3 dye;
in vec3 grain;
in vec3 aboard;
out vec4 colour;
/** A photograph's colours with its average taken out. */
vec3 worn(float which, vec2 p) {
  vec3 seen = texture(photos, vec3(p, which)).rgb / textureLod(photos, vec3(0.5, 0.5, which), 9.0).rgb;
  return mix(vec3(dot(seen, vec3(0.3, 0.55, 0.15))), seen, 0.5);
}
/** Turns a surface as if its light parts stood proud of its dark ones (after Mikkelsen, 2010). */
vec3 raised(vec3 n, float high) {
  vec3 across = dFdx(at);
  vec3 down = dFdy(at);
  vec3 r1 = cross(down, n);
  vec3 r2 = cross(n, across);
  float flat_ = dot(across, r1);
  vec3 rises = sign(flat_) * (dFdx(high) * r1 + dFdy(high) * r2);
  return normalize(abs(flat_) * n - rises);
}
void main() {
  vec3 look = normalize(at - eye);
  float far = length(at - eye);
  vec3 n = normalize(up);
  if (dot(n, look) > 0.0) n = -n;
  vec3 base = dye;
  float made = floor(grain.z + 0.5);
  float fine = clamp(1.0 - fwidth(grain.x) * 1.6, 0.0, 1.0);
  float height = 0.0;
  float shine = 0.12;
  if (made == 1.0 || made == 2.0) {
    float plank = floor(grain.x);
    // Each plank is cut from another part of the tree, and ends somewhere along the hull.
    float joint = grain.y / 4.3 + chance(vec2(plank, 3.0));
    float piece = chance(vec2(plank, floor(joint)));
    vec3 wood = worn(4.0, vec2(grain.x * 0.21 + piece * 5.0, grain.y * 0.42 + piece * 9.0));
    base *= mix(vec3(1.0), wood, 0.85) * (0.78 + 0.44 * piece);
    float edge = abs(fract(grain.x) - 0.5);
    float end = abs(fract(joint) - 0.5) * 4.3;
    float seam = smoothstep(0.5, 0.44, edge) * smoothstep(2.15, 2.12, end);
    base *= mix(1.0, 0.25 + 0.75 * seam, fine);
    // Heads of the nails that hold each plank.
    vec2 nail = vec2((edge - 0.3) * 0.22, (fract(grain.y / 0.8) - 0.5) * 0.8);
    base *= mix(1.0, 0.6 + 0.4 * smoothstep(0.008, 0.016, length(nail)), fine * smoothstep(30.0, 12.0, far));
    height = (wood.g * 0.006 + seam * 0.012) * fine;
    // Salt, and dark runs of wet from the rail.
    float runs = layers(vec2(aboard.x * 3.1, aboard.y * 0.35));
    if (made == 1.0) base *= 0.62 + 0.75 * runs;
    else base *= 0.75 + 0.5 * layers(aboard.xz * 1.7);
  } else if (made == 3.0) {
    vec3 weave = worn(5.0, grain.xy * 1.6);
    float seam = smoothstep(0.02, 0.05, abs(fract(grain.x) - 0.5));
    base *= mix(vec3(1.0), weave, 0.35 * smoothstep(70.0, 20.0, far));
    base *= mix(1.0, 0.72 + 0.28 * seam, fine) * (0.72 + 0.56 * layers(grain.xy * vec2(0.9, 0.35)));
    // Creases that run from the corners.
    // A model's own cloth is seen from closer.
    height = 0.05 * layers(vec2(grain.x * 0.9 + grain.y * 0.25, grain.y * 0.3)) + 0.006 * seam;
    shine = 0.0;
  } else if (made >= 10.0) {
    vec3 seen = texture(art, vec3(grain.xy, made - 10.0)).rgb;
    base = seen * dye;
    height = dot(seen, vec3(0.3, 0.55, 0.15)) * 0.03 * smoothstep(60.0, 15.0, far);
    shine = 0.08;
  } else if (made == 4.0) {
    // Ice: flat broken faces, snow on top, and old melted bands. Grain is metres round it, and up.
    vec3 broken = normalize(cross(dFdx(at), dFdy(at)));
    if (dot(broken, look) > 0.0) broken = -broken;
    n = normalize(mix(n, broken, 0.35));
    float runnel = layers(vec2(grain.x * 0.35, grain.y * 0.07));
    float band = smoothstep(0.52, 0.66, noise(vec2(grain.y * 0.22 + grain.x * 0.03 + layers(grain.xy * 0.05) * 2.0, 3.0)));
    float snow = smoothstep(0.5, 0.8, n.y + (layers(aboard.xz * 0.3) - 0.5) * 0.5);
    vec3 firn = mix(vec3(0.62, 0.7, 0.745), vec3(0.79, 0.84, 0.865), runnel);
    base = mix(mix(firn, vec3(0.36, 0.55, 0.65), band * 0.4), vec3(0.88, 0.91, 0.94), snow);
    float foot = smoothstep(2.6, 0.5, at.y + noise(grain.xy * vec2(0.2, 0.1)) * 1.2);
    base = mix(base, vec3(0.2, 0.44, 0.5), foot * 0.7);
    height = 0.5 * layers(grain.xy * vec2(0.22, 0.12)) + 0.12 * layers(aboard.xz * 1.1 + grain.y);
    shine = 0.25 + 0.5 * foot;
  } else if (made >= 5.0) {
    shine = made == 5.0 ? 0.55 : 0.05;
  } else {
    base *= mix(vec3(1.0), worn(4.0, vec2(grain.x * 0.5, grain.y * 0.3)), 0.6);
  }
  n = raised(n, height);
  float wet = smoothstep(1.5, 0.3, at.y + 0.5 * noise(aboard.xz * vec2(1.3, 0.1) + time * 0.2)) * (made < 1.5 || made >= 10.0 ? 1.0 : 0.0);
  base *= mix(1.0, 0.42, wet);
  float shadow = lightAt(at + normalize(up) * sign(dot(up, -look)) * 0.06, 0.0012);
  float lit = max(0.0, dot(n, sun)) * shadow;
  vec3 over = skyAt(normalize(vec3(n.x, max(n.y, 0.0) + 0.25, n.z)), 10.0);
  // Light from below is what the sea throws back.
  vec3 round_ = mix(skylight() * 0.16 + sunlight() * sun.y * 0.035, mix(over, skylight(), 0.5), smoothstep(-0.7, 0.8, n.y));
  // Less sky reaches the waist, the corners and the underside of things.
  float deckward = made < 2.5 && abs(aboard.z) < 3.3 && aboard.y > 0.8 && aboard.y < 4.0 ? 0.55 + 0.25 * shadow : 1.0;
  // A model's pictures already have their own shade in them.
  vec3 all = base * (sunlight() * lit + round_ * deckward * (made >= 10.0 ? 1.85 : 1.0));
  if (made == 3.0) {
    // Sunlight shows through a sail from behind, browner than it went in.
    float behind = max(0.0, dot(-n, sun)) * lightAt(at - n * 0.25, 0.0012);
    all += base * base * sunlight() * behind * 0.5;
  }
  if (made == 4.0) {
    // Light goes into ice and comes out again blue, and its shadows are never dark.
    all += vec3(0.05, 0.1, 0.125) * (skylight() * 0.45 + sunlight() * (0.1 + 0.25 * max(0.0, dot(-n, sun))));
  }
  vec3 bounce = reflect(look, n);
  float glass = 0.04 + 0.96 * pow(1.0 - max(0.0, dot(n, -look)), 5.0);
  all += skyAt(bounce, 8.0) * glass * (shine + 0.18 * wet) * deckward;
  all += sunlight() * shadow * wet * pow(max(0.0, dot(n, normalize(sun - look))), 60.0) * 0.5;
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

/** Spray, and the breath of a whale: a soft cloud that always faces the eye. */
export const PUFF_VERTEX = `${COMMON}
${PLACED}
in vec3 corner;
uniform vec3 foot;
uniform vec2 size;
out vec2 on;
out vec3 at;
void main() {
  on = vec2(corner.x, corner.y);
  vec3 to = normalize(vec3(foot.x - eye.x, 0.0, foot.z - eye.z));
  at = foot + vec3(-to.z, 0.0, to.x) * corner.x * size.x + vec3(0.0, corner.y * size.y, 0.0);
  at.y -= drop(at.xz);
  gl_Position = placed(at);
}`;
export const PUFF = `${COMMON}
in vec2 on;
in vec3 at;
uniform vec3 foot;
uniform float thick;
out vec4 colour;
void main() {
  // Narrow at the bottom, and torn at the edges.
  float wide = 0.25 + 0.75 * on.y;
  float edge = length(vec2(on.x / wide, max(0.0, on.y - 0.55) * 2.2));
  float torn = layers(vec2(on.x * 2.3, on.y * 2.6 - time * 0.7) + foot.xz * 0.13);
  float a = smoothstep(1.0, 0.25, edge) * smoothstep(0.0, 0.08, on.y) * smoothstep(0.25, 0.7, torn + 0.25 * (1.0 - edge)) * thick;
  a *= exp(-murk * length(at - eye));
  vec3 lit = shown((sunlight() * 0.55 + skylight() * 0.9)).rgb;
  colour = vec4(lit * a, a);
}`;
