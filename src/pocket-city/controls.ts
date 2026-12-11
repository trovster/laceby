import { COMPASS } from './compass.ts';

const seasonIcons = {
  spring: '<path d="M12 20V10m0 6c-5 0-6-3-6-5 4 0 6 2 6 5m0-2c4 0 6-2 6-4-3 0-6 1-6 4"/><path d="M12 9c-5 1-7-3-4-4-1-3 3-5 4-2 2-3 5-1 4 2 3 1 1 5-4 4Z" fill="#e8c5b1"/>',
  summer: '<circle cx="12" cy="12" r="4.1" fill="#f3d492"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  autumn: '<path d="M20 3C9 3 3 7 5 14c2 7 13 4 15-11Z" fill="#eac29b"/><path d="M3 21 15 9m-5 5v-4"/>',
  winter: '<path d="M12 2v20M3.5 7l17 10m-17 0 17-10M9 4l3 2 3-2M9 20l3-2 3 2M4 10l3-1V6m10 12v-3l3-1M4 14l3 1v3M17 6v3l3 1"/>',
};
const icon = (content: string, viewBox = '0 0 24 24') => `<svg aria-hidden="true" viewBox="${viewBox}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${content}</svg>`;

export function controls(): string {
  const seasons = Object.entries(seasonIcons).map(([id, svg]) => `<button type="button" class="pocket-chip" data-season="${id}" aria-pressed="${id === 'summer'}">${icon(svg)}${id[0].toUpperCase() + id.slice(1)}</button>`).join('');
  const roadIcon = '<path d="M10 12h28v10H10Z" fill="#f6dfad" stroke="#907959" stroke-width="1.25"/><path d="M14 16h20M14 19.2h12" stroke="#907959" stroke-width="1.3"/><path d="M22 22h4v18h-4Z" fill="#aa7961" stroke="#755748" stroke-width="1.15"/><path d="m16 40.4 16 0" stroke="#806b59" stroke-width="1.3"/>';
  const placeIcon = '<path d="m7 25 15-12 15 12v14.4H7Z" fill="#e18972" stroke="#985a4a" stroke-width="1.25"/><path d="m7 25 15-12 15 12" stroke="#785954" stroke-width="1.4"/><path d="M18 39.4V30h8v9.4Z" fill="#5c6460"/><path d="M28 16h13v11H28Z" fill="#f8ebce" stroke="#907959" stroke-width="1.2"/><path d="M31 20h7M31 23h5" stroke="#965944"/>';
  return `<div class="pocket-interaction" aria-hidden="true"></div><div class="pocket-tiles" aria-hidden="true"></div>
    <div class="pocket-labels" aria-label="Places on the map"></div>
    <aside class="pocket-panel" aria-label="Map Options And Seasons">
      <button type="button" class="pocket-panel-toggle" aria-controls="pocket-panel-body">Map ${icon('<path d="m5 9 7 7 7-7"/>')}</button>
      <div id="pocket-panel-body">
        <section class="pocket-seasons" aria-label="Season"><h2>Season</h2><div class="pocket-chips">${seasons}</div></section>
        <section class="pocket-options" aria-labelledby="pocket-options-title"><h2 id="pocket-options-title">Options</h2>
          <label class="pocket-check">${icon(roadIcon, '0 0 48 48')}<span>Road Names</span><input type="checkbox" data-label="roads" checked></label>
          <label class="pocket-check">${icon(placeIcon, '0 0 48 48')}<span>Place Names</span><input type="checkbox" data-label="places" checked></label>
        </section>
      </div>
    </aside>
    <div class="pocket-bottom">
      <p class="pocket-hint">${icon('<path d="M8 13V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v6c0 4-3 6-7 6-3 0-5-1-7-4l-3-4a1.7 1.7 0 0 1 2.5-2Z"/>')}<span>Drag to move · Scroll to zoom</span></p>
      <nav class="pocket-places" aria-label="Explore Laceby"><button type="button" data-action="home">Centre</button><button type="button" data-action="overview">Whole Village</button></nav>
    </div>
    <div class="pocket-tools" aria-label="Map view controls">
      <button type="button" data-action="out" aria-label="Zoom out">${icon('<path d="M5 12h14"/>')}</button><output class="pocket-zoom-value" aria-label="Zoom">100%</output><button type="button" data-action="in" aria-label="Zoom in">${icon('<path d="M12 5v14M5 12h14"/>')}</button>
    </div>
    ${COMPASS}
    <span class="pocket-progress" role="status" hidden>Drawing the neighbourhood…</span>
    <div class="pocket-distance"><span class="pocket-metres"></span><span class="pocket-scale"></span></div>`;
}
