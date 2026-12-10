import ArrowRight01Icon from '@hugeicons/core-free-icons/ArrowRight01Icon';
import ArrowUpRight01Icon from '@hugeicons/core-free-icons/ArrowUpRight01Icon';
import BookOpen01Icon from '@hugeicons/core-free-icons/BookOpen01Icon';
import Cancel01Icon from '@hugeicons/core-free-icons/Cancel01Icon';
import Image01Icon from '@hugeicons/core-free-icons/Image01Icon';
import Shield01Icon from '@hugeicons/core-free-icons/Shield01Icon';
import ThreeDViewIcon from '@hugeicons/core-free-icons/ThreeDViewIcon';

const icons = {
  'arrow-right': ArrowRight01Icon,
  'arrow-up-right': ArrowUpRight01Icon,
  book: BookOpen01Icon,
  close: Cancel01Icon,
  crest: Shield01Icon,
  photo: Image01Icon,
  '3d': ThreeDViewIcon,
};

/** Render the official Hugeicons SVG data without adding a UI framework. */
export function mountIcons() {
  for (const svg of document.querySelectorAll<SVGSVGElement>('svg[data-icon]')) {
    const name = svg.dataset.icon as keyof typeof icons;
    svg.setAttribute('focusable', 'false');
    svg.replaceChildren(...icons[name].map(([tag, attributes]) => {
      const shape = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [attribute, value] of Object.entries(attributes)) {
        if (attribute === 'key') continue;
        // Icon data uses JSX attribute names; the DOM needs SVG attribute names.
        shape.setAttribute(attribute.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`), String(value));
      }
      return shape;
    }));
  }
}
