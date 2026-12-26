import type { Paragraph, Section, Sentence } from './latex.ts';
import { trimRange, type Range } from './segment.ts';
import {
  ACADEMIC_ADVERBS_TO_CUT,
  ACADEMIC_SLIPS,
  BARE_GAPS,
  COMMUNITY_SIGNAL,
  CONCEPTUAL_STAKES_SIGNAL,
  CONTRACTIONS,
  COST_BENEFIT_SIGNAL,
  DEFINITION_OPENING,
  DESCRIPTIVE_ABOUT,
  GENERIC_HEADING_WORDS,
  INSTABILITY_SIGNAL,
  IRREGULAR_PARTICIPLES,
  MARTINI_GLASS_OPENING,
  NOMINALIZATIONS,
  NON_ACADEMIC_HEDGES,
  NOT_ADVERBS,
  NOT_PASSIVE,
  PRAGMATIC_STAKES_SIGNAL,
  QUALIFIERS,
  SELF_IMPORTANCE,
  SIMPLER,
  TAUTOLOGIES,
  THEME_STOPLIST,
  THROAT_CLEARING,
  WEAK_ENDINGS,
  WRITER_LOCATED_PROBLEM,
} from './wording.ts';

export type IssueKind = 'veryHard' | 'hard' | 'weak' | 'simpler' | 'slip';

/** The highest school grade a reader should need. */
export const AUDIENCES = { Accessible: 8, Standard: 10, Technical: 14, Academic: 17 };
export type Audience = keyof typeof AUDIENCES;

export interface Issue extends Range {
  kind: IssueKind;
  /** What it is, for example "Passive voice". */
  note: string;
  /** Shorter wording that can take its place. */
  fix?: string;
  /** Raw LaTeX snippet for source-level slips (e.g. `\cite{}` or `Figure \ref{...}`) so the sidebar shows the exact command. */
  rawSnippet?: string;
  /** Stable local-context signature so disregarding survives edits elsewhere in the file. */
  key?: string;
  /** Short human-readable summary for the Disregarded drawer. */
  label?: string;
}

export interface ValueCode {
  word: string;
  kind: 'community' | 'tension' | 'conceptual' | 'pragmatic';
  at: number;
}

export interface Framing {
  /** Offset of the first community/shared-context signal in the opening, or null if missing. */
  communityAt: number | null;
  /** Offset of the first instability/tension sentence in the opening, or null if missing. */
  tensionAt: number | null;
  /** Offset of the first cost/stakes/benefit sentence in the opening, or null if missing. */
  stakesAt: number | null;
  conceptualCount: number;
  pragmaticCount: number;
  /** Circled value code words in the opening (McEnerney recommends 5–10 in the opening paragraphs). */
  codes: ValueCode[];
}

export interface ThemeWord {
  word: string;
  count: number;
  ranges: Range[];
}

export interface OrphanTerm {
  word: string;
  where: string;
  at: number;
}

export interface TutinoCheck {
  opening: { index: number; source: string; from: number }[];
  closing: { source: string; from: number }[];
  sharedTerms: string[];
}

export interface Readability {
  /** School grade needed to follow the text, or null without any words. */
  grade: number | null;
  words: number;
  letters: number;
  characters: number;
  issues: Issue[];
  /** McEnerney opening value check (Community + Instability + Conceptual/Pragmatic Stakes), when ≥ 4 sentences. */
  framing: Framing | null;
  /** Top recurring thematic strings across the file (McEnerney's Gettysburg / Jane Austen coherence anchor words). */
  themes: ThemeWord[];
  /** Key nouns in `\title` or `\section` headings that never reappear in their body. */
  orphans: OrphanTerm[];
  /** John Tutino check: opening 3 sentences side-by-side with final conclusion sentences. */
  tutino: TutinoCheck | null;
}

export interface StructureContext {
  tex?: string;
  paragraphs?: Paragraph[];
  sections?: Section[];
}

const countWords = (text: string) => text.match(/[^\s—]*[\p{L}\p{N}][^\s—]*/gu)?.length ?? 0;

/** Shorter clauses are never called difficult, however long their words are (21 in Academic mode so concise technical clauses aren't penalized for domain terminology). */
const MIN_WORDS = 14;
const ACADEMIC_MIN_WORDS = 21;

/** Splits a sentence's visible `words` at top-level `;` and `:` clause boundaries (ignoring parenthetical `(Smith, 2020; Jones, 2021)` and ratios `1:2`). */
function clauseSpansOf(text: string): Range[] {
  const spans: Range[] = [];
  let depth = 0;
  let curlyQuote = 0;
  let straightQuote = false;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    else if (ch === '“') curlyQuote++;
    else if (ch === '”') curlyQuote = Math.max(0, curlyQuote - 1);
    else if (ch === '"') straightQuote = !straightQuote;
    else if ((ch === ';' || ch === ':') && depth === 0 && curlyQuote === 0 && !straightQuote && /\s/.test(text[i + 1] ?? '')) {
      const trimmed = trimRange(text, start, i);
      if (trimmed.to > trimmed.from) spans.push(trimmed);
      start = i + 1;
    }
  }
  const tail = trimRange(text, start, text.length);
  if (tail.to > tail.from) spans.push(tail);
  return spans.length ? spans : [{ from: 0, to: text.length }];
}
/** Letters per word from which long words are part of what makes a sentence hard. English has about 4.7. */
const LONG_WORDS = 5.3;
/** Grades above the target at which hard becomes very hard. */
const VERY_HARD = 4;

/** Automated Readability Index (Senter and Smith, 1967). */
const ari = (letters: number, words: number, sentences: number) =>
  Math.max(1, Math.round(4.71 * (letters / words) + 0.5 * (words / sentences) - 21.43));

// \b only knows ASCII letters. A hyphen counts as part of the word: "newly-built".
const phrase = (options: string[]) =>
  new RegExp(`(?<![\\p{L}\\p{N}'’-])(?:${options.join('|').replaceAll(' ', '\\s+')})(?![\\p{L}\\p{N}-])`, 'giu');

const SIMPLER_PATTERN = phrase([...SIMPLER.keys()].sort((a, b) => b.length - a.length));
const QUALIFIER_PATTERN = phrase(QUALIFIERS);
const NON_ACADEMIC_HEDGE_PATTERN = phrase(NON_ACADEMIC_HEDGES);
const THROAT_PATTERN = phrase(THROAT_CLEARING);
const NOMINALIZATION_PATTERN = phrase(NOMINALIZATIONS);
const BARE_GAP_PATTERN = phrase(BARE_GAPS);
const ABOUT_PATTERN = phrase(DESCRIPTIVE_ABOUT);
const SELF_IMPORTANCE_PATTERN = phrase(SELF_IMPORTANCE);
const WRITER_PROBLEM_PATTERN = phrase(WRITER_LOCATED_PROBLEM);
const ADVERB_PATTERN = phrase(['\\p{L}{2,}ly']);
const PASSIVE_PATTERN = phrase([
  "(?:am|is|are|was|were|be|been|being|(?:is|are|was|were)n['’]t)(?: (?:not|also|often|never|always|still|now|then|being|been|\\p{L}+ly))* (\\p{L}+)",
]);

