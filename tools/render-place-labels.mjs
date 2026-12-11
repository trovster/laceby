import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openBrowser } from './browser.mjs';

const mobile = process.argv.includes('--mobile');
const out = `shots/place-labels${mobile ? '-mobile' : ''}`;
const page = await openBrowser({ url: 'http://127.0.0.1/?qa', width: mobile ? 390 : 1440, height: mobile ? 844 : 900, mobile, directory: 'dist' });
const selector = id => `[data-place-label="${id}"]`;
const tick = () => page.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
const settled = async () => { await tick(); await page.waitFor('window.__lacebyMap && window.__lacebyMap.state.needed > 0 && window.__lacebyMap.state.pending === 0 && window.__lacebyMap.state.busy === 0'); };
const click = async (query) => {
  const { x, y } = await page.evaluate(`(() => {const r=document.querySelector(${JSON.stringify(query)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left' });
};
const open = async id => {
  await page.evaluate(`window.__lacebyMap.focus(${JSON.stringify(id)})`); await settled();
  const titleFits = await page.evaluate(`(() => {const l=document.querySelector('${selector(id)}'),t=l.querySelector('.pocket-label-title'),r=document.createRange();r.selectNodeContents(t);const a=r.getBoundingClientRect(),b=t.getBoundingClientRect();return a.width<=b.width+.1&&a.height<=b.height+.1})()`);
  assert.ok(titleFits, `${id} must display its full label text.`);
  await click(`${selector(id)} .pocket-label-trigger`);
  await page.waitFor(`document.querySelector('${selector(id)}').classList.contains('is-open') && !document.querySelector('${selector(id)}').classList.contains('is-morphing') && getComputedStyle(document.querySelector('${selector(id)} .pocket-label-detail')).opacity === '1'`);
};
const report = {};
try {
  await settled();
  const arrow = await page.evaluate('(() => {const w=document.querySelector(".pocket-estates-wrap"),s=w.querySelector("select");return {right:getComputedStyle(w,"::after").right,padding:getComputedStyle(s).paddingRight,appearance:getComputedStyle(s).appearance}})()');
  assert.equal(arrow.right, '12px'); assert.equal(arrow.padding, '32px'); assert.equal(arrow.appearance, 'none');
  for (const id of ['', 'mulberries', 'bishops', 'fieldhead']) {
    await page.evaluate(id ? `window.__lacebyMap.focus('${id}')` : 'window.__lacebyMap.home()'); await settled();
    const dropdown = await page.evaluate(`(() => {
      const w=document.querySelector('.pocket-estates-wrap'),s=w.querySelector('select'),n=w.parentElement;
      n.scrollLeft=${mobile ? 'n.scrollWidth' : '0'};
      const r=s.getBoundingClientRect(),q=n.getBoundingClientRect(),style=getComputedStyle(s),text=document.createElement('span');
      text.style.cssText='position:absolute;visibility:hidden;white-space:nowrap';text.style.font=style.font;text.textContent=s.selectedOptions[0].textContent;document.body.append(text);
      const textWidth=text.getBoundingClientRect().width;text.remove();
      return {width:r.width,left:r.left-q.left,right:q.right-r.right,overflow:n.scrollWidth-n.clientWidth,textWidth,available:s.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)};
    })()`);
    assert.ok(dropdown.left >= 3 && dropdown.right >= 3, 'The complete estate dropdown and arrow must remain inside the bottom bar.');
    assert.ok(dropdown.textWidth <= dropdown.available, 'Every estate name must fit before the arrow.');
    if (!mobile) assert.ok(dropdown.overflow <= 1, 'The desktop bar must account for the full dropdown width.');
    if (id === 'mulberries') await page.shot(`${out}/estates-mulberries.png`);
  }
  assert.ok(!await page.evaluate('document.querySelector("#mulberriesBtn, .topnav a[href*=mulberries]")'), 'The Mulberries link belongs in its place card, not the header.');
  assert.ok(await page.evaluate('document.querySelector("[data-place-label=mulberries] a[href*=mulberries]")'));

  await page.evaluate('window.__lacebyMap.focus("church")'); await settled();
  const before = await page.evaluate(`(() => {const l=document.querySelector('${selector('church')}'),r=l.getBoundingClientRect();return {width:r.width,height:r.height,center:window.__lacebyMap.state.center,scale:window.__lacebyMap.state.scale}})()`);
  await click(`${selector('church')} .pocket-label-trigger`);
  await page.evaluate('new Promise(r=>setTimeout(r,90))');
  const during = await page.evaluate(`(() => {const l=document.querySelector('${selector('church')}'),r=l.getBoundingClientRect();return {width:r.width,height:r.height,opacity:getComputedStyle(l.querySelector('.pocket-label-detail')).opacity}})()`);
  assert.ok(during.width > before.width && during.width < 288, 'The label must animate through intermediate widths.');
  assert.ok(during.height > before.height, 'The same label surface must grow vertically.');
  assert.equal(during.opacity, '0', 'Details should wait until the expansion has progressed.');
  await page.shot(`${out}/expanding.png`);
  await page.waitFor(`!document.querySelector('${selector('church')}').classList.contains('is-morphing')`);
  const fading = await page.evaluate(`(() => {const d=document.querySelector('${selector('church')} .pocket-label-detail'),r=d.getBoundingClientRect();return {x:r.x,y:r.y,transform:getComputedStyle(d).transform}})()`);
  await page.waitFor(`getComputedStyle(document.querySelector('${selector('church')} .pocket-label-detail')).opacity === '1'`);
  const faded = await page.evaluate(`(() => {const d=document.querySelector('${selector('church')} .pocket-label-detail'),r=d.getBoundingClientRect();return {x:r.x,y:r.y,transform:getComputedStyle(d).transform}})()`);
  assert.deepEqual(fading, faded, 'The information must fade at a fixed position after the card stops moving.');
  assert.equal(faded.transform, 'none');
  assert.deepEqual(await page.evaluate('window.__lacebyMap.state.center'), before.center, 'Opening a label must not move the map.');
  assert.equal(await page.evaluate('window.__lacebyMap.state.scale'), before.scale, 'Opening a label must not zoom the map.');
  await page.shot(`${out}/church.png`);
  await click(`${selector('church')} .pocket-label-close`); await tick();
  assert.equal(await page.evaluate(`document.querySelector('${selector('church')} .pocket-label-trigger').getAttribute('aria-expanded')`), 'false');
  assert.ok(await page.evaluate(`document.activeElement === document.querySelector('${selector('church')} .pocket-label-trigger')`));

  const manifest = JSON.parse(fs.readFileSync('public/map/manifest.json'));
  for (const landmark of manifest.landmarks) {
    await open(landmark.id);
    const card = await page.evaluate(`(() => {
      const l=document.querySelector('${selector(landmark.id)}'),r=l.getBoundingClientRect(),m=document.getElementById('map').getBoundingClientRect(),title=l.querySelector('.pocket-label-title').getBoundingClientRect(),detail=l.querySelector('.pocket-label-detail');
      const overlap=Array.from(document.querySelectorAll('.pocket-panel,.pocket-tools,.pocket-compass,.pocket-places')).some(e=>{const q=e.getBoundingClientRect();return Math.min(r.right,q.right)-Math.max(r.left,q.left)>1&&Math.min(r.bottom,q.bottom)-Math.max(r.top,q.top)>1});
      return {width:r.width,height:r.height,fits:r.left>=m.left&&r.right<=m.right&&r.top>=m.top&&r.bottom<=m.bottom,overlap,titleAtTop:title.top-r.top,opacity:getComputedStyle(detail).opacity,inert:detail.inert,hidden:detail.getAttribute('aria-hidden'),text:detail.textContent,scrollHeight:detail.scrollHeight,clientHeight:detail.clientHeight,links:Array.from(detail.querySelectorAll('a')).map(a=>({href:a.href,target:a.target,rel:a.rel})),blur:getComputedStyle(l).backdropFilter};
    })()`);
    assert.ok(card.width <= 288 && card.height > 90 && card.height <= 300, 'Place cards must stay compact.');
    assert.ok(card.fits && !card.overlap, `${landmark.name} must fit without covering map controls.`);
    assert.ok(card.titleAtTop >= 10 && card.titleAtTop <= 17, 'The title must move to the top of its card.');
    assert.equal(card.opacity, '1'); assert.equal(card.inert, false); assert.equal(card.hidden, 'false'); assert.equal(card.blur, 'none');
    assert.ok(card.scrollHeight <= card.clientHeight + 1, `${landmark.name} should expand to fit its text without scrolling.`);
    assert.ok(card.text.length > 30 && card.links.length > 0);
    assert.ok(card.links.every(l => l.href.startsWith('https://') && l.target === '_blank' && l.rel.includes('noopener')));
    assert.equal(await page.evaluate('document.querySelectorAll(".pocket-label.is-open").length'), 1);
    assert.ok(!await page.evaluate('document.querySelector("dialog[open], [aria-modal=true]")'), 'Label cards must not open a modal or blur the map.');
    report[landmark.id] = card;
  }
  await page.shot(`${out}/cemetery.png`);
  await open('rookery'); await page.shot(`${out}/rookery.png`);
  await open('legion');
  const original = await page.evaluate('(() => {const l=document.querySelector("[data-place-label=legion]");return {height:l.getBoundingClientRect().height,text:l.querySelector("p").textContent}})()');
  await page.evaluate('(() => {const p=document.querySelector("[data-place-label=legion] p");p.textContent=Array(6).fill(p.textContent).join(" ")})()');
  await page.waitFor(`document.querySelector('[data-place-label=legion]').getBoundingClientRect().height > ${original.height + 100}`);
  assert.ok(await page.evaluate('(() => {const d=document.querySelector("[data-place-label=legion] .pocket-label-detail");return d.scrollHeight<=d.clientHeight+1})()'), 'Longer Legion text should resize the card automatically.');
  await page.shot(`${out}/legion-expanded-text.png`);
  await page.evaluate(`document.querySelector('[data-place-label=legion] p').textContent=${JSON.stringify(original.text)}`);
  await page.waitFor(`Math.abs(document.querySelector('[data-place-label=legion]').getBoundingClientRect().height - ${original.height}) < 1`);
  await page.shot(`${out}/legion.png`);
  // Wheel gestures inside the card scroll its information, leaving map zoom alone.
  const cardCenter = await page.evaluate('(() => {const r=document.querySelector(".pocket-label.is-open .pocket-label-detail").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,scale:window.__lacebyMap.state.scale}})()');
  await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cardCenter.x, y: cardCenter.y, deltaX: 0, deltaY: 100 }); await tick();
  assert.equal(await page.evaluate('window.__lacebyMap.state.scale'), cardCenter.scale);
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' }); await tick();
  assert.equal(await page.evaluate('document.querySelectorAll(".pocket-label.is-open").length'), 0);
  assert.ok(await page.evaluate('Array.from(document.querySelectorAll(".pocket-label-detail")).every(d=>d.inert&&d.getAttribute("aria-hidden")==="true")'));

  await open('church');
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 12, y: 500, button: 'left', clickCount: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 12, y: 500, button: 'left' }); await tick();
  assert.equal(await page.evaluate('document.querySelectorAll(".pocket-label.is-open").length'), 0, 'An outside click should collapse the card.');
  await open('church');
  await page.evaluate('document.querySelector("[data-label=places]").click()'); await tick();
  assert.equal(await page.evaluate('document.querySelectorAll(".pocket-label.is-open").length'), 0, 'Hiding place names should close their details.');
  await page.evaluate('document.querySelector("[data-label=places]").click()'); await tick();

  // Keyboard activation and the operating system's reduced-motion preference.
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await page.evaluate("window.__lacebyMap.focus('church')"); await settled();
  await page.evaluate(`document.querySelector('${selector('church')} .pocket-label-trigger').focus()`);
  assert.ok(await page.evaluate(`document.activeElement === document.querySelector('${selector('church')} .pocket-label-trigger')`));
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r', unmodifiedText: '\r', windowsVirtualKeyCode: 13 });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); await tick();
  assert.ok(await page.evaluate(`document.querySelector('${selector('church')}').classList.contains('is-open')`));
  assert.equal(await page.evaluate(`getComputedStyle(document.querySelector('${selector('church')}')).transitionDuration`), '0s');
  assert.equal(await page.evaluate(`getComputedStyle(document.querySelector('${selector('church')} .pocket-label-detail')).opacity`), '1');
  for (const [width, height] of [[320, 568], [844, 390]]) {
    await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile }); await tick();
    assert.ok(await page.evaluate('(() => {const r=document.querySelector(".pocket-label.is-open").getBoundingClientRect(),m=document.getElementById("map").getBoundingClientRect();return r.left>=m.left&&r.right<=m.right&&r.top>=m.top&&r.bottom<=m.bottom})()'), 'The expanded label must also fit small and landscape screens.');
    await page.shot(`${out}/${width}-${height}.png`);
  }
  assert.deepEqual(page.errors, []);
  fs.writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ mobile, places: Object.keys(report).length, errors: page.errors, out }));
} catch (error) {
  await page.shot(`${out}/failure.png`);
  console.error(await page.evaluate('JSON.stringify({state:window.__lacebyMap?.state,cards:Array.from(document.querySelectorAll(".pocket-label")).map(l=>({id:l.dataset.placeLabel,hidden:l.hidden,open:l.classList.contains("is-open"),width:l.getBoundingClientRect().width}))})'));
  console.error(page.errors); throw error;
} finally { await page.close(); }
