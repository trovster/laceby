// Pocket City's original build order, also used by the Mulberries project.
import projection from '../../vendor/pocket-city/kit/projection.js?raw';
import models from '../../vendor/pocket-city/kit/models.js?raw';
import figures from '../../vendor/pocket-city/kit/streetFigures.js?raw';
import city from '../../vendor/pocket-city/kit/city.js?raw';
import foliage from '../../vendor/pocket-city/kit/foliage.js?raw';
import painter from '../../vendor/pocket-city/kit/painter.js?raw';
import landmarks from './landmarks.js?raw';
import terrain from './terrain.js?raw';
import config from '../../pocket-city/city.json';
import roofGeometry from './roof-geometry.js?raw';
import roofs from './roofs.js?raw';

function substitute(source: string, from: string, to: string): string {
  if (!source.includes(from)) throw Error('Pocket City kit changed: check the tile adapter.');
  return source.replace(from, to);
}
// A tree must look identical in adjacent tiles, regardless of the number/order of nearby trees.
const tileCity = substitute(substitute(city, 'seed:i+1,m,lod:CITY_LOD', "seed:hash(x+','+y),m,lod:CITY_LOD"),
  'cols[i%cols.length]', "cols[hash(x+','+y)%cols.length]");
const tileFoliage = substitute(foliage, 'tr.i*172.3+4.2', "(hash(tr.x+','+tr.y)%10007)*172.3+4.2");

export function createRenderer(): (scene: unknown, city: unknown) => (message: unknown) => { bitmap: ImageBitmap } {
  // Trusted, vendored kit scripts share a private scope per tile; no remote code is evaluated.
  return new Function('SCENE', 'CITY', [projection, models, figures, landmarks, roofGeometry.replaceAll('export function', 'function'), roofs, tileCity,
    tileFoliage, painter, terrain, 'return renderTileFrame;'].join('\n')) as never;
}
export { config };
