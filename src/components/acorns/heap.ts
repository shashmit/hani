/** The most acorns a full stash is drawn with. */
const MOST = 40;
/** Rows get two shorter as they go up, so it lies like a heap and not like a pyramid. */
const LESS = 2;

/** What one acorn stands for: a round amount, so that the whole budget is a heap of 40 at most. */
export function acornWorth(budget: number) {
  if (!(budget > 0)) return 0;
  const least = budget / MOST;
  const ten = 10 ** Math.floor(Math.log10(least));
  const step = [1, 2, 5, 10].find((n) => n * ten >= least * (1 - 1e-9)) ?? 10;
  return Math.max(1, step * ten);
}

/** How many are left. As long as there is any money, there is an acorn. */
export const acornsLeft = (left: number, worth: number) => (left > 0 && worth > 0 ? Math.max(1, Math.round(left / worth)) : 0);

/** How many lie in each row, the bottom one first. Adds up to `count`. */
export function heapRows(count: number): number[] {
  if (count <= 0) return [];
  const holds = (base: number) => {
    let n = 0;
    for (let row = base; row > 0; row -= LESS) n += row;
    return n;
  };
  let base = 1;
  while (holds(base) < count) base++;
  const rows: number[] = [];
  for (let row = base, rest = count; rest > 0; row -= LESS) {
    const n = Math.min(rest, Math.max(1, row));
    rows.push(n);
    rest -= n;
  }
  return rows;
}
