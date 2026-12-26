import type { Paper } from './bar.ts';
import { createEdge, createHost, h } from './dom.ts';
import type { Sentence } from './latex.ts';
import logo from './logo.svg';
import outlineCss from './outline.css';
import { createOutline } from './outline.ts';
import { AUDIENCES, levelOf, type Audience, type Issue, type Readability } from './readability.ts';
import { renderLatex } from './render.ts';
import type { Disregarded, Settings, Tab } from './storage.ts';
import type { Versions } from './versions.ts';

export interface Actions {
  settings: Settings;
  change(next: Partial<Settings>): void;
  go(by: 1 | -1): void;
  jump(at: number): void;
  toggleTheme(word: string): void;
  next(find: (issue: Issue) => boolean): void;
  use(entry: Versions, index: number): void;
  pin(entry: Versions, index: number): void;
  syncPin(entry: Versions, prevText: string, nextText: string): void;
  fix(issue: Issue): void;
  disregard(issue: Issue): void;
  restore(key?: string): void;
  add(): void;
  write(entry: Versions, index: number, text: string): void;
  remove(entry: Versions, index: number): void;
}

export interface Shown {
  ready: boolean;
  readOnly: boolean;
  disabledFile: boolean;
  disabledHere: boolean;
  sentence: Sentence | null;
  listMarker: string | null;
  entry: Versions | null;
  /** Indices of `entry.others` currently pinned as `% alt:` comments above `sentence`. */
  pinned: number[];
  issues: Issue[];
  disregarded: Disregarded[];
  activeTheme: string | null;
  readability: Readability;
  sentences: number;
  paragraphs: number;
  /** Versions whose sentence is not in this file. */
  elsewhere: Versions[];
}

/** The cards, each with what it says for a number of sentences or words. */
const CARDS: [Issue['kind'], (n: number, sentences: number) => string][] = [
  ['veryHard', (n, all) => `of ${all} sentences ${n === 1 ? 'is' : 'are'} very difficult to read.`],
  ['hard', (n, all) => `of ${all} sentences ${n === 1 ? 'is' : 'are'} difficult to read.`],
  ['slip', (n) => (n ? `writing issue${n === 1 ? '' : 's'}.` : 'writing issues. Nice work.')],
  ['weak', (n) => `weakener${n === 1 ? '' : 's'}.`],
  ['simpler', (n) => `word${n === 1 ? '' : 's'} with a simpler alternative.`],
];
const WEAKENERS: Record<string, string> = {
  Adverb: 'adverbs',
  'Passive voice': 'passive voice',
  Qualifier: 'qualifiers',
  'Throat-clearing': 'throat-clearing',
  Nominalization: 'nominalizations',
  'Weak stress ending': 'weak endings',
  'Descriptive “about” framing': 'descriptive “about” framing',
  'Unproven importance/novelty claim': 'importance/novelty claims',
  'Definition-first opening (establish value/problem first)': 'definition-first openings',
  'Martini-glass generalization opening': 'martini-glass openings',
  'Writer-located problem': 'writer-located problems',
  'Bare gap claim (add reader cost/stakes)': 'bare gap claims',
  'Uncontested lit-review parade (use prior studies to build tension/complication)': 'lit-review parades',
  'Choppy stress monotony (5+ short sentences give every period equal stress)': 'choppy stress monotony',
  'Long subject chain (5+ chained shifts—return your anchor subject to the front)': 'long subject chains',
  'Scattered subjects (4+ unrelated sentence subjects—keep a consistent reader focus)': 'scattered subjects',
};
/** Reading pace, in words a minute. */
const PACE = 250;

function readingTime(words: number) {
  const seconds = Math.round((words / PACE) * 60);
  return `${Math.floor(seconds / 3600)}h ${Math.floor(seconds / 60) % 60}m ${seconds % 60}s`;
}

