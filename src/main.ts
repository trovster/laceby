import './style.css';
import { mountIcons } from './icons.ts';
import type { ModelViewer } from './viewer.ts';

mountIcons();

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const intro = element('intro');
const header = element('topbar');
const mapView = element('map-view');
const status = element('viewer-status');
const notes = element<HTMLDialogElement>('notes');
const sign = element<HTMLDialogElement>('sign');
const crest = element<HTMLDialogElement>('crest');
const photo = element<HTMLDialogElement>('photo');
let viewer: ModelViewer | undefined;
let crestViewer: ModelViewer | undefined;
let crestLoading: Promise<void> | undefined;
let entering = false;

function updateViewer() {
  viewer?.setActive((!intro.hidden || sign.open) && !notes.open && !photo.open && !crest.open);
  crestViewer?.setActive(crest.open);
}

async function showSign() {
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
    status.textContent = 'The sign could not be displayed. Please reload to try again.';
  }
}

async function enterMap() {
  if (entering) return;
  entering = true;
  try {
    const { setupMap } = await import('./map.ts');
    header.hidden = false;
    header.inert = false;
    mapView.hidden = false;
    mapView.inert = false;
    setupMap(element('map'));
    intro.hidden = true;
    updateViewer();
    mapView.focus({ preventScroll: true });
  } catch (error) {
    console.error('Unable to open the map:', error);
    header.hidden = true;
    header.inert = true;
    mapView.hidden = true;
    mapView.inert = true;
    status.hidden = false;
    status.textContent = 'The map could not be loaded. Please try Enter again.';
    entering = false;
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
  updateViewer();
}

element('enter').addEventListener('click', enterMap);
element('notesBtn').addEventListener('click', () => {
  notes.showModal();
  updateViewer();
});
element('signBtn').addEventListener('click', () => {
  sign.append(element('sign-stage'));
  sign.showModal();
  updateViewer();
});
element('crestBtn').addEventListener('click', () => {
  crest.showModal();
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
if (import.meta.hot) import.meta.hot.dispose(() => {
  viewer?.dispose();
  crestViewer?.dispose();
});
void showSign();
