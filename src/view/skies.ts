/**
 * Photographed skies from Poly Haven, each with how bright it is next to the others, the sunlight that goes with it, and
 * the bearing of the sun: east in the morning, south at noon and west in the evening.
 */
export const SKIES = {
  clear: { photo: 'rustig_koppie_puresky', bright: 0.3, sun: [1.75, 1.6, 1.36], from: 215 },
  evening: { photo: 'qwantani_sunset_puresky', bright: 0.2, sun: [1.15, 0.72, 0.36], from: 272 },
  fair: { photo: 'kloofendal_48d_partly_cloudy_puresky', bright: 0.34, sun: [1.6, 1.48, 1.28], from: 190 },
  towers: { photo: 'sunflowers_puresky', bright: 0.32, sun: [1.5, 1.34, 1.08], from: 130 },
  high: { photo: 'table_mountain_1_puresky', bright: 0.32, sun: [1.5, 1.36, 1.12], from: 235 },
  golden: { photo: 'wasteland_clouds_puresky', bright: 0.25, sun: [1.3, 0.95, 0.56], from: 98 },
  broken: { photo: 'farm_field_puresky', bright: 0.34, sun: [0.55, 0.52, 0.47], from: 215 },
  dusk: { photo: 'kloppenheim_06_puresky', bright: 0.17, sun: [0.55, 0.36, 0.2], from: 265 },
  grey: { photo: 'mud_road_puresky', bright: 0.3, sun: [0.1, 0.1, 0.1], from: 180 },
  lowering: { photo: 'kloofendal_overcast_puresky', bright: 0.24, sun: [0.12, 0.11, 0.1], from: 150 },
  storm: { photo: 'overcast_soil_puresky', bright: 0.25, sun: [0.02, 0.02, 0.02], from: 215 },
  black: { photo: 'kloppenheim_07_puresky', bright: 0.16, sun: [0.05, 0.05, 0.05], from: 240 },
} as const;
export type SkyName = keyof typeof SKIES;

/** Pixels, and the power that gives more of them to the sky near the horizon. */
export const [SKY_WIDE, SKY_HIGH, SKY_BEND] = [8192, 1024, 0.6] as const;
/** The brightest a pixel can be. The sun is brighter, and is kept apart. */
export const BRIGHTEST = 4;

/** The share of the sky covered, guessed from the wind if it was not recorded. */
export const coverOf = ({
  cloud,
  strength,
}: {
  readonly cloud?: number;
  readonly strength: number;
}): number => cloud ?? 0.25 + 0.6 * strength;
const KINDS = {
  storm: ['storm', 'black'],
  clear: ['clear', 'clear', 'evening'],
  fair: ['fair', 'towers', 'high', 'golden'],
  broken: ['broken', 'broken', 'dusk'],
  grey: ['grey', 'lowering'],
} as const;
/** The sky for so much cloud. `chance`, from 0 to 1, is the day's own, and chooses between skies that would all do. */
export const skyFor = (cloud: number, storm: boolean, chance = 0): SkyName => {
  const kind = storm
    ? 'storm'
    : cloud < 0.3
      ? 'clear'
      : cloud < 0.7
        ? 'fair'
        : cloud < 0.9
          ? 'broken'
          : 'grey';
  return KINDS[kind][Math.floor(chance * KINDS[kind].length)] ?? KINDS[kind][0];
};

/** The bearing of the sun in the day's sky. */
export const sunFor = ({
  wind,
  light,
}: {
  readonly wind: { readonly cloud?: number; readonly strength: number; readonly kind: string };
  readonly light: number;
}): number => SKIES[skyFor(coverOf(wind), wind.kind === 'storm', light)].from;

/** A plain sky from blue to pale, for when no photograph has come. */
export const plainSky = (): { readonly wide: number; readonly high: number; readonly pixels: Uint8Array } => {
  const [wide, high] = [4, 64];
  const pixels = new Uint8Array(wide * high * 4);
  for (let row = 0; row < high; row++) {
    const low = Math.exp(-4 * (1 - (row + 0.5) / high) ** (1 / SKY_BEND));
    const shade = [0.1 + 0.42 * low, 0.2 + 0.42 * low, 0.45 + 0.28 * low];
    for (let col = 0; col < wide; col++)
      for (let c = 0; c < 4; c++)
        pixels[(row * wide + col) * 4 + c] =
          c === 3 ? 255 : Math.round(Math.sqrt((shade[c] as number) / BRIGHTEST) * 255);
  }
  return { wide, high, pixels };
};
