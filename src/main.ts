/*
 * Runs inside Overleaf's page, before Overleaf does. Overleaf offers every new editor to browser
 * extensions through an event, together with the CodeMirror parts to build on. The event is marked
 * unstable there: when the panel no longer appears after an Overleaf update, look here first.
 */
import type * as Commands from '@codemirror/commands';
import type * as State from '@codemirror/state';
import type { Extension, Range as Marked, Text } from '@codemirror/state';
import type * as View from '@codemirror/view';
import { createBar, step, type Paper } from './bar.ts';
import type { Dragged } from './drag.ts';
import { DISABLED, FORMULA, paragraphsOf, pinnedAltsOf, readable, sectionsOf, sentencesOf, type Paragraph, type Section, type Sentence } from './latex.ts';
import { oneLineEach } from './lines.ts';
import type { Move } from './moves.ts';
import { createSidebar } from './panel.ts';
import { NOTHING, readability, type Issue, type Readability } from './readability.ts';
import {
  disregardedKey,
  readDisregarded,
  readSettings,
  readVersions,
  saveDisregarded,
  saveSettings,
  saveVersions,
  versionsKey,
  type Settings,
} from './storage.ts';
import { follow, settle, syncPinned, type Places, type Versions } from './versions.ts';

interface Offer {
  CodeMirror: Pick<typeof View, 'Decoration' | 'EditorView' | 'ViewPlugin' | 'keymap'> & Pick<typeof State, 'Prec'> & Pick<typeof Commands, 'isolateHistory'>;
  extensions: Extension[];
}

let versions = readVersions();
let disregarded = readDisregarded();
const settings = readSettings();
const editors = new Set< { check(): void; forget(): void; show(force?: boolean): void } >();

const isHidden = (issue: Issue) => settings.hidden.includes(issue.kind) || settings.hidden.includes(issue.note);
const isDisregarded = (issue: Issue) => Boolean(issue.key && disregarded.some((d) => d.key === issue.key));
const oneLineAlt = (text: string) => text.replace(/\s+/g, ' ').trim();

function change(next: Partial<Settings>) {
  Object.assign(settings, next);
  saveSettings(settings);
  for (const editor of editors) {
    editor.check();
    editor.show();
  }
}

// Another tab with the same project.
window.addEventListener('storage', (event) => {
  if (event.key === versionsKey()) {
    versions = readVersions();
    for (const editor of editors) {
      editor.forget();
      editor.show(true);
    }
  } else if (event.key === disregardedKey()) {
    disregarded = readDisregarded();
    for (const editor of editors) {
      editor.check();
      editor.show(true);
    }
  }
});

