import css from './panel.css';

type Child = Node | string | false | null | undefined;

interface Props {
  className?: string;
  textContent?: string;
  hidden?: boolean;
  disabled?: boolean;
  tabIndex?: number;
  title?: string;
  placeholder?: string;
  type?: string;
  value?: string;
  checked?: boolean;
  min?: string;
  max?: string;
  rows?: number;
  src?: string;
  alt?: string;
  width?: number;
  height?: number;
  onclick?: () => void;
  oninput?: (event: Event) => void;
  onchange?: (event: Event) => void;
  /** Read out in the place of the text. */
  label?: string;
  pressed?: boolean;
}

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props, ...children: Child[]): HTMLElementTagNameMap[K] {
  const { label, pressed, ...rest } = props;
  const element = document.createElement(tag);
  Object.assign(element, rest);
  if (label) element.setAttribute('aria-label', label);
  if (pressed !== undefined) element.setAttribute('aria-pressed', String(pressed));
  element.append(...children.filter((c): c is Node | string => !!c));
  return element;
}

/** An element whose shadow root keeps Overleaf's styles out and these in. */
export function createHost(name: string, more = '') {
  const host = document.createElement(name);
  const root = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css + more);
  root.adoptedStyleSheets = [sheet];
  // Overleaf's shortcuts must not react to typing in here.
  for (const type of ['keydown', 'keypress', 'keyup'] as const) host.addEventListener(type, (event) => event.stopPropagation());
  return { host, root };
}

/** The edge of a sidebar, to be dragged or moved with the arrow keys. `out` is the way it grows: 1 to the right, -1 to the left. */
export function createEdge(label: string, out: 1 | -1, width: () => number, set: (width: number) => void, done: () => void) {
  const edge = h('div', { className: 'edge', tabIndex: 0, label, title: 'Drag to change the width' });
  edge.setAttribute('role', 'separator');
  edge.setAttribute('aria-orientation', 'vertical');
  const resize = (to: number) => set(Math.round(Math.min(1600, Math.max(200, to))));
  edge.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    edge.setPointerCapture(event.pointerId);
    const [x, start] = [event.clientX, width()];
    const move = (e: PointerEvent) => resize(start + (e.clientX - x) * out);
    edge.addEventListener('pointermove', move);
    edge.addEventListener('lostpointercapture', () => {
      edge.removeEventListener('pointermove', move);
      done();
    }, { once: true });
  });
  edge.addEventListener('keydown', (event) => {
    const by = { ArrowLeft: -20, ArrowRight: 20 }[event.key];
    if (!by) return;
    event.preventDefault();
    resize(width() + by * out);
    done();
  });
  return edge;
}
