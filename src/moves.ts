import { balance, pinnedAltsOf, type Paragraph, type Section, type Sentence } from './latex.ts';
import type { Range } from './segment.ts';

export interface Move {
  changes: { from: number; to?: number; insert?: string }[];
  /** Where the moved text begins afterwards. */
  start: number;
}

/** Only entries of one list trade places, and other paragraphs stay out of lists. */
export const fits = (a: Paragraph, b: Paragraph) => a !== b && a.list === b.list;

const inOne = (paragraphs: Paragraph[], s: Range) => paragraphs.findLast((p) => p.from <= s.from && s.to <= p.to);

/** Takes `part` out together with `gap`, and puts it before or after `target`. Null when nothing would change. */
function move(tex: string, part: Sentence | Paragraph, gap: Range, target: Range, after: boolean, between: string): Move | null {
  const pinned = 'source' in part ? pinnedAltsOf(tex, part.from) : null;
  const targetStart = 'source' in part && !after ? pinnedAltsOf(tex, target.from).from : target.from;
  const at = after ? target.to : targetStart;
  const partFrom = pinned && pinned.alts.length ? pinned.from : part.from;
  const whole = { from: Math.min(partFrom, gap.from), to: Math.max(part.to, gap.to) };
  if (at >= partFrom && at <= part.to) return null;
  // Already there: nothing but space between them. For a sentence, a new paragraph is another place.
  const way = after ? tex.slice(at, partFrom) : tex.slice(part.to, at);
  if ((after ? at <= partFrom : at >= part.to) && !way.trim() && !('source' in part && /\n[ \t]*\n/.test(way))) return null;
  const words = tex.slice(partFrom, part.to);
  // A `% alt:` line ends with `\n`, so if it moves onto a shared line it needs a newline before the following sentence too.
  const prefix = pinned && pinned.alts.length && between === ' ' ? '\n' : between;
  const suffix = pinned && pinned.alts.length && between === ' ' ? '\n' : between;
  const insert = after ? prefix + words : words + suffix;
  const taken = at >= whole.to ? whole.to - whole.from : 0;
  const altOffset = pinned && pinned.alts.length ? part.from - partFrom : 0;
  return { changes: [whole, { from: at, insert }], start: at - taken + (after ? prefix.length : 0) + altOffset };
}

/** The indentation of a sentence that has its lines to itself, apart from a comment. Null when it shares them. */
function ownLine(tex: string, { from, to }: Range): string | null {
  const start = tex.lastIndexOf('\n', from - 1) + 1;
  const before = from > 0 ? tex.slice(start, from) : '';
  return !before.trim() && /^[ \t]*(?:%.*)?(?:\n|$)/.test(tex.slice(to)) ? before : null;
}

/** The sentence with the space that goes with it. */
function withSpace(tex: string, sentence: Sentence): Range {
  const pinnedFrom = pinnedAltsOf(tex, sentence.from).from;
  const behind = /^[ \t]*\n?[ \t]*(?=\S)/.exec(tex.slice(sentence.to))?.[0].length ?? 0;
  let ahead = 0;
  if (!behind) {
    const space = /[ \t]*\n?[ \t]*$/.exec(tex.slice(Math.max(0, pinnedFrom - 200), pinnedFrom))![0];
    const lines = tex.slice(0, pinnedFrom).split('\n');
    const prevLine = lines.at(-2) ?? '';
    // The line break behind a comment or structural command has to stay.
    if (!space.includes('\n') || (!prevLine.includes('%') && !/^\s*\\(?:begin|end|item|part|chapter|(?:sub)*section|(?:sub)?paragraph|label)\b/.test(prevLine))) ahead = space.length;
  }
  return { from: pinnedFrom - ahead, to: sentence.to + behind };
}

/** `sentences` are all of the file, to see whether the paper has one sentence per line. */
export function moveSentence(tex: string, sentences: Sentence[], sentence: Sentence, target: Sentence, after: boolean): Move | null {
  // Half of a group in braces has to stay.
  if (balance(sentence.source)) return null;
  const gap = withSpace(tex, sentence);
  const indent = ownLine(tex, target);
  const at = sentences.indexOf(target);
  // A paragraph of a single sentence does not tell, so the moved one or a neighbour in the paragraph has to have its own line too.
  const near = [sentence, sentences[at - 1], sentences[at + 1]].filter((s) => s && (s === sentence || !/\n[ \t]*\n/.test(tex.slice(Math.min(s.to, target.to), Math.max(s.from, target.from)))));
  if (indent === null || !near.some((s) => ownLine(tex, s) !== null)) return move(tex, sentence, gap, target, after, ' ');
  // Behind the comment of the line, which would swallow the sentence.
  const end = target.to + /^.*/.exec(tex.slice(target.to))![0].length;
  return move(tex, sentence, gap, { from: target.from, to: after ? end : target.to }, after, `\n${indent}`);
}

