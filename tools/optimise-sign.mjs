import { mkdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const source = fileURLToPath(new URL('../sign.glb', import.meta.url));
const output = fileURLToPath(new URL('../public/models/sign.glb', import.meta.url));
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder': MeshoptEncoder,
  'meshopt.decoder': MeshoptDecoder,
});
const document = await io.read(source);
// Preserve all triangles and the original JPEG; quantise and compress the geometry.
await document.transform(dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
await mkdir(new URL('../public/models/', import.meta.url), { recursive: true });
await io.write(output, document);
const original = (await stat(source)).size;
const optimised = (await stat(output)).size;
console.log(`Sign: ${(original / 1e6).toFixed(2)} MB → ${(optimised / 1e6).toFixed(2)} MB (${(100 * (1 - optimised / original)).toFixed(1)}% smaller).`);