const isParticiple = (word: string) => IRREGULAR_PARTICIPLES.has(word) || (/..ed$/.test(word) && !/eed$/.test(word) && !NOT_PASSIVE.has(word));

function findWording(text: string, skipPassive: boolean): Issue[] {
  const issues: Issue[] = [];
  const add = (match: RegExpExecArray, kind: IssueKind, note: string, fix?: string) =>
    issues.push({ from: match.index, to: match.index + match[0].length, kind, note, fix });

  for (const match of text.matchAll(SIMPLER_PATTERN)) {
    const fix = SIMPLER.get(match[0].toLowerCase().replace(/\s+/g, ' '))!;
    add(match, 'simpler', 'Simpler wording', /^\p{Lu}/u.test(match[0]) ? fix[0].toUpperCase() + fix.slice(1) : fix);
  }
  const simpler = [...issues];
  for (const match of text.matchAll(THROAT_PATTERN)) add(match, 'weak', 'Throat-clearing');
  for (const match of text.matchAll(ABOUT_PATTERN)) add(match, 'weak', 'Descriptive “about” framing');
  for (const match of text.matchAll(SELF_IMPORTANCE_PATTERN)) add(match, 'weak', 'Unproven importance/novelty claim');
  for (const match of text.matchAll(WRITER_PROBLEM_PATTERN)) add(match, 'weak', 'Writer-located problem');
  for (const match of text.matchAll(NOMINALIZATION_PATTERN)) {
    if (!simpler.some((s) => match.index >= s.from && match.index < s.to)) add(match, 'weak', 'Nominalization');
  }
  const weakEnd = WEAK_ENDINGS.exec(text);
  if (weakEnd) {
    const trimLead = weakEnd[0].search(/\S/);
    issues.push({ from: weakEnd.index + trimLead, to: weakEnd.index + weakEnd[0].length, kind: 'weak', note: 'Weak stress ending' });
  }
  for (const match of text.matchAll(QUALIFIER_PATTERN)) {
    if (!issues.some((s) => match.index >= s.from && match.index < s.to)) add(match, 'weak', 'Qualifier');
  }
  if (!skipPassive) {
    for (const match of text.matchAll(NON_ACADEMIC_HEDGE_PATTERN)) {
      if (!issues.some((s) => match.index >= s.from && match.index < s.to)) add(match, 'weak', 'Qualifier');
    }
    for (const match of text.matchAll(PASSIVE_PATTERN)) if (isParticiple(match[1].toLowerCase())) add(match, 'weak', 'Passive voice');
  }
  for (const match of text.matchAll(ADVERB_PATTERN)) {
    const { index, 0: word } = match;
    const lower = word.toLowerCase();
    const isName = /^\p{Lu}/u.test(word) && index > 0;
    if (isName || NOT_ADVERBS.has(lower) || simpler.some((s) => index >= s.from && index < s.to)) continue;
    if (skipPassive && !ACADEMIC_ADVERBS_TO_CUT.has(lower)) continue;
    add(match, 'weak', 'Adverb');
  }
  return issues;
}