/** Unified left sidebar inside `.cm-editor`, holding both the Outline and Rewrite tabs so Overleaf's PDF preview is never covered. */
export function createSidebar(paper: Paper, actions: Actions, versionsOf: (s: Sentence) => number) {
  const { settings } = actions;
  const { view } = paper;
  const { host, root } = createHost('draftwork-sidebar', outlineCss);

  // Overleaf's file tree listens on window and cancels drags it does not own.
  for (const type of ['dragover', 'drop'] as const) host.addEventListener(type, (event) => paper.dragged && event.stopPropagation());

  const warning = h('p', { className: 'warning', hidden: true });
  warning.setAttribute('role', 'alert');
  const body = h('div', { className: 'body' });
  const outline = createOutline(paper, root, settings, actions.change, versionsOf);

  const launchOutline = h('button', { type: 'button', textContent: 'Outline', onclick: () => openTab('outline') });
  const launchRewrite = h('button', { type: 'button', textContent: 'Rewrite', onclick: () => openTab('rewrite') });
  const tabs = h('div', { className: 'tabs' }, launchOutline, launchRewrite);

  const mark = h('img', {
    className: 'logo',
    src: `data:image/svg+xml,${encodeURIComponent(logo)}`,
    alt: '',
    width: 20,
    height: 20,
  });
  const tabOutline = h('button', { type: 'button', textContent: 'Outline', onclick: () => openTab('outline') });
  const tabRewrite = h('button', { type: 'button', textContent: 'Rewrite', onclick: () => openTab('rewrite') });
  const switcher = h('div', { className: 'switcher' }, tabOutline, tabRewrite);
  switcher.setAttribute('role', 'group');
  switcher.setAttribute('aria-label', 'Draftwork view');
  let settingsOpen = false;
  const audience = h(
    'select',
    { label: 'Written for', onchange: (e) => actions.change({ audience: (e.target as HTMLSelectElement).value as Audience }) },
    ...Object.keys(AUDIENCES).map((name) => h('option', { value: name, textContent: name })),
  );
  const settingsDrawer = h('div', { className: 'settings-drawer', hidden: true }, h('label', {}, 'Written for ', audience));
  const gear = h('button', {
    type: 'button',
    className: 'quiet gear',
    label: 'Settings',
    title: 'Settings',
    pressed: false,
    onclick: () => {
      settingsOpen = !settingsOpen;
      settingsDrawer.hidden = !settingsOpen;
      gear.setAttribute('aria-pressed', String(settingsOpen));
    },
  });
  const close = h('button', { type: 'button', className: 'quiet', textContent: '×', label: 'Close', onclick: () => closeSidebar() });

  const aside = h('aside', { label: 'Draftwork' }, h('header', {}, mark, switcher, gear, close), settingsDrawer, warning, outline.pane, body);
  aside.append(
    createEdge(
      'Width of the sidebar',
      1,
      () => aside.offsetWidth,
      (sidebarWidth) => {
        settings.sidebarWidth = sidebarWidth;
        fit();
      },
      () => {
        if (aside.offsetWidth >= 200) settings.sidebarWidth = aside.offsetWidth;
        actions.change({ sidebarWidth: settings.sidebarWidth });
      },
    ),
  );
  root.append(tabs, aside);
  host.style.colorScheme = paper.dark ? 'dark' : 'light';
  view.dom.append(host);

  let disabledFile = false;

  function openTab(tab: Tab) {
    actions.change({ open: true, tab });
    (tab === 'outline' ? tabOutline : tabRewrite).focus();
  }

  function closeSidebar() {
    actions.change({ open: false });
    (settings.tab === 'outline' ? launchOutline : launchRewrite).focus();
  }

  /** Shifts `.cm-scroller` right inside the editor pane so nothing in the source or PDF preview is covered. */
  function fit() {
    const { scrollDOM } = view;
    host.style.colorScheme = paper.dark ? 'dark' : 'light';
    const compact = view.dom.clientHeight > 0 && view.dom.clientHeight < 140;
    const active = settings.open && !disabledFile && !compact;
    const maxWidth = view.dom.clientWidth > 0 ? Math.max(200, view.dom.clientWidth - 120) : 1600;
    const width = active ? Math.min(settings.sidebarWidth, maxWidth) : 0;
    const margin = width ? `${width}px` : '';
    if (scrollDOM.style.marginLeft !== margin) scrollDOM.style.marginLeft = margin;
    host.hidden = disabledFile || compact;
    Object.assign(host.style, { top: `${scrollDOM.offsetTop}px`, height: `${scrollDOM.offsetHeight}px` });
    aside.style.width = `${width}px`;
  }

  let drawn = '';
  let detailsOpen = false;
  let openingOpen = false;
  let themesOpen = false;
  let tutinoOpen = false;

  function render(shown: Shown, force = false) {
    disabledFile = shown.disabledFile;
    host.style.colorScheme = paper.dark ? 'dark' : 'light';
    tabs.hidden = settings.open || disabledFile;
    aside.hidden = !settings.open || disabledFile;
    tabOutline.setAttribute('aria-pressed', String(settings.tab === 'outline'));
    tabRewrite.setAttribute('aria-pressed', String(settings.tab === 'rewrite'));
    audience.value = settings.audience;
    fit();
    if (disabledFile || !settings.open) return;

    outline.render();
    body.hidden = settings.tab !== 'rewrite';
    if (settings.tab !== 'rewrite') return;
    // Someone else's edit must not take the field away while a version is being written.
    if (!force && root.activeElement instanceof HTMLTextAreaElement) return;
    const next = JSON.stringify([shown, settings]);
    if (next === drawn) return;
    drawn = next;
    const focused = root.activeElement?.getAttribute('aria-label') ?? root.activeElement?.textContent;
    const { scrollTop } = body;
    body.replaceChildren(...content(shown).filter((c) => !!c));
    body.scrollTop = scrollTop;
    // The buttons were made anew.
    if (focused && !root.activeElement) {
      [...body.querySelectorAll<HTMLElement>('button, input, select, summary')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === focused)?.focus();
    }
  }

  function eye(name: string, what: string) {
    const hidden = settings.hidden.includes(name);
    return h('button', { type: 'button', className: 'eye', label: `Highlight ${what}`, pressed: !hidden, disabled: !settings.highlights, onclick: () => actions.change({ hidden: hidden ? settings.hidden.filter((n) => n !== name) : [...settings.hidden, name] }) });
  }

  function card([kind, says]: (typeof CARDS)[number], { readability: { issues }, sentences }: Shown) {
    const found = issues.filter((i) => i.kind === kind);
    const words = says(found.length, sentences);
    const kinds = Object.entries(WEAKENERS).filter(([note]) => found.some((i) => i.note === note));
    const hidden = kinds.filter(([note]) => settings.hidden.includes(note)).length;
    const details = kind === 'weak' && kinds.length > 0 && h('details', {},
      h('summary', { textContent: `View details${hidden ? ` (${hidden} hidden)` : ''}` }),
      ...kinds.map(([note, name]) => h('div', { className: 'row' },
        h('button', { type: 'button', className: 'number', textContent: String(found.filter((i) => i.note === note).length), label: `Next: ${name}`, onclick: () => actions.next((i) => i.note === note) }),
        h('span', { textContent: name }), eye(note, name))));
    if (details) {
      details.open = detailsOpen;
      details.addEventListener('toggle', () => (detailsOpen = details.open));
    }
    const jumpTop = () => {
      const visibleSub = found.some((i) => !settings.hidden.includes(i.note));
      actions.next((i) => i.kind === kind && (!visibleSub || !settings.hidden.includes(i.note)));
    };
    return h('div', { className: `card ${kind}` },
      h('div', { className: 'row' },
        h('p', {}, h('button', { type: 'button', className: 'number', textContent: String(found.length), label: `${found.length} ${words} Go to the next one`, disabled: !found.length, onclick: jumpTop }), ` ${words}`),
        eye(kind, { veryHard: 'very difficult sentences', hard: 'difficult sentences', slip: 'writing issues', weak: 'weakeners', simpler: 'simpler alternatives' }[kind])),
      details);
  }

  function versionRow(entry: Versions, text: string, i: number, pinned: boolean, readOnly: boolean) {
    let beforeEdit = text;
    const area = h('textarea', {
      value: text,
      rows: Math.min(8, Math.ceil(text.length / 38) + 1),
      label: `Version ${i + 1}`,
      oninput: (e) => actions.write(entry, i, (e.target as HTMLTextAreaElement).value),
      onchange: (e) => {
        const nextText = (e.target as HTMLTextAreaElement).value;
        if (pinned && nextText !== beforeEdit) actions.syncPin(entry, beforeEdit, nextText);
        beforeEdit = nextText;
      },
    });
    area.addEventListener('focus', () => (beforeEdit = area.value));
    return h('div', { className: 'version' },
      area,
      h('div', { className: 'row' },
        h('button', { type: 'button', textContent: 'Use', label: `Use version ${i + 1}`, disabled: readOnly, onclick: () => actions.use(entry, i) }),
        h('button', {
          type: 'button',
          textContent: pinned ? 'Unpin %' : 'Pin as %',
          label: `${pinned ? 'Unpin' : 'Pin'} version ${i + 1}`,
          pressed: pinned,
          title: pinned ? 'Remove % alt: comment from the .tex source' : 'Save as a % alt: comment above this sentence in the .tex source',
          disabled: readOnly || !text.trim(),
          onclick: () => actions.pin(entry, i),
        }),
        h('button', { type: 'button', className: 'quiet', textContent: 'Remove', label: `Remove version ${i + 1}`, onclick: () => actions.remove(entry, i) }),
      ),
    );
  }

  function content(shown: Shown) {
    const { ready, readOnly, disabledHere, sentence, listMarker, entry, pinned, issues, disregarded, activeTheme, readability, elsewhere } = shown;
    const { grade, framing, themes, orphans, tutino } = readability;
    const over = (grade ?? 0) - AUDIENCES[settings.audience];
    const stats = h('details', {}, h('summary', { textContent: settings.stats ? 'Show fewer stats' : 'Show more stats' }),
      h('dl', {}, ...([['Letters', readability.letters], ['Characters', readability.characters], ['Sentences', shown.sentences], ['Paragraphs', shown.paragraphs], ['Reading time', readingTime(readability.words)]] as const)
        .flatMap(([name, value]) => [h('dt', { textContent: `${name}:` }), h('dd', { textContent: value.toLocaleString('en') })])));
    stats.open = settings.stats;
    stats.addEventListener('toggle', () => stats.open !== settings.stats && actions.change({ stats: stats.open }));
    if (!ready) return [h('p', { textContent: 'Open a .tex file to begin.' })];
    const framingBar = framing && h('details', { className: 'framing-box opening' },
      h('summary', {},
        h('span', { className: 'framing-title', textContent: `Opening value (${framing.codes.length} code${framing.codes.length === 1 ? '' : 's'})` }),
        framing.communityAt !== null
          ? h('span', { className: 'framing-pill ok', textContent: '✓ Community' })
          : h('span', { className: 'framing-pill warn', textContent: '! Community' }),
        framing.tensionAt !== null
          ? h('span', { className: 'framing-pill ok', textContent: '✓ Tension' })
          : h('span', { className: 'framing-pill warn', textContent: '! No tension' }),
        framing.stakesAt !== null
          ? h('span', { className: 'framing-pill ok', textContent: '✓ Stakes' })
          : h('span', { className: 'framing-pill warn', textContent: '! No cost/benefit' }),
      ),
      h('p', { className: 'framing-help', textContent: `Stakes mix (Nobel distinction): ${framing.conceptualCount} conceptual (model/theory) · ${framing.pragmaticCount} pragmatic (cost/risk/tool).` }),
      framing.codes.length < 5 && h('p', { className: 'framing-help', textContent: 'Fewer than 5 value codes in the opening. Establish a shared community, destabilize it (however, inconsistent, anomaly), and name the cost or tool benefit to the reader.' }),
      framing.codes.length > 0 && h('div', { className: 'code-chips' },
        ...framing.codes.slice(0, 18).map((c) =>
          h('button', {
            type: 'button',
            className: `code-chip ${c.kind}`,
            textContent: c.word,
            title: `${c.kind === 'community' ? 'Community' : c.kind === 'tension' ? 'Instability / tension' : c.kind === 'conceptual' ? 'Conceptual stakes (theory/understanding)' : 'Pragmatic stakes (cost/risk/tool)'} — click to jump`,
            onclick: () => actions.jump(c.at),
          }))),
    );
    if (framingBar) {
      framingBar.open = openingOpen;
      framingBar.addEventListener('toggle', () => (openingOpen = framingBar.open));
    }
    const themesBar = (themes.length > 0 || orphans.length > 0) && h('details', { className: 'framing-box themes' },
      h('summary', {},
        h('span', { className: 'framing-title', textContent: `Thematic strings (${themes.length})` }),
        orphans.length > 0 && h('span', { className: 'framing-pill warn', textContent: `${orphans.length} orphan heading term${orphans.length === 1 ? '' : 's'}` }),
      ),
      themes.length > 0 && h('p', { className: 'framing-help', textContent: 'Recurring anchor words create coherence (McEnerney). Click a theme to highlight its thread in the text:' }),
      themes.length > 0 && h('div', { className: 'code-chips' },
        ...themes.map((t) =>
          h('button', {
            type: 'button',
            className: 'code-chip theme',
            textContent: `${t.word} ×${t.count}`,
            pressed: activeTheme === t.word,
            onclick: () => actions.toggleTheme(t.word),
          }))),
      orphans.length > 0 && h('p', { className: 'framing-help', textContent: 'Heading terms never repeated in their body (possible dropped thread):' }),
      orphans.length > 0 && h('div', { className: 'code-chips' },
        ...orphans.map((o) =>
          h('button', {
            type: 'button',
            className: 'code-chip orphan',
            textContent: `${o.word} (${o.where})`,
            title: 'Jump to heading',
            onclick: () => actions.jump(o.at),
          }))),
    );
    if (themesBar) {
      themesBar.open = themesOpen || activeTheme !== null;
      themesBar.addEventListener('toggle', () => (themesOpen = themesBar.open));
    }
    const tutinoBar = tutino && h('details', { className: 'framing-box tutino' },
      h('summary', {},
        h('span', { className: 'framing-title', textContent: 'Opening ↔ conclusion (Tutino)' }),
        tutino.sharedTerms.length === 0 && h('span', { className: 'framing-pill warn', textContent: '! Disconnected' }),
      ),
      h('p', { className: 'framing-help', textContent: 'McEnerney: 19 times out of 20, the sharpest claim discovered at the end belongs in sentence 3. Click any sentence to jump:' }),
      h('div', { className: 'tutino-group' },
        h('strong', { textContent: 'Opening (sentences 1–3)' }),
        ...tutino.opening.map((s) =>
          h('button', { type: 'button', className: s.index === 3 ? 'tutino-row third' : 'tutino-row', onclick: () => actions.jump(s.from) },
            h('span', { className: 'list-mark', textContent: `${s.index}. ` }),
            ...renderLatex(s.source, false))),
      ),
      h('div', { className: 'tutino-group' },
        h('strong', { textContent: 'Closing sentences' }),
        ...tutino.closing.map((s) =>
          h('button', { type: 'button', className: 'tutino-row', onclick: () => actions.jump(s.from) }, ...renderLatex(s.source, false))),
      ),
    );
    if (tutinoBar) {
      tutinoBar.open = tutinoOpen;
      tutinoBar.addEventListener('toggle', () => (tutinoOpen = tutinoBar.open));
    }
    return [
      h('section', {},
        h('h3', { textContent: 'Readability' }),
        grade === null
          ? h('p', { textContent: 'No text to check here.' })
          : h('p', { className: over > 0 ? 'verdict' : 'verdict good', textContent: `${over > 4 ? 'Too difficult' : over > 0 ? 'A bit difficult' : 'Good'} for ${settings.audience}` }),
        grade !== null && h('p', { className: 'level', textContent: `Reads as ${levelOf(grade)}` }),
        framingBar,
        themesBar,
        tutinoBar,
      ),
      h('section', {}, h('p', { className: 'words', textContent: `Words: ${readability.words.toLocaleString('en')}` }), stats),
      h('section', {},
        ...CARDS.map((c) => card(c, shown)),
        h('label', {},
          h('input', { type: 'checkbox', checked: settings.highlights, label: 'Highlight in the text', onchange: (e) => actions.change({ highlights: (e.target as HTMLInputElement).checked }) }),
          'Highlight in the text',
        ),
      ),
      h('section', {},
        h('div', { className: 'row' },
          h('h3', { textContent: 'This sentence' }),
          h('button', { type: 'button', textContent: '↑', label: 'Previous sentence', disabled: !shown.sentences, onclick: () => actions.go(-1) }),
          h('button', { type: 'button', textContent: '↓', label: 'Next sentence', disabled: !shown.sentences, onclick: () => actions.go(1) }),
        ),
        sentence
          ? h('p', { className: 'chosen', title: entry?.chosen ?? sentence.source }, listMarker && h('span', { className: 'list-mark' }, ...renderLatex(listMarker, false), ' '), ...renderLatex(entry?.chosen ?? sentence.source))
          : h('p', { className: disabledHere ? 'muted' : undefined, textContent: disabledHere ? 'Turned off inside figures, tables and formulas.' : 'No sentence in this file.' }),
        ...issues.map((issue) => {
          let preview: (Node | string)[] = [];
          if (!/hard/i.test(issue.kind)) {
            if (issue.rawSnippet) {
              preview = [h('code', { textContent: issue.rawSnippet })];
            } else {
              const sub = sentence!.source.slice(Math.max(0, issue.from - sentence!.from), Math.max(0, issue.to - sentence!.from));
              const rendered = renderLatex(sub);
              preview = rendered.length ? rendered : [sub];
            }
          }
          return h(
            'p',
            { className: `issue ${issue.kind}` },
            h('span', { className: 'issue-note' }, /hard/i.test(issue.kind) ? issue.note : h('span', {}, '“', ...preview, `”: ${issue.note}`)),
            issue.fix && !readOnly && h('button', { type: 'button', textContent: `Use “${issue.fix}”`, onclick: () => actions.fix(issue) }),
            issue.key && h('button', { type: 'button', className: 'quiet', textContent: 'Disregard', label: `Disregard ${issue.note}`, onclick: () => actions.disregard(issue) }),
          );
        }),
        ...(entry?.others ?? []).map((text, i) => versionRow(entry!, text, i, pinned.includes(i), readOnly)),
        sentence && h('button', { type: 'button', className: 'primary', textContent: '+ New version', disabled: readOnly, onclick: () => actions.add() }),
      ),
      disregarded.length > 0 && h('details', {},
        h('summary', { textContent: `Disregarded (${disregarded.length})` }),
        ...disregarded.map((item) =>
          h('div', { className: 'row disregarded-row' },
            h('span', { className: 'issue-note', textContent: item.label }),
            h('button', { type: 'button', className: 'quiet', textContent: 'Restore', label: `Restore ${item.label}`, onclick: () => actions.restore(item.key) }),
          )),
        disregarded.length > 1 && h('button', { type: 'button', className: 'quiet', textContent: 'Restore all', onclick: () => actions.restore() }),
      ),
      elsewhere.length > 0 && h('details', {},
        h('summary', { textContent: `Versions of sentences not in this file (${elsewhere.length})` }),
        ...elsewhere.map((lost) =>
          h('div', { className: 'lost' },
            h('p', { title: lost.chosen }, ...renderLatex(lost.chosen)),
            ...lost.others.map((text, i) =>
              h('p', { className: 'chosen', title: text }, ...renderLatex(text), ' ', h('button', { type: 'button', className: 'quiet', textContent: 'Remove', label: `Remove “${text}”`, onclick: () => actions.remove(lost, i) }))),
          )),
      ),
    ];
  }

  return {
    render,
    fit,
    warn(text: string) {
      warning.textContent = text;
      warning.hidden = !text;
    },
    focusLast() {
      const field = [...body.querySelectorAll('textarea')].at(-1);
      field?.focus();
      field?.select();
    },
    destroy() {
      outline.destroy();
      view.scrollDOM.style.marginLeft = '';
      host.remove();
    },
  };
}