function build({ Decoration, EditorView, Prec, ViewPlugin, isolateHistory, keymap }: Offer['CodeMirror']): Extension {
  class Draftwork implements Paper {
    places: Places = new Map();
    readability: Readability = NOTHING;
    decorations = Decoration.none;
    sentences: Sentence[] = [];
    paragraphs: Paragraph[] = [];
    sections: Section[] = [];
    blocks = 0;
    dragged: Dragged | null = null;
    private read = '';
    private disabledFile = false;
    private lastSentence: Sentence | null = null;
    private lastDark = false;
    private activeTheme: string | null = null;
    private focusedIssue: Issue | null = null;
    private jumpingIssue = false;
    private themeObserver: MutationObserver | null = null;
    private sidebar: ReturnType<typeof createSidebar>;
    private bar: ReturnType<typeof createBar>;
    /** Out of the way while someone types. */
    private barShown = true;
    private timer = 0;
    private doc: Text;
    readonly view: View.EditorView;

    constructor(view: View.EditorView) {
      this.view = view;
      this.doc = view.state.doc;
      this.bar = createBar(this);
      this.sidebar = createSidebar(
        this,
        {
          settings,
          change,
          next: (find) => this.next(find),
          go: (by) => this.go(by),
          jump: (at) => this.jump(at),
          toggleTheme: (word) => {
            if (this.activeTheme === word) {
              this.activeTheme = null;
              this.decorations = this.decorate();
              this.view.dispatch({});
              this.show(true);
            } else {
              this.activeTheme = word;
              this.decorations = this.decorate();
              this.view.dispatch({});
              const theme = this.readability.themes.find((t) => t.word === word);
              const { head } = this.view.state.selection.main;
              const nextRange = theme?.ranges.find((r) => r.from > head) ?? theme?.ranges[0];
              if (nextRange) this.jump(nextRange.from);
              this.show(true);
            }
          },
          use: (entry, index) => this.use(entry, index),
          pin: (entry, index) => this.togglePin(entry, index),
          syncPin: (entry, prevText, nextText) => this.syncPinnedEdit(entry, prevText, nextText),
          fix: (issue) => this.replace(issue.from, issue.to, issue.fix!),
          disregard: (issue) => {
            if (!issue.key) return;
            if (!disregarded.some((d) => d.key === issue.key)) {
              disregarded.push({ key: issue.key, label: issue.label ?? issue.note });
              saveDisregarded(disregarded);
            }
            for (const editor of editors) {
              editor.check();
              editor.show(true);
            }
          },
          restore: (key) => {
            disregarded = key ? disregarded.filter((d) => d.key !== key) : [];
            saveDisregarded(disregarded);
            for (const editor of editors) {
              editor.check();
              editor.show(true);
            }
          },
          add: () => {
            if (!this.sentence || this.readOnly) return;
            const entry = this.entry ?? { chosen: this.sentence.source, others: [] };
            if (!versions.includes(entry)) versions.push(entry);
            entry.others.push(entry.chosen);
            this.save();
            this.check();
            this.show(true);
            this.sidebar.focusLast();
          },
          write: (entry, index, text) => {
            entry.others[index] = text;
            this.save();
          },
          remove: (entry, index) => {
            const removed = entry.others[index];
            const place = this.places.get(entry);
            if (place && removed && !this.readOnly) {
              const clean = oneLineAlt(removed);
              const match = pinnedAltsOf(this.doc.toString(), place.from).alts.find((a) => oneLineAlt(a.text) === clean);
              if (match) {
                this.view.dispatch({ changes: { from: match.from, to: match.to, insert: '' }, annotations: isolateHistory.of('full'), userEvent: 'input' });
              }
            }
            entry.others.splice(index, 1);
            if (!entry.others.length) versions.splice(versions.indexOf(entry), 1);
            this.save();
            this.check();
            this.show(true);
          },
        },
        (s) => this.entryOf(s)?.others.length ?? 0,
      );
      editors.add(this);
      this.lastDark = this.dark;
      this.sidebar.fit();
      this.plan(0, true);
      const syncTheme = () => {
        const nextDark = this.dark;
        if (nextDark !== this.lastDark) {
          this.lastDark = nextDark;
          this.show();
        }
      };
      this.themeObserver = new MutationObserver(syncTheme);
      const obsOpts: MutationObserverInit = { attributes: true, attributeFilter: ['class', 'style', 'data-bs-theme', 'data-theme', 'data-color-mode'] };
      this.themeObserver.observe(document.documentElement, obsOpts);
      if (document.body) this.themeObserver.observe(document.body, obsOpts);
      this.themeObserver.observe(this.view.dom, obsOpts);
      requestAnimationFrame(syncTheme);
    }

    get readOnly() {
      return this.view.state.readOnly;
    }

    get dark() {
      if (this.view.state.facet(EditorView.darkTheme)) return true;
      if (this.view.dom.classList.contains('cm-dark')) return true;
      const root = document.documentElement;
      if (
        root.dataset.bsTheme === 'dark' ||
        root.dataset.theme === 'dark' ||
        root.dataset.colorMode === 'dark' ||
        root.classList.contains('dark') ||
        document.body?.dataset.bsTheme === 'dark'
      ) {
        return true;
      }
      for (let cur: HTMLElement | null = this.view.dom; cur; cur = cur.parentElement) {
        const bg = getComputedStyle(cur).backgroundColor;
        const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/.exec(bg);
        if (!m || (m[4] !== undefined && Number(m[4]) < 0.2)) continue;
        return 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]) < 120;
      }
      return false;
    }

    private get active() {
      return settings.open && !this.disabledFile;
    }

    private get disabledHere() {
      if (!this.read.length) return false;
      const { head } = this.view.state.selection.main;
      const probe = head > 0 && head === this.read.length ? head - 1 : head;
      return this.read[probe] === DISABLED || this.read[probe] === FORMULA;
    }

    get sentence() {
      if (this.disabledHere) return null;
      const { head } = this.view.state.selection.main;
      const front = this.sentences.findLastIndex((s) => s.from <= head);
      const sentence = this.sentences[front];
      const next = this.sentences[front + 1];
      // On a heading or an empty line it is the one below.
      if (!sentence || (next && head > sentence.to && this.doc.lineAt(head).number > this.doc.lineAt(sentence.to).number)) return next ?? null;
      return sentence;
    }

    get paragraph() {
      const { sentence } = this;
      return (sentence && this.paragraphs.findLast((p) => p.from <= sentence.from && sentence.to <= p.to)) ?? null;
    }

    get entry() {
      return this.sentence && this.entryOf(this.sentence);
    }

    entryOf(sentence: Sentence) {
      for (const [entry, place] of this.places) if (sentence.from >= place.from && sentence.to <= place.to) return entry;
      return null;
    }

    private pinnedIndices(): number[] {
      const { sentence, entry } = this;
      if (!sentence || !entry) return [];
      const alts = pinnedAltsOf(this.doc.toString(), sentence.from).alts.map((a) => oneLineAlt(a.text));
      if (!alts.length) return [];
      return entry.others.flatMap((other, i) => (alts.includes(oneLineAlt(other)) ? [i] : []));
    }

    issuesHere() {
      const { sentence } = this;
      return sentence ? this.readability.issues.filter((i) => i.from >= sentence.from && i.from < sentence.to) : [];
    }

    private save() {
      this.sidebar.warn(saveVersions(versions) ? '' : 'Your versions could not be saved. The storage of this browser may be full.');
    }

    show(force = false) {
      this.sidebar.render(
        {
          ready: true,
          readOnly: this.readOnly,
          disabledFile: this.disabledFile,
          disabledHere: this.disabledHere,
          sentence: this.sentence,
          listMarker: this.paragraph?.marker ?? null,
          entry: this.entry,
          pinned: this.pinnedIndices(),
          issues: this.issuesHere(),
          disregarded,
          activeTheme: this.activeTheme,
          readability: this.readability,
          sentences: this.sentences.length,
          paragraphs: this.blocks,
          elsewhere: versions.filter((v) => !this.places.has(v)),
        },
        force,
      );
    }

    update(update: View.ViewUpdate) {
      this.doc = update.state.doc;
      const themeChanged = this.dark !== this.lastDark;
      if (themeChanged) this.lastDark = !this.lastDark;
      if (update.docChanged) {
        this.focusedIssue = null;
        const { changes } = update;
        this.decorations = this.decorations.map(changes);
        for (const [entry, { from, to }] of this.places) this.places.set(entry, { from: changes.mapPos(from, 1), to: changes.mapPos(to, -1) });
        this.plan(200);
        if (update.transactions.some((t) => t.isUserEvent('input.type') || t.isUserEvent('delete'))) this.barShown = false;
      } else if (update.selectionSet) {
        this.barShown = true;
        const clearedFocus = !this.jumpingIssue && this.focusedIssue !== null;
        if (clearedFocus) this.focusedIssue = null;
        // Skip full re-decorating and re-rendering while moving within the same sentence unless clearing an issue spotlight.
        if (!this.timer && (themeChanged || clearedFocus || this.sentence !== this.lastSentence || settings.tab === 'outline')) {
          this.decorations = this.decorate();
          queueMicrotask(() => this.show());
        }
      } else if (themeChanged && !this.timer) {
        queueMicrotask(() => this.show());
      }
      if (update.geometryChanged) queueMicrotask(() => this.sidebar.fit());
      if (update.docChanged || update.selectionSet || update.geometryChanged) this.placeBar();
    }

    private placeBar() {
      this.bar.place(this.active && this.barShown && !this.readOnly && this.view.state.selection.main.empty);
    }

    private plan(delay: number, force = false) {
      clearTimeout(this.timer);
      this.timer = window.setTimeout(() => {
        this.check();
        this.show(force);
      }, delay);
    }

    /** Reads the file again and brings versions and highlights up to date. */
    check() {
      clearTimeout(this.timer);
      this.timer = 0;
      this.follow();
      const checkReadability = this.active && settings.tab === 'rewrite';
      const raw =
        this.active && (checkReadability || settings.highlights)
          ? readability(this.sentences, settings.audience, { tex: this.doc.toString(), paragraphs: this.paragraphs, sections: this.sections })
          : NOTHING;
      if (this.activeTheme && !raw.themes.some((t) => t.word === this.activeTheme)) this.activeTheme = null;
      this.readability = raw === NOTHING ? NOTHING : { ...raw, issues: raw.issues.filter((i) => !isDisregarded(i)) };
      this.decorations = this.decorate();
      this.view.dispatch({});
      this.placeBar();
    }

    private decorate() {
      const { sentence, focusedIssue } = this;
      this.lastSentence = sentence;
      if (!this.active) return Decoration.none;
      const marks: Marked<View.Decoration>[] = settings.highlights
        ? this.readability.issues
            .filter((i) => !isHidden(i))
            .map((i) => {
              const isFocus = focusedIssue && i.from === focusedIssue.from && i.to === focusedIssue.to && i.kind === focusedIssue.kind;
              return Decoration.mark({ class: isFocus ? `draftwork-${i.kind} draftwork-focus` : `draftwork-${i.kind}` }).range(i.from, i.to);
            })
        : [];
      // Always spotlight the specific word/phrase jumped to via a card button, even when bulk highlights for that card are hidden.
      if (
        focusedIssue &&
        focusedIssue.to <= this.doc.length &&
        focusedIssue.from < focusedIssue.to &&
        (!settings.highlights || isHidden(focusedIssue))
      ) {
        marks.push(Decoration.mark({ class: `draftwork-${focusedIssue.kind} draftwork-focus` }).range(focusedIssue.from, focusedIssue.to));
      }
      if (this.activeTheme) {
        const theme = this.readability.themes.find((t) => t.word === this.activeTheme);
        for (const r of theme?.ranges ?? []) marks.push(Decoration.mark({ class: 'draftwork-theme' }).range(r.from, r.to));
      }
      if (sentence) marks.push(Decoration.mark({ class: 'draftwork-here' }).range(sentence.from, sentence.to));
      return Decoration.set(marks, true);
    }

    private follow() {
      const text = this.doc.toString();
      const isBibDom = this.view.contentDOM.dataset.language === 'bibtex';
      const read = isBibDom ? DISABLED.repeat(text.length) : readable(text);
      this.read = read;
      this.disabledFile = isBibDom || (text.trim().length > 0 && /^[\x02]+$/.test(read));
      this.sentences = this.disabledFile ? [] : sentencesOf(text, read);
      this.paragraphs = this.active ? paragraphsOf(text, read) : [];
      this.sections = this.active ? sectionsOf(text, read) : [];
      this.blocks = this.active ? (read.match(/[^\0\x02]+/g) ?? []).filter((b) => /\p{L}{2}/u.test(b)).length : 0;
      const settled = settle(versions, this.places, this.sentences);
      this.places = settled.places;
      let changed = settled.changed;
      for (const [entry, { from, to }] of this.places) changed = follow(entry, text.slice(from, to)) || changed;
      if (!this.disabledFile) changed = syncPinned(text, this.sentences, versions, this.places) || changed;
      if (changed) this.save();
    }

    forget() {
      this.places = new Map();
      this.check();
    }

    go(by: 1 | -1) {
      this.check();
      const { sentence } = this;
      const { head } = this.view.state.selection.main;
      const next = sentence
        ? this.sentences[this.sentences.indexOf(sentence) + by]
        : by > 0
          ? this.sentences.find((s) => s.from >= head) ?? this.sentences[0]
          : this.sentences.findLast((s) => s.to <= head) ?? this.sentences.at(-1);
      if (next) this.jump(next.from);
    }

    jump(at: number) {
      const anchor = Math.min(at, this.doc.length);
      this.view.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: 'center' }) });
    }

    /** Goes to the next issue of a kind, spotlights its exact span, and wraps from the last one to the first. */
    next(find: (issue: Issue) => boolean) {
      const prevFocus = this.focusedIssue;
      this.check();
      const { head } = this.view.state.selection.main;
      const issues = this.readability.issues.filter(find).sort((a, b) => a.from - b.from || a.to - b.to);
      const issue =
        issues.find((i) => i.from > head || (prevFocus && i.from === head && i.to > prevFocus.to)) ?? issues[0];
      if (!issue) return;
      this.focusedIssue = issue;
      this.jumpingIssue = true;
      try {
        const anchor = Math.min(issue.from, this.doc.length);
        this.decorations = this.decorate();
        this.view.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: 'center' }) });
      } finally {
        this.jumpingIssue = false;
      }
      this.show(true);
    }

    use(entry: Versions, index: number) {
      this.check();
      const place = this.places.get(entry);
      const text = entry.others[index];
      if (!place || !text?.trim() || this.readOnly) return;
      const docText = this.doc.toString();
      const pinned = pinnedAltsOf(docText, place.from);
      const match = pinned.alts.find((a) => oneLineAlt(a.text) === oneLineAlt(text));
      const changes: State.ChangeSpec = match
        ? [
            { from: match.from, to: match.to, insert: `${pinned.indent}% alt: ${oneLineAlt(entry.chosen)}\n` },
            { from: place.from, to: place.to, insert: text },
          ]
        : { from: place.from, to: place.to, insert: text };
      // `follow` lets the two trade places once the text has changed.
      this.view.dispatch({ changes, annotations: isolateHistory.of('full'), userEvent: 'input' });
      this.check();
      this.show(true);
    }

    private togglePin(entry: Versions, index: number) {
      this.check();
      const place = this.places.get(entry);
      const text = entry.others[index];
      const clean = text ? oneLineAlt(text) : '';
      if (!place || !clean || this.readOnly) return;
      const docText = this.doc.toString();
      const pinned = pinnedAltsOf(docText, place.from);
      const match = pinned.alts.find((a) => oneLineAlt(a.text) === clean);
      let changes: State.ChangeSpec;
      if (match) {
        changes = { from: match.from, to: match.to, insert: '' };
      } else {
        const lineStart = docText.lastIndexOf('\n', place.from - 1) + 1;
        const before = place.from > 0 ? docText.slice(lineStart, place.from) : '';
        if (!before.trim()) {
          changes = { from: lineStart, to: lineStart, insert: `${before}% alt: ${clean}\n` };
        } else {
          const indent = /^[ \t]*/.exec(docText.slice(lineStart))![0];
          const gapStart = place.from - /[ \t]*$/.exec(before)![0].length;
          changes = { from: gapStart, to: place.from, insert: `\n${indent}% alt: ${clean}\n${indent}` };
        }
      }
      this.view.dispatch({ changes, annotations: isolateHistory.of('full'), userEvent: 'input' });
      this.check();
      this.show(true);
    }

    private syncPinnedEdit(entry: Versions, prevText: string, nextText: string) {
      this.check();
      const place = this.places.get(entry);
      const prevClean = oneLineAlt(prevText);
      const nextClean = oneLineAlt(nextText);
      if (!place || !prevClean || this.readOnly) return;
      const docText = this.doc.toString();
      const pinned = pinnedAltsOf(docText, place.from);
      const match = pinned.alts.find((a) => oneLineAlt(a.text) === prevClean);
      if (!match) return;
      const insert = nextClean ? `${pinned.indent}% alt: ${nextClean}\n` : '';
      this.view.dispatch({ changes: { from: match.from, to: match.to, insert }, annotations: isolateHistory.of('full'), userEvent: 'input' });
      this.check();
      this.show(true);
    }

    replace(from: number, to: number, insert: string) {
      if (this.readOnly) return;
      // A step of its own in undo.
      this.view.dispatch({ changes: { from, to, insert }, annotations: isolateHistory.of('full'), userEvent: 'input' });
      this.check();
      this.show(true);
    }

    splitLines() {
      this.check();
      const changes = oneLineEach(this.doc.toString(), this.sentences);
      if (this.readOnly || !changes.length) return;
      this.view.dispatch({ changes, annotations: isolateHistory.of('full'), userEvent: 'input' });
      this.check();
      this.show(true);
    }

    apply({ changes, start }: Move) {
      if (this.readOnly) return;
      this.view.dispatch({ changes, selection: { anchor: start }, scrollIntoView: true, annotations: isolateHistory.of('full'), userEvent: 'move' });
      this.barShown = true;
      this.check();
      this.show(true);
    }

    destroy() {
      editors.delete(this);
      this.themeObserver?.disconnect();
      this.bar.destroy();
      this.sidebar.destroy();
      clearTimeout(this.timer);
      if (this.timer) this.follow();
    }
  }

  const plugin = ViewPlugin.fromClass(Draftwork, { decorations: (p) => p.decorations });
  const move = (kind: 'sentence' | 'paragraph', by: 1 | -1) => (view: View.EditorView) => {
    const paper = view.plugin(plugin);
    return !!paper && settings.open && !paper.readOnly && step(paper, kind, by);
  };
  return [
    plugin,
    Prec.highest(
      keymap.of([
        { key: 'Ctrl-Shift-ArrowUp', run: move('sentence', -1) },
        { key: 'Ctrl-Shift-ArrowDown', run: move('sentence', 1) },
        { key: 'Ctrl-Alt-Shift-ArrowUp', run: move('paragraph', -1) },
        { key: 'Ctrl-Alt-Shift-ArrowDown', run: move('paragraph', 1) },
      ]),
    ),
    EditorView.baseTheme({
      '.draftwork-here': { borderBottom: '2px solid #3b82c4' },
      '.draftwork-bar': {
        position: 'absolute', zIndex: 50, display: 'flex', alignItems: 'center', gap: '2px', height: '24px', padding: '0 4px',
        borderRadius: '5px', background: '#1d4f7c', color: '#fff', font: '12px/1 system-ui, sans-serif', whiteSpace: 'nowrap', userSelect: 'none',
      },
      '.draftwork-bar [hidden], .draftwork-bar[hidden], .draftwork-drop[hidden]': { display: 'none' },
      '.draftwork-bar button': { width: '20px', height: '20px', padding: 0, border: 0, borderRadius: '3px', background: 'transparent', color: 'inherit', font: 'inherit', cursor: 'pointer' },
      '.draftwork-bar button:hover, .draftwork-grip:hover': { background: 'rgb(255 255 255 / 0.2)' },
      '.draftwork-grip': { padding: '4px', borderRadius: '3px', cursor: 'grab' },
      '.draftwork-drop': { position: 'absolute', zIndex: 51, background: '#3b82c4', pointerEvents: 'none' },
      '.draftwork-veryHard': { backgroundColor: 'rgb(214 84 50 / 0.22)' },
      '.draftwork-hard': { backgroundColor: 'rgb(214 164 20 / 0.24)' },
      '.draftwork-weak': { backgroundColor: 'rgb(48 124 196 / 0.28)' },
      '.draftwork-slip': { backgroundColor: 'rgb(96 170 40 / 0.28)' },
      '.draftwork-simpler': { backgroundColor: 'rgb(130 84 190 / 0.28)' },
      '.draftwork-theme': { backgroundColor: 'rgb(20 160 150 / 0.28)', borderRadius: '2px' },
      '.draftwork-focus': { outline: '2px solid #3b82c4', outlineOffset: '1px', borderRadius: '2px' },
      '.draftwork-veryHard.draftwork-focus': { outlineColor: '#d65432' },
      '.draftwork-hard.draftwork-focus': { outlineColor: '#d6a414' },
      '.draftwork-slip.draftwork-focus': { outlineColor: '#60aa28' },
      '.draftwork-simpler.draftwork-focus': { outlineColor: '#8254be' },
    }),
  ];
}

let extension: Extension | null = null;
window.addEventListener('UNSTABLE_editor:extensions', (event) => {
  const { CodeMirror, extensions } = (event as CustomEvent<Offer>).detail;
  extension ??= build(CodeMirror);
  extensions.push(extension);
});