// "had had" and "that that" can be right.
const REPEATED = /(?<![\p{L}\p{N}'’-])(?!(?:had|that)\s)(\p{L}+)\s+\1(?![\p{L}\p{N}'’-])/giu;
const ARTICLE = phrase(['(an?)\\s+(\\p{L}{2,})']);
const LOOSE_MARK = /(?<=[\p{L}\p{N})]) +[,;:.!?](?=\s|$)/gu;
const DOUBLE_PUNCT = /(?<!\.)\.\.(?!\.)|,,+|;;+|!!+|,[.;!?]|;[.,!?]/gu;
const PLACEHOLDER_TEXT = /(?<![\p{L}\p{N}-])(?:TODO|FIXME|TBD|XXX)(?![\p{L}\p{N}-])|\?\?+|\[(?:citation needed|todo|tbd|fixme|ref)\]/gu;
const PLACEHOLDER_BRACKET_CI = /\[(?:citation needed|todo|tbd|fixme|ref)\]/giu;
const MALFORMED_ET_AL = /(?<![\p{L}\p{N}-])(?:et\.\s+al\.|et\.?\s+al(?![.\p{L}]))/gu;
const NUMBER_RANGE_HYPHEN = /(?<![\p{L}\p{N}.\-/\\$])([1-9]\d{0,3})-([1-9]\d{0,3})(?![\p{L}\p{N}.\-/\\$])/gu;
const ABBREV_COMMA_SPACE = /(?<![\p{L}.])(e\.g\.|i\.e\.) (?=\ufffc*\p{Ll})/gu;
const ABBREV_TIE_SPACE = /(?<![\p{L}.])(vs\.|cf\.|ca\.|approx\.) (?=\ufffc*[\p{L}\p{N}])/gu;
const STRAIGHT_QUOTES = /(?<![\p{L}\p{N}\\])"([^\s"\ufffc][^"\ufffc\n]{0,160}?[^\s"\ufffc]|\p{L})"(?![\p{L}\p{N}])/gu;
const MISMATCHED_LATEX_QUOTES = /``([^\s"`'\n][^"`'\n]{0,160}?)"|(?<![\p{L}\p{N}\\])"([^\s"`'\n][^"`'\n]{0,160}?)''/gu;
const CONTRACTION_PATTERN = phrase([...CONTRACTIONS.keys()].map((k) => k.replaceAll("'", "['’]")).sort((a, b) => b.length - a.length));
const ACADEMIC_SLIP_PATTERN = phrase([...ACADEMIC_SLIPS.keys()].sort((a, b) => b.length - a.length));
const TAUTOLOGY_PATTERN = phrase([...TAUTOLOGIES.keys()].sort((a, b) => b.length - a.length));
const REF_WITHOUT_TIE = /\b(Figures?|Figs?\.|Tables?|Tabs?\.|Sections?|Secs?\.|Chapters?|Chaps?\.|Equations?|Eqs?\.|Appendix|Theorems?|Lemmas?|Propositions?|Corollaries|Corollary|Algorithms?|Listings?|Parts?) (\\(?:eq|page|sub|v)?ref\{[^}\s][^}\n%]*\})/gu;
const REDUNDANT_CREF_LABEL = /\b(Figures?|Figs?\.|Tables?|Tabs?\.|Sections?|Secs?\.|Chapters?|Chaps?\.|Equations?|Eqs?\.|Appendix|Theorems?|Lemmas?|Propositions?|Corollaries|Corollary|Algorithms?|Listings?)[ ~]+(\\(?:C?cref|autoref)\{[^}\s][^}\n%]*\})/gu;
const CITE_WITHOUT_TIE = /([\p{L}\p{N}]+|\)) (\\(?:(?:paren|auto)?cite|citep)\*?(?:\[[^\]]*\])*\{[^}\s][^}\n%]*\})/gu;
const CITE_AFTER_PERIOD_INLINE = /([\p{L}\p{N}]+|\))\.(\\(?:(?:paren|auto)?cite|citep)\*?(?:\[[^\]]*\])*\{[^}\s][^}\n%]*\})\.?/gu;
const CITE_AFTER_PERIOD_TRAIL = /^( *)(\\(?:(?:paren|auto)?cite|citep)\*?(?:\[[^\]]*\])*\{[^}\s][^}\n%]*\})(\.?)(?=\s|$)/u;
const EMPTY_LATEX_REF = /\\(?:[a-zA-Z]*cite[a-zA-Z]*|[a-zA-Z]*ref|eqref)\*?(?:\[[^\]]*\])*\{\s*\}/gu;
const UNESCAPED_PERCENT_INLINE = /(?<![\\%\p{L}])(\d+(?:\.\d+)?)%(?=[ \t]+[a-zA-Z]|[,;.)\]])/gu;
const INLINE_MATH_SPAN = /\$(?:\\[^]|[^$\\%\n])+\$/gu;
const UNESCAPED_MATH_OP = /(?<![\\a-zA-Z])(sin|cos|tan|arcsin|arccos|arctan|sinh|cosh|tanh|ln|log|exp|lim|limsup|liminf|sup|inf|min|max|det|ker)(?=\s*[(_^])/g;
const SINGULAR_CHAPTER_REF = /(?:Figure|Fig\.|Table|Tab\.|Equation|Eq\.|Section|Sec\.|Box)\s+$/;
/** Vowels that sound like "you" or "won", and an h that is silent. */
const LIKE_CONSONANT =
  /^(?:eu|ew|one(?![\p{L}])|once|ubiq|unar|unanim|uni(?:c|dir|f|lat|lin|mod|o|p|q|s|t|v)|us(?:age|e|ed|eful|eless|er|ers|es|ing|ual|ually|urp)|ut(?:ensil|er|il|op)|ur(?:an|eth|in|o)|ufo)/iu;
const SILENT_H = /^(?:hour|honest|hono|heir|herb|histor)/i;
const STRICT_SILENT_H = /^(?:hour|honest|hono|heir)/i;
// "Type a is" names something.
const NOT_AFTER_ARTICLE = new Set('and or are is in as at of on if it'.split(' '));
const LOWERCASE_UNITS_OR_PREFIXES = new Set('et vs cf ca pp ff ph db nm mm cm km ms khz mhz ghz kwh mrna cdna trna rrna sirna mirna macos ios ipad iphone ebay'.split(' '));
const NON_SENTENCE_END_ABBREVS = new Set(
  'al etc vs cf ca approx viz dr mr mrs ms mx prof st mt rev hon gen col capt lt sgt sen rep gov pres messrs no nos pp vol vols ch chap sec secs fig figs tab tabs eq eqs art para inc ltd corp co dept univ jan feb mar apr jun jul aug sep sept oct nov dec sp spp subsp var'.split(' '),
);

const matchCase = (matched: string, replacement: string) =>
  /^\p{Lu}/u.test(matched) ? replacement[0].toUpperCase() + replacement.slice(1) : replacement;

/** Slips that need no grammar to find. Whatever is not certain is left alone. */
function findSlips(text: string, academic: boolean, simplerRanges: Range[]): Issue[] {
  const issues: Issue[] = [];
  const overlaps = (from: number, to: number) =>
    simplerRanges.some((s) => from < s.to && to > s.from) || issues.some((s) => from < s.to && to > s.from);
  const add = (match: RegExpExecArray, note: string, fix?: string) => {
    const from = match.index;
    const to = from + match[0].length;
    if (!overlaps(from, to)) issues.push({ from, to, kind: 'slip', note, fix });
  };

  for (const match of text.matchAll(REPEATED)) add(match, 'Repeated word', match[0].split(/\s/)[0]);
  for (const match of text.matchAll(ARTICLE)) {
    const [, article, next] = match;
    // Abbreviations are read in their own way: "an LES", "a URL".
    if (/\p{Lu}.*\p{Lu}/u.test(next) || NOT_AFTER_ARTICLE.has(next.toLowerCase())) continue;
    const vowel = /^[aeiou]/i.test(next);
    const wrongA = article.length === 1 && ((vowel && !LIKE_CONSONANT.test(next)) || STRICT_SILENT_H.test(next));
    const wrongAn = article.length === 2 && ((!vowel && !SILENT_H.test(next)) || (vowel && LIKE_CONSONANT.test(next)));
    if (wrongA || wrongAn) add(match, 'Wrong article', `${article.length === 1 ? `${article}n` : article[0]} ${next}`);
  }
  for (const match of text.matchAll(LOOSE_MARK)) add(match, 'Space before punctuation', match[0].trim());
  for (const match of text.matchAll(DOUBLE_PUNCT)) {
    const raw = match[0];
    const fix = raw.startsWith('..') ? '.' : /^[;,][.;,!?]$/.test(raw) ? raw[1] : raw[0];
    add(match, 'Double punctuation', fix);
  }
  for (const match of text.matchAll(PLACEHOLDER_TEXT)) add(match, 'Draft placeholder');
  for (const match of text.matchAll(PLACEHOLDER_BRACKET_CI)) add(match, 'Draft placeholder');
  for (const match of text.matchAll(MALFORMED_ET_AL)) add(match, 'Malformed “et al.”', 'et al.');
  for (const match of text.matchAll(NUMBER_RANGE_HYPHEN)) {
    const [, a, b] = match;
    if (Number(b) > Number(a) && !SINGULAR_CHAPTER_REF.test(text.slice(0, match.index))) {
      add(match, 'Hyphen in number range (use --)', `${a}--${b}`);
    }
  }
  for (const match of text.matchAll(ABBREV_COMMA_SPACE)) add(match, 'Abbreviation spacing in LaTeX', `${match[1]}, `);
  for (const match of text.matchAll(ABBREV_TIE_SPACE)) add(match, 'Abbreviation spacing in LaTeX', `${match[1]}~`);
  for (const match of text.matchAll(ACADEMIC_SLIP_PATTERN)) {
    const key = match[0].toLowerCase().replace(/\s+/g, ' ');
    const fix = ACADEMIC_SLIPS.get(key);
    if (fix) add(match, 'Grammar or spelling slip', matchCase(match[0], fix));
  }
  for (const match of text.matchAll(TAUTOLOGY_PATTERN)) {
    const key = match[0].toLowerCase().replace(/\s+/g, ' ');
    const fix = TAUTOLOGIES.get(key);
    if (fix) add(match, 'Redundant phrasing', matchCase(match[0], fix));
  }
  if (academic) {
    for (const match of text.matchAll(CONTRACTION_PATTERN)) {
      const key = match[0].toLowerCase().replaceAll('’', "'").replace(/\s+/g, ' ');
      const fix = CONTRACTIONS.get(key);
      if (fix) add(match, 'Contraction in academic prose', matchCase(match[0], fix));
    }
  }
  return issues;
}

/** Source-verified LaTeX slips (`"..."` straight quotes, missing `~` before `\ref`/`\cite`, `. \cite{}`, empty `\cite{}`/`\ref{}`, lowercase start). */
function findLatexSourceSlips(
  sentence: Sentence,
  idx: number,
  sentences: Sentence[],
  tex?: string,
): Issue[] {
  const out: Issue[] = [];
  const { source, words } = sentence;
  const hasComment = (s: string) => /(?<!\\)(?:\\\\)*%/.test(s);
  const inComment = (relPos: number) => hasComment(source.slice(0, relPos).split('\n').at(-1)!);
  const push = (relFrom: number, relTo: number, note: string, fix?: string, rawOverride?: string) => {
    const raw = rawOverride ?? source.slice(relFrom, relTo);
    const before = norm(source.slice(0, Math.min(relFrom, source.length))).split(' ').at(-1)?.toLowerCase() ?? '';
    const after = relTo <= source.length ? (norm(source.slice(relTo)).split(' ')[0]?.toLowerCase() ?? '') : '';
    out.push({
      from: sentence.from + relFrom,
      to: sentence.from + relTo,
      kind: 'slip',
      note,
      fix,
      rawSnippet: /[\\{}~"$%]/.test(raw) ? raw : undefined,
      key: `slip:${note}:${before}|${norm(raw).toLowerCase()}|${after}`,
      label: `“${norm(raw)}”: ${note}`,
    });
  };

  // 1. Straight or mismatched double quotes in LaTeX prose (`"word"`, ``word", "word'' -> ``word'').
  for (const m of words.matchAll(STRAIGHT_QUOTES)) {
    const relFrom = m.index;
    const relTo = relFrom + m[0].length;
    if (source[relFrom] === '"' && source[relTo - 1] === '"' && !hasComment(source.slice(relFrom, relTo))) {
      push(relFrom, relTo, 'Straight quotes in LaTeX', `\`\`${source.slice(relFrom + 1, relTo - 1)}''`);
    }
  }
  for (const m of source.matchAll(MISMATCHED_LATEX_QUOTES)) {
    if (words[m.index] !== '\ufffc' || source.startsWith('``', m.index)) {
      if (!inComment(m.index) && !hasComment(source.slice(m.index, m.index + m[0].length))) {
        const inner = m[1] ?? m[2];
        push(m.index, m.index + m[0].length, 'Mismatched quotes in LaTeX', `\`\`${inner}''`);
      }
    }
  }

  // 2. Missing non-breaking tie `~` before `\ref`/`\eqref` and parenthetical `\cite`, plus redundant noun before `\cref`/`\autoref`.
  for (const m of source.matchAll(REF_WITHOUT_TIE)) {
    if (words[m.index] !== '\ufffc' && !inComment(m.index)) {
      push(m.index, m.index + m[0].length, 'Missing ~ before LaTeX reference', `${m[1]}~${m[2]}`);
    }
  }
  for (const m of source.matchAll(REDUNDANT_CREF_LABEL)) {
    if (words[m.index] !== '\ufffc' && !inComment(m.index)) {
      const cmd = m.index === 0 && m[2].startsWith('\\cref{') ? `\\Cref${m[2].slice(5)}` : m[2];
      push(m.index, m.index + m[0].length, 'Redundant label before \\cref or \\autoref', cmd);
    }
  }
  for (const m of source.matchAll(CITE_WITHOUT_TIE)) {
    if (words[m.index] !== '\ufffc' && !inComment(m.index)) {
      push(m.index, m.index + m[0].length, 'Missing ~ before LaTeX citation', `${m[1]}~${m[2]}`);
    }
  }

  // 3. Citation placed after the period (`word.\cite{k}`, `word.\cite{k}.`, or `word. \cite{k}`).
  for (const m of source.matchAll(CITE_AFTER_PERIOD_INLINE)) {
    if (words[m.index] !== '\ufffc' && !inComment(m.index) && !NON_SENTENCE_END_ABBREVS.has(m[1].toLowerCase())) {
      push(m.index, m.index + m[0].length, 'Citation placed after period', `${m[1]}~${m[2]}.`);
    }
  }
  if (tex && source.endsWith('.') && source.length >= 2 && words[source.length - 2] !== '\ufffc') {
    const trail = CITE_AFTER_PERIOD_TRAIL.exec(tex.slice(sentence.to));
    if (trail && trail[1].length > 0 && !/\b(?:al|etc|cf|vs|e\.g|i\.e)\.$/i.test(source)) {
      const lastWord = source.slice(0, -1).match(/([\p{L}\p{N}]+|\))$/u)?.[1] ?? '';
      const relFrom = source.length - 1 - lastWord.length;
      const raw = `${lastWord}.${trail[0]}`;
      push(relFrom, source.length + trail[0].length, 'Citation placed after period', `${lastWord}~${trail[2]}.`, raw);
    }
  }

  // 4. Empty `\cite{}` or `\ref{}` left in draft.
  for (const m of source.matchAll(EMPTY_LATEX_REF)) {
    if (!inComment(m.index)) {
      push(m.index, m.index + m[0].length, 'Draft placeholder');
    }
  }

  // 5. Unescaped `%` immediately after a number (`25% of...` silently comments out the rest of the line in LaTeX!).
  for (const m of source.matchAll(UNESCAPED_PERCENT_INLINE)) {
    if (!inComment(m.index) && !/^\s*%\s*alt:/i.test(source.slice(m.index + m[1].length))) {
      push(m.index, m.index + m[0].length, 'Unescaped % comments out the rest of the line in LaTeX', `${m[1]}\\%`);
    }
  }
  if (tex && tex[sentence.to] === '%') {
    const numTail = /(?<![\\%\p{L}])(\d+(?:\.\d+)?)$/u.exec(source);
    if (numTail && /^(?:%(?=[ \t]+[a-zA-Z]|[,;.)\]]))/.test(tex.slice(sentence.to)) && !/^%\s*alt:/i.test(tex.slice(sentence.to))) {
      const digits = numTail[1];
      const relFrom = source.length - digits.length;
      if (!inComment(relFrom)) {
        push(relFrom, source.length + 1, 'Unescaped % comments out the rest of the line in LaTeX', `${digits}\\%`, `${digits}%`);
      }
    }
  }

  // 6. Unescaped standard math operators inside inline `$...$` (`$sin(x)$` -> `$\sin(x)$`).
  for (const math of source.matchAll(INLINE_MATH_SPAN)) {
    if (words[math.index] !== 'X' || inComment(math.index)) continue;
    const expr = math[0];
    for (const op of expr.matchAll(UNESCAPED_MATH_OP)) {
      const beforeOp = expr.slice(0, op.index);
      if (/\\(?:mathrm|textrm|text|operatorname|mathit|mathbf|mathsf|mathtt)\{[^}]*$/.test(beforeOp)) continue;
      const relFrom = math.index + op.index;
      push(relFrom, relFrom + op[1].length, 'Unescaped math operator in LaTeX', `\\${op[1]}`);
    }
  }

  // 5. Uncapitalized sentence start (at paragraph/section opening, or mid-block after a non-abbreviation full stop).
  const isStylizedLower = (token: string, bare: string) => /^\p{Ll}+\p{Lu}/u.test(token) || LOWERCASE_UNITS_OR_PREFIXES.has(bare.toLowerCase());
  const leadWord = /^(\p{Ll}{2,})\b/u.exec(source);
  if (leadWord && words.startsWith(leadWord[1])) {
    const token = source.match(/^\S+/)?.[0] ?? leadWord[1];
    if (!isStylizedLower(token, leadWord[1])) {
      const gapBefore = tex ? tex.slice(idx > 0 ? sentences[idx - 1].to : 0, sentence.from) : '';
      const atBlockStart =
        idx === 0
          ? !tex || /^\s*$/.test(gapBefore) || /\\(?:part|chapter|(?:sub)*section|paragraph)\*?\{[^}]*\}\s*$/.test(gapBefore)
          : (/\n[ \t]*\n/.test(gapBefore) && !/\\(?:end|item)\b/.test(gapBefore)) ||
            /\\(?:part|chapter|(?:sub)*section|paragraph)\*?\{[^}]*\}\s*$/.test(gapBefore) ||
            (/[.!?]["”'’)]?$/.test(sentences[idx - 1].source) && /^[ \t\r\n]*$/.test(gapBefore));
      if (atBlockStart) {
        push(0, leadWord[1].length, 'Uncapitalized sentence start', leadWord[1][0].toUpperCase() + leadWord[1].slice(1));
      }
    }
  }
  for (const m of words.matchAll(/(\p{L}+|\ufffc+)([.!?])([ \t]+)(\p{Ll}{2,})\b/gu)) {
    const prevToken = m[1];
    if (!prevToken.includes('\ufffc')) {
      if (prevToken.length < 2 || NON_SENTENCE_END_ABBREVS.has(prevToken.toLowerCase())) continue;
      // Skip "e.g." / "i.e." style dotted abbreviations
      if (m.index > 0 && words[m.index - 1] === '.') continue;
    } else {
      // Check that the word before `\ufffc+` (e.g. `cities~\cite{a}. next`) wasn't an abbreviation or empty
      const beforeAtoms = words.slice(0, m.index).match(/(\p{L}+)\s*$/u)?.[1];
      if (!beforeAtoms || beforeAtoms.length < 2 || NON_SENTENCE_END_ABBREVS.has(beforeAtoms.toLowerCase())) continue;
    }
    const wordStart = m.index + m[1].length + m[2].length + m[3].length;
    const lowWord = m[4];
    const surfaceToken = source.slice(wordStart).match(/^\S+/)?.[0] ?? lowWord;
    if (source.slice(wordStart, wordStart + lowWord.length) === lowWord && !isStylizedLower(surfaceToken, lowWord) && !inComment(wordStart)) {
      push(wordStart, wordStart + lowWord.length, 'Uncapitalized sentence start', lowWord[0].toUpperCase() + lowWord.slice(1));
    }
  }

  return out;
}

