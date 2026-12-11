import { intersects } from './tiles.ts';
import type { Bounds, Landmark, Point } from './types.ts';
import { PLACE_INFO } from './place-info.ts';

interface LabelLayout {
  width: number;
  height: number;
  scale: number;
  bottomInset: number;
  visible: boolean;
  selected: string;
  occluders: Bounds[];
  anchor(landmark: Landmark): Point;
}

/** One surface morphs between a map label and a compact, nonmodal place card. */
export function setupPlaceLabels(container: HTMLElement, landmarks: Landmark[], signal: AbortSignal, redraw: () => void) {
  let openId = '', measuredWidth = 0;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  // Use the browser's actual font layout, including wrapping and fractional
  // glyph widths, rather than estimating the label from canvas advances.
  const measure = document.createElement('span'); measure.className = 'pocket-label-measure';
  measure.setAttribute('aria-hidden', 'true'); container.append(measure);
  function measureTitle(text: string, maxWidth: number, expanded = false) {
    measure.classList.toggle('expanded', expanded); measure.style.maxWidth = `${maxWidth}px`; measure.textContent = text;
    return measure.getBoundingClientRect();
  }
  const cards = landmarks.map(landmark => {
    const element = document.createElement('article');
    element.className = 'pocket-label'; element.dataset.placeLabel = landmark.id;
    if (landmark.group === 'estate') element.classList.add('estate');
    const trigger = document.createElement('button');
    trigger.type = 'button'; trigger.className = 'pocket-label-trigger';
    trigger.setAttribute('aria-expanded', 'false'); trigger.setAttribute('aria-controls', `place-detail-${landmark.id}`);
    trigger.setAttribute('aria-label', `About ${landmark.name}`);
    const title = document.createElement('span');
    title.className = 'pocket-label-title'; title.id = `place-title-${landmark.id}`; title.textContent = landmark.name;
    trigger.append(title);
    const closeButton = document.createElement('button');
    closeButton.type = 'button'; closeButton.className = 'pocket-label-close'; closeButton.inert = true;
    closeButton.setAttribute('aria-label', `Close ${landmark.name} Details`);
    closeButton.innerHTML = '<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="m6 6 8 8M14 6l-8 8"/></svg>';
    const detail = document.createElement('div');
    detail.className = 'pocket-label-detail'; detail.id = `place-detail-${landmark.id}`;
    detail.setAttribute('role', 'region'); detail.setAttribute('aria-labelledby', title.id);
    detail.setAttribute('aria-hidden', 'true'); detail.inert = true;
    const content = document.createElement('div'); content.className = 'pocket-label-content';
    const info = PLACE_INFO[landmark.id];
    const paragraph = document.createElement('p'); paragraph.textContent = info?.description || landmark.name; content.append(paragraph);
    let image: HTMLImageElement | undefined;
    if (info?.photo) {
      const figure = document.createElement('figure');
      image = document.createElement('img'); image.alt = info.photo.alt; image.decoding = 'async';
      const caption = document.createElement('figcaption');
      if (info.photo.href) {
        const credit = document.createElement('a'); credit.href = info.photo.href; credit.textContent = info.photo.credit;
        credit.target = '_blank'; credit.rel = 'noopener noreferrer'; caption.append(credit);
      } else caption.textContent = info.photo.credit;
      figure.append(image, caption); content.append(figure);
    }
    const links = document.createElement('div'); links.className = 'pocket-label-links';
    for (const link of info?.links || []) {
      const a = document.createElement('a'); a.href = link.href; a.textContent = link.label;
      const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      arrow.setAttribute('aria-hidden', 'true'); arrow.setAttribute('viewBox', '0 0 12 12');
      arrow.setAttribute('fill', 'none'); arrow.setAttribute('stroke', 'currentColor'); arrow.setAttribute('stroke-width', '1');
      arrow.setAttribute('stroke-linecap', 'round'); arrow.setAttribute('stroke-linejoin', 'round');
      arrow.innerHTML = '<path d="M3 9 9 3M4.5 3H9v4.5"/>'; a.append(arrow);
      a.target = '_blank'; a.rel = 'noopener noreferrer'; a.setAttribute('aria-label', `${link.label} (opens in a new tab)`); links.append(a);
    }
    content.append(links); detail.append(content); element.append(trigger, closeButton, detail); container.append(element);
    trigger.addEventListener('click', () => {
      if (openId === landmark.id) close(true);
      else {
        close(); openId = landmark.id;
        if (image && info.photo && !image.hasAttribute('src')) image.src = info.photo.src;
        trigger.setAttribute('aria-expanded', 'true'); detail.inert = false; detail.setAttribute('aria-hidden', 'false'); closeButton.inert = false;
        morph(card); element.classList.add('is-open'); redraw();
      }
    }, { signal });
    closeButton.addEventListener('click', () => close(true), { signal });
    const card = { landmark, element, trigger, closeButton, detail, content, width: 180, height: 26, timer: undefined as ReturnType<typeof setTimeout> | undefined };
    return card;
  });
  type Card = typeof cards[number];
  const contentObserver = new ResizeObserver(entries => {
    if (entries.some(entry => cards.some(card => card.landmark.id === openId && entry.target === card.content))) redraw();
  });
  cards.forEach(card => contentObserver.observe(card.content));
  function morph(card: Card) {
    clearTimeout(card.timer);
    if (reducedMotion.matches) { card.element.classList.remove('is-morphing'); return; }
    card.element.classList.add('is-morphing');
    card.timer = setTimeout(() => card.element.classList.remove('is-morphing'), 380);
  }
  function close(restoreFocus = false) {
    const card = cards.find(c => c.landmark.id === openId); if (!card) return;
    if (restoreFocus || (card.element.contains(document.activeElement) && document.activeElement !== card.trigger)) card.trigger.focus({ preventScroll: true });
    openId = ''; card.trigger.setAttribute('aria-expanded', 'false'); card.detail.inert = true; card.detail.setAttribute('aria-hidden', 'true'); card.closeButton.inert = true;
    morph(card); card.element.classList.remove('is-open'); redraw();
  }
  document.addEventListener('pointerdown', event => {
    const card = cards.find(c => c.landmark.id === openId);
    if (card && event.target instanceof Node && !card.element.contains(event.target)) close();
  }, { signal });
  document.addEventListener('keydown', event => {
    if (openId && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); }
  }, { signal });
  document.fonts.addEventListener('loadingdone', () => { measuredWidth = 0; redraw(); }, { signal });
  signal.addEventListener('abort', () => { contentObserver.disconnect(); measure.remove(); cards.forEach(card => clearTimeout(card.timer)); }, { once: true });

  function expandedBox(anchor: Point, w: number, h: number, viewport: LabelLayout): Bounds {
    const clampX = (x: number) => Math.max(12, Math.min(viewport.width - w - 12, x));
    const clampY = (y: number) => Math.max(12, Math.min(viewport.height - h - viewport.bottomInset, y));
    const preferred = [anchor[0] - w / 2, anchor[1] - h];
    const positions = [preferred, [preferred[0], anchor[1] + 12]];
    for (const b of viewport.occluders) positions.push([preferred[0], b[3] + 10], [b[2] + 10, preferred[1]], [b[0] - w - 10, preferred[1]]);
    const boxes = positions.map(([x, y]) => { x = clampX(x); y = clampY(y); return [x, y, x + w, y + h] as Bounds; });
    const score = (b: Bounds) => viewport.occluders.reduce((sum, o) => sum + Math.max(0, Math.min(b[2], o[2]) - Math.max(b[0], o[0])) * Math.max(0, Math.min(b[3], o[3]) - Math.max(b[1], o[1])), 0) * 100 + Math.hypot(b[0] - preferred[0], b[1] - preferred[1]);
    return boxes.sort((a, b) => score(a) - score(b))[0];
  }
  function layout(viewport: LabelLayout): Bounds[] {
    if (!viewport.visible) close();
    if (measuredWidth !== viewport.width) {
      measuredWidth = viewport.width;
      for (const card of cards) {
        const size = measureTitle(card.landmark.name, Math.min(viewport.width <= 760 ? 140 : 180, viewport.width - 24) - 22);
        card.width = Math.ceil(size.width) + 22;
        card.height = Math.ceil(size.height) + (viewport.width <= 760 ? 10 : 12);
      }
    }
    const occupied: Bounds[] = [];
    const priority = (card: Card) => Number(card.landmark.id === openId) * 4 + Number(card.element.classList.contains('is-morphing')) * 2 + Number(card.landmark.id === viewport.selected);
    for (const card of cards.slice().sort((a, b) => priority(b) - priority(a))) {
      const { landmark, element } = card, anchor = viewport.anchor(landmark), open = landmark.id === openId;
      let w = card.width, h = card.height;
      if (open) {
        element.hidden = false;
        w = Math.min(288, viewport.width - 24);
        const heading = Math.max(44, Math.ceil(measureTitle(landmark.name, w - 54, true).height) + 26);
        const available = Math.max(40, viewport.height - viewport.bottomInset - 24 - heading - 16);
        element.style.setProperty('--detail-top', `${heading}px`);
        card.detail.style.width = `${w - 30}px`; card.detail.style.maxHeight = `${available}px`;
        const contentHeight = Math.ceil(Math.max(card.content.scrollHeight, card.content.getBoundingClientRect().height));
        h = heading + Math.min(available, contentHeight) + 16;
      }
      const box: Bounds = open ? expandedBox(anchor, w, h, viewport) : [anchor[0] - w / 2, anchor[1] - h, anchor[0] + w / 2, anchor[1]];
      element.hidden = !viewport.visible || (!open && (box[0] < 8 || box[2] > viewport.width - 8 || box[1] < 12 || box[3] > viewport.height - 58 ||
        (landmark.id === 'library' && viewport.scale < 3.4) || occupied.concat(viewport.occluders).some(b => intersects([box[0] - 4, box[1] - 5, box[2] + 4, box[3] + 5], b))));
      element.style.width = `${w}px`; element.style.height = `${h}px`;
      element.style.left = `${(box[0] + box[2]) / 2}px`; element.style.top = `${box[3]}px`;
      element.dataset.pin = open && Math.abs(box[3] - anchor[1]) > 3 ? 'hidden' : 'bottom';
      element.style.setProperty('--pin-left', `${Math.max(12, Math.min(w - 12, anchor[0] - box[0]))}px`);
      if (!element.hidden) occupied.push(box);
    }
    return occupied;
  }
  return { layout, close };
}
