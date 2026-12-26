import assert from 'node:assert/strict';
import { test } from 'node:test';
import { paragraphsOf, sectionsOf, sentencesOf } from '../src/latex.ts';
import { addSection, fits, moveApart, moveInto, moveParagraph, moveSection, moveSentence, stepParagraph, stepSection, stepSentence, type Move } from '../src/moves.ts';

function apply(tex: string, move: Move | null): string {
  assert.ok(move);
  let out = tex;
  // From the back, so that the places in front stay right. At one place, what is taken out goes first.
  for (const c of [...move.changes].sort((a, b) => b.from - a.from || (b.to ?? b.from) - (a.to ?? a.from))) out = out.slice(0, c.from) + (c.insert ?? '') + out.slice(c.to ?? c.from);
  return out;
}
const sentence = (tex: string, words: string) => sentencesOf(tex).find((s) => s.source.startsWith(words))!;
const put = (tex: string, a: string, b: string, after: boolean) => {
  const all = sentencesOf(tex);
  const [x, y] = [a, b].map((words) => all.find((s) => s.source.startsWith(words))!);
  return moveSentence(tex, all, x, y, after);
};
const paragraph = (tex: string, words: string) => paragraphsOf(tex).find((p) => tex.slice(p.from, p.to).startsWith(words))!;
const stepIn = (tex: string, words: string, by: 1 | -1) => {
  const sentences = sentencesOf(tex);
  const move = stepSentence(tex, sentences, paragraphsOf(tex), sentences.find((s) => s.source.startsWith(words))!, by);
  if (move) assert.ok(apply(tex, move).slice(move.start).startsWith(words), 'the start is where the text went');
  return move && apply(tex, move);
};
const stepPart = (tex: string, words: string, by: 1 | -1) => {
  const paragraphs = paragraphsOf(tex);
  const move = stepParagraph(tex, paragraphs, paragraphs.find((p) => tex.slice(p.from, p.to).startsWith(words))!, by);
  if (move) assert.ok(apply(tex, move).slice(move.start).startsWith(words), 'the start is where the text went');
  return move && apply(tex, move);
};

test('a sentence moves one place, and on into the next paragraph', () => {
  const tex = 'One is. Two is.\nThree is.\n\nFour is. Five is.\n';
  assert.equal(stepIn(tex, 'One', 1), 'Two is. One is.\nThree is.\n\nFour is. Five is.\n');
  assert.equal(stepIn(tex, 'Three', -1), 'One is. Three is. Two is.\n\nFour is. Five is.\n');
  assert.equal(stepIn(tex, 'Three', 1), 'One is. Two is.\n\nThree is. Four is. Five is.\n');
  assert.equal(stepIn(tex, 'Four', -1), 'One is. Two is.\nThree is. Four is.\n\nFive is.\n');
  assert.equal(stepIn(tex, 'One', -1), null);
  assert.equal(stepIn(tex, 'Five', 1), null);
});

test('sentences with lines of their own keep them', () => {
  const tex = 'One is.\nTwo is\n  long.\nThree is. % why\n\n  Four is.\n  Five is.\n\nSix is. Seven is.';
  assert.equal(stepIn('One is.\nTwo is.\nThree is.', 'Two', -1), 'Two is.\nOne is.\nThree is.');
  assert.equal(stepIn('One is.\nTwo is.\nThree is.', 'Two', 1), 'One is.\nThree is.\nTwo is.');
  assert.equal(stepIn('One is.\nTwo is.\n\nThree is.\n', 'One', 1), 'Two is.\nOne is.\n\nThree is.\n');
  assert.equal(stepIn(tex, 'Two', 1), tex.replace('Two is\n  long.\nThree is. % why', 'Three is. % why\nTwo is\n  long.'));
  assert.equal(stepIn(tex, 'Four', -1), tex.replace('% why\n\n  Four is.\n  Five', '% why\nFour is.\n\n  Five'));
  assert.equal(apply(tex, put(tex, 'Seven', 'Four', true)), tex.replace('Four is.\n', 'Four is.\n  Seven is.\n').replace('Six is. Seven is.', 'Six is.'));
  assert.equal(apply(tex, put(tex, 'One', 'Six', true)), tex.replace('One is.\n', '').replace('Six is. ', 'Six is. One is. '));
});

