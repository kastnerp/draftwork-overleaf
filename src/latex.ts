import { splitSentences, trimRange, type Range } from './segment.ts';

/** Stands for source that is not read, such as "\emph{". */
export const ATOM = '\ufffc';
/** Ends a paragraph, like a heading does. */
const BREAK = '\0';
/** A displayed formula: ends the sentence, but the paragraph goes on behind it. */
export const FORMULA = '\x01';
/** Source where Draftwork is completely turned off: figures, tables, unknown environments, captions and the preamble. */
export const DISABLED = '\x02';

const names = (list: string) => new Set(list.split(' '));

const PROSE_ENVS = names('document multicols appendices');
const LIST_ENVS = names('itemize enumerate description');
const FORMULAS = names('equation align gather multline eqnarray flalign alignat math displaymath');
const VERBATIM_ENVS = names('verbatim Verbatim lstlisting minted comment filecontents');
const isOpaque = (kind: string) => Boolean(kind) && !PROSE_ENVS.has(kind) && !LIST_ENVS.has(kind) && !FORMULAS.has(kind);
/** The words in their braces are part of the sentence. */
const TEXT = names('textbf textit emph underline uline textsc textsf textrm textsl textmd textup textnormal text mbox enquote textquote hl');
/** First brace is a setting (e.g. color or URL), second brace is part of the sentence. */
const SECOND_TEXT = names('textcolor colorbox href');
/** Turned off together with everything in their braces. */
const OFF = names('caption captionof subcaption newcommand renewcommand providecommand DeclareMathOperator');
/** End a paragraph, together with everything in their braces. */
const APART = names(
  'part chapter section subsection subsubsection paragraph subparagraph title subtitle author date affiliation institute keywords item par maketitle tableofcontents newpage clearpage cleardoublepage pagebreak appendix bibliography bibliographystyle printbibliography addbibresource input include subfile includegraphics documentclass usepackage hrule hline toprule midrule bottomrule',
);
/** Leave no trace in the sentence. */
const SILENT = names(
  'label index todo vspace hspace noindent indent centering raggedright tiny scriptsize footnotesize small normalsize large Large LARGE huge Huge bf it em rm sf tt sc bfseries itshape rmfamily sffamily ttfamily scshape normalfont smallskip medskip bigskip hfill vfill quad qquad newline linebreak nolinebreak xspace protect setlength setcounter addtocounter thispagestyle pagestyle color',
);
/** Citations the sentence can be read without. Others, such as \citet, are words in it. */
const QUIET = /^(?:footnote|footnotemark|footnotetext|thanks|(?:paren|super|auto|foot|no|full)?cite[ps]?|citealp|citep?\*?)$/;
const NUMBER = names('ref eqref pageref subref nameref cref Cref autoref cpageref vref');

/** The place behind the bracket that closes the one at `at`, or `at` when there is none. */
function closing(tex: string, at: number): number {
  const [open, close] = tex[at] === '[' ? '[]' : '{}';
  let depth = 0;
  // shortcut: an argument longer than this is read as text, raise it if one turns up.
  for (let i = at; i < Math.min(tex.length, at + 5000); i++) {
    if (tex[i] === '\\') i++;
    else if (tex[i] === open) depth++;
    else if (tex[i] === close && --depth === 0) return i + 1;
  }
  return at;
}

function afterArguments(tex: string, at: number): number {
  for (let end = at; tex[at] === '[' || tex[at] === '{'; at = end) {
    end = closing(tex, at);
    if (end === at) break;
  }
  return at;
}

/** Finds the end of `\end{fullKind}`, ignoring `%` comments and nested pairs. */
function findEnvEnd(tex: string, kind: string, fullKind: string, from: number): number {
  const closeTag = `\\end{${fullKind}}`;
  if (VERBATIM_ENVS.has(kind)) {
    const close = tex.indexOf(closeTag, from);
    return close < 0 ? tex.length : close + closeTag.length;
  }
  const openTag = `\\begin{${fullKind}}`;
  let depth = 1;
  for (let i = from; i < tex.length; i++) {
    if (tex[i] === '%') {
      const nl = tex.indexOf('\n', i);
      if (nl < 0) break;
      i = nl;
    } else if (tex[i] === '\\') {
      if (tex.startsWith(openTag, i)) {
        depth++;
        i += openTag.length - 1;
      } else if (tex.startsWith(closeTag, i)) {
        if (--depth === 0) return i + closeTag.length;
        i += closeTag.length - 1;
      } else if (i + 1 < tex.length && !/[a-zA-Z]/.test(tex[i + 1])) {
        i++;
      }
    }
  }
  const docEnd = tex.indexOf('\\end{document}', from);
  return docEnd < 0 ? tex.length : docEnd;
}

