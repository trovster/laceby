// Render social artwork and browser icons directly from the original GLB.
// Orthographic, textured software rendering keeps exports repeatable without a browser or GPU.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import sharp from 'sharp';

const root = new URL('../', import.meta.url);
const pub = (name) => fileURLToPath(new URL(`public/${name}`, root));
const PAPER = '#eceff2';
const doc = await new NodeIO().read(fileURLToPath(new URL('sign.glb', root)));
const primitive = doc.getRoot().listMeshes()[0].listPrimitives()[0];
const positions = primitive.getAttribute('POSITION').getArray();
const normals = primitive.getAttribute('NORMAL').getArray();
const uv = primitive.getAttribute('TEXCOORD_0').getArray();
const indices = primitive.getIndices().getArray();
const texture = primitive.getMaterial().getBaseColorTexture().getImage();
const { data: texels, info } = await sharp(texture).removeAlpha().raw().toBuffer({ resolveWithObject: true });

function renderSign(yaw, pitch, resolution = 1024) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch);
  const rotated = new Float32Array(positions.length);
  const lights = new Float32Array(positions.length / 3);
  const min = [Infinity, Infinity], max = [-Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    const x = cy * positions[i] + sy * positions[i + 2];
    const z = -sy * positions[i] + cy * positions[i + 2];
    const y = cx * positions[i + 1] - sx * z;
    rotated[i] = x;
    rotated[i + 1] = y;
    rotated[i + 2] = sx * positions[i + 1] + cx * z;
    min[0] = Math.min(min[0], x); min[1] = Math.min(min[1], y);
    max[0] = Math.max(max[0], x); max[1] = Math.max(max[1], y);
    const nx = cy * normals[i] + sy * normals[i + 2];
    const nz0 = -sy * normals[i] + cy * normals[i + 2];
    const ny = cx * normals[i + 1] - sx * nz0;
    const nz = sx * normals[i + 1] + cx * nz0;
    // A soft key from the upper left and a cool fill, matching the site's studio lighting.
    lights[i / 3] = .72 + .35 * Math.max(0, -.424 * nx + .566 * ny + .707 * nz)
      + .1 * Math.max(0, .784 * nx + .196 * ny - .588 * nz);
  }
  const scale = (resolution - 64) / Math.max(max[0] - min[0], max[1] - min[1]);
  const ox = (resolution - (max[0] - min[0]) * scale) / 2;
  const oy = (resolution - (max[1] - min[1]) * scale) / 2;
  for (let i = 0; i < rotated.length; i += 3) {
    rotated[i] = (rotated[i] - min[0]) * scale + ox;
    rotated[i + 1] = (max[1] - rotated[i + 1]) * scale + oy;
  }
  const pixels = Buffer.alloc(resolution * resolution * 4);
  const depth = new Float32Array(resolution * resolution).fill(-Infinity);
  for (let triangle = 0; triangle < indices.length; triangle += 3) {
    const a = indices[triangle], b = indices[triangle + 1], c = indices[triangle + 2];
    const ax = rotated[a * 3], ay = rotated[a * 3 + 1];
    const bx = rotated[b * 3], by = rotated[b * 3 + 1];
    const ccx = rotated[c * 3], ccy = rotated[c * 3 + 1];
    const area = (by - ccy) * (ax - ccx) + (ccx - bx) * (ay - ccy);
    if (Math.abs(area) < 1e-8) continue;
    const left = Math.max(0, Math.floor(Math.min(ax, bx, ccx)));
    const right = Math.min(resolution - 1, Math.ceil(Math.max(ax, bx, ccx)));
    const top = Math.max(0, Math.floor(Math.min(ay, by, ccy)));
    const bottom = Math.min(resolution - 1, Math.ceil(Math.max(ay, by, ccy)));
    for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
      const wa = ((by - ccy) * (x + .5 - ccx) + (ccx - bx) * (y + .5 - ccy)) / area;
      const wb = ((ccy - ay) * (x + .5 - ccx) + (ax - ccx) * (y + .5 - ccy)) / area;
      const wc = 1 - wa - wb;
      if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue;
      const z = wa * rotated[a * 3 + 2] + wb * rotated[b * 3 + 2] + wc * rotated[c * 3 + 2];
      const pixel = y * resolution + x;
      if (z <= depth[pixel]) continue;
      depth[pixel] = z;
      const u = Math.max(0, Math.min(1, wa * uv[a * 2] + wb * uv[b * 2] + wc * uv[c * 2]));
      const v = Math.max(0, Math.min(1, wa * uv[a * 2 + 1] + wb * uv[b * 2 + 1] + wc * uv[c * 2 + 1]));
      const tx = Math.round(u * (info.width - 1)), ty = Math.round(v * (info.height - 1));
      const source = (ty * info.width + tx) * info.channels;
      const light = wa * lights[a] + wb * lights[b] + wc * lights[c];
      for (let channel = 0; channel < 3; channel++) pixels[pixel * 4 + channel] = Math.min(255, Math.round(texels[source + channel] * light));
      pixels[pixel * 4 + 3] = 255;
    }
  }
  return sharp(pixels, { raw: { width: resolution, height: resolution, channels: 4 } }).png().toBuffer();
}

await mkdir(new URL('public/', root), { recursive: true });
const sign = await renderSign(-12 * Math.PI / 180, -3 * Math.PI / 180);
const front = await renderSign(0, 0);
const signPanel = await sharp(sign).resize(610, 610).png().toBuffer();
const text = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <rect width="1200" height="630" fill="${PAPER}"/>
  <text x="72" y="278" font-family="Georgia,serif" font-size="88" letter-spacing="-4" fill="#1f2a33">Laceby</text>
  <text x="76" y="322" font-family="Arial,sans-serif" font-size="15" letter-spacing="2.8" fill="#5d6873">LINCOLNSHIRE, ENGLAND</text>
  <path d="M76 354h52" stroke="#c6ccd3" stroke-width="2"/>
  <text x="76" y="566" font-family="Menlo,monospace" font-size="16" fill="#5d6873">laceby.trovster.com</text>
</svg>`);
await sharp(text).composite([{ input: signPanel, left: 560, top: 10 }]).removeAlpha().png().toFile(pub('og-image.png'));

const pngs = new Map();
for (const size of [16, 32, 48, 192, 512]) {
  const png = await sharp(front).resize(size, size).png().toBuffer();
  pngs.set(size, png);
  await writeFile(pub(size <= 48 ? `favicon-${size}.png` : `icon-${size}.png`), png);
}
const apple = await sharp(front).resize(164, 164).png().toBuffer();
await sharp({ create: { width: 180, height: 180, channels: 3, background: PAPER } })
  .composite([{ input: apple, left: 8, top: 8 }]).removeAlpha().png().toFile(pub('apple-touch-icon.png'));

// Standard PNG-in-ICO container with 16, 32 and 48 pixel variants.
const sizes = [16, 32, 48];
const header = Buffer.alloc(6 + sizes.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
for (const [index, size] of sizes.entries()) {
  const entry = 6 + index * 16;
  header[entry] = header[entry + 1] = size;
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(pngs.get(size).length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += pngs.get(size).length;
}
await writeFile(pub('favicon.ico'), Buffer.concat([header, ...sizes.map((size) => pngs.get(size))]));
console.log('Rendered og-image.png, favicon.ico, PNG favicons, app icons and apple-touch-icon.png from sign.glb.');
