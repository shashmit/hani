/** More than this and they would touch; the words say how many there really are. */
export const MOST_HANGING = 12;

type Point = { x: number; y: number };

/** The middle of the branch, from the trunk off the right edge to its tip at the left. */
function along(width: number, t: number): Point {
  const [a, b, c] = [{ x: width + 6, y: 22 }, { x: width * 0.55, y: 44 }, { x: 18, y: 24 }];
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * b.x + t * t * c.x, y: u * u * a.y + 2 * u * t * b.y + t * t * c.y };
}

/** The branch as one shape, thick at the trunk and thin at the tip. */
export function branchPath(width: number) {
  const steps = Array.from({ length: 13 }, (_, i) => i / 12);
  const half = (t: number) => 6.5 - 5 * t;
  const upper = steps.map((t) => ({ x: along(width, t).x, y: along(width, t).y - half(t) }));
  const lower = steps.map((t) => ({ x: along(width, t).x, y: along(width, t).y + half(t) })).reverse();
  return `M${[...upper, ...lower].map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L')} Z`;
}

/** Where `count` acorns hang, left to right, each on a stem of its own length. */
export function hanging(count: number, width: number): (Point & { stem: number })[] {
  const n = Math.min(Math.max(0, count), MOST_HANGING);
  return Array.from({ length: n }, (_, i) => {
    const t = 0.9 - (0.8 * (i + 0.5)) / n;
    return { ...along(width, t), stem: [12, 20, 9, 16][i % 4] };
  });
}

/** Leaves, always in the same places. */
export const leaves = (width: number) =>
  [0.99, 0.8, 0.57, 0.36, 0.14].map((t, i) => ({ ...along(width, t), turn: [-150, -65, -120, -50, -110][i] }));
