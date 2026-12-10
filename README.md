# Laceby

An interactive map and 3D objects from Laceby, Lincolnshire, UK. A static Vite + TypeScript project, using Three.js for the object viewer and Leaflet with OpenStreetMap tiles for the map. It follows the setup of the neighbouring `photogrammetry` project and is prepared for GitHub Pages at <https://laceby.trovster.com/>.

The opening view is a centred, slowly rotating 3D village sign, with drag, zoom and pan controls. **Enter** opens the map template; this button is centred on mobile. There is no header or footer on the opening view.

The map uses Leaflet and OpenStreetMap tiles, centred on Laceby. Its navigation includes **Sign** for the village sign, **Crest** for the shield, **Photo** for the original sign photograph and **Notes** for controls and credits. The map is a starting template for exploring the town and can be replaced with a Three.js street scene.

## Local development

Requires Node.js 24 or newer (`.nvmrc` pins 24).

```sh
npm ci
```

With Flock, open <https://laceby.trovster.test/>. Flock manages Vite and its port automatically. This checkout is linked and secured. To set up another checkout:

```sh
flock link --domain laceby.trovster.test
flock type node
flock secure
cp .env.example .env.local
```

`.env.local` is ignored and controls the allowed host and secure hot-reload socket through Flock. These settings are read only by the development server and cannot change the production build. Do not run another Vite process when using Flock.

Without Flock, leave `.env.local` absent (or clear its `HMR_*` entries), run `npm run dev` and open <http://127.0.0.1:5194/>. Use `npm run preview` to inspect a production build at <http://127.0.0.1:5195/>.

## Checks

```sh
npm run check
npm test
npm run build
npm run audit -- --dist
```

The build audits public assets, checks TypeScript and writes `dist/`. CI also tests that the deployment audit rejects unreviewed files, private environment files, image metadata and incorrect domains. Only `dist/` is uploaded by the Pages workflow.

## 3D models

The original `sign.glb` in the repository root can be committed alongside the optimised model. It is blocked by the dev server and excluded from the production build. The published model is `public/models/sign.glb`, compressed from **20.82 MB to 4.21 MB** (79.8% smaller) with glTF Transform and Meshopt. All **689,144 triangles** and the byte-identical JPEG texture are retained. Geometry is quantised; there is no mesh simplification or texture resizing.

To regenerate the published model after replacing the original:

```sh
npm run optimise:sign
```

The original photograph is `sign.jpg`. Its published copy, `public/images/sign.webp`, keeps the full 1200 × 1600 resolution with metadata removed. To regenerate it with `cwebp`:

```sh
cwebp -q 82 -m 6 -metadata none sign.jpg -o public/images/sign.webp
```

The original `crest.glb` is also kept in the repository root, blocked by the dev server and excluded from the build. Its published copy, `public/models/crest.glb`, is compressed from **2.24 MB to 0.29 MB** (86.8% smaller), retaining all **87,244 triangles** and the original materials. Regenerate it with:

```sh
npm run optimise:crest
```

The shared loader includes Meshopt decoding. Both models are framed to fit the viewport, auto-rotate unless reduced motion is requested, and support orbiting, zooming and panning. The sign dialog reuses the opening view's renderer. The crest loads only when its popover is first opened and is reused on subsequent visits. Animation pauses while a model is hidden or the page is hidden. Map entry and Photo remain available if WebGL or model loading fails.

`src/viewer.ts` owns the shared model renderer, `src/map.ts` owns the map template, and `src/main.ts` handles entry and popovers. Published assets must be listed in `tools/public-assets.json`.

## Social previews and icons

`public/og-image.png` is a 1200 × 630 social preview rendered directly from the original `sign.glb`, with the muted site palette and Laceby title. Open Graph and large Twitter/X cards reference its absolute production URL and include image dimensions and alt text.

Browser icons use a front view of the same mesh: PNGs at 16, 32 and 48 pixels, a multi-size `favicon.ico`, 192 and 512 pixel icons, and an opaque 180 × 180 `apple-touch-icon.png`. Regenerate the complete set with:

```sh
npm run branding
```

The generator uses the model's actual geometry, normals and embedded texture, with fixed orthographic views and studio lighting. It runs locally without a browser or GPU. Generated images are committed and need no regeneration during deployment.

Keep original photos, raw meshes and processing projects in the ignored `artifacts/` and `data/` directories. Screenshots go in `shots/`. Publish only reviewed assets without EXIF metadata; the Vite server also denies access to private directories and environment files.

## Production domain and deployment

The production domain is **laceby.trovster.com**. Root `CNAME`, `public/CNAME`, package metadata and the canonical URL all use it. Vite copies `public/CNAME` into `dist/CNAME`. The site uses `/` as its base for the custom domain.

The remote is [trovster/laceby](https://github.com/trovster/laceby). Pushes to `main` trigger the **Deploy Laceby** workflow. To configure hosting for the repository:

1. Use `https://github.com/trovster/laceby.git` as the remote and push `main`.
2. In repository Settings → Pages, choose **GitHub Actions** as the source and set **laceby.trovster.com** as the custom domain.
3. In DNS, add a **CNAME** record named **laceby** pointing to **trovster.github.io**.
4. Enable **Enforce HTTPS** once GitHub has issued the certificate.
5. Run **Deploy Laceby** from Actions if the first push happened before Pages was enabled.

The CNAME files alone do not configure the custom domain for an Actions deployment; the Pages setting is also required. See [GitHub's custom-domain instructions](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site). `check.yml` validates pull requests and pushes; `pages.yml` builds and deploys `main` or a manual dispatch.

## Sources and licences

- [Three.js](https://threejs.org/) — MIT; the viewer uses OrbitControls and GLTFLoader.
- [Hugeicons](https://hugeicons.com/) — MIT; interface icons use the official free Stroke Rounded package, with a 3D view icon for the model.
- [Leaflet](https://leafletjs.com/) — BSD-2-Clause.
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), with attribution displayed on the map. Tiles use the standard HTTPS service and normal browser caching; follow the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/) and choose another provider if traffic outgrows the community service. Change the tile layer in `src/map.ts` to switch providers.
- The village centre, `53.541148, -0.169076`, comes from the [Gazetteer of British Place Names](https://gazetteer.org.uk/place/Laceby%2C_Lincolnshire_25200).

A personal, non-commercial project. Project code and future models are unlicensed unless stated otherwise.
