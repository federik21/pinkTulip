import type { Hex } from '@brw/game-engine';

export type BoardView = 'flat' | 'iso';
export type Point = { x: number; y: number };

export type Projection = {
 view: BoardView;
 /** Screen position of a hex centre in board (SVG user) units. */
 project: (hex: Hex) => Point;
 /** Clickable floor outline in room-local units; room content is laid out in the same frame. */
 floor: string;
 viewBox: (hexes: Hex[]) => string;
 /** Back-to-front paint order; only needed when rooms have depth. */
 sortKey?: (hex: Hex) => number;
};

const points = (list: Point[]) => list.map(p => `${round(p.x)},${round(p.y)}`).join(' ');
const round = (n: number) => Math.round(n * 100) / 100;

export const FLAT: Projection = {
 view: 'flat',
 project: h => ({ x: (h.q + h.r / 2) * 62, y: h.r * 54 }),
 floor: '0,-33 29,-16 29,16 0,33 -29,16 -29,-16',
 viewBox: () => '-210 -165 420 330',
};

// Pointy-top hexes viewed from above at an angle: the vertical axis is squashed by
// ISO_TILT. The floor is larger than the flat hex so the upright room content
// (name, tokens, capacity badge at y 10..22) still fits inside the squashed outline.
export const ISO_RADIUS = 48;
export const ISO_TILT = 0.62;
export const ISO_WALL = 14;
const ISO_GAP = 7;
const HALF_WIDTH = ISO_RADIUS * Math.sqrt(3) / 2;
const TOP = ISO_RADIUS * ISO_TILT;

export const isoCorners = {
 top: { x: 0, y: -TOP },
 upperRight: { x: HALF_WIDTH, y: -TOP / 2 },
 lowerRight: { x: HALF_WIDTH, y: TOP / 2 },
 bottom: { x: 0, y: TOP },
 lowerLeft: { x: -HALF_WIDTH, y: TOP / 2 },
 upperLeft: { x: -HALF_WIDTH, y: -TOP / 2 },
};
const c = isoCorners;

const isoProject = (h: Hex): Point => {
 const r = ISO_RADIUS + ISO_GAP;
 return { x: Math.sqrt(3) * r * (h.q + h.r / 2), y: 1.5 * r * ISO_TILT * h.r };
};

export const ISO: Projection = {
 view: 'iso',
 project: isoProject,
 floor: points([c.top, c.upperRight, c.lowerRight, c.bottom, c.lowerLeft, c.upperLeft]),
 viewBox: hexes => {
  const centres = hexes.map(isoProject);
  const xs = centres.map(p => p.x), ys = centres.map(p => p.y);
  // Top padding leaves room for room names and feedback balloons above the back row.
  const left = Math.min(...xs) - HALF_WIDTH - 24, right = Math.max(...xs) + HALF_WIDTH + 24;
  const top = Math.min(...ys) - TOP - 44, bottom = Math.max(...ys) + TOP + ISO_WALL + 24;
  return `${round(left)} ${round(top)} ${round(right - left)} ${round(bottom - top)}`;
 },
 sortKey: h => isoProject(h).y * 1000 + isoProject(h).x,
};

export const PROJECTIONS: Record<BoardView, Projection> = { flat: FLAT, iso: ISO };

const path = (list: Point[], dx = 0, dy = 0) => `M${list.map(p => `${round(p.x + dx)},${round(p.y + dy)}`).join(' L')} Z`;
export const isoFloorPath = (dx = 0, dy = 0) => path([c.top, c.upperRight, c.lowerRight, c.bottom, c.lowerLeft, c.upperLeft], dx, dy);
/** Back edges catch the light; drawn as an open stroke along the floor's far side. */
export const isoRimPath = `M${round(c.lowerLeft.x)},${round(c.lowerLeft.y)} L${round(c.upperLeft.x)},${round(c.upperLeft.y)} L${round(c.top.x)},${round(c.top.y)} L${round(c.upperRight.x)},${round(c.upperRight.y)} L${round(c.lowerRight.x)},${round(c.lowerRight.y)}`;
/** Slope of the front walls, used to skew the brick texture so courses follow each face. */
export const ISO_WALL_ANGLE = Math.atan2(TOP / 2, HALF_WIDTH) * 180 / Math.PI;

const wall = (a: Point, b: Point, height: number) => `M${round(a.x)},${round(a.y)} L${round(b.x)},${round(b.y)} L${round(b.x)},${round(b.y + height)} L${round(a.x)},${round(a.y + height)} Z`;

/** The two front faces of an isometric room; the back faces are never visible. */
export const isoWalls = (height = ISO_WALL) => ({
 left: wall(c.lowerLeft, c.bottom, height),
 right: wall(c.bottom, c.lowerRight, height),
});