/** The first audience a text is easy enough for. */
export const levelOf = (grade: number) => Object.entries(AUDIENCES).find(([, limit]) => grade <= limit)?.[0] ?? 'above Academic';

export const NOTHING: Readability = { grade: null, words: 0, letters: 0, characters: 0, issues: [], framing: null, themes: [], orphans: [], tutino: null };

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

function spanIssueKey(sentenceSource: string, relFrom: number, relTo: number, kind: IssueKind, note: string): string {
  const before = norm(sentenceSource.slice(0, relFrom)).split(' ').at(-1)?.toLowerCase() ?? '';
  const match = norm(sentenceSource.slice(relFrom, relTo)).toLowerCase();
  const after = norm(sentenceSource.slice(relTo)).split(' ')[0]?.toLowerCase() ?? '';
  return `${kind}:${note}:${before}|${match}|${after}`;
}

function shorten(s: string, max = 56): string {
  const clean = norm(s);
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}

const hasSignal = (re: RegExp, text: string) => new RegExp(re.source, 'iu').test(text);
const LIT_PARADE_OPENER = /^\s*(?:[Ii]n (?:19|20)\d{2}\b|\\(?:citet|textcite|citeauthor)\*?\{|[A-Z][\p{L}'’-]+(?:\s+(?:and|&)\s+[A-Z][\p{L}'’-]+|\s+et\s+al\.)?\s*(?:\((?:19|20)\d{2}\)|~?\\cite))/u;

