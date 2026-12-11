import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openBrowser } from './browser.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); return i < 0 ? fallback : args[i + 1]; };
const mobile = args.includes('--mobile');
const built = args.includes('--dist');
const out = option('--out', built ? 'shots/map-production' : mobile ? 'shots/map-mobile' : 'shots/map');
const url = option('--url', built ? 'http://127.0.0.1/?qa' : 'https://laceby.trovster.test/?qa');
const page = await openBrowser({ url, width: mobile ? 390 : 1440, height: mobile ? 844 : 900, mobile, directory: built ? 'dist' : undefined });
const report = {};
try {
  const settled = async () => {
    // Camera/season changes are applied on the next animation frame, before evaluating their tile queue.
    await page.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    await page.waitFor('window.__lacebyMap && window.__lacebyMap.state.needed > 0 && window.__lacebyMap.state.pending === 0 && window.__lacebyMap.state.busy === 0 && window.__lacebyMap.state.cachePixels <= window.__lacebyMap.state.maxCachePixels');
  };
  await settled();
  assert.ok(!await page.evaluate('document.getElementById("intro") || document.getElementById("enter")'), 'The village map should open directly.');
  report.initial = await page.evaluate('window.__lacebyMap.state');
  assert.equal(await page.evaluate('document.querySelector("[data-action=overview]").getAttribute("aria-pressed")'), 'true', 'The opening view must be Whole Village.');
  assert.equal(await page.evaluate('document.querySelector(".pocket-panel-toggle").getAttribute("aria-expanded")'), mobile ? 'false' : 'true', 'The map panel must start closed on small screens.');
  const layout = await page.evaluate('(() => {const map=document.getElementById("map").getBoundingClientRect(),hint=document.querySelector(".pocket-hint").getBoundingClientRect(),scale=document.querySelector(".pocket-distance").getBoundingClientRect(),nav=document.querySelector(".pocket-places").getBoundingClientRect(),panel=document.querySelector(".pocket-panel").getBoundingClientRect();return {hintCenter:hint.x+hint.width/2-map.x,mapCenter:map.width/2,scaleLeft:scale.x-map.x,scaleBottom:map.bottom-scale.bottom,separateScale:scale.bottom<nav.top,aboveNav:hint.bottom<nav.top,panelLeft:panel.x-map.x,panelTop:panel.y-map.y,hand:!!document.querySelector(".pocket-hint svg path"),navGap:parseFloat(getComputedStyle(document.querySelector(".pocket-places")).gap),navHeight:nav.height}})()');
  assert.ok(Math.abs(layout.hintCenter - layout.mapCenter) < 1 && layout.aboveNav && layout.hand, 'The hand-icon gesture hint must sit centred above navigation.');
  assert.equal(layout.scaleLeft, mobile ? 15 : 35); assert.equal(layout.scaleBottom, mobile ? 84 : 79);
  assert.ok(layout.separateScale, 'The scale must sit above navigation, as in Mulberries.');
  assert.equal(layout.panelLeft, mobile ? 13 : 30); assert.equal(layout.panelTop, mobile ? 12 : 28);
  assert.equal(layout.navGap, 2); assert.equal(layout.navHeight, mobile ? 38 : 42, 'Navigation height must match Mulberries.');
  assert.ok(await page.evaluate('document.getElementById("photoBtn").hidden'), 'Photo should be hidden.');
  assert.ok(!await page.evaluate('document.querySelector(".pocket-legend, [data-label=areas]")'), 'The legend and area toggle should be absent.');
  assert.equal(await page.evaluate('document.getElementById("pocket-options-title").textContent'), 'Options');
  assert.ok(await page.evaluate('Array.from(document.querySelectorAll(".pocket-check")).every(l=>l.firstElementChild.tagName.toLowerCase()==="svg" && l.lastElementChild.type==="checkbox")'));
  assert.ok(await page.evaluate('document.querySelector(".sign-mark").naturalWidth > 0'), 'The header sign SVG must load.');
  assert.equal(await page.evaluate('document.getElementById("topbar").getBoundingClientRect().height'), mobile ? 54 : 68, 'Header height should match Mulberries.');
  assert.equal(await page.evaluate('getComputedStyle(document.getElementById("topbar")).backgroundColor'), 'rgb(251, 249, 240)');
  assert.equal(await page.evaluate('document.querySelector(".identity .stamp-line").textContent'), 'North East Lincolnshire');
  assert.equal(report.initial.yaw, 270, 'The map must start north-facing.');
  assert.ok(!page.requests.some(url => /models\/(sign|crest)\.glb/.test(url)), '3D models should load only when opened.');
  assert.ok(report.initial.needed > 1, 'Whole Village must still draw in separate sections.');
  assert.ok(report.initial.maxBuildingsPerTile < report.initial.villageBuildings / 2, 'No worker should build the entire village.');
  assert.ok(report.initial.maxConcurrent <= 2, 'Map drawing must have bounded concurrency.');
  await page.shot(`${out}/centre.png`);

  const before = await page.evaluate('window.__lacebyMap.state.center');
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mobile ? 280 : 1000, y: mobile ? 520 : 600 });
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: mobile ? 280 : 1000, y: mobile ? 520 : 600, button: 'left', clickCount: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mobile ? 180 : 800, y: mobile ? 450 : 510, button: 'left', buttons: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: mobile ? 180 : 800, y: mobile ? 450 : 510, button: 'left' });
  await page.waitFor(`JSON.stringify(window.__lacebyMap.state.center) !== ${JSON.stringify(JSON.stringify(before))}`);
  await settled();
  report.dragged = await page.evaluate('window.__lacebyMap.state');
  const drawnBeforeOverview = report.dragged.rendered;
  await page.evaluate('document.querySelector("[data-action=overview]").click()'); await settled();
  assert.deepEqual(await page.evaluate('window.__lacebyMap.state.center'), report.initial.center, 'Whole Village must restore the opening view.');
  assert.equal(await page.evaluate('window.__lacebyMap.state.scale'), report.initial.scale);
  assert.equal(await page.evaluate('window.__lacebyMap.state.rendered'), drawnBeforeOverview, 'Returning to a cached overview must reuse its rendered tiles.');
  await page.evaluate('document.getElementById("map").focus()');
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Home', code: 'Home', windowsVirtualKeyCode: 36 });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Home', code: 'Home', windowsVirtualKeyCode: 36 });
  await settled();
  const square = JSON.parse(fs.readFileSync('public/map/manifest.json')).landmarks.find(l => l.id === 'square');
  assert.deepEqual(await page.evaluate('window.__lacebyMap.state.center'), square.at, 'Home must restore the village centre.');
  if (mobile) {
    const r = await page.evaluate('(() => {const r=document.getElementById("map").getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()');
    const y = r.y + r.h * .7, x = r.x + r.w / 2;
    const beforePinch = await page.evaluate('window.__lacebyMap.state.scale');
    await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x - 70, y, id: 1 }, { x: x + 70, y, id: 2 }] });
    await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 95, y, id: 1 }, { x: x + 95, y, id: 2 }] });
    await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await settled();
    assert.ok(await page.evaluate('window.__lacebyMap.state.scale') > beforePinch, 'A two-finger pinch must zoom the village.');
    const beforeTwist = await page.evaluate('window.__lacebyMap.state.yaw');
    await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x - 70, y, id: 1 }, { x: x + 70, y, id: 2 }] });
    await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 70, y: y - 40, id: 1 }, { x: x + 70, y: y + 40, id: 2 }] });
    await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await settled();
    assert.equal(await page.evaluate('window.__lacebyMap.state.yaw'), beforeTwist, 'A two-finger twist must keep north fixed.');
  }

  assert.ok(!await page.evaluate('document.querySelector("[data-action=left], [data-action=right], [data-action=north]")'), 'Rotation controls must be absent.');
  assert.ok(await page.evaluate('document.querySelector(".pocket-compass").getAttribute("role") === "img"'));
  await page.shot(`${out}/north.png`);
  if (!mobile) {
    await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1000, y: 600, button: 'right', clickCount: 1 });
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1080, y: 600, button: 'right', buttons: 2 });
    await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1080, y: 600, button: 'right' });
    await settled();
    assert.equal(await page.evaluate('window.__lacebyMap.state.yaw'), 270, 'Right-drag must keep north fixed.');
    for (const key of ['q', 'e']) {
      await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key });
      await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key });
    }
    assert.equal(await page.evaluate('window.__lacebyMap.state.yaw'), 270, 'Former rotation keys must keep north fixed.');
  } else {
    const nav = await page.evaluate('(() => {const r=document.querySelector(".pocket-places").getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()');
    const x = nav.x + nav.w * .85, y = nav.y + nav.h / 2;
    await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    for (const dx of [45, 90, 140, 190]) await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - dx, y, id: 1 }] });
    await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitFor('document.querySelector(".pocket-places").scrollLeft > 30');
  }
  assert.ok(!await page.evaluate('document.querySelector("#map .pocket-credit")'), 'Attribution belongs in Notes.');
  assert.ok(await page.evaluate('document.querySelector("#notes").textContent.includes("OpenStreetMap")'));
  if (mobile) await page.evaluate('document.querySelector(".pocket-panel-toggle").click()');
  assert.ok(await page.evaluate('!document.getElementById("pocket-panel-body").hidden'));
  await page.evaluate('document.querySelector("[data-season=autumn]").click()'); await settled();
  assert.equal(await page.evaluate('window.__lacebyMap.state.season'), 'autumn');
  await page.shot(`${out}/legend.png`);
  await page.evaluate('document.querySelector("[data-season=summer]").click()'); await settled();
  if (mobile) await page.evaluate('document.querySelector(".pocket-panel-toggle").click()');

  const estateIds = await page.evaluate('Array.from(document.querySelector(".pocket-estates").options).map(o => o.value).filter(Boolean)');
  assert.ok(estateIds.includes('fieldhead') && estateIds.includes('bishops') && estateIds.includes('mulberries'));
  assert.ok(!await page.evaluate('document.querySelector(".pocket-places button[data-place=mulberries]")'), 'Estates belong in their dropdown.');
  for (const id of ['church', 'fields', 'school', 'square', 'allotments', 'legion', 'bmw', 'rookery', 'cemetery', ...estateIds]) {
    await page.evaluate(estateIds.includes(id)
      ? `(() => { const s=document.querySelector('.pocket-estates');s.value='${id}';s.dispatchEvent(new Event('change')); })()`
      : `document.querySelector('[data-place="${id}"]').click()`);
    await settled();
    report[id] = await page.evaluate('window.__lacebyMap.state');
    assert.equal(report[id].yaw, 270, 'Every focus must stay north-facing.');
    await page.shot(`${out}/${id}.png`);
    assert.ok(report[id].scale <= 4.8, 'Focus navigation must obey the 200% zoom limit.');
    assert.ok(!await page.evaluate('document.querySelector(".pocket-outlines, .pocket-area, .pocket-label.selected")'), 'Place navigation must not highlight or outline map features.');
  }
  assert.ok(report.fields.rendered > report.initial.rendered, 'Close views must draw their detailed sections separately from the overview.');
  await page.evaluate('window.__lacebyMap.zoom(0)'); await settled();
  assert.equal(await page.evaluate('window.__lacebyMap.state.scale'), .36, 'Zoom out must stop at 15%.');
  assert.equal(await page.evaluate('document.querySelector(".pocket-zoom-value").value'), '15%');
  assert.ok(await page.evaluate('document.querySelector("[data-action=out]").disabled'));
  await page.shot(`${out}/minimum-zoom.png`);
  await page.evaluate('window.__lacebyMap.zoom(1000)'); await settled();
  assert.equal(await page.evaluate('window.__lacebyMap.state.scale'), 4.8, 'Zoom must stop at 200%.');
  assert.ok(await page.evaluate('document.querySelector("[data-action=in]").disabled'));
  assert.equal(await page.evaluate('document.querySelector(".pocket-zoom-value").value'), '200%');
  const manifest = JSON.parse(fs.readFileSync('public/map/manifest.json'));
  const { meta } = manifest;
  for (const [id, lat, lon, zoom] of [['stream',53.5420,-.1639,4.2],['roundabout',53.5357,-.1801,3.6],['western-buildings',53.54334,-.17902,4.2]]) {
    const east = (lon-meta.lon)*111320*Math.cos(meta.lat*Math.PI/180), north=(lat-meta.lat)*110574;
    await page.evaluate(`(() => {const m=window.__lacebyMap;m.zoom(${zoom});const c=m.state.center;m.pan((c[0]-(${east}))*${zoom}*Math.sqrt(1.5),(${north}-c[1])*${zoom}*Math.sqrt(.5));})()`);
    await settled(); await page.shot(`${out}/${id}.png`);
  }
  report.roadLabels = {};
  for (const name of ['Cooper Lane', 'Grimsby Road', 'Charles Avenue', 'Keith Crescent', 'Hawerby Road']) {
    const anchors = manifest.streets.filter(s => s.name === name), { at: [east, north] } = anchors[Math.floor(anchors.length / 2)];
    await page.evaluate(`(() => {const m=window.__lacebyMap;m.zoom(4.2);const c=m.state.center;m.pan((c[0]-(${east}))*4.2*Math.sqrt(1.5),(${north}-c[1])*4.2*Math.sqrt(.5));})()`);
    await settled();
    const visible = await page.evaluate(`Array.from(document.querySelectorAll('.pocket-street')).filter(l => !l.hidden && l.textContent === ${JSON.stringify(name)}).map(l => l.style.transform)`);
    assert.ok(visible.length > 0, `${name} must be labelled on its road.`);
    assert.ok(visible.every(transform => transform.includes('rotate(')), 'Road names must follow the road direction.');
    report.roadLabels[name] = { anchors: anchors.length, visible };
    await page.shot(`${out}/${name.toLowerCase().replaceAll(' ', '-')}.png`);
  }
  await page.evaluate('document.querySelector("[data-label=roads]").click()'); await settled();
  assert.ok(await page.evaluate('Array.from(document.querySelectorAll(".pocket-street")).every(l => l.hidden)'), 'Road Names must hide all repeated labels.');
  await page.evaluate('document.querySelector("[data-label=roads]").click()'); await settled();
  if (!mobile) {
    const anchors = manifest.streets.filter(s => s.name === 'Cooper Lane');
    const east = anchors.reduce((sum, s) => sum + s.at[0], 0) / anchors.length, north = anchors.reduce((sum, s) => sum + s.at[1], 0) / anchors.length;
    await page.evaluate(`(() => {const m=window.__lacebyMap;m.zoom(2.4);const c=m.state.center;m.pan((c[0]-(${east}))*2.4*Math.sqrt(1.5),(${north}-c[1])*2.4*Math.sqrt(.5));})()`);
    await settled();
    assert.ok(await page.evaluate('Array.from(document.querySelectorAll(".pocket-street")).filter(l => !l.hidden && l.textContent === "Cooper Lane").length') > 1, 'Long roads must show occasional repeated names.');
    await page.shot(`${out}/repeated-road-names.png`);
  }
  await page.evaluate('window.__lacebyMap.overview()'); await settled();
  await page.shot(`${out}/overview.png`);
  if (!mobile) for (const season of ['spring', 'autumn', 'winter']) {
    await page.evaluate(`window.__lacebyMap.season('${season}');window.__lacebyMap.focus('church')`);
    await settled(); await page.shot(`${out}/${season}.png`);
  }
  if (args.includes('--roof-audit')) {
    const manifest = JSON.parse(fs.readFileSync('public/map/manifest.json'));
    const houses = [...new Map(manifest.chunks.flatMap(c => JSON.parse(fs.readFileSync(`public/map/${c.file}`)).buildings)
      .filter(b => b.footprintRoof).map(b => [b.id,b])).values()];
    const { project, NORTH_YAW } = await import('../src/pocket-city/tiles.ts');
    const cells = new Map(), covered = new Set(), captures = [];
    for (const b of houses) {
      const x=Math.floor(b.obb.c[0]/200), y=Math.floor(b.obb.c[1]/180);
      cells.set(`${x}/${y}`, [(x+.5)*200,(y+.5)*180]);
    }
    await page.evaluate(`(() => {const s=document.createElement('style');s.id='roof-audit-style';s.textContent='.pocket-map>aside,.pocket-map>nav,.pocket-labels,.pocket-tools,.pocket-bottom,.pocket-compass,.pocket-progress{visibility:hidden!important}';document.head.append(s);})()`);
    const inspect = async target => {
      await page.evaluate(`(() => {const m=window.__lacebyMap;m.zoom(4.8);const c=m.state.center;m.pan((c[0]-(${target[0]}))*4.8*Math.sqrt(1.5),((${target[1]})-c[1])*4.8*Math.sqrt(.5));})()`);
      await settled();
      const state=await page.evaluate('window.__lacebyMap.state'), rect=await page.evaluate('(() => {const r=document.getElementById("map").getBoundingClientRect();return {w:r.width,h:r.height}})()');
      const centre=project(state.center,0,NORTH_YAW);
      for (const b of houses) {
        const points=b.ring.flatMap(p=>[project(p,0,NORTH_YAW),project(p,20,NORTH_YAW)]);
        if (points.every(p=>{const x=rect.w/2+(p[0]-centre[0])*4.8,y=rect.h/2+(p[1]-centre[1])*4.8;return x>2&&x<rect.w-2&&y>2&&y<rect.h-2})) covered.add(b.id);
      }
      const file=`${out}/roofs/section-${String(captures.length+1).padStart(2,'0')}.png`;
      await page.shot(file); captures.push({file,center:state.center});
    };
    for (const target of cells.values()) await inspect(target);
    for (const b of houses) if (!covered.has(b.id)) await inspect(b.obb.c);
    assert.equal(covered.size,houses.length,'Every house must appear fully in a close roof inspection.');
    report.roofAudit={houses:houses.length,covered:covered.size,captures:captures.length};
    fs.writeFileSync(`${out}/roofs/coverage.json`,JSON.stringify({ ...report.roofAudit,captures,ids:[...covered]},null,2));
    await page.evaluate('document.getElementById("roof-audit-style").remove();window.__lacebyMap.home()'); await settled();
  }
  report.final = await page.evaluate('window.__lacebyMap.state');
  assert.ok(report.final.cachePixels <= report.final.maxCachePixels, 'Raster tile cache must stay within its memory budget.');
  assert.ok(report.final.cachedTiles <= report.final.maxCacheEntries, 'Small overview tiles must also have a bounded entry count.');
  assert.ok(report.final.maxBuildingsPerTile < 500, 'Every zoom level must draw bounded sections of the village.');
  assert.ok(!page.requests.some(url => /tile\.openstreetmap|overpass|nominatim/.test(url)), 'The runtime should use only local authored map data.');
  assert.deepEqual(page.errors, [], 'Browser must have no errors.');
  for (const id of ['sign', 'crest']) {
    await page.evaluate(`document.getElementById('${id}Btn').click()`);
    await page.waitFor(`document.getElementById('${id === 'sign' ? 'viewer-status' : 'crest-status'}').hidden`);
    assert.ok(await page.evaluate(`(() => {
      const d=document.getElementById('${id}'),s=d.querySelector('.model-stage'),c=d.querySelector('.close'),r=c.getBoundingClientRect();
      const n=document.getElementById('notesBtn').getBoundingClientRect();
      return d.open && getComputedStyle(d).backgroundColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(s).backgroundColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(d,'::backdrop').backdropFilter.includes('blur(6px)') && s.clientHeight > innerHeight * .8 && Math.abs(r.width-r.height)<.1 && Math.abs(r.right-n.right)<1 && Math.abs((r.top+r.height/2)-(n.top+n.height/2))<1;
    })()`), '3D popovers should be large and transparent, with blurred background and close over Notes.');
    await page.shot(`${out}/${id}-popover.png`);
    if (!mobile) {
      const click = async (x,y) => {
        await page.send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});
        await page.send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left'});
        await page.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
      };
      for (const side of ['left','right']) {
        let b=await page.evaluate(`window.__lacebyModels.bounds('${id}')`),y=Math.max(100,Math.min(800,(b.top+b.bottom)/2));
        await click(side==='left'?b.left-25:b.right+25,y);
        assert.ok(await page.evaluate(`document.getElementById('${id}').open`),'The 50px model margin should protect nearby clicks.');
        b=await page.evaluate(`window.__lacebyModels.bounds('${id}')`);
        await click(side==='left'?b.left-65:b.right+65,y);
        assert.ok(!await page.evaluate(`document.getElementById('${id}').open`),'Clicking beyond the model margin should close it.');
        await page.evaluate(`document.getElementById('${id}Btn').click()`);
        await page.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
      }
    }
    await page.evaluate(`document.getElementById('close${id[0].toUpperCase()+id.slice(1)}').click()`);
    await settled();
  }
  assert.deepEqual(page.errors, [], 'Model popovers must have no errors.');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(`${out}/report.json`, JSON.stringify({ ...report, requests: page.requests.filter(url => /\/map\//.test(url)) }, null, 2));
  console.log(JSON.stringify({ mobile, initialChunks: `${report.initial.loadedChunks}/${report.initial.totalChunks}`,
    buildingsPerTask: report.final.maxBuildingsPerTile, villageBuildings: report.final.villageBuildings,
    tilesRendered: report.final.rendered, cache: report.final.cachedTiles,
    maxTileMs: Math.round(Math.max(...report.final.renderTimes)), errors: page.errors, out }));
} catch (error) {
  fs.mkdirSync(out, { recursive: true });
  await page.shot(`${out}/failure.png`);
  console.error(await page.evaluate('JSON.stringify({state:window.__lacebyMap?.state,hidden:document.hidden,status:document.getElementById("map-status")?.textContent,body:document.body.innerText.slice(0,1800)})'));
  console.error(page.errors);
  throw error;
} finally { await page.close(); }
