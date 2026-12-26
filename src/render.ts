import { h } from './dom.ts';

type Piece = Node | string;

const ITALIC = new Set(['emph', 'textit', 'textsl']);
const BOLD = new Set(['textbf', 'mathbf']);
const CODE = new Set(['texttt', 'code', 'ttt', 'pkg', 'file', 'path', 'url']);
const UNDERLINE = new Set(['underline', 'uline']);
const SMALL_CAPS = new Set(['textsc']);
const HIGHLIGHT = new Set(['hl']);
const PLAIN_WRAP = new Set(['textrm', 'textsf', 'textnormal', 'textup', 'textmd', 'text', 'mbox']);
const QUOTE = new Set(['enquote', 'textquote']);
const SKIP_FIRST_WRAP = new Set(['textcolor', 'colorbox', 'href']);
const SILENT = new Set([
  'label', 'index', 'todo', 'vspace', 'hspace', 'noindent', 'indent', 'centering', 'raggedright',
  'smallskip', 'medskip', 'bigskip', 'hfill', 'vfill', 'xspace', 'protect', 'setlength', 'setcounter',
  'addtocounter', 'thispagestyle', 'pagestyle', 'bibliographystyle', 'bibliography', 'addbibresource',
]);
const FONT_SWITCHES = new Set([
  'tiny', 'scriptsize', 'footnotesize', 'small', 'normalsize', 'large', 'Large', 'LARGE', 'huge', 'Huge',
  'rm', 'sf', 'tt', 'mdseries', 'upshape', 'normalfont', 'rmfamily', 'sffamily', 'color',
]);
const CITE_PAREN = /^(?:(?:paren|super|auto|foot|full)?cite[ps]?|citealp)\*?$/;
const CITE_TEXT = /^(?:citet|textcite|citeauthor|citeyear)\*?$/;
const REF = new Set(['ref', 'eqref', 'pageref', 'subref', 'nameref', 'cref', 'Cref', 'autoref', 'cpageref', 'vref']);

const MATH_SYMBOLS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε', zeta: 'ζ', eta: 'η',
  theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π',
  rho: 'ρ', varrho: 'ϱ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ', phi: 'ϕ', varphi: 'φ',
  chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ',
  Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  times: ' × ', cdot: ' · ', cdots: '⋯', ldots: '…', dots: '…', div: ' ÷ ', pm: '±', mp: '∓',
  leq: ' ≤ ', le: ' ≤ ', geq: ' ≥ ', ge: ' ≥ ', neq: ' ≠ ', ne: ' ≠ ', approx: ' ≈ ', sim: ' ∼ ',
  simeq: ' ≃ ', equiv: ' ≡ ', propto: ' ∝ ', ll: ' ≪ ', gg: ' ≫ ',
  in: ' ∈ ', notin: ' ∉ ', subset: ' ⊂ ', subseteq: ' ⊆ ', supset: ' ⊃ ', supseteq: ' ⊇ ',
  cup: ' ∪ ', cap: ' ∩ ', setminus: ' ∖ ', emptyset: '∅', varnothing: '∅',
  forall: '∀', exists: '∃', neg: '¬', land: ' ∧ ', lor: ' ∨ ',
  nabla: '∇', partial: '∂', infty: '∞', ell: 'ℓ', degree: '°', circ: '∘',
  to: ' → ', rightarrow: ' → ', leftarrow: ' ← ', leftrightarrow: ' ↔ ',
  Rightarrow: ' ⇒ ', Leftarrow: ' ⇐ ', Leftrightarrow: ' ⇔ ', mapsto: ' ↦ ',
  sum: '∑', prod: '∏', int: '∫', mid: ' | ', parallel: ' ∥ ', perp: ' ⊥ ',
  langle: '⟨', rangle: '⟩', lceil: '⌈', rceil: '⌉', lfloor: '⌊', rfloor: '⌋',
  quad: ' ', qquad: '  ',
};

const UPRIGHT_MATH = new Set(['mathrm', 'textrm', 'text', 'operatorname', 'mathsf', 'mathtt']);
const MATH_OPERATORS = new Set([
  'min', 'max', 'argmin', 'argmax', 'sup', 'inf', 'lim', 'limsup', 'liminf',
  'log', 'ln', 'lg', 'exp', 'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
  'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'det', 'dim', 'ker', 'deg', 'gcd', 'Pr', 'Var', 'Cov',
]);

