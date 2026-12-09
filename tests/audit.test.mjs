import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'laceby-audit-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ['tools', 'src', 'public', 'dist']) mkdirSync(join(root, dir));
  copyFileSync(new URL('../tools/audit-public.mjs', import.meta.url), join(root, 'tools/audit-public.mjs'));
  const write = (path, content) => writeFileSync(join(root, path), content);
  for (const path of ['CNAME', 'public/CNAME', 'dist/CNAME']) write(path, 'laceby.trovster.com\n');
  write('index.html', '<html></html>');
  write('dist/index.html', '<html></html>');
  const allow = (extra = []) => write('tools/public-assets.json', JSON.stringify({ files: ['public/CNAME', ...extra] }));
  allow();
  return {
    write, allow,
    run: (...args) => spawnSync(process.execPath, [join(root, 'tools/audit-public.mjs'), ...args], { encoding: 'utf8' }),
  };
}

test('a clean production deployment passes', (t) => {
  assert.equal(fixture(t).run('--dist').status, 0);
});

test('a mismatched production domain blocks deployment', (t) => {
  const f = fixture(t);
  f.write('dist/CNAME', 'photogrammetry.trovster.com');
  const result = f.run('--dist');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Production CNAME missing/);
});

test('unlisted public assets are rejected', (t) => {
  const f = fixture(t);
  f.write('public/unreviewed.glb', 'model');
  const result = f.run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Unreviewed public asset/);
});

test('images carrying location metadata are rejected even when listed', (t) => {
  const f = fixture(t);
  f.allow(['public/capture.jpg']);
  f.write('public/capture.jpg', Buffer.from('Exif\0\0GPS'));
  const result = f.run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Image carries EXIF/);
});

test('private environment files in built output are rejected', (t) => {
  const f = fixture(t);
  f.write('dist/.env.local', 'PRIVATE=value');
  const result = f.run('--dist');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Private or raw artifact/);
});