/** Makes a paragraph of its own out of a sentence, beside another one. */
export function moveApart(tex: string, sentence: Sentence, target: Range, after: boolean): Move | null {
  return balance(sentence.source) ? null : move(tex, sentence, withSpace(tex, sentence), target, after, '\n\n');
}

/** Puts a sentence or paragraph at the end of what a section says before its first subsection. */
export function moveInto(tex: string, part: Sentence | Paragraph, section: Section, sections: Section[], paragraphs: Paragraph[]): Move | null {
  if ('list' in part && part.list !== null) return null;
  const end = sections.find((s) => s.from > section.from && s.from < section.to)?.from ?? section.to;
  const last = paragraphs.findLast((p) => p.list === null && p.from >= section.head && p.to <= end);
  // Lists end with their environment, and nothing may end up inside one.
  const target = last && !/\\end\{/.test(tex.slice(last.to, end)) ? last : { from: section.head, to: section.head };
  if ('source' in part) return moveApart(tex, part, target, true);
  return target === last ? moveParagraph(tex, part, last, true) : move(tex, part, { from: part.from, to: part.to + /^\s*?(?:\n[ \t]*)*/.exec(tex.slice(part.to))![0].length }, target, true, '\n\n');
}

export const sameRank = (a: Section, b: Section) => a.level === b.level && a.depth === b.depth;

/** Moves a section with everything in it. */
export function moveSection(tex: string, part: Section, target: Section, after: boolean): Move | null {
  const at = after ? target.to : target.from;
  const words = tex.slice(part.from, part.to).trimEnd();
  if (!sameRank(part, target) || (at >= part.from && at <= part.to) || balance(words)) return null;
  const before = tex.slice(0, at);
  const gap = !before.trim() || /\n[ \t]*\n[ \t]*$/.test(before) ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const comment = /^(?:[ \t]*%.*\n)*/.exec(words)![0].length;
  return { changes: [{ from: part.from, to: part.to }, { from: at, insert: `${gap}${words}\n\n` }], start: at - (at > part.from ? part.to - part.from : 0) + gap.length + comment };
}

export function stepSection(tex: string, sections: Section[], part: Section, by: 1 | -1): Move | null {
  const others = sections.filter((s) => sameRank(s, part) && (by > 0 ? s.from > part.from : s.from < part.from));
  const target = by > 0 ? others[0] : others.at(-1);
  return target ? moveSection(tex, part, target, by > 0) : null;
}

/** A new heading behind the last section, or at the end of the text. */
export function addSection(tex: string, sections: Section[], title: string): Move {
  const top = Math.min(...sections.map((s) => s.level));
  const last = sections.findLast((s) => s.level === top);
  const end = tex.indexOf('\\end{document}');
  const at = last?.to ?? (end < 0 ? tex.length : end);
  const before = tex.slice(0, at);
  const gap = !before.trim() || /\n[ \t]*\n$/.test(before) ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const insert = `${gap}\\${last?.name ?? 'section'}{${title.trim().replace(/(?<!\\)[%&#]/g, '\\$&')}}\n\n`;
  return { changes: [{ from: at, insert }], start: at + insert.length };
}

export function moveParagraph(tex: string, part: Paragraph, target: Paragraph, after: boolean): Move | null {
  if (!fits(part, target)) return null;
  const behind = /^[ \t]*\n(?:[ \t]*\n)*(?:[ \t]*(?=\\item))?/.exec(tex.slice(part.to))?.[0].length ?? 0;
  const indent = /[ \t]*$/.exec(tex.slice(Math.max(0, target.from - 80), target.from))![0];
  return move(tex, part, { from: part.from, to: part.to + behind }, target, after, part.list === null ? '\n\n' : `\n${indent}`);
}

/** One place up or down. At the edge of a paragraph a sentence goes on into the next one. */
export function stepSentence(tex: string, sentences: Sentence[], paragraphs: Paragraph[], sentence: Sentence, by: 1 | -1): Move | null {
  const target = sentences[sentences.indexOf(sentence) + by];
  if (!target) return null;
  const same = inOne(paragraphs, sentence) === inOne(paragraphs, target) && !/\n[ \t]*\n/.test(tex.slice(Math.min(sentence.to, target.to), Math.max(sentence.from, target.from)));
  return moveSentence(tex, sentences, sentence, target, same ? by > 0 : by < 0);
}

/** One place up or down. A heading in between is a place too, so a paragraph can change sections. */
export function stepParagraph(tex: string, paragraphs: Paragraph[], part: Paragraph, by: 1 | -1): Move | null {
  const others = paragraphs.filter((p) => fits(part, p) && (by > 0 ? p.from >= part.to : p.to <= part.from));
  const target = by > 0 ? others[0] : others.at(-1);
  if (!target) return null;
  const between = by > 0 ? tex.slice(part.to, target.from) : tex.slice(target.to, part.from);
  const heading = /\\(?:part|chapter|(?:sub)*section|(?:sub)?paragraph)\*?\s*[[{]/.test(between);
  return moveParagraph(tex, part, target, heading ? by < 0 : by > 0);
}
