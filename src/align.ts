// The cheapest way to change one list into another list.

export interface Step {
  /** The place in the attempt, or -1 when the attempt has nothing here. */
  got: number;
  /** The place in the answer, or -1 when the answer has nothing here. */
  want: number;
}

export type Cost<T> = (got: T, want: T) => number;

function table<T>(got: readonly T[], want: readonly T[], cost: Cost<T>): number[][] {
  const rows: number[][] = [want.map((_, j) => j).concat(want.length)];
  for (const [i, g] of got.entries()) {
    const above = rows[i] as number[];
    const row = [i + 1];
    for (const [j, w] of want.entries()) {
      const change = (above[j] as number) + cost(g, w);
      row.push(Math.min(change, (above[j + 1] as number) + 1, (row[j] as number) + 1));
    }
    rows.push(row);
  }
  return rows;
}

/** The cost of the cheapest way. It stops, and gives a number above `limit`, when the cost must be higher. */
export function distance<Got, Want>(
  got: readonly Got[],
  want: readonly Want[],
  cost: (got: Got, want: Want) => number,
  limit: number,
): number {
  if (Math.abs(got.length - want.length) > limit) return Number.POSITIVE_INFINITY;
  const row = want.map((_, j) => j).concat(want.length);
  for (let i = 0; i < got.length; i++) {
    let corner = row[0] as number;
    let left = i + 1;
    let low = left;
    row[0] = left;
    for (let j = 0; j < want.length; j++) {
      const above = row[j + 1] as number;
      left = Math.min(corner + cost(got[i] as Got, want[j] as Want), above + 1, left + 1);
      corner = above;
      row[j + 1] = left;
      if (left < low) low = left;
    }
    if (low > limit) return Number.POSITIVE_INFINITY;
  }
  return row[want.length] as number;
}

export function align<T>(got: readonly T[], want: readonly T[], cost: Cost<T>): Step[] {
  const rows = table(got, want, cost);
  const at = (i: number, j: number) => rows[i]?.[j] as number;
  const steps: Step[] = [];
  let i = got.length;
  let j = want.length;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && at(i, j) === at(i - 1, j - 1) + cost(got[i - 1] as T, want[j - 1] as T)) {
      steps.push({ got: --i, want: --j });
    } else if (j > 0 && at(i, j) === at(i, j - 1) + 1) {
      steps.push({ got: -1, want: --j });
    } else {
      steps.push({ got: --i, want: -1 });
    }
  }
  return steps.reverse();
}
