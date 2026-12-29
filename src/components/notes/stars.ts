/** More would be a haze. The words say how many notes there are. */
export const MOST_STARS = 48;

/** Where the stars are, each always in the same place and never on top of another. 0 to 1 both ways. */
export const starsAt = (count: number) =>
  Array.from({ length: Math.min(Math.max(0, count), MOST_STARS) }, (_, i) => ({
    x: (0.31 + (i + 1) * 0.7548776662) % 1,
    y: (0.12 + (i + 1) * 0.5698402910) % 1,
    /** 0 to 2: small, middling, large. */
    size: [1, 0, 2, 0, 1][i % 5],
  }));
