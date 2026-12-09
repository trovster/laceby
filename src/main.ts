import './style.css';
import { mountIcons } from './icons.ts';
import type { SignViewer } from './viewer.ts';

mountIcons();

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const intro = element('intro');
const header = element('topbar');
const mapView = element('map-view');
const status = element('viewer-status');
const notes = element<HTMLDialogElement>('notes');
const sign = element<HTMLDialogElement>('sign');
const photo = element<HTMLDialogElement>('photo');
let viewer: SignViewer | undefined;
let entering = false;

function updateViewer() {
  viewer?.setActive((!intro.hidden || sign.open) && !notes.open && !photo.open);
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

element('enter').addEventListener('click', async () => {
  if (entering) return;
  entering = true;
  try {
    const { setupMap } = await import('./map.ts');
    header.hidden = false;
    mapView.hidden = false;
    setupMap(element('map'));
    intro.hidden = true;
    updateViewer();
    mapView.focus({ preventScroll: true });
  } catch (error) {
    console.error('Unable to open the map:', error);
    header.hidden = true;
    mapView.hidden = true;
    status.hidden = false;
    status.textContent = 'The map could not be loaded. Please try Enter again.';
    entering = false;
  }
});

element('notesBtn').addEventListener('click', () => {
  notes.showModal();
  updateViewer();
});
element('signBtn').addEventListener('click', () => {
  sign.append(element('sign-stage'));
  sign.showModal();
  updateViewer();
});
element('photoBtn').addEventListener('click', () => {
  photo.showModal();
  updateViewer();
});
element('closeNotes').addEventListener('click', () => notes.close());
element('closeSign').addEventListener('click', () => sign.close());
element('closePhoto').addEventListener('click', () => photo.close());
for (const dialog of [notes, sign, photo]) {
  dialog.addEventListener('close', updateViewer);
  dialog.addEventListener('click', (event) => {
    const bounds = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom)) dialog.close();
  });
}
if (import.meta.hot) import.meta.hot.dispose(() => viewer?.dispose());
void showSign();
