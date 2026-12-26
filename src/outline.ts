import type { Paper } from './bar.ts';
import { h } from './dom.ts';
import { dropAt, startDrag, type Place } from './drag.ts';
import type { Paragraph, Section, Sentence } from './latex.ts';
import { oneLineEach } from './lines.ts';
import { addSection, fits, sameRank, stepSection } from './moves.ts';
import { subjectRange } from './readability.ts';
import { plainText, renderLatex } from './render.ts';
import type { OutlineLens, Settings } from './storage.ts';

/** The outline pane inside the left sidebar: sections that fold open to paragraphs and sentences, all to be dragged. */
export function createOutline(
  paper: Paper,
  root: ShadowRoot,
  settings: Settings,
  change: (next: Partial<Settings>) => void,
  versionsOf: (s: Sentence) => number,
) {
  const { view } = paper;
  const rows = h('div', { className: 'rows' });
  rows.setAttribute('role', 'region');
  rows.setAttribute('aria-label', 'Outline');
  const lensButton = (lens: OutlineLens, label: string, tip: string) =>
    h('button', {
      type: 'button',
      className: 'skim',
      textContent: label,
      pressed: settings.lens === lens,
      title: tip,
      onclick: () => change({ lens }),
    });
  const lensButtons = {
    all: lensButton('all', 'All', 'Show all sentences in open sections'),
    topics: lensButton('topics', 'Topics', 'Read vertically (McEnerney): show only each paragraph’s opening sentence to check flow'),
    subjects: lensButton('subjects', 'Subjects', 'Underline grammatical subjects (McEnerney): check what your readers are asked to focus on from sentence to sentence'),
  };
  const toolbar = h('div', { className: 'outline-tools' }, h('span', { className: 'lens-label', textContent: 'View:' }), lensButtons.all, lensButtons.topics, lensButtons.subjects);
  const line = h('div', { className: 'drop', hidden: true });
  const topic = h('input', { type: 'text', placeholder: 'Add a section', label: 'Add a section' });
  const add = h('form', {}, topic, h('button', { textContent: '+', label: 'Add' }));
  add.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!topic.value.trim() || paper.readOnly) return;
    paper.check();
    paper.apply(addSection(view.state.doc.toString(), paper.sections, topic.value));
    topic.value = '';
  });
  const split = h('button', { className: 'split', textContent: 'Start each sentence on a new line', title: 'Changes the source, not the PDF. One undo takes it back.', onclick: () => paper.splitLines() });

  let drawn = '';
  let checked: unknown = null;
  /** Sections that are folded open, by level, title and occurrence index, so duplicates fold independently and moves keep them open. */
  const open = new Set<string>();
  let titles = new Map<HTMLElement, Section>();
  let blocks = new Map<HTMLElement, Section>();
  let cards = new Map<HTMLElement, Paragraph>();
  let sentences = new Map<HTMLElement, Sentence>();
  let place: Place | null = null;
  let hovered: HTMLElement | null = null;
  let timer = 0;

  function draggable(element: HTMLElement, faded: HTMLElement, part: Parameters<typeof startDrag>[1]) {
    element.draggable = true;
    element.addEventListener('dragstart', (event) => {
      startDrag(paper, part, event);
      if (paper.dragged) faded.classList.add('dragged');
    });
    element.addEventListener('dragend', () => {
      paper.dragged = null;
      faded.classList.remove('dragged');
      point(null);
      render();
    });
    return element;
  }

  function jump(at: number) {
    paper.jump(at);
    view.focus();
  }

  function renderSentenceBody(source: string): (Node | string)[] {
    if (settings.lens !== 'subjects') return renderLatex(source);
    const plain = plainText(source);
    const sub = subjectRange(plain);
    if (!sub) return renderLatex(source);
    return [
      h('span', { className: 'subj-dim' }, plain.slice(0, sub.from)),
      h('strong', { className: 'subj' }, plain.slice(sub.from, sub.to)),
      h('span', { className: 'subj-dim' }, plain.slice(sub.to)),
    ];
  }

  function sentenceRow(sentence: Sentence) {
    const count = versionsOf(sentence);
    // Not a button: Firefox does not let those be dragged.
    const row = h('div', { className: 'sentence', tabIndex: 0, title: sentence.source, onclick: () => jump(sentence.from) },
      h('span', {}, ...renderSentenceBody(sentence.source), count > 0 && h('small', { textContent: ` ${count} version${count === 1 ? '' : 's'}` })));
    row.setAttribute('role', 'button');
    row.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      jump(sentence.from);
    });
    sentences.set(row, sentence);
    return draggable(row, row, { kind: 'sentence', part: sentence });
  }

  function card(paragraph: Paragraph, inside: Sentence[]) {
    const grip = h('span', { className: 'grip', title: paragraph.list === null ? 'Drag this paragraph' : 'Drag this list item' });
    const marker = paragraph.list !== null && h('span', { className: 'list-mark' }, ...renderLatex(paragraph.marker ?? '•', false));
    const visible = settings.lens === 'topics' ? inside.slice(0, 1) : inside;
    const rest = settings.lens === 'topics' && inside.length > 1 ? h('small', { className: 'more', textContent: `+${inside.length - 1} more sentence${inside.length - 1 === 1 ? '' : 's'}` }) : null;
    const element = h('div', { className: paragraph.list === null ? 'card' : 'card item' }, grip, marker, h('div', {}, ...visible.map(sentenceRow), rest));
    if (paragraph.depth) element.dataset.depth = String(paragraph.depth);
    cards.set(element, paragraph);
    draggable(grip, element, { kind: 'paragraph', part: paragraph });
    return element;
  }

  function fold(toggle: HTMLElement, inside: HTMLElement, key: string, now: boolean) {
    inside.hidden = !now;
    toggle.setAttribute('aria-expanded', String(now));
    if (now) open.add(key);
    else open.delete(key);
    mark();
  }

  function block(title: string, count: number, key: string, inside: HTMLElement, section: Section | null) {
    const toggle = h('button', { className: 'toggle', type: 'button', label: `Show what is in ${title}`, onclick: () => fold(toggle, inside, key, !!inside.hidden) });
    inside.hidden = !open.has(key);
    toggle.setAttribute('aria-expanded', String(!inside.hidden));
    const step = (by: 1 | -1) => () => {
      const move = stepSection(view.state.doc.toString(), paper.sections, section!, by);
      if (move && !paper.readOnly) paper.apply(move);
    };
    const row = h('div', { className: 'title' },
      section && h('span', { className: 'grip', title: 'Drag this section' }),
      toggle,
      h('button', { className: 'name', type: 'button', onclick: () => (section ? jump(section.head) : fold(toggle, inside, key, !!inside.hidden)) }, ...renderLatex(title)),
      section && h('span', { className: 'arrows' },
        h('button', { type: 'button', textContent: '↑', label: `Move ${title} up`, onclick: step(-1) }),
        h('button', { type: 'button', textContent: '↓', label: `Move ${title} down`, onclick: step(1) })),
      h('span', { className: 'count', textContent: String(count), title: count === 1 ? '1 paragraph' : `${count} paragraphs` }),
    );
    const element = h('div', { className: 'section' }, row, inside);
    if (section) {
      titles.set(row, section);
      blocks.set(element, section);
      draggable(row, element, { kind: 'section', part: section });
    }
    return element;
  }

  function content() {
    titles = new Map();
    blocks = new Map();
    cards = new Map();
    sentences = new Map();
    const seen = new Map<string, number>();
    const keyOf = (s: Section) => {
      const base = `${s.level} ${s.title}`;
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      return `${base} #${n}`;
    };
    const { sections, paragraphs } = paper;
    const lines = new Map<Paragraph, Sentence[]>();
    for (const s of paper.sentences) {
      const p = paragraphs.findLast((x) => x.from <= s.from && s.to <= x.to);
      if (p) lines.set(p, [...(lines.get(p) ?? []), s]);
    }
    const parts = [...lines];
    const cardsIn = (from: number, to: number) => parts.filter(([p]) => p.from >= from && p.from < to).map(([p, s]) => card(p, s));
    const countIn = (from: number, to: number) => parts.filter(([p]) => p.from >= from && p.from < to).length;

    function tree(from: number, to: number): HTMLElement[] {
      const out: HTMLElement[] = [];
      for (let i = sections.findIndex((s) => s.from >= from); i >= 0 && i < sections.length && sections[i].from < to; ) {
        const section = sections[i];
        const next = sections.findIndex((s) => s.from >= section.to);
        const child = sections[i + 1]?.from < section.to ? sections[i + 1].from : section.to;
        out.push(block(section.title || 'Untitled', countIn(section.from, section.to), keyOf(section), h('div', { className: 'inside' }, ...cardsIn(section.from, child), ...tree(child, section.to)), section));
        i = next;
      }
      return out;
    }

    if (!sections.length) return cardsIn(0, Infinity);
    const opening = countIn(0, sections[0].from);
    const top = tree(0, Infinity);
    top.forEach((element, i) => (element.dataset.color = String(i % 5)));
    return [opening > 0 && block('Before the first section', opening, 'opening', h('div', { className: 'inside' }, ...cardsIn(0, sections[0].from)), null), ...top];
  }

  const shown = (elements: Iterable<HTMLElement>) => [...elements].filter((e) => e.getClientRects().length);

  /** The nearest place for what is being dragged. */
  function find(y: number): Place | null {
    const { dragged } = paper;
    if (!dragged) return null;
    const away = (e: Element) => {
      const box = e.getBoundingClientRect();
      return Math.max(box.top - y, y - box.bottom, 0);
    };
    const nearest = (elements: HTMLElement[]) => elements.reduce<HTMLElement | null>((best, e) => (best && away(best) <= away(e) ? best : e), null);
    const below = (e: Element) => y > (e.getBoundingClientRect().top + e.getBoundingClientRect().bottom) / 2;
    if (dragged.kind === 'section') {
      const element = nearest(shown(blocks.keys()).filter((e) => sameRank(blocks.get(e)!, dragged.part)));
      return element && { target: blocks.get(element)!, after: below(element) };
    }
    const item = dragged.kind === 'paragraph' && dragged.part.list !== null;
    const title = shown(titles.keys()).find((e) => away(e) === 0);
    if (title) return item ? null : { target: titles.get(title)!, after: true, how: 'into' };
    if (dragged.kind === 'paragraph') {
      const element = nearest(shown(cards.keys()).filter((e) => cards.get(e) === dragged.part || fits(dragged.part, cards.get(e)!)));
      return element && { target: cards.get(element)!, after: below(element) };
    }
    const element = nearest(shown(cards.keys()));
    if (element && away(element) > 1 && cards.get(element)!.list === null) return { target: cards.get(element)!, after: below(element), how: 'apart' };
    const row = nearest(shown(sentences.keys()));
    return row && { target: sentences.get(row)!, after: below(row) };
  }

  /** Shows where it would land. */
  function point(to: Place | null) {
    place = to;
    const all: [HTMLElement, Place['target']][] = [...(to?.how === 'into' ? titles : new Map([...blocks, ...cards, ...sentences] as [HTMLElement, Place['target']][]))];
    const element = to ? all.find(([, part]) => part === to.target)?.[0] : undefined;
    const into = to?.how === 'into' ? element ?? null : null;
    if (into !== hovered) {
      hovered?.classList.remove('into');
      into?.classList.add('into');
      hovered = into;
      clearTimeout(timer);
      // Folds open for whoever waits on it.
      const toggle = into?.querySelector<HTMLElement>('.toggle[aria-expanded="false"]');
      if (toggle) timer = window.setTimeout(() => toggle.click(), 700);
    }
    line.hidden = !element || !!into;
    if (!element || !to || into) return;
    const box = element.getBoundingClientRect();
    const gap = sentences.has(element) ? 0 : 5;
    line.className = to.how === 'apart' ? 'drop apart' : 'drop';
    line.textContent = to.how === 'apart' ? 'New paragraph' : '';
    line.style.top = `${(to.after ? box.bottom + gap : box.top - gap) - rows.getBoundingClientRect().top + rows.scrollTop - 1}px`;
  }

  rows.addEventListener('dragover', (event) => {
    if (!paper.dragged) return;
    event.preventDefault();
    point(find(event.clientY));
  });
  rows.addEventListener('drop', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const to = place;
    point(null);
    if (to) dropAt(paper, to);
  });
  rows.addEventListener('dragleave', (event) => {
    if (!rows.contains(event.relatedTarget as Node | null)) point(null);
  });

  /** Marks where the cursor is: the sentence, or the innermost heading that shows. */
  function mark(scroll = false) {
    const { head } = view.state.selection.main;
    const { sentence, paragraph } = paper;
    let here = [...sentences].find(([e, s]) => s.from === sentence?.from && e.getClientRects().length)?.[0];
    if (!here && settings.lens === 'topics' && paragraph) {
      here = [...cards].find(([e, p]) => p.from === paragraph.from && e.getClientRects().length)?.[0]?.querySelector<HTMLElement>('.sentence') ?? undefined;
    }
    here ??= [...titles].findLast(([e, s]) => s.from <= head && head < s.to && e.getClientRects().length)?.[0];
    const before = rows.querySelector('.here');
    if (before === (here ?? null)) return;
    before?.classList.remove('here');
    here?.classList.add('here');
    if (scroll) here?.scrollIntoView({ block: 'nearest' });
  }

  function render() {
    const visible = settings.open && settings.tab === 'outline';
    rows.hidden = !visible;
    // New rows would end the drag.
    if (!visible || paper.dragged) return;
    add.hidden = paper.readOnly;
    for (const [key, btn] of Object.entries(lensButtons) as [OutlineLens, HTMLButtonElement][]) {
      btn.setAttribute('aria-pressed', String(settings.lens === key));
    }
    toolbar.hidden = !paper.paragraphs.length;
    const next = JSON.stringify([settings.lens, paper.readOnly, paper.sections, paper.paragraphs, paper.sentences.map((s) => [s.from, s.source, versionsOf(s)])]);
    if (next !== drawn) {
      drawn = next;
      const focused = root.activeElement === topic ? null : root.activeElement?.getAttribute('aria-label');
      const typing = root.activeElement === topic;
      const { scrollTop } = rows;
      const elements = content().filter((e) => !!e);
      rows.replaceChildren(toolbar, ...elements, ...(elements.length ? [] : [h('p', { textContent: 'Nothing in this file yet.' })]), add, split, line);
      rows.scrollTop = scrollTop;
      if (typing) topic.focus();
      else if (focused) [...rows.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === focused)?.focus();
    }
    const { doc } = view.state;
    if (doc !== checked) {
      checked = doc;
      split.hidden = paper.readOnly || !oneLineEach(doc.toString(), paper.sentences).length;
    }
    mark(true);
  }

  return {
    pane: rows,
    render,
    destroy() {
      clearTimeout(timer);
    },
  };
}
