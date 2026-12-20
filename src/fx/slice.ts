/**
 * Geometry of the iaido cut (only move): a straight line through the centers of the move's start and
 * end squares, across the whole board. Coordinates are in squares, as displayed: x to the right, y
 * down, the board from (0, 0) to (8, 8), square (col, row) spanning [col, col + 1] × [row, row + 1].
 * Pure functions, shared by the tiles (QuakeSquare) and the blade (IaidoSlash).
 */

export interface Point {
  x: number;
  y: number;
}

export interface SliceLine {
  /** Center of the start square */
  origin: Point;
  /** Unit vector along the move (start → end) */
  along: Point;
  /** Unit normal: points to the side that slides "forward" (+along) */
  normal: Point;
}

/** Where a cut board's halves start closing, as a share of their parting (QuakeBoard's sliceSplitKeyframes) */
export const SLICE_CLOSE_AT = 0.62;

/** A piece pushed by a wave: when (ms from the showing), which way (a unit vector, as displayed), how hard (1: 0.14 of a square) */
export interface PiecePush {
  atMs: number;
  x: number;
  y: number;
  strength: number;
}

/** Column and row of a square as displayed: a8 is top-left, or bottom-right when flipped */
export function displayCell(square: string, flipped: boolean): { col: number; row: number } {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  return { col: flipped ? 7 - file : file, row: flipped ? rank - 1 : 8 - rank };
}

export function sliceLine(from: string, to: string, flipped: boolean): SliceLine {
  const a = displayCell(from, flipped);
  const b = displayCell(to, flipped);
  const dx = b.col - a.col;
  const dy = b.row - a.row;
  const length = Math.hypot(dx, dy) || 1;
  const along = { x: dx / length, y: dy / length };
  return { origin: { x: a.col + 0.5, y: a.row + 0.5 }, along, normal: { x: -along.y, y: along.x } };
}

/** Signed distance of a point from the line (positive on the normal's side) */
const side = ({ origin, normal }: SliceLine, p: Point) => (p.x - origin.x) * normal.x + (p.y - origin.y) * normal.y;

/**
 * The cut's ends: where the line enters and leaves the board, pushed `overshoot` squares past the
 * edges, ordered along the move (the stroke starts behind the start square)
 */
export function sliceSegment(line: SliceLine, overshoot: number): [Point, Point] {
  // Parameters t (along the line from its origin) where it crosses the board's box
  let tMin = -Infinity;
  let tMax = Infinity;
  for (const [o, d] of [
    [line.origin.x, line.along.x],
    [line.origin.y, line.along.y],
  ]) {
    if (Math.abs(d) < 1e-9) continue;
    const t1 = (0 - o) / d;
    const t2 = (8 - o) / d;
    tMin = Math.max(tMin, Math.min(t1, t2));
    tMax = Math.min(tMax, Math.max(t1, t2));
  }
  const at = (t: number): Point => ({ x: line.origin.x + t * line.along.x, y: line.origin.y + t * line.along.y });
  return [at(tMin - overshoot), at(tMax + overshoot)];
}

/** The squares a move leaves pieces on: its end square, and the rook's when castling */
export function movedPieceSquares(to: string, castle: boolean): string[] {
  if (!castle) return [to];
  const rank = to[1];
  // King to g → rook to f; king to c → rook to d
  return [to, `${to[0] === 'g' ? 'f' : 'd'}${rank}`];
}

/** One side of a tile: which way it slides (+1 / -1) and, for a tile the cut crosses, its outline */
export interface TilePart {
  side: 1 | -1;
  /** Corners in % of the tile (x, y), for clip-path; absent for a whole tile */
  polygon?: Point[];
}

/**
 * How the cut divides a square's tile (or any square box `size` squares wide from (col, row)): one whole
 * part when the line misses it (or only grazes an edge or corner), else the two pieces on either side,
 * each as a polygon in % of the box
 */
export function tileParts(line: SliceLine, col: number, row: number, size = 1): TilePart[] {
  const corners: Point[] = [
    { x: col, y: row },
    { x: col + size, y: row },
    { x: col + size, y: row + size },
    { x: col, y: row + size },
  ];
  const d = corners.map((p) => side(line, p));
  const eps = 1e-6;
  if (d.every((v) => v >= -eps)) return [{ side: 1 }];
  if (d.every((v) => v <= eps)) return [{ side: -1 }];

  // Clip the square to each half-plane (Sutherland–Hodgman against one edge)
  const clip = (sign: 1 | -1): Point[] => {
    const out: Point[] = [];
    for (let i = 0; i < 4; i++) {
      const [p, q] = [corners[i], corners[(i + 1) % 4]];
      const [dp, dq] = [d[i] * sign, d[(i + 1) % 4] * sign];
      if (dp >= 0) out.push(p);
      if ((dp >= 0) !== (dq >= 0)) {
        const t = dp / (dp - dq);
        out.push({ x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) });
      }
    }
    // In % of the box
    return out.map((p) => ({ x: ((p.x - col) * 100) / size, y: ((p.y - row) * 100) / size }));
  };
  return [
    { side: 1, polygon: clip(1) },
    { side: -1, polygon: clip(-1) },
  ];
}

/** The whole board's two sides of the cut, as polygons in % of the board (for overlays that part with the tiles) */
export const boardParts = (line: SliceLine): TilePart[] => tileParts(line, 0, 0, 8);

/** A polygon for clip-path */
export const clipPolygon = (polygon: Point[]) => `polygon(${polygon.map((p) => `${p.x.toFixed(2)}% ${p.y.toFixed(2)}%`).join(', ')})`;