/** Finds the index after the matching `]` or `}` starting at `at`, or `at` if unclosed. */
function closeGroup(src: string, at: number): number {
  const open = src[at];
  const close = open === '[' ? ']' : open === '{' ? '}' : '';
  if (!close) return at;
  let depth = 0;
  for (let i = at; i < src.length; i++) {
    if (src[i] === '\\') i++;
    else if (src[i] === open) depth++;
    else if (src[i] === close && --depth === 0) return i + 1;
  }
  return at;
}

function unescapeCode(raw: string): string {
  return raw.replace(/\\([%&#$_{}~^\\])/g, '$1').replace(/\s+/g, ' ');
}

function pushText(out: Piece[], text: string) {
  if (!text) return;
  const last = out.at(-1);
  if (typeof last === 'string') out[out.length - 1] = last + text;
  else out.push(text);
}

function pushOut(out: Piece[], node: Node) {
  out.push(node);
}

function readMathAtom(math: string, at: number): { nodes: Piece[]; next: number } {
  while (at < math.length && math[at] === ' ') at++;
  if (at >= math.length) return { nodes: [], next: at };
  if (math[at] === '{') {
    const end = closeGroup(math, at);
    if (end > at) return { nodes: parseMath(math.slice(at + 1, end - 1)), next: end };
  }
  if (math[at] === '\\') {
    const cmd = /^\\([a-zA-Z]+)/.exec(math.slice(at));
    if (cmd) {
      const after = at + cmd[0].length;
      if (math[after] === '{') {
        const end = closeGroup(math, after);
        if (end > after) return { nodes: parseMath(math.slice(at, end)), next: end };
      }
      if (MATH_OPERATORS.has(cmd[1])) return { nodes: [h('span', { className: 'upright' }, cmd[1])], next: after };
      return { nodes: [MATH_SYMBOLS[cmd[1]]?.trim() ?? cmd[1]], next: after };
    }
    if (at + 1 < math.length) return { nodes: [math[at + 1]], next: at + 2 };
  }
  return { nodes: [math[at] === '-' ? '−' : math[at]], next: at + 1 };
}

function parseMath(math: string): Piece[] {
  const out: Piece[] = [];
  let i = 0;
  while (i < math.length) {
    const ch = math[i];
    if (ch === '%') {
      const nl = math.indexOf('\n', i);
      i = nl < 0 ? math.length : nl + 1;
    } else if (ch === '{') {
      const end = closeGroup(math, i);
      if (end > i) {
        out.push(...parseMath(math.slice(i + 1, end - 1)));
        i = end;
      } else i++;
    } else if (ch === '^' || ch === '_') {
      if (ch === '^' && (math.startsWith('^\\circ', i) || math.startsWith('^{\\circ}', i))) {
        pushText(out, '°');
        i += math.startsWith('^{\\circ}', i) ? 8 : 6;
        continue;
      }
      const { nodes, next } = readMathAtom(math, i + 1);
      if (nodes.length) out.push(h(ch === '^' ? 'sup' : 'sub', {}, ...nodes));
      i = next;
    } else if (ch === '\\') {
      const cmd = /^\\([a-zA-Z]+)/.exec(math.slice(i));
      if (cmd) {
        const name = cmd[1];
        let cursor = i + cmd[0].length;
        if ((name === 'left' || name === 'right' || name === 'bigl' || name === 'bigr' || name === 'Bigl' || name === 'Bigr')) {
          if (math[cursor] === '.') cursor++;
          i = cursor;
          continue;
        }
        if (name === 'frac' || name === 'tfrac' || name === 'dfrac') {
          const aEnd = math[cursor] === '{' ? closeGroup(math, cursor) : cursor;
          const bEnd = aEnd > cursor && math[aEnd] === '{' ? closeGroup(math, aEnd) : aEnd;
          if (bEnd > aEnd) {
            out.push(...parseMath(math.slice(cursor + 1, aEnd - 1)));
            pushText(out, '/');
            out.push(...parseMath(math.slice(aEnd + 1, bEnd - 1)));
            i = bEnd;
            continue;
          }
        }
        if (name === 'sqrt') {
          if (math[cursor] === '[') cursor = closeGroup(math, cursor);
          if (math[cursor] === '{') {
            const end = closeGroup(math, cursor);
            if (end > cursor) {
              pushText(out, '√');
              out.push(...parseMath(math.slice(cursor + 1, end - 1)));
              i = end;
              continue;
            }
          }
        }
        if (math[cursor] === '{') {
          const end = closeGroup(math, cursor);
          if (end > cursor) {
            const inner = math.slice(cursor + 1, end - 1);
            if (UPRIGHT_MATH.has(name)) out.push(h('span', { className: 'upright' }, ...parseMath(inner)));
            else if (name === 'mathbf' || name === 'bm' || name === 'boldsymbol') out.push(h('strong', {}, ...parseMath(inner)));
            else out.push(...parseMath(inner));
            i = end;
            continue;
          }
        }
        if (MATH_OPERATORS.has(name)) pushOut(out, h('span', { className: 'upright' }, name));
        else if (name in MATH_SYMBOLS) pushText(out, MATH_SYMBOLS[name]);
        else pushText(out, name);
        i = cursor;
      } else {
        const next = math[i + 1] ?? '';
        if (next === ',' || next === ';' || next === ':' || next === ' ') pushText(out, '\u00a0');
        else if (next === '!') {
          // negative thin space: emit nothing
        } else if (next) pushText(out, next);
        i += 2;
      }
    } else if (ch === '~') {
      pushText(out, '\u00a0');
      i++;
    } else if (/\s/.test(ch)) {
      pushText(out, ' ');
      i++;
    } else if (math.startsWith('--', i)) {
      pushText(out, '–');
      i += 2;
    } else if (ch === '-') {
      pushText(out, '−');
      i++;
    } else {
      pushText(out, ch);
      i++;
    }
  }
  return out.map((piece) => (typeof piece === 'string' ? piece.replace(/ {2,}/g, ' ') : piece));
}

function stripComments(src: string): string {
  let out = '';
  for (let i = 0; i < src.length; i++) {
    if (src[i] === '\\' && i + 1 < src.length) {
      out += src.slice(i, i + 2);
      i++;
    } else if (src[i] === '%') {
      const nl = src.indexOf('\n', i);
      if (nl < 0) break;
      i = nl + 1;
      while (i < src.length && (src[i] === ' ' || src[i] === '\t')) i++;
      i--;
    } else out += src[i];
  }
  return out;
}

const CREF_PREFIX: Record<string, [string, string]> = {
  sec: ['§', '§'],
  subsec: ['§', '§'],
  ch: ['ch.\u00a0', 'Ch.\u00a0'],
  chap: ['ch.\u00a0', 'Ch.\u00a0'],
  app: ['app.\u00a0', 'App.\u00a0'],
  fig: ['fig.\u00a0', 'Fig.\u00a0'],
  tab: ['tab.\u00a0', 'Tab.\u00a0'],
  eq: ['eq.\u00a0', 'Eq.\u00a0'],
  alg: ['alg.\u00a0', 'Alg.\u00a0'],
  thm: ['thm.\u00a0', 'Thm.\u00a0'],
  lem: ['lem.\u00a0', 'Lem.\u00a0'],
};

function formatRef(name: string, raw: string): string {
  const clean = raw.replace(/\s+/g, '');
  if (name === 'eqref') return `(${clean})`;
  if (name === 'cref' || name === 'Cref' || name === 'autoref') {
    const cap = name === 'Cref' || name === 'autoref' ? 1 : 0;
    return clean
      .split(',')
      .map((item) => {
        const colon = item.indexOf(':');
        if (colon < 0) return item;
        const prefix = CREF_PREFIX[item.slice(0, colon).toLowerCase()];
        const rest = item.slice(colon + 1);
        if (!prefix) return item;
        return item.slice(0, colon).toLowerCase() === 'eq' ? `${prefix[cap]}(${rest})` : `${prefix[cap]}${rest}`;
      })
      .join(', ');
  }
  return `[${clean}]`;
}

const INLINE_ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'];
const REF_BEFORE_PAREN = /\b(?:eqs?|equations?|figs?|figures?|tabs?|tables?|secs?|sections?|models?|cases?|steps?|items?|in|from|between|and|or|of)\s*$/i;

interface InlineListSplit {
  intro: string;
  items: { marker: string; body: string }[];
}

/** Detects top-level inline enumerations such as `: (1) first...; (2) second...; and (3) third...`. */
function splitInlineList(src: string): InlineListSplit | null {
  const candidates: { from: number; to: number; token: string }[] = [];
  let braceDepth = 0;
  let inMath = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === '$') inMath = !inMath;
    else if (!inMath && ch === '{') braceDepth++;
    else if (!inMath && ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (!inMath && braceDepth === 0 && ch === '(') {
      const m = /^\(([1-9]\d?|[a-z]|(?:i{1,3}|iv|vi{0,3}|ix|x))\)(?=[\s~])/i.exec(src.slice(i));
      if (!m) continue;
      const before = src.slice(Math.max(0, i - 25), i);
      if (i > 0 && !/[\s~:;—–-]$/.test(before)) continue;
      candidates.push({ from: i, to: i + m[0].length, token: m[1] });
    }
  }
  if (candidates.length < 2) return null;

  for (let startIdx = 0; startIdx < candidates.length - 1; startIdx++) {
    const first = candidates[startIdx];
    const beforeFirst = src.slice(0, first.from);
    if (!/:\s*$/.test(beforeFirst) && REF_BEFORE_PAREN.test(beforeFirst)) continue;
    const mode = first.token === '1' ? 'num' : first.token === 'i' ? 'roman' : first.token === 'a' ? 'alpha' : first.token === 'A' ? 'ALPHA' : null;
    if (!mode) continue;
    const expected = (n: number) =>
      mode === 'num' ? String(n) : mode === 'roman' ? INLINE_ROMAN[n - 1] : mode === 'alpha' ? String.fromCharCode(96 + n) : String.fromCharCode(64 + n);

    const matched = [first];
    let want = 2;
    for (let j = startIdx + 1; j < candidates.length; j++) {
      if (candidates[j].token === expected(want)) {
        // An inline list item has real prose (>= 2 words), not "(1) and (2)".
        const prevBody = src.slice(matched.at(-1)!.to, candidates[j].from).trim();
        if ((prevBody.match(/[\p{L}\p{N}]{2,}/gu)?.length ?? 0) < 2) break;
        matched.push(candidates[j]);
        want++;
      }
    }
    // If `(i)` was matched by `roman` and next is `(j)`, retry as `alpha` if `i` isn't followed by `ii`.
    if (matched.length >= 2) {
      const lastBody = src.slice(matched.at(-1)!.to).trim();
      if ((lastBody.match(/[\p{L}\p{N}]{2,}/gu)?.length ?? 0) < 2) continue;
      return {
        intro: src.slice(0, matched[0].from).trimEnd(),
        items: matched.map((m, idx) => ({
          marker: `(${m.token})`,
          body: src.slice(m.to, matched[idx + 1]?.from ?? src.length).trim(),
        })),
      };
    }
  }
  return null;
}

/** Converts inline LaTeX prose (`\emph`, `\textbf`, `\code`, `\cref`, `\cite`, `$...$`, inline `(1) ... (2) ...` lists) into safe DOM nodes. */
export function renderLatex(source: string, allowInlineList = true): Piece[] {
  const src = stripComments(source);
  if (allowInlineList) {
    const list = splitInlineList(src);
    if (list) {
      const nodes: Piece[] = list.intro ? [...renderLatex(list.intro, false), ' '] : [];
      nodes.push(
        h(
          'span',
          { className: 'inline-list' },
          ...list.items.flatMap((item, idx) => [
            idx > 0 ? ' ' : '',
            h('span', { className: 'inline-item' }, h('span', { className: 'list-mark' }, item.marker), ' ', h('span', {}, ...renderLatex(item.body, false))),
          ]),
        ),
      );
      return nodes;
    }
  }
  const out: Piece[] = [];
  let i = 0;

  while (i < src.length) {
    const ch = src[i];
    if (ch === '$') {
      if (src[i + 1] === '$') {
        const end = src.indexOf('$$', i + 2);
        const body = end < 0 ? src.slice(i + 2) : src.slice(i + 2, end);
        out.push(h('span', { className: 'math' }, ...parseMath(body)));
        i = end < 0 ? src.length : end + 2;
      } else {
        let end = i + 1;
        while (end < src.length && src[end] !== '$') {
          if (src[end] === '\\') end++;
          end++;
        }
        const body = src.slice(i + 1, end);
        out.push(h('span', { className: 'math' }, ...parseMath(body)));
        i = Math.min(src.length, end + 1);
      }
    } else if (ch === '\\') {
      if (src.startsWith('\\(', i) || src.startsWith('\\[', i)) {
        const close = src[i + 1] === '(' ? '\\)' : '\\]';
        const end = src.indexOf(close, i + 2);
        const body = end < 0 ? src.slice(i + 2) : src.slice(i + 2, end);
        out.push(h('span', { className: 'math' }, ...parseMath(body)));
        i = end < 0 ? src.length : end + 2;
        continue;
      }
      const word = /^\\([a-zA-Z]+)\*?/.exec(src.slice(i));
      if (!word) {
        const next = src[i + 1] ?? '';
        if ('%&#$_{}'.includes(next)) pushText(out, next);
        else if (next === ',' || next === ';' || next === ':') pushText(out, '\u2009');
        else if (next === '!') {
          // ignore negative thin space
        } else if (next === '-' || next === '/') pushText(out, next === '/' ? '/' : '');
        else pushText(out, ' ');
        i += 2;
        continue;
      }
      const name = word[1];
      let cursor = i + word[0].length;
      if (name === 'verb' || name === 'lstinline') {
        const delim = src[cursor];
        if (delim === '{') {
          const end = closeGroup(src, cursor);
          out.push(h('code', {}, src.slice(cursor + 1, Math.max(cursor + 1, end - 1))));
          i = end > cursor ? end : cursor;
        } else if (delim) {
          const end = src.indexOf(delim, cursor + 1);
          out.push(h('code', {}, end < 0 ? src.slice(cursor + 1) : src.slice(cursor + 1, end)));
          i = end < 0 ? src.length : end + 1;
        } else i = cursor;
        continue;
      }

      const opts: string[] = [];
      while (src[cursor] === '[') {
        const end = closeGroup(src, cursor);
        if (end === cursor) break;
        opts.push(src.slice(cursor + 1, end - 1));
        cursor = end;
      }

      if (SILENT.has(name)) {
        while (src[cursor] === '{' || src[cursor] === '[') {
          const end = closeGroup(src, cursor);
          if (end === cursor) break;
          cursor = end;
        }
        i = cursor;
        continue;
      }
      if (FONT_SWITCHES.has(name)) {
        if (name === 'color' && src[cursor] === '{') cursor = closeGroup(src, cursor);
        while (src[cursor] === ' ') cursor++;
        i = cursor;
        continue;
      }
      if (name === 'quad' || name === 'qquad' || name === 'newline' || name === 'linebreak' || name === 'par') {
        pushText(out, ' ');
        i = cursor;
        continue;
      }
      if (name === 'slash') {
        pushText(out, '/');
        i = cursor;
        continue;
      }
      if (name === 'LaTeX' || name === 'TeX') {
        pushText(out, name);
        if (src.startsWith('{}', cursor)) cursor += 2;
        i = cursor;
        continue;
      }

      if (SKIP_FIRST_WRAP.has(name) && src[cursor] === '{') {
        const firstEnd = closeGroup(src, cursor);
        if (firstEnd > cursor && src[firstEnd] === '{') {
          const secondEnd = closeGroup(src, firstEnd);
          if (secondEnd > firstEnd) {
            out.push(...renderLatex(src.slice(firstEnd + 1, secondEnd - 1)));
            i = secondEnd;
            continue;
          }
        }
      }

      if (src[cursor] === '{') {
        const end = closeGroup(src, cursor);
        if (end > cursor) {
          const arg = src.slice(cursor + 1, end - 1);
          if (ITALIC.has(name)) out.push(h('em', {}, ...renderLatex(arg)));
          else if (BOLD.has(name)) out.push(h('strong', {}, ...renderLatex(arg)));
          else if (CODE.has(name)) out.push(h('code', {}, unescapeCode(arg)));
          else if (UNDERLINE.has(name)) out.push(h('u', {}, ...renderLatex(arg)));
          else if (SMALL_CAPS.has(name)) out.push(h('span', { className: 'sc' }, ...renderLatex(arg)));
          else if (HIGHLIGHT.has(name)) out.push(h('mark', {}, ...renderLatex(arg)));
          else if (QUOTE.has(name)) out.push('“', ...renderLatex(arg), '”');
          else if (PLAIN_WRAP.has(name)) out.push(...renderLatex(arg));
          else if (REF.has(name)) {
            out.push(h('span', { className: 'chip ref' }, formatRef(name, arg)));
          } else if (CITE_TEXT.test(name)) {
            out.push(h('span', { className: 'chip cite' }, arg.replace(/\s*,\s*/g, ', ')));
          } else if (CITE_PAREN.test(name) || name === 'nocite') {
            if (name !== 'nocite') {
              const keys = arg.replace(/\s*,\s*/g, ', ');
              const prefix = opts.length === 2 && opts[0] ? `${ plainText(opts[0]) } ` : '';
              const suffix = opts.at(-1) ? `, ${ plainText(opts.at(-1)!) }` : '';
              out.push(h('span', { className: 'chip cite' }, `[${prefix}${keys}${suffix}]`));
            }
          } else if (name === 'footnote' || name === 'footnotetext' || name === 'thanks') {
            out.push(h('span', { className: 'chip note', title: plainText(arg) }, '[*]'));
          } else {
            // Unknown inline macro (e.g. \dataset{...}, \rev{...}): show its contents cleanly.
            out.push(...renderLatex(arg));
          }
          i = end;
          continue;
        }
      }
      if (name === 'footnotemark') {
        out.push(h('span', { className: 'chip note' }, '[*]'));
        i = cursor;
        continue;
      }
      i = cursor;
    } else if (ch === '{') {
      const end = closeGroup(src, i);
      if (end > i) {
        const inner = src.slice(i + 1, end - 1);
        const sw = /^\s*\\(em|it|itshape|bf|bfseries|tt|ttfamily|sc|scshape)\b\s*/.exec(inner);
        if (sw) {
          const rest = inner.slice(sw[0].length);
          const kind = sw[1];
          if (kind.startsWith('em') || kind.startsWith('it')) out.push(h('em', {}, ...renderLatex(rest)));
          else if (kind.startsWith('bf')) out.push(h('strong', {}, ...renderLatex(rest)));
          else if (kind.startsWith('tt')) out.push(h('code', {}, unescapeCode(rest)));
          else out.push(h('span', { className: 'sc' }, ...renderLatex(rest)));
        } else {
          out.push(...renderLatex(inner));
        }
        i = end;
      } else i++;
    } else if (ch === '}') {
      i++;
    } else if (src.startsWith('---', i)) {
      pushText(out, '—');
      i += 3;
    } else if (src.startsWith('--', i)) {
      pushText(out, '–');
      i += 2;
    } else if (src.startsWith('``', i)) {
      pushText(out, '“');
      i += 2;
    } else if (src.startsWith("''", i)) {
      pushText(out, '”');
      i += 2;
    } else if (ch === '~' || /\s/.test(ch)) {
      const ws = /^[~\s]+/.exec(src.slice(i))![0];
      pushText(out, ' ');
      i += ws.length;
    } else {
      pushText(out, ch);
      i++;
    }
  }
  // Never leave a loose space before punctuation right after a citation or reference chip.
  for (let k = 1; k < out.length; k++) {
    const prev = out[k - 1];
    const cur = out[k];
    if (prev instanceof HTMLElement && prev.classList.contains('chip') && typeof cur === 'string') {
      out[k] = cur.replace(/^[ \t\u00a0]+(?=[,.;:!?\])])/, '');
    }
  }
  return out.filter((piece) => piece !== '');
}

/** Plain rendered text for tooltips and test assertions. */
export function plainText(source: string): string {
  return renderLatex(source)
    .map((node) => (typeof node === 'string' ? node : node.textContent ?? ''))
    .join('')
    .replace(/ {2,}/g, ' ')
    .trim();
}
