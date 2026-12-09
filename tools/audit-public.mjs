// Public-asset and deployment audit (adapted from the photogrammetry project).
//   node tools/audit-public.mjs          check public/ against tools/public-assets.json, CNAME and src/ imports
//   node tools/audit-public.mjs --dist   also check the built dist/ output
// Throws on the first problem. `auditPublic()` is exported for tests/audit.test.ts.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DOMAIN = 'laceby.trovster.com';
const MODEL_MAX_MB = 50; // GitHub Pages rejects files over 100 MB; keep scenes well under it
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Private captures and raw processing output must never be published, in public/ or in dist/.
const PRIVATE_DIR = /(^|\/)(artifacts|data|shots|\.venv|\.git|raw|originals?|projects?|downloads?|\.agents|\.claude|\.codex|\.aws)(\/|$)/i;
const PRIVATE_FILE = /\.(dng|raw|arw|cr2|nef|tiff?|heic|heif|las|laz|e57|ply|obj|fbx|psx|rcproj|zip|tar|gz|tgz|pdf|py|pyc|log|key|pem|crt|map)$|(^|\/)\.env/i;
const MODEL_FILE = /\.(glb|gltf|spz|splat|ksplat|sog)$/i;

// Published images must not carry EXIF (which holds GPS): JPEG "Exif", WebP "EXIF" and PNG "eXIf" chunks.
const hasExif = (file) => {
  const buf = fs.readFileSync(path.join(root, file));
  return /\.jpe?g$/i.test(file) ? buf.includes('Exif\0\0') : /\.webp$/i.test(file) ? buf.includes('EXIF') : /\.png$/i.test(file) ? buf.includes('eXIf') : false;
};

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const name = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) throw Error('Published files must not link to private source files: ' + name);
    return entry.isDirectory() ? walk(name) : [path.relative(root, name).split(path.sep).join('/')];
  });

function checkFiles(files, prefix) {
  for (const name of files) {
    const rel = name.slice(prefix.length);
    if (PRIVATE_DIR.test(rel) || PRIVATE_FILE.test(rel)) throw Error(`Private or raw artifact in ${prefix}: ${name}`);
    if (MODEL_FILE.test(rel) && fs.statSync(path.join(root, name)).size > MODEL_MAX_MB * 1024 * 1024) throw Error(`Model over ${MODEL_MAX_MB} MB: ${name}`);
    if (hasExif(name)) throw Error('Image carries EXIF/GPS metadata; strip it before publishing: ' + name);
  }
}

export function auditPublic({ dist = false } = {}) {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'tools/public-assets.json'), 'utf8'));
  const expected = new Set(manifest.files);
  const files = walk(path.join(root, 'public'));
  for (const name of files) if (!expected.has(name)) throw Error('Unreviewed public asset: ' + name + '; update tools/public-assets.json for intentional runtime assets.');
  for (const name of expected) if (!files.includes(name)) throw Error('Missing public runtime asset: ' + name);
  checkFiles(files, 'public/');

  const cname = fs.readFileSync(path.join(root, 'CNAME'), 'utf8').trim();
  if (cname !== DOMAIN || fs.readFileSync(path.join(root, 'public/CNAME'), 'utf8').trim() !== cname) throw Error('Custom domain files disagree: CNAME and public/CNAME must both be ' + DOMAIN + '.');

  // Shipped source never reaches into the ignored private directories.
  const importsPrivate = /(?:from\s*|import\s*\(?\s*|url\(\s*|src=|href=)['"]?[^'")\s]*(?:^|\/)(?:artifacts|data|\.venv|shots)\//;
  for (const name of [...walk(path.join(root, 'src')), 'index.html']) {
    if (!/\.(ts|js|mjs|json|css|html)$/.test(name)) continue;
    const text = fs.readFileSync(path.join(root, name), 'utf8');
    if (importsPrivate.test(text.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n'))) throw Error('Shipped source references private artifacts/ or data/: ' + name);
  }

  let output = [];
  if (dist) {
    const built = path.join(root, 'dist');
    if (!fs.existsSync(built)) throw Error('Build dist/ before auditing the deployment.');
    output = walk(built);
    checkFiles(output, 'dist/');
    for (const name of output) {
      if (!/\.(js|css|html|svg|json|xml|txt|webmanifest)$/.test(name)) continue;
      if (/\/(artifacts|data)\/|\.venv\//.test(fs.readFileSync(path.join(root, name), 'utf8'))) throw Error('dist/ output refers to private paths: ' + name);
    }
    if (!output.includes('dist/index.html')) throw Error('dist/index.html is missing.');
    if (!fs.existsSync(path.join(built, 'CNAME')) || fs.readFileSync(path.join(built, 'CNAME'), 'utf8').trim() !== cname) throw Error('Production CNAME missing.');
  }
  return { publicFiles: files.length, distFiles: output.length };
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = process.argv.includes('--dist');
  const r = auditPublic({ dist });
  if (dist) console.log(`Deployment audit passed: ${r.distFiles} files; no captures, raw models or metadata-bearing images.`);
  console.log(`Public asset audit passed: ${r.publicFiles} explicitly allowed runtime assets.`);
}
