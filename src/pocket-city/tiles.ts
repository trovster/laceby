import type { Bounds, Manifest, Point, SceneChunk, Tile } from './types.ts';

// The kit's default isometric pitch. A southwest view puts north towards the upper left.
export const YAW = 225;
export const NORTH_YAW = 270;
export const PITCH = 35.264389682754654;
export const TILE_SIZE = 384;
export const TILE_BLEED = 2;
export const MIN_SCALE = .36; // 15% of the 2.4 px/m centre view.
export const MAX_SCALE = 4.8; // 200% of the 2.4 px/m home view.
export const tilePixels = (tile: Tile): number => (tile.size + TILE_BLEED * 2) ** 2;
export const RESOLUTIONS = [.1, .15, .22, .3, .45, .7, 1.05, 1.6, 2.4, 3.6, MAX_SCALE];
const K = Math.sqrt(1.5);
const sine = Math.sin(PITCH * Math.PI / 180);
const cosine = Math.cos(PITCH * Math.PI / 180);

export const normaliseYaw = (yaw: number): number => ((yaw % 360) + 360) % 360;
export const tileYaw = (yaw: number): number => normaliseYaw(Math.round(yaw / 15) * 15);
export function project([x, y]: Point, z = 0, degrees = YAW): Point {
  const yaw = degrees * Math.PI / 180;
  return [K * (-Math.sin(yaw) * x + Math.cos(yaw) * y),
    K * (sine * Math.cos(yaw) * x + sine * Math.sin(yaw) * y - cosine * z)];
}
export function unproject([u, v]: Point, degrees = YAW): Point {
  const yaw = degrees * Math.PI / 180;
  return [(-Math.sin(yaw) * u + Math.cos(yaw) * v / sine) / K,
    (Math.cos(yaw) * u + Math.sin(yaw) * v / sine) / K];
}
/** Reproject cached ground imagery while new, correctly facing buildings are drawn for the new angle. */
export function rotationMatrix(from: number, to: number): [number, number, number, number] {
  const right = project(unproject([1, 0], from), 0, to), down = project(unproject([0, 1], from), 0, to);
  return [right[0], right[1], down[0], down[1]];
}
export function intersects(a: Bounds, b: Bounds): boolean {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}
export function boundsOf(points: Point[], pad = 0): Bounds {
  return [Math.min(...points.map(p => p[0])) - pad, Math.min(...points.map(p => p[1])) - pad,
    Math.max(...points.map(p => p[0])) + pad, Math.max(...points.map(p => p[1])) + pad];
}
export function levelFor(resolution: number): number {
  return RESOLUTIONS.reduce((best, value, i) =>
    Math.abs(Math.log(value / resolution)) < Math.abs(Math.log(RESOLUTIONS[best] / resolution)) ? i : best, 0);
}
export function tilesForView(center: Point, scale: number, width: number, height: number, margin = 1, yaw = YAW, displayYaw = yaw): Tile[] {
  const level = levelFor(scale), resolution = RESOLUTIONS[level];
  // Smaller raster tiles at overview zoom keep each task's world area and building work bounded.
  const size = resolution < .12 ? 24 : resolution < .2 ? 32 : resolution < .3 ? 48 : resolution < .4 ? 64 : resolution < 1 ? 128 : resolution < 1.3 ? 192 : TILE_SIZE;
  const [u, v] = project(center, 0, yaw), [du, dv] = project(center, 0, displayYaw), span = size / resolution;
  const viewport = boundsOf([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) =>
    project(unproject([du + x * width / scale / 2, dv + y * height / scale / 2], displayYaw), 0, yaw)));
  const left = viewport[0] / span, top = viewport[1] / span;
  const right = viewport[2] / span, bottom = viewport[3] / span;
  const tiles: Tile[] = [];
  for (let y = Math.floor(top) - margin; y <= Math.floor(bottom) + margin; y++) {
    for (let x = Math.floor(left) - margin; x <= Math.floor(right) + margin; x++) {
      // Include neighbouring buildings, their height displacement and cast shadows in every crop.
      const corners: Point[] = [[x * span, y * span], [(x + 1) * span, y * span],
        [(x + 1) * span, (y + 1) * span], [x * span, (y + 1) * span]];
      tiles.push({ key: `${yaw}/${level}/${x}/${y}`, level, x, y, resolution, size, yaw,
        bounds: boundsOf(corners.map(p => unproject(p, yaw)), 75),
        distance: Math.hypot(x + .5 - u / span, y + .5 - v / span) });
    }
  }
  return tiles.sort((a, b) => a.distance - b.distance);
}
export function mergeChunks(chunks: SceneChunk[], manifest: Manifest, tile?: Tile): Record<string, unknown> {
  const unique = <T>(items: T[], key: (value: T) => string): T[] => [...new Map(items.map(item => [key(item), item])).values()];
  const all = <K extends keyof SceneChunk>(key: K): SceneChunk[K][number][] =>
    chunks.flatMap<SceneChunk[K][number]>(c => c[key] as SceneChunk[K][number][]);
  const span = tile ? tile.size / tile.resolution : 0;
  const pad = tile ? Math.max(8, (TILE_BLEED + 1) / tile.resolution) : 0;
  const crop: Bounds = tile ? [tile.x * span - pad, tile.y * span - pad, (tile.x + 1) * span + pad, (tile.y + 1) * span + pad] : [-Infinity, -Infinity, Infinity, Infinity];
  return {
    meta: manifest.meta, corners: manifest.corners, species: manifest.species,
    buildings: unique(all('buildings'), b => b.id).filter(b => intersects(crop,
      boundsOf(b.ring.flatMap(p => [project(p, 0, tile?.yaw), project(p, 26, tile?.yaw)]), 4))),
    trees: unique(all('trees'), t => `${t[0]},${t[1]}`).filter(t => intersects(crop,
      boundsOf([project([t[0], t[1]], 0, tile?.yaw), project([t[0], t[1]], 16, tile?.yaw)], 12))),
    roads: all('roads'), walk: all('walk'), paths: all('paths'), lawns: all('lawns'), water: all('water'),
    centerlines: unique(all('centerlines'), c => c.id), markings: unique(all('markings'), c => c.id).map(m => m.p),
    extras: unique(all('extras'), e => e.id), pois: unique(all('pois'), p => p.id),
    // A village atlas is stationary: no full-village traffic simulation or offscreen trips.
    routes: [], furniture: [], boats: [], sand: [], quay: [], quayShade: [], shore: [], rails: [],
  };
}
