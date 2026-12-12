import { boundsOf, intersects, levelFor, MAX_SCALE, MIN_SCALE, mergeChunks, NORTH_YAW, project, TILE_BLEED, TILE_SIZE, tilePixels, tilesForView, unproject } from './tiles.ts';
import type { Manifest, Point, SceneChunk, Tile, TileResult } from './types.ts';
import { controls } from './controls.ts';
import { setupPlaceLabels } from './place-labels.ts';

export interface VillageMap { setActive(value: boolean): void; dispose(): void }
interface CachedTile { tile: Tile; canvas: HTMLCanvasElement; used: number }
interface Slot { worker: Worker; tile?: Tile; id?: number; timer?: ReturnType<typeof setTimeout>; busy: boolean }

export async function setupMap(element: HTMLElement): Promise<VillageMap> {
  const status = document.getElementById('map-status')!;
  status.textContent = 'Drawing Laceby…'; status.hidden = false;
  const response = await fetch('/map/manifest.json');
  if (!response.ok) throw Error('Village map data could not be loaded.');
  const manifest = await response.json() as Manifest;
  if (!manifest.chunks?.length || !manifest.landmarks?.length) throw Error('Village map data is incomplete.');
  element.classList.add('pocket-map'); element.tabIndex = 0;
  element.setAttribute('aria-label', 'North-facing isometric map of Laceby village. Drag to move, scroll or pinch to zoom. Arrow keys move, plus and minus zoom, Home returns to the village centre.');
  element.innerHTML = controls();
  const layer = element.querySelector<HTMLElement>('.pocket-tiles')!;
  const labels = element.querySelector<HTMLElement>('.pocket-labels')!;
  const places = element.querySelector<HTMLElement>('.pocket-places')!;
  const progress = element.querySelector<HTMLElement>('.pocket-progress')!;
  const panel = element.querySelector<HTMLElement>('.pocket-panel')!;
  const panelToggle = element.querySelector<HTMLButtonElement>('.pocket-panel-toggle')!;
  const panelBody = element.querySelector<HTMLElement>('#pocket-panel-body')!;
  const compass = element.querySelector<HTMLElement>('.pocket-compass')!;
  const footer = element.querySelector<HTMLElement>('.pocket-bottom')!;
  const distanceMarker = element.querySelector<HTMLElement>('.pocket-distance')!;
  const phoneQuery = matchMedia('(max-width:760px)');
  let phone = phoneQuery.matches;
  const showLabels = { roads: true, places: true };
  if (matchMedia('(pointer:coarse)').matches) element.querySelector<HTMLElement>('.pocket-hint span')!.textContent = 'Drag to move · Pinch to zoom';
  const square = manifest.landmarks.find(l => l.id === 'square')!;
  let center: Point = [...square.at];
  const initialRect = element.getBoundingClientRect();
  let scale = 2.4, season = 'summer', width = initialRect.width, height = initialRect.height;
  const yaw = NORTH_YAW;
  let fallbackView = '';
  let active = true, disposed = false, frame = 0, sequence = 0, failures = 0;
  let needed: Tile[] = [], selected = '';
  const cache = new Map<string, CachedTile>();
  const chunks = new Map<string, { promise: Promise<SceneChunk>; used: number }>();
  const requestedChunks = new Set<string>(), failed = new Map<string, number>();
  const slots: Slot[] = [], controllers = new Set<AbortController>();
  const events = new AbortController(), signal = events.signal;
  const maxCachePixels = (matchMedia('(pointer:coarse)').matches ? 40 : 64) * TILE_SIZE ** 2;
  const maxCacheEntries = matchMedia('(pointer:coarse)').matches ? 192 : 256;
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  const metrics = { rendered: 0, maxConcurrent: 0, maxBuildingsPerTile: 0, renderTimes: [] as number[] };
  function togglePanel(open: boolean) { panelToggle.setAttribute('aria-expanded', String(open)); panelBody.hidden = !open; redraw(); }
  panelToggle.addEventListener('click', () => togglePanel(Boolean(panelBody.hidden)), { signal });
  togglePanel(getComputedStyle(panelBody).display !== 'none');
  phoneQuery.addEventListener('change', () => { phone = phoneQuery.matches; togglePanel(!phone); }, { signal });

  const placeLabels = setupPlaceLabels(labels, manifest.landmarks, signal, redraw);
  const streetLabels = manifest.streets.map(street => {
    const label = document.createElement('span');
    label.className = 'pocket-street'; label.textContent = street.name; label.setAttribute('aria-hidden', 'true');
    labels.prepend(label);
    const [dx, dy] = project(street.along, 0, yaw);
    let angle = Math.atan2(dy, dx) * 180 / Math.PI;
    if (angle > 90) angle -= 180;
    if (angle < -90) angle += 180;
    label.style.transform = `translate(-50%, -50%) rotate(${angle}deg)`;
    const radians = angle * Math.PI / 180, w = label.offsetWidth || street.name.length * 6, h = label.offsetHeight || 14;
    const halfWidth = (Math.abs(Math.cos(radians)) * w + Math.abs(Math.sin(radians)) * h) / 2;
    const halfHeight = (Math.abs(Math.sin(radians)) * w + Math.abs(Math.cos(radians)) * h) / 2;
    return { street, label, halfWidth, halfHeight };
  });
  for (const landmark of manifest.landmarks.filter(l => l.id !== 'library' && l.group !== 'estate')) {
    const button = document.createElement('button');
    button.type = 'button'; button.textContent = landmark.short; button.dataset.place = landmark.id;
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => focus(landmark.id), { signal }); places.append(button);
  }
  const estates = document.createElement('select');
  estates.className = 'pocket-estates'; estates.setAttribute('aria-label', 'Explore estates');
  estates.add(new Option('Estates', ''));
  for (const landmark of manifest.landmarks.filter(l => l.group === 'estate')) estates.add(new Option(landmark.short, landmark.id));
  estates.addEventListener('change', () => { if (estates.value) focus(estates.value); }, { signal });
  const estateWrap = document.createElement('span'); estateWrap.className = 'pocket-estates-wrap'; estateWrap.append(estates); places.append(estateWrap);
  function placeFades() {
    const max = places.scrollWidth - places.clientWidth;
    places.classList.toggle('more-l', places.scrollLeft > 2);
    places.classList.toggle('more-r', max > 2 && places.scrollLeft < max - 2);
  }
  places.addEventListener('scroll', placeFades, { passive: true, signal });
  placeFades();
  function clampCenter() {
    const b = manifest.bounds, margin = 100;
    center = [Math.max(b[0] - margin, Math.min(b[2] + margin, center[0])), Math.max(b[1] - margin, Math.min(b[3] + margin, center[1]))];
  }
  function redraw() { if (!disposed && !frame) frame = requestAnimationFrame(update); }
  function focus(id: string) {
    const place = manifest.landmarks.find(l => l.id === id); if (!place) return;
    placeLabels.close();
    center = [...place.at]; scale = Math.min(MAX_SCALE, place.zoom); selected = id; redraw();
  }
  function home() { placeLabels.close(); center = [...square.at]; scale = 2.4; selected = 'home'; redraw(); }
  function setSeason(id: string) {
    if (!['spring', 'summer', 'autumn', 'winter'].includes(id)) return;
    season = id; failures = 0; status.hidden = true;
    element.querySelectorAll<HTMLButtonElement>('[data-season]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.season === id)));
    redraw();
  }
  function overview() {
    placeLabels.close();
    const b = manifest.bounds;
    const projected = boundsOf([[b[0], b[1]], [b[0], b[3]], [b[2], b[1]], [b[2], b[3]]].map(p => project(p as Point, 0, yaw)));
    const top = 30, bottom = height - (footer.getBoundingClientRect().top - element.getBoundingClientRect().top) + 24;
    scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, (width - 60) / (projected[2] - projected[0]), (height - top - bottom) / (projected[3] - projected[1])));
    center = unproject([(projected[0] + projected[2]) / 2, (projected[1] + projected[3]) / 2 + (bottom - top) / (2 * scale)], yaw);
    selected = 'overview'; redraw();
  }
  function pan(dx: number, dy: number) {
    placeLabels.close();
    const [u, v] = project(center, 0, yaw); center = unproject([u - dx / scale, v - dy / scale], yaw);
    clampCenter(); selected = ''; redraw();
  }
  function zoom(value: number, x = width / 2, y = height / 2) {
    placeLabels.close();
    const next = Math.max(MIN_SCALE, Math.min(MAX_SCALE, value));
    const [u, v] = project(center, 0, yaw), dx = x - width / 2, dy = y - height / 2;
    const anchor = unproject([u + dx / scale, v + dy / scale], yaw);
    const [au, av] = project(anchor, 0, yaw);
    center = unproject([au - dx / next, av - dy / next], yaw);
    scale = next; clampCenter(); selected = ''; redraw();
  }
  function screen(at: Point, z = 0): Point {
    const [u, v] = project(at, z, yaw), [cu, cv] = project(center, 0, yaw);
    return [width / 2 + (u - cu) * scale, height / 2 + (v - cv) * scale];
  }
  function reportError(message: string) {
    status.replaceChildren(document.createTextNode(message + ' '));
    const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = 'Try again'; retry.className = 'button';
    retry.onclick = () => { failed.clear(); failures = 0; status.hidden = true; redraw(); };
    status.append(retry); status.hidden = false;
  }
  function attach(item: CachedTile) {
    item.used = performance.now();
    item.canvas.style.zIndex = item.tile.level === levelFor(scale) && item.tile.key.startsWith(season + ':') ? '2' : '1';
    const span = item.tile.size / item.tile.resolution;
    item.canvas.style.transform = `translate(${item.tile.x * span - TILE_BLEED / item.tile.resolution}px,${item.tile.y * span - TILE_BLEED / item.tile.resolution}px)`;
    if (!item.canvas.isConnected) layer.append(item.canvas);
  }
  function update() {
    frame = 0; if (disposed) return;
    const [u, v] = project(center, 0, yaw);
    layer.style.transform = `translate(${width / 2 - u * scale}px, ${height / 2 - v * scale}px) scale(${scale})`;
    needed = tilesForView(center, scale, width, height, 1, yaw).filter(tile => manifest.chunks.some(chunk => intersects(tile.bounds, chunk.bounds)))
      .map(tile => ({ ...tile, key: `${season}:${tile.key}` }));
    const keys = new Set(needed.map(t => t.key)), complete = needed.every(t => cache.has(t.key));
    const group = (tile: Tile) => `${tile.key.split(':')[0]}/${tile.yaw}/${tile.level}`;
    if (complete && needed.length) fallbackView = group(needed[0]);
    for (const item of cache.values()) {
      if (keys.has(item.tile.key)) attach(item);
      else {
        const t = item.tile, span = t.size / t.resolution;
        const box = boundsOf([[t.x, t.y], [t.x + 1, t.y], [t.x + 1, t.y + 1], [t.x, t.y + 1]]
          .map(([x, y]) => screen(unproject([x * span, y * span], t.yaw))));
        if (!complete && group(t) === fallbackView && intersects(box, [0, 0, width, height])) attach(item); else item.canvas.remove();
      }
    }
    const rect = element.getBoundingClientRect();
    const occluders = [panel, compass, places, element.querySelector<HTMLElement>('.pocket-tools')!, distanceMarker, footer].map(el => {
      const r = el.getBoundingClientRect(); return [r.left - rect.left, r.top - rect.top, r.right - rect.left, r.bottom - rect.top] as [number, number, number, number];
    });
    const labelBounds = placeLabels.layout({ width, height, scale, bottomInset: height - occluders[occluders.length - 1][1] + 12, visible: showLabels.places, selected, occluders,
      anchor(landmark) { const [x, y] = screen(landmark.at, landmark.height); return [x, y - 10]; } });
    const occupied: { name: string; at: Point }[] = [];
    for (const { street, label, halfWidth, halfHeight } of streetLabels) {
      const p = screen(street.at), box: [number, number, number, number] = [p[0] - halfWidth - 5, p[1] - halfHeight - 5, p[0] + halfWidth + 5, p[1] + halfHeight + 5];
      const visible = showLabels.roads && scale >= 2 && box[0] > 10 && box[2] < width - 10 && box[1] > 15 && box[3] < height - 60 &&
        !labelBounds.concat(occluders).some(b => intersects(box, b)) &&
        !occupied.some(other => other.name === street.name && Math.hypot(other.at[0] - p[0], other.at[1] - p[1]) < 180);
      label.hidden = !visible;
      if (visible) { occupied.push({ name: street.name, at: p }); labelBounds.push(box); label.style.left = `${p[0]}px`; label.style.top = `${p[1]}px`; }
    }
    places.querySelectorAll<HTMLButtonElement>('button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.place || b.dataset.action) === selected)));
    estates.value = manifest.landmarks.some(l => l.id === selected && l.group === 'estate') ? selected : '';
    estates.classList.toggle('selected', !!estates.value);
    element.querySelector<HTMLButtonElement>('[data-action="in"]')!.disabled = scale >= MAX_SCALE;
    element.querySelector<HTMLButtonElement>('[data-action="out"]')!.disabled = scale <= MIN_SCALE;
    element.querySelector<HTMLOutputElement>('.pocket-zoom-value')!.value = `${Math.round(scale / 2.4 * 100)}%`;
    const metres = [10, 20, 50, 100, 200].find(m => m * Math.sqrt(1.5) * scale >= 45) || 200;
    element.querySelector<HTMLElement>('.pocket-scale')!.style.width = `${metres * Math.sqrt(1.5) * scale}px`;
    element.querySelector<HTMLElement>('.pocket-metres')!.textContent = `${metres} m`;
    progress.hidden = complete || !active; evict(); pump();
  }
  function evict() {
    const wanted = new Set(needed.map(t => t.key));
    let pixels = [...cache.values()].reduce((sum, item) => sum + tilePixels(item.tile), 0);
    for (const [key, item] of [...cache].sort((a, b) => a[1].used - b[1].used)) {
      if (pixels <= maxCachePixels && cache.size <= maxCacheEntries) break;
      if (wanted.has(key) || item.canvas.isConnected) continue;
      pixels -= tilePixels(item.tile); item.canvas.width = item.canvas.height = 0; cache.delete(key);
    }
    for (const [key] of [...chunks].sort((a, b) => a[1].used - b[1].used)) {
      if (chunks.size <= 96) break; chunks.delete(key);
    }
  }
  async function fetchChunk(file: string): Promise<SceneChunk> {
    const cached = chunks.get(file); if (cached) { cached.used = performance.now(); return cached.promise; }
    const controller = new AbortController(); controllers.add(controller);
    const promise = fetch(`/map/${file}?v=${manifest.version}`, { signal: controller.signal }).then(async r => {
      if (!r.ok) throw Error(`Map section ${file} is unavailable.`);
      const chunk = await r.json() as SceneChunk; requestedChunks.add(file); return chunk;
    }).catch(error => { chunks.delete(file); throw error; }).finally(() => controllers.delete(controller));
    chunks.set(file, { promise, used: performance.now() }); return promise;
  }
  async function dispatch(slot: Slot, tile: Tile) {
    slot.busy = true; slot.tile = tile; slot.id = ++sequence;
    metrics.maxConcurrent = Math.max(metrics.maxConcurrent, slots.filter(s => s.busy).length);
    try {
      const refs = manifest.chunks.filter(chunk => intersects(tile.bounds, chunk.bounds));
      const data = await Promise.all(refs.map(chunk => fetchChunk(chunk.file)));
      if (disposed || !needed.some(t => t.key === tile.key) || !active || document.hidden) { slot.busy = false; slot.tile = undefined; pump(); return; }
      const scene = mergeChunks(data, manifest, tile);
      metrics.maxBuildingsPerTile = Math.max(metrics.maxBuildingsPerTile, (scene.buildings as unknown[]).length);
      slot.timer = setTimeout(() => {
        slot.worker.terminate(); finishError(slot, tile, 'A map section took too long to draw.'); replaceWorker(slot);
      }, 20000);
      slot.worker.postMessage({ id: slot.id, tile, scene, boundary: manifest.boundary, dpr, season });
    } catch (error) { if (!disposed) finishError(slot, tile, String(error)); }
  }
  function pump() {
    if (disposed || !active || document.hidden) return;
    for (const slot of slots) {
      if (slot.busy) continue;
      const tile = needed.find(t => !cache.has(t.key) && (failed.get(t.key) || 0) < 2 && !slots.some(s => s.busy && s.tile?.key === t.key));
      if (tile) void dispatch(slot, tile);
    }
  }
  function finishError(slot: Slot, tile: Tile | undefined, error: string) {
    clearTimeout(slot.timer); slot.busy = false; slot.tile = undefined;
    if (tile) failed.set(tile.key, (failed.get(tile.key) || 0) + 1);
    console.error('Pocket City map:', error); failures++;
    if (failures >= 2) reportError('Some of the village could not be drawn.'); redraw();
  }
  function replaceWorker(slot: Slot) {
    slot.worker = new Worker(new URL('./tile.worker.ts', import.meta.url), { type: 'module' });
    slot.worker.onmessage = ({ data: result }: MessageEvent<TileResult>) => {
      if (disposed || result.id !== slot.id) { result.bitmap?.close(); return; }
      clearTimeout(slot.timer); const tile = slot.tile;
      if (!tile || result.error || !result.bitmap) { finishError(slot, tile, result.error || 'Empty map section.'); return; }
      const canvas = document.createElement('canvas');
      canvas.width = result.bitmap.width; canvas.height = result.bitmap.height; canvas.className = 'pocket-tile'; canvas.dataset.tile = tile.key;
      const span = (tile.size + TILE_BLEED * 2) / tile.resolution;
      Object.assign(canvas.style, { left: '0', top: '0', width: `${span}px`, height: `${span}px` });
      canvas.getContext('2d')!.drawImage(result.bitmap, 0, 0); result.bitmap.close();
      cache.set(tile.key, { tile, canvas, used: performance.now() }); slot.busy = false; slot.tile = undefined;
      metrics.rendered++; metrics.renderTimes.push(result.duration); if (metrics.renderTimes.length > 100) metrics.renderTimes.shift();
      if (!failures) status.hidden = true; document.documentElement.dataset.loaded = 'true'; redraw();
    };
    slot.worker.onerror = event => { event.preventDefault(); finishError(slot, slot.tile, event.message); };
  }
  if (typeof Worker !== 'function') throw Error('This browser does not support background map rendering.');
  for (let i = 0; i < Math.min(2, navigator.hardwareConcurrency || 2); i++) {
    const slot = { busy: false } as Slot; replaceWorker(slot); slots.push(slot);
  }

  element.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(button => button.addEventListener('click', () => {
    if (button.dataset.action === 'in') zoom(scale * 1.5);
    if (button.dataset.action === 'out') zoom(scale / 1.5);
    if (button.dataset.action === 'home') home();
    if (button.dataset.action === 'overview') overview();
  }, { signal }));
  element.querySelectorAll<HTMLButtonElement>('[data-season]').forEach(b => b.addEventListener('click', () => setSeason(b.dataset.season!), { signal }));
  element.querySelectorAll<HTMLButtonElement>('[data-legend]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.legend === 'home') home();
    if (b.dataset.legend === 'overview') overview();
    if (b.dataset.legend === 'green') focus('fields');
  }, { signal }));
  element.querySelectorAll<HTMLInputElement>('[data-label]').forEach(input => input.addEventListener('change', () => {
    showLabels[input.dataset.label as keyof typeof showLabels] = input.checked; redraw();
  }, { signal }));
  const control = (target: EventTarget | null) => target instanceof Element && !!target.closest('button, a, select, input, .pocket-panel, .pocket-label');
  element.addEventListener('wheel', event => {
    if (control(event.target)) return; event.preventDefault(); const r = element.getBoundingClientRect();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1);
    zoom(scale * Math.exp(-Math.max(-200, Math.min(200, delta)) * .0025), event.clientX - r.left, event.clientY - r.top);
  }, { passive: false, signal });
  const pointers = new Map<number, Point>();
  const centroid = (): Point => [...pointers.values()].reduce((sum, p) => [sum[0] + p[0] / pointers.size, sum[1] + p[1] / pointers.size] as Point, [0, 0] as Point);
  const distance = () => { const p = [...pointers.values()]; return p.length < 2 ? 1 : Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]); };
  element.addEventListener('contextmenu', event => { if (!control(event.target)) event.preventDefault(); }, { signal });
  element.addEventListener('pointerdown', event => {
    if (control(event.target) || event.button !== 0) return;
    event.preventDefault(); element.focus({ preventScroll: true });
    if (phone) togglePanel(false);
    pointers.set(event.pointerId, [event.clientX, event.clientY]); element.setPointerCapture(event.pointerId); element.classList.add('dragging');
  }, { signal });
  element.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return; const before = centroid(), dist = distance();
    pointers.set(event.pointerId, [event.clientX, event.clientY]); const after = centroid(), r = element.getBoundingClientRect();
    if (pointers.size > 1) {
      zoom(scale * distance() / Math.max(1, dist), before[0] - r.left, before[1] - r.top);
      pan(after[0] - before[0], after[1] - before[1]);
    } else pan(after[0] - before[0], after[1] - before[1]);
  }, { signal });
  const release = (event: PointerEvent) => {
    pointers.delete(event.pointerId);
    if (!pointers.size) element.classList.remove('dragging');
  };
  element.addEventListener('pointerup', release, { signal }); element.addEventListener('pointercancel', release, { signal });
  element.addEventListener('dblclick', event => {
    if (control(event.target)) return; const r = element.getBoundingClientRect(); zoom(scale * 1.5, event.clientX - r.left, event.clientY - r.top);
  }, { signal });
  element.addEventListener('keydown', event => {
    if (control(event.target)) return;
    const moves: Record<string, Point> = { ArrowLeft: [90, 0], ArrowRight: [-90, 0], ArrowUp: [0, 90], ArrowDown: [0, -90] };
    if (moves[event.key]) { event.preventDefault(); pan(...moves[event.key]); }
    else if (['+', '=', '-', '_', 'Home'].includes(event.key)) {
      event.preventDefault(); if (event.key === 'Home') home(); else zoom(scale * (event.key === '-' || event.key === '_' ? 1 / 1.5 : 1.5));
    }
  }, { signal });
  const observer = new ResizeObserver(() => { const r = element.getBoundingClientRect(); width = r.width; height = r.height; placeFades(); if (selected === 'overview') overview(); else redraw(); });
  observer.observe(element); document.addEventListener('visibilitychange', redraw, { signal });
  const api: VillageMap = {
    setActive(value) { active = value; if (!active) placeLabels.close(); if (active) redraw(); },
    dispose() {
      disposed = true; cancelAnimationFrame(frame); observer.disconnect(); events.abort(); controllers.forEach(c => c.abort());
      slots.forEach(s => { clearTimeout(s.timer); s.worker.terminate(); });
      cache.forEach(item => { item.canvas.width = item.canvas.height = 0; }); cache.clear(); chunks.clear(); element.replaceChildren();
      delete (window as unknown as { __lacebyMap?: unknown }).__lacebyMap;
    },
  };
  // Camera hooks and counters for the render/streaming checks, absent from normal production sessions.
  if (import.meta.env.DEV || new URLSearchParams(location.search).has('qa')) {
    (window as unknown as { __lacebyMap: unknown }).__lacebyMap = {
      focus, home, overview, pan, zoom, season: setSeason,
      get state() { return { center, scale, season, yaw, rasterYaw: yaw, needed: needed.length, cachedTiles: cache.size, loadedChunks: requestedChunks.size,
        totalChunks: manifest.chunks.length, chunkCache: chunks.size,
        cachePixels: [...cache.values()].reduce((sum, item) => sum + tilePixels(item.tile), 0), maxCachePixels, maxCacheEntries,
        busy: slots.filter(s => s.busy).length,
        pending: needed.filter(t => !cache.has(t.key)).length, ...metrics, villageBuildings: manifest.counts.buildings }; },
    };
  }
  overview(); return api;
}
