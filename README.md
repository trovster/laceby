# Laceby

An interactive Pocket City map and 3D objects from Laceby, Lincolnshire, UK. A static Vite + TypeScript project, using the Pocket City drawing kit for the village and Three.js for the sign and crest. It is prepared for GitHub Pages at <https://laceby.trovster.com/>.

The site opens directly in the north-facing Whole Village view. The sign and crest load on demand in large, transparent 3D popovers; their square close buttons sit over Notes in the top-right navigation, while the background stays blurred. A click at least 50 px beyond either side of the projected model closes it; dragging and nearby clicks remain safe. The header matches Mulberries, including its North East Lincolnshire subtitle, with a small vector illustration of the village sign beside Laceby.

The map covers Laceby, including the A46 between the western A18/Barton Street junction and the eastern Marshall BMW junction. Aylesby and two detached outlying housing pockets are excluded. Generic low-detail houses follow real OpenStreetMap footprints. St Margaret’s Church, Butt Lane playing fields, Stanford school and the community library, and the village square receive extra detail. The Mulberries, Bishops Grange (the Blyth Way estate), Levesbi Park (Field Head Road), the allotments, Laceby Cemetery, Rookery House and the Royal British Legion are labelled focus areas. Place navigation moves the view without highlighting or outlining the mapped area. Estates are grouped in one dropdown. Properties and landscape south of the A46, the western service station, the selected blocks and houses west of Cooper Lane, and detached outlying properties are omitted; only the two bypass carriageways remain along the southern edge. The map edges taper gently into warm paper.

Drag to move and scroll/pinch to zoom between 15% and 200%. The map stays north-facing; the fixed compass artwork matches Mulberries. Arrow keys move, +/− zoom, and Home returns to the centre. The floating panel follows Mulberries' top-left offsets and contains four seasons and an Options section for Road Names and Place Names, with icons and right-aligned checkboxes. It starts closed at widths up to 760 px. Zoom controls sit on the right, the scale has its own bottom-left corner, and the hand-icon gesture hint is centred above the more spacious focus tabs and Estates dropdown. Road names follow their mapped direction and repeat along longer streets, including Cooper Lane, Grimsby Road, Charles Avenue, Keith Crescent and Hawerby Road. Overlapping labels and labels under controls are hidden. Attribution and research links live in Notes.

The navigation contains **Sign**, **Crest** and **Notes**. The Photo button is hidden. The map occupies the full workspace beneath it.

Click a place label to expand that same label into a compact information card. Labels use actual text measurements and wrap when needed. The title moves to the top; once the card stops moving, the description and links fade in at a fixed position. Cards grow with their content, including later text or image changes, and scroll only when the available viewport height is exhausted. The map stays visible and the camera stays put. Close, Escape, clicking elsewhere or navigating the map folds it back. One card opens at a time, with positioning that keeps it inside the viewport and away from map controls. Reduced motion skips the transitions. Descriptions and links live in `src/pocket-city/place-info.ts`; its optional `photo` field supports a photograph, alt text and credit when photos are confirmed. No photo placeholders or image requests appear in the meantime. The Mulberries link lives in its map card rather than the header.

## Pocket City map

The integration follows the neighbouring Mulberries project's approach: the unmodified Pocket City kit is vendored with its licence and runs inside background workers. `src/pocket-city/landmarks.js` uses its landmark extension; `terrain.js` adapts the display plinth into continuous, low-detail map ground. The palette, projection, building/roof painters and foliage come from Pocket City; the local roof adapter clips slopes and attic faces to measured house outlines.

This is a streamed atlas, rather than a single full-village canvas:

- `public/map/manifest.json` is a small spatial index. Village data is split into 180 m geographic chunks, fetched only for visible sections and a neighbouring margin. The visible village sections load immediately on arrival; 3D model files wait until their popovers are opened.
- At most two workers draw raster tiles, prioritising the centre of the viewport. Each job constructs only buildings intersecting that tile, including roof/shadow overlap. Overview zoom uses smaller tiles to keep jobs bounded too.
- Dragging and zoom transform existing tiles immediately, reusing the last complete zoom level while new sections are drawn. Every tile uses the fixed north-facing Pocket City camera. Shared edge bleed and opaque paper prevent seams at fractional zoom.
- Raster memory is budgeted to 64 × 384² pixels on desktop, 40 × 384² on touch devices, at a maximum device-pixel ratio of 1.5. Data has a separate 96-chunk cache. Hidden tabs and open dialogs pause new work; HMR disposes workers, canvases and requests.
- Street/building positions are measured; heights, generic façades, garden trees, short driveway connections, football markings and small furniture are illustrative. Research links are retained in the in-page Notes. Local research and audit reports under `pocket-city/` are ignored; `pocket-city/city.json` and the vendored kit remain required build inputs.

