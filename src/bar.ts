import type * as View from '@codemirror/view';
import { dropAt, startDrag, type Dragged, type Place } from './drag.ts';
import type { Paragraph, Section, Sentence } from './latex.ts';
import { fits, stepParagraph, stepSentence, type Move } from './moves.ts';
import type { Range } from './segment.ts';

/** What the bar needs to know about the file. */
export interface Paper {
  view: View.EditorView;
  sentences: Sentence[];
  paragraphs: Paragraph[];
  sections: Section[];
  sentence: Sentence | null;
  paragraph: Paragraph | null;
  /** What is being dragged, from the bar or the outline. */
  dragged: Dragged | null;
  readOnly: boolean;
  dark: boolean;
  jump(at: number): void;
  /** Starts every sentence on a new line. */
  splitLines(): void;
  /** Reads the file again, in case it changed a moment ago. */
  check(): void;
  apply(move: Move): void;
}

type Kind = 'sentence' | 'paragraph';

const MAC = navigator.platform.startsWith('Mac');
const KEYS = { sentence: 'Ctrl+Shift', paragraph: MAC ? 'Ctrl+Option+Shift' : 'Ctrl+Alt+Shift' };

export function step(paper: Paper, kind: Kind, by: 1 | -1): boolean {
  paper.check();
  const text = paper.view.state.doc.toString();
  const { sentence, paragraph } = paper;
  const move =
    kind === 'sentence'
      ? sentence && stepSentence(text, paper.sentences, paper.paragraphs, sentence, by)
      : paragraph && stepParagraph(text, paper.paragraphs, paragraph, by);
  if (!move) return false;
  paper.apply(move);
  return true;
}

/** The small bar above the sentence at the cursor. It lies over the text, so nothing in the paper shifts. */
export function createBar(paper: Paper) {
  const { view } = paper;
  const bar = document.createElement('div');
  bar.className = 'draftwork-bar';
  bar.hidden = true;
  const line = document.createElement('div');
  line.className = 'draftwork-drop';
  line.hidden = true;
  const groups: Record<Kind, HTMLElement[]> = { sentence: [], paragraph: [] };

  for (const kind of ['sentence', 'paragraph'] as const) {
    const grip = document.createElement('span');
    grip.className = 'draftwork-grip';
    grip.draggable = true;
    grip.textContent = kind === 'sentence' ? '⠿ Sentence' : '⠿ Paragraph';
    grip.title = `Drag this ${kind} to another place`;
    grip.addEventListener('dragstart', (event) => {
      paper.check();
      const part = paper[kind];
      if (!part) return event.preventDefault();
      startDrag(paper, { kind, part } as Parameters<typeof startDrag>[1], event);
    });
    grip.addEventListener('dragend', stop);
    bar.append(grip);
    groups[kind].push(grip);
    for (const by of [-1, 1] as const) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = by < 0 ? '↑' : '↓';
      button.title = `Move ${kind} ${by < 0 ? 'up' : 'down'} (${KEYS[kind]}+${button.textContent})`;
      button.setAttribute('aria-label', `Move ${kind} ${by < 0 ? 'up' : 'down'}`);
      // The cursor stays in the paper.
      button.addEventListener('mousedown', (event) => event.preventDefault());
      button.addEventListener('click', () => step(paper, kind, by));
      bar.append(button);
      groups[kind].push(button);
    }
  }
  view.scrollDOM.append(bar, line);

  let place: Place | null = null;

  function stop() {
    paper.dragged = null;
    place = null;
    line.hidden = true;
  }

  /** The place in the scrolled text for a place on the screen. */
  function inside(left: number, top: number) {
    const box = view.scrollDOM.getBoundingClientRect();
    return { left: `${(left - box.left) / view.scaleX + view.scrollDOM.scrollLeft}px`, top: `${(top - box.top) / view.scaleY + view.scrollDOM.scrollTop}px` };
  }

  function over(event: DragEvent) {
    const { dragged } = paper;
    if (!dragged || dragged.kind === 'section') return;
    // Before the editor sees it, which would drop text of its own.
    event.preventDefault();
    event.stopPropagation();
    const at = view.posAtCoords({ x: event.clientX, y: event.clientY }, false);
    const { kind, part } = dragged;
    const choices = kind === 'sentence' ? paper.sentences : paper.paragraphs.filter((p) => fits(part, p) || p === part);
    const away = (r: Range) => Math.max(r.from - at, at - r.to, 0);
    // The last of the nearest, which is the inner one where one holds another.
    const target = (choices as (Sentence | Paragraph)[]).reduce<Sentence | Paragraph | null>((best, r) => (best && away(best) < away(r) ? best : r), null);
    if (!target) return;
    const after = at > (target.from + target.to) / 2;
    place = { target, after };
    const spot = view.coordsAtPos(after ? target.to : target.from, after ? -1 : 1);
    line.hidden = !spot;
    if (!spot) return;
    const wide = kind === 'paragraph';
    const { left } = view.contentDOM.getBoundingClientRect();
    Object.assign(line.style, inside(wide ? left : spot.left - 1, wide && after ? spot.bottom : spot.top), {
      width: wide ? `${view.contentDOM.clientWidth}px` : '3px',
      height: wide ? '3px' : `${spot.bottom - spot.top}px`,
    });
  }

  function drop(event: DragEvent) {
    if (!paper.dragged) return;
    event.preventDefault();
    event.stopPropagation();
    if (place) dropAt(paper, place);
    stop();
  }

  const leave = (event: DragEvent) => {
    if (!view.scrollDOM.contains(event.relatedTarget as Node | null)) line.hidden = true;
  };
  view.scrollDOM.addEventListener('dragleave', leave);
  view.scrollDOM.addEventListener('dragover', over, true);
  view.scrollDOM.addEventListener('drop', drop, true);

  return {
    place(shown: boolean) {
      view.requestMeasure({
        key: bar,
        read: () => (shown && paper.sentence ? view.coordsAtPos(paper.sentence.from, 1) : null),
        write: (spot) => {
          bar.hidden = !spot;
          if (!spot) return;
          const hasParagraph = Boolean(paper.paragraph);
          for (const el of groups.paragraph) el.hidden = !hasParagraph;
          // Below the sentence's first line where there is no room above.
          const box = view.scrollDOM.getBoundingClientRect();
          const above = spot.top - 26 > box.top;
          const left = Math.max(box.left, Math.min(spot.left, box.right - bar.offsetWidth - 16));
          Object.assign(bar.style, inside(left, above ? spot.top - 26 : spot.bottom + 2));
        },
      });
    },
    destroy() {
      view.scrollDOM.removeEventListener('dragleave', leave);
      view.scrollDOM.removeEventListener('dragover', over, true);
      view.scrollDOM.removeEventListener('drop', drop, true);
      bar.remove();
      line.remove();
    },
  };
}