/** Heuristic for McEnerney's "underline the subject" focus exercise: returns [from, to] relative to plain text. */
export function subjectRange(plainSentence: string): Range | null {
  let offset = 0;
  const lead = /^(?:(?:however|nonetheless|nevertheless|moreover|furthermore|therefore|thus|consequently|meanwhile|instead|specifically|notably|importantly|similarly|conversely|here|first|second|third|finally|recently|traditionally|historically|generally|typically|often),\s+|(?:in|on|at|for|within|under|across|despite|unlike|after|before|during|over|by|with|from|as|to)\s+(?:[^\s,]{1,24}\s+){0,5}[^\s,]{1,24},\s+)/iu.exec(plainSentence);
  if (lead && lead[0].length < plainSentence.length - 4) offset = lead[0].length;
  const rest = plainSentence.slice(offset);
  const pronoun = /^(?:we|they|it|he|she|you|i|this|that|these|those|there)\b/iu.exec(rest);
  if (pronoun) return { from: offset, to: offset + pronoun[0].length };
  const verbStop = /\b(?:is|are|was|were|be|been|has|have|had|can|could|will|would|shall|should|may|might|must|do|does|did|cannot|show[sn]?|showed|demonstrate[sd]?|indicate[sd]?|reveal[sd]?|suggest[sd]?|predict[sd]?|explain[sd]?|require[sd]?|provide[sd]?|produce[sd]?|reduce[sd]?|increase[sd]?|remain[sd]?|appear[sd]?|seem[sd]?|occur[sd]?|depend[sd]?|affect[sd]?|cause[sd]?|lead[s]?|allow[sd]?|enable[sd]?|make[s]?|made|use[sd]?|give[sn]?|gave|take[sn]?|took|vary|varies|varied|cross(?:es|ed)?|trap[s]?|offset[s]?|line[sd]?|log[s]?|cool[sd]?|warm[sd]?|heat[s]?|heated|carry|carries|carried|divide[sd]?|shade[sd]?|store[sd]?|build[s]?|built|shape[sd]?|drive[sn]?|drove|govern[sd]?|control[sd]?|\p{L}{3,}(?:ates?|ated|izes?|ized|ises?|ised|ifies|ified|utes?|uted))\b/iu.exec(rest);
  let end = verbStop && verbStop.index > 0 ? verbStop.index : rest.length;
  // Also detect unmarked transitive verbs before an object determiner: "[Asphalt canyons] [heat] the [boundary layer]".
  const objDet = /\s+(\p{L}+)\s+(?:the|a|an)\s+\p{L}/iu.exec(rest.slice(0, end));
  if (objDet && objDet.index > 0 && !/^(?:of|in|on|at|for|with|from|by|to|into|across|within|under|over|between|among|through|despite|and|or|even)$/i.test(objDet[1])) {
    end = objDet.index;
  }
  const comma = rest.indexOf(',');
  if (comma > 0 && comma < end) end = comma;
  const words = rest.slice(0, end).trim().split(/\s+/).slice(0, 7);
  if (!words.length || !words[0]) return null;
  const joined = words.join(' ');
  const idx = rest.indexOf(words[0]);
  return idx >= 0 ? { from: offset + idx, to: Math.min(plainSentence.length, offset + idx + joined.length) } : null;
}