test('a sentence never ends up in a comment', () => {
  const tex = 'One is. % why\nTwo is.} Three is.';
  assert.equal(apply(tex, put(tex, 'One', 'Three', true)), '% why\nTwo is.} Three is. One is.');
  const last = '\\emph{Zero is. % why\nTwo is}.\n\nThree is.';
  assert.ok(sentencesOf(apply(last, put(last, 'Three', '\\emph', false))).length >= 2);
  const end = 'One is. % why\nTwo is.\n\nThree is.';
  assert.equal(apply(end, put(end, 'Two', 'Three', true)), 'One is. % why\n\n\nThree is.\nTwo is.');
});

test('a sentence is not moved to where it is', () => {
  const tex = 'One is. Two is.';
  assert.equal(put(tex, 'One', 'Two', false), null);
  assert.equal(put(tex, 'Two', 'One', true), null);
  assert.equal(put(tex, 'Two', 'Two', true), null);
});

const PAPER = String.raw`\section{First}
\label{a}
Alpha is
\begin{equation} a. b \end{equation}
where b is.

\noindent Beta is.
\section{Second}
Gamma is.
\begin{itemize}
  \item Delta is.

  More is.
  \item[x] Epsilon is.
  \begin{itemize}
    \item Zeta is.
  \end{itemize}
\end{itemize}
\begin{figure}\caption{Eta is.}\end{figure}
{\small Theta is.

Iota is.}
`;

test('finds what can move as a whole', () => {
  assert.deepEqual(paragraphsOf(PAPER).map((p) => PAPER.slice(p.from, p.to).replace(/\s+/g, ' ')), [
    String.raw`Alpha is \begin{equation} a. b \end{equation} where b is.`,
    String.raw`\noindent Beta is.`,
    'Gamma is.',
    String.raw`\item Delta is. More is.`,
    String.raw`\item[x] Epsilon is. \begin{itemize} \item Zeta is. \end{itemize}`,
    String.raw`\item Zeta is.`,
  ]);
});

test('a paragraph moves with its formula, also past a heading', () => {
  assert.match(stepPart(PAPER, 'Alpha', 1)!, /^\\section\{First\}\n\\label\{a\}\n\\noindent Beta is\.\n\nAlpha is\n\\begin\{equation\} a\. b \\end\{equation\}\nwhere b is\.\n\\section\{Second\}/);
  assert.match(stepPart(PAPER, '\\noindent', 1)!, /where b is\.\n\n\\section\{Second\}\n\\noindent Beta is\.\n\nGamma is\.\n/);
  assert.match(stepPart(PAPER, 'Gamma', -1)!, /Beta is\.\n\nGamma is\.\n\\section\{Second\}\n\\begin\{itemize\}/);
});

test('list items stay in their list', () => {
  assert.match(stepPart(PAPER, '\\item Delta', 1)!, /\\begin\{itemize\}\n  \\item\[x\] Epsilon is\.\n  \\begin\{itemize\}\n    \\item Zeta is\.\n  \\end\{itemize\}\n  \\item Delta is\.\n\n  More is\.\n\\end\{itemize\}/);
  assert.equal(stepPart(PAPER, '\\item Zeta', -1), null);
  assert.equal(fits(paragraph(PAPER, 'Gamma'), paragraph(PAPER, '\\item Delta')), false);
  assert.equal(moveParagraph(PAPER, paragraph(PAPER, '\\item Delta'), paragraph(PAPER, 'Gamma'), true), null);
});

test('a sentence with a pinned % alt comment takes its comment along when moved', () => {
  const tex = 'One is.\n% alt: Second choice.\nTwo is.\nThree is.';
  assert.equal(stepIn(tex, 'Two', 1), 'One is.\nThree is.\n% alt: Second choice.\nTwo is.');
  assert.equal(stepIn('One is.\n% alt: Second choice.\nTwo is.\nThree is.', 'Two', -1), '% alt: Second choice.\nTwo is.\nOne is.\nThree is.');
});

test('moves lose and add no words', () => {
  const words = (tex: string) => tex.split(/\s+/).filter(Boolean).sort().join(' ');
  const sentences = sentencesOf(PAPER);
  const paragraphs = paragraphsOf(PAPER);
  for (const after of [true, false]) {
    for (const a of sentences) for (const b of sentences) {
      const move = moveSentence(PAPER, sentences, a, b, after);
      if (move) assert.equal(words(apply(PAPER, move).replace(/[{}]/g, ' ')), words(PAPER.replace(/[{}]/g, ' ')));
    }
    for (const a of paragraphs) for (const b of paragraphs) {
      const move = moveParagraph(PAPER, a, b, after);
      if (move) assert.equal(words(apply(PAPER, move)), words(PAPER));
    }
  }
});

