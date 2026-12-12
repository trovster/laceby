import { mountIcons } from './icons.ts';
import type { ModelViewer } from './viewer.ts';
import type { VillageMap } from './map.ts';

mountIcons();

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = element('viewer-status');
const notes = element<HTMLDialogElement>('notes');
const sign = element<HTMLDialogElement>('sign');
const crest = element<HTMLDialogElement>('crest');
const photo = element<HTMLDialogElement>('photo');
let viewer: ModelViewer | undefined;
let signLoading: Promise<void> | undefined;
let crestViewer: ModelViewer | undefined;
let crestLoading: Promise<void> | undefined;
let villageMap: VillageMap | undefined;
let entering = false;

function updateViewer() {
  document.body.classList.toggle('model-open', sign.open || crest.open);
  const rect = element('notesBtn').getBoundingClientRect();
  const side = Math.min(36, rect.height);
  for (const dialog of [sign, crest]) for (const [key, value] of Object.entries({ top: rect.top + (rect.height - side) / 2, left: rect.right - side, width: side, height: side })) {
    dialog.style.setProperty(`--close-${key}`, `${value}px`);
  }
  viewer?.setActive(sign.open);
  crestViewer?.setActive(crest.open);
  villageMap?.setActive(!sign.open && !notes.open && !photo.open && !crest.open);
}

async function showSign() {
  status.hidden = false;
  status.textContent = 'Loading sign…';
  try {
    const { setupViewer } = await import('./viewer.ts');
    viewer = setupViewer(element('viewer'));
    updateViewer();
    await viewer.load('/models/sign.glb', (percent) => {
      status.textContent = percent === undefined ? 'Loading sign…' : `Loading sign… ${percent}%`;
    });
    status.hidden = true;
  } catch (error) {
    console.error('Unable to show the village sign:', error);
    viewer?.dispose();
    viewer = undefined;
    signLoading = undefined;
    status.textContent = 'The sign could not be displayed. Close and reopen to try again.';
  }
}

async function enterMap() {
  if (entering) return;
  entering = true;
  try {
    const { setupMap } = await import('./map.ts');
    villageMap = await setupMap(element('map'));
    updateViewer();
  } catch (error) {
    console.error('Unable to open the map:', error);
    const mapStatus = element('map-status');
    const retry = document.createElement('button');
    retry.type = 'button'; retry.className = 'button'; retry.textContent = 'Try again';
    retry.addEventListener('click', enterMap, { once: true });
    mapStatus.replaceChildren(document.createTextNode('The map could not be loaded. '), retry);
    mapStatus.hidden = false;
    entering = false;
    document.documentElement.dataset.loaded = 'true';
  }
}

async function showCrest() {
  const crestStatus = element('crest-status');
  crestStatus.hidden = false;
  crestStatus.textContent = 'Loading crest…';
  try {
    const { setupViewer } = await import('./viewer.ts');
    crestViewer = setupViewer(element('crest-viewer'), 'Laceby crest');
    updateViewer();
    await crestViewer.load('/models/crest.glb', (percent) => {
      crestStatus.textContent = percent === undefined ? 'Loading crest…' : `Loading crest… ${percent}%`;
    });
    crestStatus.hidden = true;
  } catch (error) {
    console.error('Unable to show the crest:', error);
    crestViewer?.dispose();
    crestViewer = undefined;
    crestLoading = undefined;
    crestStatus.textContent = 'The crest could not be displayed. Close and reopen to try again.';
  }
}

function openPhoto() {
  photo.showModal();
  photo.focus(); // the dialog, not its close button
  updateViewer();
}

element('notesBtn').addEventListener('click', () => {
  notes.showModal();
  notes.focus();
  updateViewer();
});
element('signBtn').addEventListener('click', () => {
  sign.showModal();
  sign.focus();
  updateViewer();
  signLoading ??= showSign();
});
element('crestBtn').addEventListener('click', () => {
  crest.showModal();
  crest.focus();
  updateViewer();
  crestLoading ??= showCrest();
});
element('photoBtn').addEventListener('click', openPhoto);
element('closeNotes').addEventListener('click', () => notes.close());
element('closeSign').addEventListener('click', () => sign.close());
element('closeCrest').addEventListener('click', () => crest.close());
element('closePhoto').addEventListener('click', () => photo.close());
for (const dialog of [notes, sign, crest, photo]) {
  dialog.addEventListener('close', updateViewer);
  dialog.addEventListener('click', (event) => {
    const bounds = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom)) dialog.close();
  });
}
for (const dialog of [sign, crest]) {
  let press: { id: number; x: number; y: number; moved: boolean } | undefined;
  dialog.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) { press = undefined; return; }
    if (event.target instanceof Element && event.target.closest('button')) return;
    press = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  }, { capture: true });
  dialog.addEventListener('pointermove', event => {
    if (press?.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 5) press.moved = true;
  }, { capture: true });
  dialog.addEventListener('pointercancel', () => { press = undefined; }, { capture: true });
  dialog.addEventListener('pointerup', event => {
    const click = press; press = undefined;
    if (!click || click.id !== event.pointerId || click.moved) return;
    const bounds = (dialog === sign ? viewer : crestViewer)?.getScreenBounds();
    if (bounds && (event.clientX < bounds.left - 50 || event.clientX > bounds.right + 50)) {
      queueMicrotask(() => { if (dialog.open) dialog.close(); });
    }
  }, { capture: true });
}
if (import.meta.env.DEV || new URLSearchParams(location.search).has('qa')) {
  (window as unknown as { __lacebyModels?: unknown }).__lacebyModels = {
    bounds(id: string) { return (id === 'sign' ? viewer : crestViewer)?.getScreenBounds(); },
  };
}
window.addEventListener('resize', updateViewer);
if (import.meta.hot) import.meta.hot.dispose(() => {
  window.removeEventListener('resize', updateViewer);
  viewer?.dispose();
  crestViewer?.dispose();
  villageMap?.dispose();
  delete (window as unknown as { __lacebyModels?: unknown }).__lacebyModels;
});
void enterMap();
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js');