const stemOf = (word: string) => {
  const w = word.toLowerCase();
  if (w.length <= 4) return w;
  return w.replace(/(?:ations|ation|ments|ment|ities|ity|ings|ing|edly|ally|ies|ers|ed|es|s)$/, (m) => (w.length - m.length >= 4 ? (m === 'ies' ? 'y' : '') : m));
};

const SUBJECT_SKIP = new Set([
  'the', 'a', 'an', 'this', 'that', 'these', 'those', 'such', 'our', 'their', 'his', 'her', 'its',
  'all', 'each', 'every', 'some', 'any', 'no', 'many', 'most', 'several', 'few', 'both', 'other', 'another', 'new', 'same',
]);
const ANAPHORIC = /^(?:it|they|this|that|these|those|such)\b/i;

function tokensOf(text: string, minLen = 3): string[] {
  return (text.toLowerCase().match(/\p{L}+/gu) ?? []).filter((w) => w.length >= minLen && !SUBJECT_SKIP.has(w)).map(stemOf);
}

const FORMULA_GAP = /\\begin\{(?:equation|align|gather|multline|eqnarray|flalign|alignat|math|displaymath)\*?\}|\\\[|\$\$/;
const MATH_SYMBOL_DEF = /\b(?:is|are|denotes?|represents?|equals?|where|with|let)\s+X\ufffc|^\s*(?:where|with|let|here)\b.*\bX\ufffc/iu;

function groupByParagraph(sentences: Sentence[], tex?: string, paragraphs?: Paragraph[]): Sentence[][] {
  const splitAtFormulas = (list: Sentence[]): Sentence[][] => {
    if (!tex || list.length < 2) return list.length ? [list] : [];
    const sub: Sentence[][] = [[list[0]]];
    for (let i = 1; i < list.length; i++) {
      if (FORMULA_GAP.test(tex.slice(list[i - 1].to, list[i].from))) sub.push([list[i]]);
      else sub.at(-1)!.push(list[i]);
    }
    return sub;
  };
  if (paragraphs?.length) {
    const map = new Map<Paragraph, Sentence[]>();
    for (const s of sentences) {
      const p = paragraphs.findLast((x) => x.from <= s.from && s.to <= x.to);
      if (p) map.set(p, [...(map.get(p) ?? []), s]);
    }
    return [...map.values()].flatMap(splitAtFormulas);
  }
  if (!tex) return sentences.length ? [sentences] : [];
  const groups: Sentence[][] = [];
  for (const s of sentences) {
    const prev = groups.at(-1)?.at(-1);
    if (!prev || /\n[ \t]*\n/.test(tex.slice(prev.to, s.from)) || FORMULA_GAP.test(tex.slice(prev.to, s.from))) groups.push([s]);
    else groups.at(-1)!.push(s);
  }
  return groups;
}

function subjectSourceRange(s: Sentence): { clean: string; sub: Range | null; absFrom: number; absTo: number } {
  const map: number[] = [];
  let clean = '';
  for (let i = 0; i < s.words.length; i++) {
    const ch = s.words[i];
    if (ch === '\ufffc') continue;
    if (/\s/.test(ch) && (!clean.length || clean.endsWith(' '))) continue;
    map.push(i);
    clean += /\s/.test(ch) ? ' ' : ch;
  }
  clean = clean.trimEnd();
  const sub = subjectRange(clean);
  if (!sub || sub.to <= sub.from) return { clean, sub: null, absFrom: s.from, absTo: s.to };
  const relFrom = map[sub.from] ?? 0;
  const relTo = (map[sub.to - 1] ?? s.words.length - 1) + 1;
  return { clean, sub, absFrom: s.from + relFrom, absTo: s.from + relTo };
}

function checkParagraphCoherenceAndRhythm(groups: Sentence[][], counts: Map<Sentence, number>, issues: Issue[]) {
  for (const group of groups) {
    // 1. Choppy stress monotony: 5+ consecutive sentences of ≤ 9 words in one paragraph (McEnerney, Beyond the Academy).
    let shortRun = 0;
    for (const s of group) {
      if ((counts.get(s) ?? 0) <= 9 && !MATH_SYMBOL_DEF.test(s.words)) {
        shortRun++;
        if (shortRun === 5) {
          issues.push({
            from: s.from,
            to: s.to,
            kind: 'weak',
            note: 'Choppy stress monotony (5+ short sentences give every period equal stress)',
            key: `monotony:${norm(s.source)}`,
            label: `Choppy stress monotony: “${shorten(s.source)}”`,
          });
        }
      } else shortRun = 0;
    }

    if (group.length < 4) continue;
    // Skip mathematical variable-definition blocks where ≥ half of sentences define inline `$...$` symbols or introduce equations.
    const mathDefs = group.filter((s) => MATH_SYMBOL_DEF.test(s.words) || (s.source.endsWith(':') && s.words.includes('X\ufffc'))).length;
    if (mathDefs * 2 >= group.length) continue;

    // 2. Subject scatter (A→B, C→D, F→G) vs. runaway subject chaining (A→B, B→C, C→D, D→E, E→F) (McEnerney, Gettysburg).
    const parsed = group.map((s) => {
      const { clean, sub, absFrom, absTo } = subjectSourceRange(s);
      const subText = sub ? clean.slice(sub.from, sub.to) : '';
      const tailText = sub ? clean.slice(sub.to) : clean;
      const isWe = /^we\b/i.test(subText.trim());
      const isAnaphoric = ANAPHORIC.test(subText.trim());
      const isMathDef = MATH_SYMBOL_DEF.test(s.words) || (s.source.endsWith(':') && s.words.includes('X\ufffc'));
      const subStems = isWe ? ['__we__'] : tokensOf(subText, 3);
      const tailStems = tokensOf(tailText, 4);
      return { sentence: s, absFrom, absTo, subStems, tailStems, isAnaphoric, isMathDef };
    });

    const seenSubjects = new Set<string>(parsed[0].subStems);
    let chainRun = 0;
    let scatterRun = 0;
    for (let i = 1; i < parsed.length; i++) {
      const cur = parsed[i];
      if (cur.isMathDef) {
        chainRun = 0;
        scatterRun = 0;
        for (const st of cur.subStems) seenSubjects.add(st);
        continue;
      }
      const prev = parsed[i - 1];
      const repeatsSubject = cur.subStems.some((st) => seenSubjects.has(st));
      const chainsFromPrevTail = !repeatsSubject && (cur.isAnaphoric || cur.subStems.some((st) => prev.tailStems.includes(st)));
      const subSnippet = cur.sentence.source.slice(cur.absFrom - cur.sentence.from, cur.absTo - cur.sentence.from);

      if (repeatsSubject) {
        chainRun = 0;
        scatterRun = 0;
      } else if (chainsFromPrevTail) {
        chainRun++;
        scatterRun = 0;
        if (chainRun === 4) {
          issues.push({
            from: cur.absFrom,
            to: cur.absTo,
            kind: 'weak',
            note: 'Long subject chain (5+ chained shifts—return your anchor subject to the front)',
            key: `chain:${norm(cur.sentence.source)}`,
            label: `Long subject chain: “${shorten(subSnippet)}”`,
          });
        }
      } else if (cur.subStems.length > 0) {
        scatterRun++;
        chainRun = 0;
        if (scatterRun === 3) {
          issues.push({
            from: cur.absFrom,
            to: cur.absTo,
            kind: 'weak',
            note: 'Scattered subjects (4+ unrelated sentence subjects—keep a consistent reader focus)',
            key: `scatter:${norm(cur.sentence.source)}`,
            label: `Scattered subjects: “${shorten(subSnippet)}”`,
          });
        }
      }
      for (const st of cur.subStems) seenSubjects.add(st);
    }
  }
}

function extractThemesAndOrphans(sentences: Sentence[], ctx?: StructureContext): { themes: ThemeWord[]; orphans: OrphanTerm[] } {
  const byStem = new Map<string, { forms: Map<string, number>; ranges: Range[] }>();
  for (const s of sentences) {
    for (const m of s.words.matchAll(/\p{L}{4,}/gu)) {
      const word = m[0].toLowerCase();
      if (THEME_STOPLIST.has(word)) continue;
      const stem = stemOf(word);
      if (stem.length < 4 || THEME_STOPLIST.has(stem)) continue;
      let bucket = byStem.get(stem);
      if (!bucket) {
        bucket = { forms: new Map(), ranges: [] };
        byStem.set(stem, bucket);
      }
      bucket.forms.set(word, (bucket.forms.get(word) ?? 0) + 1);
      bucket.ranges.push({ from: s.from + m.index, to: s.from + m.index + m[0].length });
    }
  }

  const themes: ThemeWord[] = [...byStem.values()]
    .filter((b) => b.ranges.length >= 3)
    .sort((a, b) => b.ranges.length - a.ranges.length)
    .slice(0, 6)
    .map((b) => {
      const bestForm = [...b.forms.entries()].sort((x, y) => y[1] - x[1])[0][0];
      return { word: bestForm, count: b.ranges.length, ranges: b.ranges };
    });

  const orphans: OrphanTerm[] = [];
  const tex = ctx?.tex;
  if (tex && sentences.length >= 5) {
    const titleMatch = /\\title(?:\[[^\]]*\])?\{([^}]{3,300})\}/.exec(tex);
    if (titleMatch) {
      const titleClean = titleMatch[1].replace(/\\[a-zA-Z]+\*?/g, ' ');
      for (const m of titleClean.matchAll(/\p{L}{5,}/gu)) {
        const w = m[0].toLowerCase();
        if (THEME_STOPLIST.has(w) || GENERIC_HEADING_WORDS.has(w)) continue;
        if (!byStem.has(stemOf(w)) && !orphans.some((o) => o.word === w)) {
          orphans.push({ word: m[0], where: 'Title', at: titleMatch.index });
        }
      }
    }
  }
  if (ctx?.sections?.length) {
    for (const sec of ctx.sections) {
      if (sec.level > 2) continue;
      const secSentences = sentences.filter((s) => s.from >= sec.head && s.to <= sec.to);
      if (secSentences.length < 3) continue;
      const secStems = new Set<string>();
      for (const s of secSentences) {
        for (const m of s.words.matchAll(/\p{L}{4,}/gu)) secStems.add(stemOf(m[0].toLowerCase()));
      }
      const cleanTitle = sec.title.replace(/\\[a-zA-Z]+\*?/g, ' ');
      for (const m of cleanTitle.matchAll(/\p{L}{5,}/gu)) {
        const w = m[0].toLowerCase();
        if (THEME_STOPLIST.has(w) || GENERIC_HEADING_WORDS.has(w)) continue;
        if (!secStems.has(stemOf(w)) && !orphans.some((o) => o.word.toLowerCase() === w)) {
          orphans.push({ word: m[0], where: `§${sec.title}`, at: sec.from });
        }
      }
    }
  }
  return { themes, orphans: orphans.slice(0, 6) };
}