const BOOK = String.raw`\documentclass{article}
\newcommand{\x}{\section{No}}
\begin{document}
Opening is.

% ------
% First
\section{First} \label{a}
Alpha is.
\subsection{One}
Beta is.
\subsection*[short]{Two \emph{b}}
% \section{Hidden}
\begin{verbatim}
\section{Code}
\end{verbatim}
\section{Second}

\section{Third}
Gamma is.
\bibliography{refs}
\end{document}
`;
const called = (title: string) => sectionsOf(BOOK).find((s) => s.title.startsWith(title))!;

test('finds the sections with everything in them', () => {
  assert.deepEqual(sectionsOf(BOOK).map((s) => [s.title, s.level]), [['First', 2], ['One', 3], [String.raw`Two \emph{b}`, 3], ['Second', 2], ['Third', 2]]);
  assert.ok(BOOK.slice(called('First').from).startsWith('% ------'));
  assert.ok(BOOK.slice(0, called('First').head).endsWith('\\label{a}'));
  assert.equal(BOOK.slice(called('Third').from, called('Third').to), '\\section{Third}\nGamma is.\n');
  const inside = '\\begin{multicols}{2}\n\\section{A}\nA is.\n\\end{multicols}\nB is.';
  assert.equal(inside.slice(sectionsOf(inside)[0].from, sectionsOf(inside)[0].to), '\\section{A}\nA is.\n');
});

test('a heading in the middle of a line begins there', () => {
  assert.equal(sectionsOf('One is. \\section{A} Two is.')[0].from, 8);
});

test('a section moves with its subsections, and stays in front of the references', () => {
  const down = apply(BOOK, moveSection(BOOK, called('First'), called('Third'), true));
  assert.match(down, /Opening is\.\n\n\\section\{Second\}\n\n\\section\{Third\}\nGamma is\.\n\n% ------\n% First\n\\section\{First\}[^]*\\end\{verbatim\}\n\n\\bibliography/);
  const up = stepSection(BOOK, sectionsOf(BOOK), called('Third'), -1)!;
  assert.ok(apply(BOOK, up).slice(up.start).startsWith('\\section{Third}\nGamma is.\n\n\\section{Second}'));
  const first = moveSection(BOOK, called('First'), called('Third'), true)!;
  assert.ok(down.slice(first.start).startsWith('\\section{First}'));
  assert.equal(moveSection(BOOK, called('One'), called('Third'), true), null);
  assert.equal(moveSection(BOOK, called('Second'), called('First'), true), null);
});

test('paragraphs and sentences go into a section, and a sentence can stand alone', () => {
  const [sentences, paragraphs, sections] = [sentencesOf(BOOK), paragraphsOf(BOOK), sectionsOf(BOOK)];
  const gamma = paragraphs.find((p) => BOOK.startsWith('Gamma', p.from))!;
  assert.match(apply(BOOK, moveInto(BOOK, gamma, called('Second'), sections, paragraphs)), /\\section\{Second\}\n\nGamma is\.\n\n\\section\{Third\}\n\\bib/);
  assert.match(apply(BOOK, moveInto(BOOK, gamma, called('First'), sections, paragraphs)), /Alpha is\.\n\nGamma is\.\n\\subsection\{One\}/);
  assert.match(apply(BOOK, moveInto(BOOK, sentences[0], called('Second'), sections, paragraphs)), /\\section\{Second\}\n\nOpening is\.\n/);
  const tex = 'One is. Two is.\n\nThree is.';
  assert.equal(apply(tex, moveApart(tex, sentence(tex, 'One'), paragraph(tex, 'Three'), false)), 'Two is.\n\nOne is.\n\nThree is.');
});

test('a new section goes behind the last one', () => {
  assert.match(apply(BOOK, addSection(BOOK, sectionsOf(BOOK), 'Cost & time')), /Gamma is\.\n\n\\section\{Cost \\& time\}\n\n\\bibliography/);
  assert.equal(apply('One is.', addSection('One is.', [], 'New')), 'One is.\n\n\\section{New}\n\n');
});
