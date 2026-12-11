import test from 'node:test';
import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

for (const [name, budget, triangles] of [['sign', 5_000_000, 689_144], ['crest', 500_000, 87_244]]) {
  test(`the published ${name} decodes within its download budget and preserves all triangles`, async () => {
    const model = fileURLToPath(new URL(`../public/models/${name}.glb`, import.meta.url));
    assert.ok((await stat(model)).size < budget, `The published ${name} must stay under ${budget / 1e6} MB.`);
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    const document = await io.read(model);
    const primitives = document.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives());
    assert.ok(primitives.length > 0, 'The model must contain visible geometry.');
    assert.equal(primitives.reduce((sum, primitive) => sum + primitive.getIndices().getCount() / 3, 0), triangles);
    for (const primitive of primitives) {
      const positions = primitive.getAttribute('POSITION');
      const indices = primitive.getIndices();
      assert.ok(positions.getCount() > 0);
      assert.ok(positions.getArray().every(Number.isFinite), 'Decoded geometry must have finite positions.');
      assert.equal(indices.getCount() % 3, 0, 'Triangle indices must be complete.');
      assert.ok(indices.getArray().every((index) => index < positions.getCount()), 'Indices must reference valid vertices.');
    }
    assert.ok(document.getRoot().listTextures().every((texture) => texture.getImage()?.byteLength > 0));
  });
}
