/** Photographed skies from Poly Haven, each with how bright it is next to the others, and the sunlight that goes with it. */
export const SKIES = {
  clear: { photo: 'rustig_koppie_puresky', bright: 0.3, sun: [1.75, 1.6, 1.36] },
  fair: { photo: 'kloofendal_48d_partly_cloudy_puresky', bright: 0.34, sun: [1.6, 1.48, 1.28] },
  broken: { photo: 'farm_field_puresky', bright: 0.34, sun: [0.55, 0.52, 0.47] },
  grey: { photo: 'mud_road_puresky', bright: 0.3, sun: [0.1, 0.1, 0.1] },
  storm: { photo: 'overcast_soil_puresky', bright: 0.25, sun: [0.02, 0.02, 0.02] },
} as const;
export type SkyName = keyof typeof SKIES;

/** Pixels, and the power that gives more of them to the sky near the horizon. */
export const [SKY_WIDE, SKY_HIGH, SKY_BEND] = [8192, 1024, 0.6] as const;
/** The brightest a pixel can be. The sun is brighter, and is kept apart. */
export const BRIGHTEST = 4;

export const skyFor = (cloud: number, storm: boolean): SkyName =>
  storm ? 'storm' : cloud < 0.3 ? 'clear' : cloud < 0.7 ? 'fair' : cloud < 0.9 ? 'broken' : 'grey';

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
