// Check one stroke that a learner drew: the order, the direction, and a rough shape, length and place.
// All functions are pure. docs/writing.md says where the limits come from.

export type Point = readonly [x: number, y: number];

export interface Stroke {
  /** An SVG path that draws the stroke. */
  d: string;
  /** Points in the middle of the stroke, from the start of the pen to its end. */
  line: readonly Point[];
}

/**
 * `tap`: the pen did not move. `order`: the stroke is a later one. `direction`: the pen went the other way. `shape`,
 * `size` and `place`: the stroke has another shape, another length or another place.
 */
export type Fault = "tap" | "order" | "direction" | "shape" | "size" | "place";

/** The number of points at which two strokes are compared. */
const POINTS = 32;
/** A direction goes over this many points, so that a hand that shakes does not change it much. */
const STEP = 4;
/** A shorter line is a tap. This limit and the next ones are parts of the side of the box. */
const TAP = 0.02;
/** How far the middle of the stroke can be from its place. */
const FAR = 0.2;
/** What each length can have more or less, because a short stroke is hard to draw in its exact length. */
const SLACK = 0.1;
/** How well the directions must agree: 1 is the same direction in each point, and -1 is the opposite one. */
const AGREE = 0.7;
/** Two strokes that are nearer than this are one stroke for the check of the order. */
const NEAR = 0.03;

interface Path {
  points: Point[];
  length: number;
  middle: Point;
}

const away = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const between = (a: Point, b: Point, part: number): Point => [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part];

/** Points with equal steps along a line, in a box with the side 1. A line that is only a tap has none. */
function path(line: readonly Point[], side: number): Path | undefined {
  // A hand or a finger moves a little when it rests, and this must not count as a direction.
  const clean: Point[] = [];
  for (const [i, [x, y]] of line.entries()) {
    const point: Point = [x / side, y / side];
    const last = clean.at(-1);
    if (!last || i === line.length - 1 || away(last, point) >= TAP / 2) clean.push(point);
  }
  const steps = clean.slice(1).map((p, i) => away(clean[i] as Point, p));
  const length = steps.reduce((sum, n) => sum + n, 0);
  if (length < TAP) return undefined;
  const points: Point[] = [];
  let at = 0;
  let before = 0;
  for (let n = 0; n < POINTS; n++) {
    const goal = (length * n) / (POINTS - 1);
    while (at < steps.length - 1 && before + (steps[at] as number) < goal) before += steps[at++] as number;
    const step = steps[at] as number;
    const part = step ? Math.min(1, (goal - before) / step) : 0;
    points.push(between(clean[at] as Point, clean[at + 1] as Point, part));
  }
  const sum = points.reduce(([a, b], [x, y]) => [a + x, b + y], [0, 0]);
  return { points, length, middle: [sum[0] / POINTS, sum[1] / POINTS] };
}

const backward = (path: Path): Path => ({ ...path, points: path.points.toReversed() });

/** The mean of the cosine between the directions of two paths, from -1 to 1. */
function agreement(a: Path, b: Path): number {
  let sum = 0;
  for (let i = STEP; i < POINTS; i++) {
    const [p, q] = [a, b].map(({ points }) => {
      const [from, to] = [points[i - STEP] as Point, points[i] as Point];
      return [to[0] - from[0], to[1] - from[1]] as const;
    }) as [Point, Point];
    const size = Math.hypot(...p) * Math.hypot(...q);
    if (size) sum += (p[0] * q[0] + p[1] * q[1]) / size;
  }
  return sum / (POINTS - STEP);
}

/** The mean distance between the points of two paths. */
const distance = (a: Path, b: Path) => a.points.reduce((sum, p, i) => sum + away(p, b.points[i] as Point), 0) / POINTS;

function misfit(drawn: Path, want: Path): "shape" | "size" | "place" | undefined {
  if (agreement(drawn, want) < AGREE) return "shape";
  if (drawn.length > want.length * 1.8 + SLACK || drawn.length < want.length * 0.5 - SLACK / 2) return "size";
  return away(drawn.middle, want.middle) > FAR ? "place" : undefined;
}

/**
 * Compare a line with the stroke `next` of a character. The strokes before `next` are written already. `side` is the
 * side of the box in which all points are. The result is the fault, or `undefined` when the stroke is right.
 */
export function checkStroke(
  line: readonly Point[],
  strokes: readonly Stroke[],
  next: number,
  side: number,
): Fault | undefined {
  const drawn = path(line, side);
  if (!drawn) return "tap";
  const [want, ...later] = strokes.slice(next).map((s) => path(s.line, side)) as [Path, ...Path[]];
  const fault = misfit(drawn, want);
  const far = distance(drawn, want);
  // Two strokes can have the same shape side by side. Then the nearer one is the one that the learner drew.
  const other = Math.min(...later.filter((s) => !misfit(drawn, s)).map((s) => distance(drawn, s)));
  if (!fault) return far > NEAR && other < far / 3 ? "order" : undefined;
  const back = backward(drawn);
  const turned = misfit(back, want) ? Number.POSITIVE_INFINITY : distance(back, want);
  if (turned < other) return "direction";
  return other < far ? "order" : fault;
}