function buildTutinoCheck(sentences: Sentence[]): TutinoCheck | null {
  if (sentences.length < 6) return null;
  const opening = sentences.slice(0, 3).map((s, i) => ({ index: i + 1, source: s.source, from: s.from }));
  const closing = sentences.slice(-2).map((s) => ({ source: s.source, from: s.from }));
  const openStems = new Set<string>();
  for (const s of sentences.slice(0, 3)) {
    for (const m of s.words.matchAll(/\p{L}{4,}/gu)) {
      const w = m[0].toLowerCase();
      if (!THEME_STOPLIST.has(w)) openStems.add(stemOf(w));
    }
  }
  const shared = new Set<string>();
  for (const s of sentences.slice(-2)) {
    for (const m of s.words.matchAll(/\p{L}{4,}/gu)) {
      const w = m[0].toLowerCase();
      if (!THEME_STOPLIST.has(w) && openStems.has(stemOf(w))) shared.add(w);
    }
  }
  return { opening, closing, sharedTerms: [...shared].slice(0, 5) };
}

export function readability(
  sentences: Sentence[],
  targetOrAudience: Audience | number = 'Academic',
  ctx?: StructureContext,
): Readability {
  const target = typeof targetOrAudience === 'number' ? targetOrAudience : AUDIENCES[targetOrAudience];
  const skipPassive = target >= AUDIENCES.Academic;
  const minClauseWords = skipPassive ? ACADEMIC_MIN_WORDS : MIN_WORDS;
  let [words, letters, characters, totalClauses] = [0, 0, 0, 0];
  const issues: Issue[] = [];
  const counts = new Map<Sentence, number>();
  let paradeRun: number[] = [];
  const flushParade = () => {
    if (paradeRun.length >= 3 && paradeRun.every((k) => !hasSignal(INSTABILITY_SIGNAL, sentences[k].words))) {
      const s = sentences[paradeRun[2]];
      const opener = LIT_PARADE_OPENER.exec(s.source)?.[0].trimEnd() ?? '';
      const openerLen = opener.length || s.source.length;
      const lead = opener ? opener.search(/\S/) : 0;
      const relFrom = Math.max(0, lead);
      issues.push({
        from: s.from + relFrom,
        to: s.from + openerLen,
        kind: 'weak',
        note: 'Uncontested lit-review parade (use prior studies to build tension/complication)',
        key: `parade:${norm(s.source)}`,
        label: `Lit-review parade: “${shorten(s.source.slice(relFrom, openerLen))}”`,
      });
    }
    paradeRun = [];
  };

  for (let idx = 0; idx < sentences.length; idx++) {
    const sentence = sentences[idx];
    if (LIT_PARADE_OPENER.test(sentence.source)) paradeRun.push(idx);
    else flushParade();

    const count = countWords(sentence.words);
    counts.set(sentence, count);
    const signs = sentence.words.match(/[\p{L}\p{N}]/gu)!.length;
    words += count;
    letters += signs;
    characters += sentence.words.replace(/\ufffc/g, '').replace(/\s+/g, ' ').length;

    const clauses = clauseSpansOf(sentence.words);
    totalClauses += Math.max(1, clauses.filter((c) => countWords(sentence.words.slice(c.from, c.to)) >= 4).length);

    let worst: { span: Range; count: number; signs: number; grade: number } | null = null;
    for (const span of clauses) {
      const cText = sentence.words.slice(span.from, span.to);
      const cCount = countWords(cText);
      const cSigns = cText.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
      if (cCount < minClauseWords || !cSigns) continue;
      const cGrade = ari(cSigns, cCount, 1);
      if (cGrade > target && (!worst || cGrade > worst.grade || (cGrade === worst.grade && cCount > worst.count))) {
        worst = { span, count: cCount, signs: cSigns, grade: cGrade };
      }
    }
    if (worst) {
      const kind = worst.grade > target + VERY_HARD ? 'veryHard' : 'hard';
      const multi = clauses.length > 1;
      const unit = multi ? `${worst.count}-word clause` : `${worst.count} words`;
      const note = `${kind === 'hard' ? 'Difficult' : 'Very difficult'} to read: ${levelOf(worst.grade)}, ${unit}${worst.signs / worst.count > LONG_WORDS ? ', many of them long' : ''}`;
      const spanFrom = multi ? sentence.from + worst.span.from : sentence.from;
      const spanTo = multi ? sentence.from + worst.span.to : sentence.to;
      const spanSource = sentence.source.slice(spanFrom - sentence.from, spanTo - sentence.from);
      issues.push({
        from: spanFrom,
        to: spanTo,
        kind,
        note,
        key: `hard:${norm(spanSource)}`,
        label: `${kind === 'hard' ? 'Difficult' : 'Very difficult'} ${multi ? 'clause' : 'sentence'}: “${shorten(spanSource)}”`,
      });
    }

    const wordingIssues = findWording(sentence.words, skipPassive);
    const simplerRanges = wordingIssues.filter((w) => w.kind === 'simpler');
    const slipIssues = findSlips(sentence.words, skipPassive, simplerRanges);
    const found = [
      ...wordingIssues.filter((w) => w.kind === 'simpler' || !slipIssues.some((s) => w.from < s.to && w.to > s.from)),
      ...slipIssues,
    ];
    if (idx <= 1) {
      const cleanMap: number[] = [];
      let cleanRaw = '';
      for (let ci = 0; ci < sentence.words.length; ci++) {
        if (sentence.words[ci] !== '\ufffc') {
          cleanMap.push(ci);
          cleanRaw += sentence.words[ci];
        }
      }
      const trimDelta = cleanRaw.length - cleanRaw.trimStart().length;
      const cleanOpen = cleanRaw.slice(trimDelta);
      const spanOf = (len: number): Range => ({
        from: trimDelta === 0 ? 0 : (cleanMap[trimDelta] ?? 0),
        to: (cleanMap[trimDelta + len - 1] ?? sentence.words.length - 1) + 1,
      });
      const defMatch = DEFINITION_OPENING.exec(cleanOpen);
      if (defMatch) {
        found.push({ ...spanOf(defMatch[0].length), kind: 'weak', note: 'Definition-first opening (establish value/problem first)' });
      }
      const martiniMatch = MARTINI_GLASS_OPENING.exec(cleanOpen);
      if (martiniMatch) {
        found.push({ ...spanOf(martiniMatch[0].length), kind: 'weak', note: 'Martini-glass generalization opening' });
      }
    }

    const nextWords = sentences[idx + 1]?.words ?? '';
    if (!hasSignal(COST_BENEFIT_SIGNAL, sentence.words) && !hasSignal(COST_BENEFIT_SIGNAL, nextWords)) {
      for (const match of sentence.words.matchAll(BARE_GAP_PATTERN)) {
        found.push({ from: match.index, to: match.index + match[0].length, kind: 'weak', note: 'Bare gap claim (add reader cost/stakes)' });
      }
    }
    for (const issue of found) {
      // A command or a comment in between would be lost, or is what made the space.
      const snippet = sentence.source.slice(issue.from, issue.to);
      const plain = !/[\\%{}~]/.test(snippet);
      if (!plain && issue.kind === 'slip') continue;
      issues.push({
        ...issue,
        fix: plain ? issue.fix : undefined,
        from: sentence.from + issue.from,
        to: sentence.from + issue.to,
        key: spanIssueKey(sentence.source, issue.from, issue.to, issue.kind, issue.note),
        label: `“${norm(snippet)}”: ${issue.note}`,
      });
    }
    issues.push(...findLatexSourceSlips(sentence, idx, sentences, ctx?.tex));
  }
  flushParade();

  checkParagraphCoherenceAndRhythm(groupByParagraph(sentences, ctx?.tex, ctx?.paragraphs), counts, issues);

  let framing: Framing | null = null;
  if (sentences.length >= 4) {
    const opening = sentences.slice(0, Math.min(12, sentences.length));
    const codes: ValueCode[] = [];
    const seen = new Set<string>();
    const collect = (re: RegExp, kind: ValueCode['kind']) => {
      for (const s of opening) {
        for (const m of s.words.matchAll(new RegExp(re.source, 'giu'))) {
          const word = m[0].toLowerCase();
          const at = s.from + m.index;
          if (!seen.has(`${at}`)) {
            seen.add(`${at}`);
            codes.push({ word, kind, at });
          }
        }
      }
    };
    collect(COMMUNITY_SIGNAL, 'community');
    collect(INSTABILITY_SIGNAL, 'tension');
    collect(CONCEPTUAL_STAKES_SIGNAL, 'conceptual');
    collect(PRAGMATIC_STAKES_SIGNAL, 'pragmatic');
    codes.sort((a, b) => a.at - b.at);
    const conceptualCount = codes.filter((c) => c.kind === 'conceptual').length;
    const pragmaticCount = codes.filter((c) => c.kind === 'pragmatic').length;
    framing = {
      communityAt: codes.find((c) => c.kind === 'community')?.at ?? null,
      tensionAt: codes.find((c) => c.kind === 'tension')?.at ?? null,
      stakesAt: codes.find((c) => c.kind === 'conceptual' || c.kind === 'pragmatic')?.at ?? null,
      conceptualCount,
      pragmaticCount,
      codes,
    };
  }

  const { themes, orphans } = extractThemesAndOrphans(sentences, ctx);
  const tutino = buildTutinoCheck(sentences);
  issues.sort((a, b) => a.from - b.from || a.to - b.to);
  return { grade: words ? ari(letters, words, totalClauses || sentences.length) : null, words, letters, characters, issues, framing, themes, orphans, tutino };
}
