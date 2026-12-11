/// <reference lib="webworker" />
import { config, createRenderer } from './engine.ts';
import { PITCH, project, TILE_BLEED, unproject } from './tiles.ts';
import type { TileRequest } from './types.ts';

const scope = self as unknown as DedicatedWorkerGlobalScope & { PHONE_PROFILE: boolean; PAGE_SEARCH: string };
// The same light profile on every device: simple houses and broad, low-detail foliage.
scope.PHONE_PROFILE = true;
scope.PAGE_SEARCH = '';
const makeRenderer = createRenderer();

scope.onmessage = ({ data: m }: MessageEvent<TileRequest & { season: string }>) => {
  const started = performance.now();
  try {
    const { tile, dpr } = m, gutter = 4;
    const center = unproject([(tile.x + .5) * tile.size / tile.resolution,
      (tile.y + .5) * tile.size / tile.resolution], tile.yaw);
    const render = makeRenderer(m.scene, config);
    const { bitmap } = render({ width: tile.size + gutter * 2, height: tile.size + gutter * 2,
      dpr, resolution: tile.resolution, camera: { x: center[0], y: center[1], yaw: tile.yaw, pitch: PITCH }, season: m.season });
    const side = tile.size + TILE_BLEED * 2;
    const size = Math.round(side * dpr), output = new OffscreenCanvas(size, size);
    const g = output.getContext('2d')!;
    g.drawImage(bitmap, (gutter - TILE_BLEED) * dpr, (gutter - TILE_BLEED) * dpr, size, size, 0, 0, size, size);
    bitmap.close();

    // Preserve full contrast further towards the edge, then taper gently across a broader band.
    // Sample the soft mask at a bounded density so close zoom never allocates huge blur surfaces.
    const sample = Math.min(tile.resolution * dpr, 1.5), maskSize = side / tile.resolution * sample;
    const sigma = 28 * sample, pad = Math.ceil(sigma * 3 + 36 * sample) + 2;
    const mask = new OffscreenCanvas(Math.ceil(maskSize + pad * 2), Math.ceil(maskSize + pad * 2)), ink = mask.getContext('2d')!;
    ink.fillStyle = '#000';
    ink.filter = `blur(${sigma}px)`;
    ink.beginPath();
    for (const rings of m.boundary) for (const ring of rings) {
      ring.forEach((p, i) => {
        const [u, v] = project(p, 0, tile.yaw);
        const x = (u - (tile.x * tile.size - TILE_BLEED) / tile.resolution) * sample + pad;
        const y = (v - (tile.y * tile.size - TILE_BLEED) / tile.resolution) * sample + pad;
        if (i) ink.lineTo(x, y); else ink.moveTo(x, y);
      });
      ink.closePath();
    }
    ink.fill('evenodd');
    ink.strokeStyle = '#000'; ink.lineWidth = 72 * sample; ink.lineJoin = 'round'; ink.stroke();
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(mask, pad, pad, maskSize, maskSize, 0, 0, size, size);
    // The eastern road ends beside the BMW junction. Finish its fade inside
    // the authored boundary so the clipped road cannot leave a hard straight cap.
    const east = Math.max(...m.boundary.flatMap(rings => rings.flatMap(ring => ring.map(p => p[0]))));
    const origin = (tile.x * tile.size - TILE_BLEED) / tile.resolution;
    const start = (project([east - 95, 0], 0, tile.yaw)[0] - origin) * tile.resolution * dpr;
    const end = (project([east, 0], 0, tile.yaw)[0] - origin) * tile.resolution * dpr;
    const fade = g.createLinearGradient(start, 0, end, 0);
    fade.addColorStop(0, '#000'); fade.addColorStop(1, '#0000');
    g.fillStyle = fade; g.fillRect(0, 0, size, size);
    // Opaque paper and a tiny shared bleed prevent hairline seams at fractional zoom or rotation.
    g.globalCompositeOperation = 'destination-over';
    g.fillStyle = '#f7f2e7'; g.fillRect(0, 0, size, size);
    const result = output.transferToImageBitmap();
    scope.postMessage({ id: m.id, key: tile.key, bitmap: result, duration: performance.now() - started }, [result]);
  } catch (error) {
    scope.postMessage({ id: m.id, key: m.tile.key, error: String(error instanceof Error ? error.stack : error),
      duration: performance.now() - started });
  }
};
