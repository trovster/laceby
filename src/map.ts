import { map as createMap, tileLayer } from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Village centre: Gazetteer of British Place Names, GBPN25200.
const LACEBY: [number, number] = [53.541148, -0.169076];

export function setupMap(element: HTMLElement) {
  const map = createMap(element, { zoomControl: false }).setView(LACEBY, 15);
  const status = document.getElementById('map-status')!;
  const tiles = tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  tiles.on('tileerror', () => {
    status.textContent = 'Map tiles are unavailable. Check your connection and try again.';
    status.hidden = false;
  });
  tiles.on('tileload', () => { status.hidden = true; });
  new ResizeObserver(() => map.invalidateSize()).observe(element);
  return map;
}
