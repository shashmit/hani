import { mix } from '@/components/money/wood';
import { colors, isDark } from '@/theme';

/**
 * Phone: Tasks happen under the oak in autumn, golden by day and at dusk after dark. `sky` is
 * behind the branch and the bar, `hill` is what Hazel stands on and the list lies on. Both come
 * from the theme's own accent. Read it at render time or inside `themed`, like `colors`.
 */
export function grove() {
  const night = isDark();
  const sky = night ? mix(colors.honey, '#2A1208', 0.74) : colors.honey;
  const ink = night ? colors.cream : colors.onHoney;
  return {
    sky,
    hill: night ? mix(sky, '#120804', 0.45) : mix(sky, '#FFF4DF', 0.42),
    ink,
    soft: `${ink}${night ? 'CC' : 'D1'}`,
    /** Something to press that is not the main thing. */
    wash: `${ink}${night ? '1F' : '17'}`,
    line: `${ink}38`,
    bark: night ? '#2B1810' : '#6B4020',
    leaf: night ? '#B4622A' : '#C9662B',
  };
}