/** Non-prose files (.bib, .sty, .cls, or a preamble with no document body). */
function isNonProseFile(tex: string, hasDocStart: boolean): boolean {
  if (hasDocStart) return false;
  if (/\\(?:documentclass|ProvidesPackage|ProvidesClass|NeedsTeXFormat)\b/.test(tex)) return true;
  return /^\s*@(?:article|book|inproceedings|incollection|inbook|proceedings|phdthesis|mastersthesis|techreport|manual|misc|unpublished|online|software|dataset|patent|periodical|string|preamble|comment)\s*[{(]/im.test(tex)
    && !/\\(?:part|chapter|(?:sub)*section|begin)\b/.test(tex);
}

/** The source as it reads, with every character still in its place. */
export function readable(tex: string): string {
  const start = tex.indexOf('\\begin{document}');
  if (isNonProseFile(tex, start >= 0)) return DISABLED.repeat(tex.length);
  let out = '';
  /** What each open brace leaves behind when it closes. */
  const braces: string[] = [];
  const fill = (to: number, sign: string, first = sign) => {
    const length = Math.min(to, tex.length) - out.length;
    if (length > 0) out += first + sign.repeat(length - 1);
  };
  if (start >= 0) fill(start + '\\begin{document}'.length, DISABLED);

  while (out.length < tex.length) {
    const at = out.length;
    const sign = tex[at];
    if (sign === '%') {
      const line = tex.indexOf('\n', at);
      // The line break belongs to the comment, unless an empty line follows.
      fill(line < 0 ? tex.length : line, ' ');
    } else if (sign === '\n') {
      const gap = /^\n(?:[ \t\r]*\n)*/.exec(tex.slice(at, at + 200))![0].length;
      fill(at + gap, gap > 1 ? BREAK : ' ');
    } else if (sign === '\\') {
      const word = /^\\([a-zA-Z]+)(\*?)/.exec(tex.slice(at, at + 60));
      if (word) command(word[1], at + word[0].length);
      else if (tex.startsWith('\\[', at)) through('\\]', FORMULA);
      else if (tex.startsWith('\\(', at)) through('\\)', ATOM, 'X');
      else if (/[%&#$_{}]/.test(tex[at + 1])) out += ATOM + tex[at + 1];
      else if (/[\\,;:!\s/-]/.test(tex[at + 1])) fill(at + 2, ' ');
      else fill(at + 2, ATOM);
    } else if (sign === '$') {
      if (tex[at + 1] === '$') through('$$', FORMULA);
      else {
        const formula = /^\$(?:\\[^]|%[^\n]*\n|(?!\n\s*\n)[^$\\%])+\$/.exec(tex.slice(at, at + 2000));
        fill(at + (formula?.[0].length ?? 1), ATOM, 'X');
      }
    } else if (sign === '{') {
      braces.push(ATOM);
      out += ATOM;
    } else if (sign === '}') out += braces.pop() ?? ATOM;
    else if (tex.startsWith('``', at)) out += `“${ATOM}`;
    else if (tex.startsWith("''", at)) out += `${ATOM}”`;
    else out += /[~\t\r\0\x01\x02]/.test(sign) ? ' ' : sign;
  }
  return out;

  function through(end: string, sign: string, first = sign) {
    const to = tex.indexOf(end, out.length + 2);
    fill(to < 0 ? out.length + 2 : to + end.length, sign, first);
  }

  function command(name: string, end: number) {
    const all = afterArguments(tex, end);
    if (name === 'begin' || name === 'end') {
      const matchKind = /^\{([^}*]+)(\*?)\}/.exec(tex.slice(end, end + 60));
      const kind = matchKind?.[1] ?? '';
      const fullKind = matchKind ? matchKind[1] + matchKind[2] : '';
      if (!kind) return fill(all, DISABLED);
      if (name === 'end' && kind === 'document') return fill(tex.length, DISABLED, BREAK);
      const formula = FORMULAS.has(kind);
      if (name === 'begin' && (formula || isOpaque(kind))) {
        const envEnd = findEnvEnd(tex, kind, fullKind, all);
        const first = kind === 'thebibliography' ? BREAK : formula ? FORMULA : DISABLED;
        return fill(envEnd, formula ? FORMULA : DISABLED, first);
      }
      return fill(all, isOpaque(kind) ? DISABLED : BREAK);
    }
    if (name === 'verb' || name === 'lstinline') {
      const close = tex.indexOf(tex[end], end + 1);
      return fill(tex[end] === '{' ? all : close < 0 ? end : close + 1, ATOM, 'X');
    }
    if (TEXT.has(name)) {
      const open = tex[end] === '[' ? closing(tex, end) : end;
      if (tex[open] !== '{') return fill(end, ATOM);
      braces.push(ATOM);
      return fill(open + 1, ATOM);
    }
    if (SECOND_TEXT.has(name) && tex[end] === '{') {
      const second = closing(tex, end);
      if (second > end && tex[second] === '{') {
        braces.push(ATOM);
        return fill(second + 1, ATOM);
      }
    }
    if (OFF.has(name)) return fill(all, DISABLED);
    if (APART.has(name)) return fill(all, BREAK);
    if (SILENT.has(name)) return fill(all, ' ');
    if (QUIET.test(name)) return fill(all, ATOM);
    fill(all, ATOM, NUMBER.has(name) ? '1' : 'X');
  }
}

export interface Sentence extends Range {
  /** The LaTeX source. */
  source: string;
  /** What a reader sees of it, as long as `source`. */
  words: string;
}

/** How many braces are still open at the end. */
export const balance = (source: string) => (source.replace(/\\[^]/g, '').match(/[{}]/g) ?? []).reduce((sum, b) => sum + (b === '{' ? 1 : -1), 0);

/** The sentences of a file. Headings, formulas, figures, tables and the preamble are left out. */
export function sentencesOf(tex: string, text = readable(tex)): Sentence[] {
  const found: Sentence[] = [];
  for (const block of text.matchAll(/[^\0\x01\x02]+/g)) {
    let start = -1;
    const ranges = splitSentences(block[0]);
    ranges.forEach((range, i) => {
      // The splitter leaves "\textbf{" with the sentence in front of it.
      const opening = i < ranges.length - 1 && /\s+\ufffc+$/.exec(block[0].slice(range.from, range.to));
      if (!opening) return;
      range.to -= opening[0].length;
      ranges[i + 1].from = range.to + opening[0].search(/\S/);
    });
    for (const { from, to } of ranges) {
      if (start < 0) start = from;
      // A sentence must not take only one half of "\emph{One. Two.}" with it.
      if (balance(tex.slice(block.index + start, block.index + to)) > 0 && to < block[0].trimEnd().length) continue;
      const range = trimRange(block[0], start, to);
      start = -1;
      const words = block[0].slice(range.from, range.to);
      if (!/\p{L}{2}/u.test(words)) continue;
      const [a, b] = [block.index + range.from, block.index + range.to];
      found.push({ from: a, to: b, source: tex.slice(a, b), words });
    }
  }
  return found;
}

export interface Paragraph extends Range {
  /** The list it is an item of, or null for a paragraph of its own. */
  list: number | null;
  /** Bullet, item number, or custom `[...]` label when inside a list. */
  marker?: string;
  /** Nesting depth of the list (1 for top-level, 2 for nested, etc.). */
  depth?: number;
}

const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii'];

function defaultMarker(kind: string, depth: number, count: number): string {
  if (kind === 'enumerate') {
    if (depth === 1) return `${count}.`;
    if (depth === 2) return `${String.fromCharCode(97 + ((count - 1) % 26))}.`;
    return `${ROMAN[count - 1] ?? count}.`;
  }
  return depth === 1 ? '•' : depth === 2 ? '◦' : '▪';
}

/** What can be moved as a whole: paragraphs with their formulas, and list items with everything in them. */
export function paragraphsOf(tex: string, text = readable(tex)): Paragraph[] {
  const found: Paragraph[] = [];
  const items: Paragraph[] = [];
  const listSpans: Range[] = [];
  const open: { list: number; kind: string; isList: boolean; count: number; item: Paragraph | null }[] = [];
  const close = (at: number) => {
    const item = open.at(-1)?.item;
    if (item) item.to = item.from + tex.slice(item.from, at).trimEnd().length;
  };
  for (const { 1: word, 2: kind, index } of tex.matchAll(/\\(begin|end|item)(?![a-zA-Z])(?:\{(\w+))?/g)) {
    // Opaque environments, formulas and comments do not have BREAK here.
    if (text[index] !== BREAK || kind === 'document') continue;
    if (word === 'begin') open.push({ list: index, kind, isList: LIST_ENVS.has(kind), count: 0, item: null });
    else {
      close(index);
      const inside = open.at(-1);
      if (word === 'end') {
        const closed = open.pop();
        if (closed?.isList) listSpans.push({ from: closed.list, to: index });
      } else if (inside?.isList) {
        inside.count++;
        const depth = open.filter((o) => o.isList).length;
        let pos = index + 5;
        while (tex[pos] === ' ' || tex[pos] === '\t') pos++;
        const optEnd = tex[pos] === '[' ? closing(tex, pos) : pos;
        const custom = optEnd > pos ? tex.slice(pos + 1, optEnd - 1).trim() : undefined;
        const marker = custom !== undefined ? custom : defaultMarker(inside.kind, depth, inside.count);
        items.push((inside.item = { from: index, to: index, list: inside.list, marker, depth }));
      }
    }
  }
  for (const unclosed of open) if (unclosed.isList) listSpans.push({ from: unclosed.list, to: tex.length });
  for (const block of text.matchAll(/[^\0\x02]+/g)) {
    if (!/\p{L}{2}/u.test(block[0])) continue;
    const range = trimRange(block[0], 0, block[0].length);
    const [from, to] = [block.index + range.from, block.index + range.to];
    const before = tex.slice(Math.max(0, from - 300), from);
    // Half of a group in braces, or any block inside a list, cannot move as an independent paragraph.
    if (/\{\s*$/.test(before) || balance(tex.slice(from, to))) continue;
    if (listSpans.some((l) => l.from <= from && to <= l.to)) continue;
    found.push({ from: from - (/\\(?:no)?indent\s*$/.exec(before)?.[0].length ?? 0), to, list: null });
  }
  return [...found, ...items.filter((i) => /\p{L}{2}/u.test(text.slice(i.from, i.to)) && !balance(tex.slice(i.from, i.to)))].sort((a, b) => a.from - b.from);
}

const LEVELS = ['part', 'chapter', 'section', 'subsection', 'subsubsection', 'paragraph', 'subparagraph'];

export interface Section extends Range {
  title: string;
  /** The command, such as "section". */
  name: string;
  /** 0 for a part, 2 for a section, and so on. */
  level: number;
  /** How many environments it is in. */
  depth: number;
  /** Behind the heading and its label. */
  head: number;
}

/** The headings of a file, each with everything up to the next one of its level. */
export function sectionsOf(tex: string, text = readable(tex)): Section[] {
  const found: Section[] = [];
  let open: Section[] = [];
  let depth = 0;
  const close = (at: number, ends: (s: Section) => boolean) => {
    for (const section of open) if (ends(section)) section.to = at;
    open = open.filter((s) => !ends(s));
  };
  for (const match of tex.matchAll(/\\(begin|end|appendix|backmatter|bibliography|bibliographystyle|printbibliography|part|chapter|(?:sub)*section|(?:sub)?paragraph)(?![a-zA-Z])\*?\s*/g)) {
    const { 1: name, index } = match;
    if (text[index] !== BREAK) continue;
    const end = index + match[0].length;
    if (name === 'begin' || name === 'end') {
      const kind = /^\{(\w+)/.exec(tex.slice(end, end + 40))?.[1] ?? '';
      if (kind === 'document' || kind === 'thebibliography') {
        close(index, () => true);
      } else if (name === 'end') {
        close(index, (s) => s.depth >= depth);
        depth = Math.max(0, depth - 1);
      } else {
        if (kind === 'appendices') close(index, () => true);
        depth++;
      }
      continue;
    }
    const level = LEVELS.indexOf(name);
    if (level < 0) {
      close(index, () => true);
      continue;
    }
    const braces = tex[end] === '[' ? closing(tex, end) : end;
    const after = tex[braces] === '{' ? closing(tex, braces) : braces;
    if (after === braces) continue;
    // Comment lines right above, such as a line of dashes, belong to the heading.
    const from = index - (/(?:^|(?<=\n))(?:[ \t]*%.*\n)*[ \t]*$/.exec(tex.slice(Math.max(0, index - 1000), index))?.[0].length ?? 0);
    close(from, (s) => s.level >= level);
    const head = after + /^(?:\s*\\label\{[^}]*\})?/.exec(tex.slice(after, after + 200))![0].length;
    const docEnd = tex.indexOf('\\end{document}', head);
    const section = { from, to: docEnd < 0 ? tex.length : docEnd, title: tex.slice(braces + 1, after - 1).replace(/\\label\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim(), name, level, depth, head };
    found.push(section);
    open.push(section);
  }
  return found;
}

export interface PinnedAlt extends Range {
  text: string;
}

/** Consecutive `% alt: ...` comment lines immediately above `sentenceFrom`. */
export function pinnedAltsOf(tex: string, sentenceFrom: number): { from: number; indent: string; alts: PinnedAlt[] } {
  const lineStart = tex.lastIndexOf('\n', sentenceFrom - 1) + 1;
  const before = sentenceFrom > 0 ? tex.slice(lineStart, sentenceFrom) : '';
  if (before.trim()) return { from: sentenceFrom, indent: /^[ \t]*/.exec(tex.slice(lineStart))![0], alts: [] };
  const alts: PinnedAlt[] = [];
  let cursor = lineStart;
  while (cursor > 0) {
    const prevStart = tex.lastIndexOf('\n', cursor - 2) + 1;
    const line = tex.slice(prevStart, cursor);
    const match = /^[ \t]*%[ \t]*alt:[ \t]*(.*?)[ \t]*\r?\n$/.exec(line);
    if (!match) break;
    alts.unshift({ from: prevStart, to: cursor, text: match[1] });
    cursor = prevStart;
  }
  return { from: alts[0]?.from ?? sentenceFrom, indent: before, alts };
}
