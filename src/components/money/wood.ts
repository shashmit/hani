import { colors, isDark } from '@/theme';

/** `a` with some of `b` in it, both #RRGGBB. */
export function mix(a: string, b: string, share: number) {
  const part = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(part(a, i) * (1 - share) + part(b, i) * share).toString(16).padStart(2, '0')).join('')}`;
}

const NIGHT = '#07100B';

/**
 * Phone: Money happens in the forest, by day and by night, from the top of the screen to the
 * bottom. `sky` is behind the stash and the bar; the hill it stands on, and everything under
 * it, is `hill`. In every colour theme both come from its own hero colour. Read it at render
 * time or inside `themed`, like `colors`.
 */
export function wood() {
  const sky = isDark() ? mix(colors.forest, NIGHT, 0.34) : colors.forest;
  return {
    sky,
    hill: mix(sky, NIGHT, 0.36),
    /** Words and figures. */
    ink: colors.cream,
    soft: `${colors.cream}C9`,
    /** Something to press that is not the main thing. */
    wash: `${colors.cream}1C`,
  };
}
