export type Point = [number, number];
export type Bounds = [number, number, number, number];
export type Rings = Point[][];
export interface Landmark {
  id: string;
  group?: 'estate' | 'green';
  name: string;
  short: string;
  at: Point;
  zoom: number;
  height: number;
}
export interface ChunkRef { key: string; file: string; bounds: Bounds }
export interface Manifest {
  version: string;
  meta: Record<string, unknown>;
  corners: Point[];
  species: string[];
  boundary: Rings[];
  bounds: Bounds;
  chunks: ChunkRef[];
  landmarks: Landmark[];
  streets: { name: string; at: Point; along: Point }[];
  counts: { buildings: number; trees: number; chunks: number };
}
export interface SceneChunk {
  buildings: { id: string; ring: Point[]; [key: string]: unknown }[];
  trees: [number, number, number, string, string?][];
  roads: Rings[];
  walk: Rings[];
  paths: Rings[];
  lawns: { r: Rings; [key: string]: unknown }[];
  water: Rings[];
  centerlines: { id: string; p: Point[]; [key: string]: unknown }[];
  markings: { id: string; p: Point[]; [key: string]: unknown }[];
  extras: { id: string; ring: Point[]; kind: string; [key: string]: unknown }[];
  pois: { id: string; x: number; y: number; [key: string]: unknown }[];
}
export interface Tile {
  key: string;
  level: number;
  x: number;
  y: number;
  resolution: number;
  size: number;
  yaw: number;
  bounds: Bounds;
  distance: number;
}
export interface TileRequest {
  id: number;
  tile: Tile;
  scene: Record<string, unknown>;
  boundary: Rings[];
  dpr: number;
}
export interface TileResult {
  id: number;
  key: string;
  bitmap?: ImageBitmap;
  error?: string;
  duration: number;
}
