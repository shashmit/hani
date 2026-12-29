import { mix } from '@/components/money/wood';
import { colors, isDark } from '@/theme';

/**
 * Phone: Notes are written at night, in ink blue. `sky` is behind the stars and the bar, `hill`
 * is where Hazel sits and what the lists lie on. A little of the theme's own dark colour is in
 * it, so that it goes with the rest. Read it at render time or inside `themed`, like `colors`.
 */
export function night() {
  const sky = mix(isDark() ? '#2B3568' : '#36427E', colors.forest, 0.14);
  return {
    sky,
    hill: mix(sky, '#0A0C1C', 0.42),
    ink: colors.cream,
    soft: `${colors.cream}CC`,
    /** Something to press that is not the main thing. */
    wash: `${colors.cream}1F`,
  };
}