Every generic residential roof is clipped to its measured footprint, including closed attic faces at irregular corners. Attached homes in simple rows share a ridge frame and roof colour. Automated checks cover all 1,492 residential footprints, including 648 homes with a shared ridge. OSM supplies no roof-shape tags here, so this checks drawing geometry rather than claiming surveyed roof forms. The tennis site contains two connected courts; the football pitch is 90 m north-to-south and 50 m east-to-west, with goals north and south. The square stays empty.

The committed map was prepared from the 10 December 2026 OSM extract: 1,539 buildings and 255 mapped/illustrative trees, in 65 data chunks, with 1,169 illustrative driveway links. The source plot is 2,400 m square; the displayed boundary follows Laceby and its road connections rather than that square. Runtime map requests use the site's own files and need no external map API.

To regenerate map data, use Python 3.9+ with Shapely installed:

```sh
python3 tools/map/prepare.py --fetch
```

Omit `--fetch` to reuse `pocket-city/work/osm.json`. The authoring script uses the vendored skill's fetch, plot and prep tools, drives on the left, retains the bypass and both junctions, simplifies the northwest A18 approach, removes roads west of the roundabout, the northern dogleg, the isolated house and detached outlying parcels, corrects sports courts tagged as buildings, and writes the reviewed runtime assets and manifest. Intermediate extracts and standalone check pages stay in ignored `pocket-city/work/`, which the development server also blocks. Ordinary builds need neither Python nor network access.

For headless visual and streaming checks (Chrome/Chromium required; set `CHROME` if needed), run against Flock:

```sh
npm run render:map
npm run render:map -- --mobile
npm run render:map -- --dist
npm run render:map -- --dist --roof-audit
npm run render:labels
npm run render:labels -- --mobile
```

The checks verify Whole Village startup through bounded drawing jobs, responsive control placement, a closed small-screen panel, mouse/touch panning, fixed north orientation through mouse/touch gestures, pinch zoom, keyboard reset, tile reuse, landmark/estate navigation, mobile tab scrolling, the 15–200% limits, blurred model popovers with square close over Notes and guarded side dismissal, seasons, cache limits and absence of runtime OSM API requests. `--dist` serves the built files directly through Chrome's test protocol, so a second development server is unnecessary. `--roof-audit` captures close views covering every residential roof and writes a coverage report. Screenshots and reports go to ignored `shots/`. The church was also checked through the skill's standalone build/render tools from six yaws and above.

After a production build, `render:labels` checks all 13 complete labels, staged expansion and stationary information fades, content-driven sizing without unnecessary scrolling, longer Legion text, unchanged camera position, links, keyboard/outside dismissal, hidden-label accessibility, reduced motion and small/landscape screens. It also checks the inset Estates chevron and the removal of The Mulberries header link.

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

The shared loader includes Meshopt decoding. Both models are framed to fit the viewport, auto-rotate unless reduced motion is requested, and support orbiting, zooming and panning. Each model loads only when its popover is first opened and is reused on subsequent visits. The dialog and canvas are transparent, their backdrop blurs the map, and the models fill the available viewport. Animation pauses while a model is hidden or the page is hidden. The village map remains available if WebGL or model loading fails.

`src/viewer.ts` owns the shared model renderer, `src/pocket-city/` owns the village map, and `src/main.ts` handles startup and popovers. Published assets must be listed in `tools/public-assets.json`.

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
- [Pocket City](https://april-zhu.com/pocketcity) by April Zhu — PolyForm Noncommercial 1.0.0, including the iso-figure MIT notice. The complete licence and attribution are in `vendor/pocket-city/`. This project is personal and non-commercial.
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL, with attribution in Notes. The committed extract is processed locally into data chunks, rather than requesting public map tiles at runtime.
- Landmark references include [Historic England](https://historicengland.org.uk/listing/the-list/list-entry/1346952), [North East Lincolnshire Council](https://www.nelincs.gov.uk/assets/uploads/2022/01/Butt-Lane-Brochure.pdf), Stanford school and Laceby Village Council. References are retained in the in-page Notes.

A personal, non-commercial project. Project code and future models are unlicensed unless stated otherwise.
