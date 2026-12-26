import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { paragraphsOf, pinnedAltsOf, readable, sectionsOf, sentencesOf } from '../src/latex.ts';
import { levelOf, readability, subjectRange } from '../src/readability.ts';
import { follow, settle, syncPinned, type Versions } from '../src/versions.ts';

const sources = (tex: string) => sentencesOf(tex).map((s) => s.source);

test('reads only the sentences of a paper', () => {
  const tex = String.raw`\documentclass{article}
\newcommand{\x}{Not this. Nor this.}
\begin{document}
\section{A heading. With a stop}
\label{sec:a}
Rivers matter~\cite{smith}. They cool cities
in summer.% a comment. Not read.
As Fig.~\ref{fig:a} shows, $T_a. B$ falls.\footnote{A note. Longer.} \citet{jones} agree.

\begin{equation}
  a = b. C
\end{equation}
where \emph{one thing. Another thing} is true, i.e. so.
\begin{itemize}
  \item First point here.
  \item[x] Second point: 5\% less.
\end{itemize}
\begin{figure}\includegraphics{a}\caption{A river. In summer.}\end{figure}
\begin{table}[H]\centering\caption{Multi-seed sensitivity.}\begin{tabular}{cc}1 & 2\end{tabular}\end{table}
\begin{theorem}Every bounded sequence has a convergent subsequence.\end{theorem}
\end{document}
Nothing here.`;
  assert.deepEqual(sources(tex), [
    String.raw`Rivers matter~\cite{smith}.`,
    'They cool cities\nin summer.',
    String.raw`As Fig.~\ref{fig:a} shows, $T_a. B$ falls.\footnote{A note. Longer.}`,
    String.raw`\citet{jones} agree.`,
    String.raw`where \emph{one thing. Another thing} is true, i.e. so.`,
    'First point here.',
    String.raw`Second point: 5\% less.`,
  ]);
});

test('disables BibTeX, style files, captions and starred floats', () => {
  assert.deepEqual(sources('@article{smith2024,\n  title = {Rivers matter in summer.},\n  author = {Smith, Jane}\n}'), []);
  assert.deepEqual(sources('\\ProvidesPackage{mymacros}\n% Package helper. Another sentence.\n\\newcommand{\\foo}{Bar is here.}'), []);
  assert.deepEqual(sources('\\documentclass{article}\n\\usepackage{graphicx}\n% Preamble only.'), []);
  assert.deepEqual(sources('Before float.\n\\begin{table*}[t]\n\\caption{Table caption sentence. Second caption sentence.}\n\\end{table*}\n\\captionof{figure}{Standalone caption.}\nAfter float.'), [
    'Before float.',
    'After float.',
  ]);
});

test('keeps every character in its place, also in broken source', () => {
  for (const tex of ['', '\\', '$', '$$ a', '\\[ a', '{', '}', '\\emph{a', '\\begin{', '\\begin{equation} a', '\\verb', '\\verb|a', '%', '\n\n\n', 'a\n%b\nc', "``Hi.'' She left.", '\\caption', '\\emph{a}} b.', '\\begin{document}', '\\cite[', 'é\u0000ü']) {
    assert.equal(readable(tex).length, tex.length, tex);
    for (const s of sentencesOf(tex)) assert.equal(tex.slice(s.from, s.to), s.source);
  }
});

test('a comment line does not end a paragraph, an empty line does', () => {
  assert.deepEqual(sources('Rivers cool\n% why?\ncities\n\nand towns'), ['Rivers cool\n% why?\ncities', 'and towns']);
});

test('a long file is read quickly', () => {
  const start = performance.now();
  sentencesOf('Rivers are {very \\emph{important}} to $x$ cities~\\cite{a}. '.repeat(50).concat('\n\n').repeat(80));
  sentencesOf('{'.repeat(20000));
  sentencesOf('$a '.repeat(20000));
  sentencesOf('\\a{'.repeat(10000));
  assert.ok(performance.now() - start < 2000, `${performance.now() - start} ms`);
});

test('finds hard sentences and wording, not commands', () => {
  const tex = String.raw`In order to win, it was \emph{really} built. \textbf{Very} good~\cite{very}.`;
  const { issues } = readability(sentencesOf(tex), 14);
  assert.deepEqual(issues.map((i) => [tex.slice(i.from, i.to), i.fix ?? i.note]), [['In order to', 'To'], ['really', 'Adverb'], ['Very', 'Qualifier']]);
  const long = `${'Considerable environmental transformations continually influence metropolitan '.repeat(4)}areas.`;
  assert.equal(readability(sentencesOf(long), 14).issues[0].kind, 'veryHard');
  assert.equal(readability([], 14).grade, null);
});

test('versions stay with their sentence', () => {
  const entry: Versions = { chosen: 'Two is here.', others: ['Second.'] };
  const list = [entry];
  const first = settle(list, new Map(), sentencesOf('One. Two  is\nhere. Three.'));
  assert.deepEqual(first.places.get(entry), { from: 5, to: 18 });
  // Moved and edited.
  const moved = settle(list, new Map([[entry, { from: 9, to: 22 }]]), sentencesOf('New one. Two is not here. Three.'));
  assert.deepEqual(moved.places.get(entry), { from: 9, to: 25 });
  // Deleted: the versions are kept.
  assert.equal(settle(list, new Map([[entry, { from: 5, to: 5 }]]), sentencesOf('One. Three.')).places.size, 0);
  assert.equal(list.length, 1);
});

test('two sentences that become one keep the versions of both', () => {
  const [a, b]: Versions[] = [{ chosen: 'One.', others: ['First.'] }, { chosen: 'Two.', others: ['Second.'] }];
  const list = [a, b];
  const { places, changed } = settle(list, new Map([[a, { from: 0, to: 3 }], [b, { from: 4, to: 8 }]]), sentencesOf('One two.'));
  assert.deepEqual([changed, list.length, places.size, a.others], [true, 1, 1, ['First.', 'Second.']]);
});

test('undo trades the versions back, so none is lost', () => {
  const entry: Versions = { chosen: 'New.', others: ['Old.', 'Third.'] };
  assert.equal(follow(entry, 'Old.'), true);
  assert.deepEqual(entry, { chosen: 'Old.', others: ['New.', 'Third.'] });
  assert.equal(follow(entry, 'Old.'), false);
});

test('academic mode skips passive voice and STEM false positives', () => {
  const stem = 'The remainder is defined asymptotically and monotonically with respect to vertices adjacent to the root, and the algorithm terminates.';
  assert.deepEqual(readability(sentencesOf(stem), 'Academic').issues, []);
  // Conjunctive transitions, scope/precision adverbs, epistemic hedging, truth-inverting "rarely", and scientific -ally/-ically modifiers earn their keep in Academic mode
  const scholarlyAdverbs =
    'Consequently, we specifically and explicitly model shading; presumably, streets rarely freeze, and flows behave somewhat thermodynamically and statistically.';
  assert.deepEqual(readability(sentencesOf(scholarlyAdverbs), 'Academic').issues, []);
  // Conversational intensifiers, editorializing adverbs, modified absolutes, and redundant verb+adverb pairs ARE still caught
  const padded = readability(
    sentencesOf('Obviously, the teams collaborate together on a completely unique and extremely fast solver.'),
    'Academic',
  ).issues.map((i) => [i.note, i.fix]);
  assert.deepEqual(padded, [
    ['Adverb', undefined], // Obviously
    ['Redundant phrasing', 'collaborate'], // collaborate together
    ['Redundant phrasing', 'unique'], // completely unique
    ['Adverb', undefined], // extremely
  ]);
  assert.deepEqual(readability(sentencesOf('It was measured by sensors.'), 'Academic').issues, []);
  assert.equal(readability(sentencesOf('It was measured by sensors.'), 'Technical').issues[0]?.note, 'Passive voice');
});

test('splitting or replacing a sentence preserves its previous version, and % alt comments sync', () => {
  const entry: Versions = { chosen: 'Rivers cool cities and reduce heat.', others: ['Urban rivers help.'] };
  const list = [entry];
  const split = settle(list, new Map([[entry, { from: 0, to: 36 }]]), sentencesOf('Rivers cool cities. They reduce heat.'));
  assert.deepEqual(split.places.get(entry), { from: 0, to: 19 });
  assert.ok(entry.others.includes('Rivers cool cities and reduce heat.'));

  const replaced: Versions = { chosen: 'Rivers cool cities.', others: ['Alt one.'] };
  follow(replaced, 'Mountains block winter winds.');
  assert.deepEqual(replaced, { chosen: 'Mountains block winter winds.', others: ['Alt one.', 'Rivers cool cities.'] });

  const pinnedTex = 'First sentence.\n% alt: Pinned alternative.\nSecond sentence.';
  const pinnedSentences = sentencesOf(pinnedTex);
  assert.equal(pinnedAltsOf(pinnedTex, pinnedSentences[1].from).alts[0]?.text, 'Pinned alternative.');
  const synced: Versions[] = [];
  const places = new Map<Versions, { from: number; to: number }>();
  assert.equal(syncPinned(pinnedTex, pinnedSentences, synced, places), true);
  assert.deepEqual(synced, [{ chosen: 'Second sentence.', others: ['Pinned alternative.'] }]);
});

test('finds simple slips, and leaves alone what may be right', () => {
  const slips = (tex: string) => readability(sentencesOf(tex), 14).issues.filter((i) => i.kind === 'slip').map((i) => [tex.slice(i.from, i.to), i.fix]);
  assert.deepEqual(slips('We saw the the city. It is a old house. This is an city, too . Fine'), [['the the', 'the'], ['a old', 'an old'], ['an city', 'a city'], [' .', '.']]);
  assert.deepEqual(slips('An hour in a university is a one-off and a unary operator with a unanimous vote. He had had an LES and a URL. Case a is an $x$ term. We know that that works.'), []);
  assert.deepEqual(slips('This is text\\label{a}. See text~\\cite{b}, too. The % the\nthe end. Use ... here.'), []);
});

test('counts what the file has', () => {
  const { words, letters, characters } = readability(sentencesOf('One is \\emph{here}. Two.'), 14);
  assert.deepEqual([words, letters, characters], [4, 12, 16]);
});

test('says what makes a sentence difficult, with a level and no grade', () => {
  const tex = 'This chapter describes 12 ways to plan the parks of growing cities, covering vegetation and shade, maintenance costs, public transport, and residents and participation.';
  assert.equal(readability(sentencesOf(tex), 17).issues.find((i) => i.kind === 'hard')?.note, 'Difficult to read: above Academic, 24 words, many of them long');
  assert.deepEqual([8, 9, 14, 17, 18].map(levelOf), ['Accessible', 'Standard', 'Technical', 'Academic', 'above Academic']);
});

test('package.json and extension/manifest.json versions stay in sync', () => {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  const manifest = JSON.parse(fs.readFileSync('extension/manifest.json', 'utf8'));
  assert.equal(manifest.version, pkg.version);
});

test('McEnerney diagnostics: 1A vs 1B value codes, bare gaps, lit-review parades, and subject focus', () => {
  // McEnerney's exact 1B biology example from "The Craft of Writing Effectively"
  const oneB = [
    'As a consequence of the cost of sex, the theoretical probability of clonal and sexual coexistence is low.',
    'Nonetheless, observation of coexistence in vertebrate taxa has been widely reported.',
    'Within the accepted model of frozen niche variation, coexistence is explained by a difference in overall niche breadth.',
    'However, although the FNV model predicts wider niche breadth, its predictions are inconsistent with reported performances in mixtures.',
    'This study examines whether the anomaly is explained by resource switching.',
  ].join(' ');
  const resB = readability(sentencesOf(oneB), 'Academic');
  assert.ok(resB.framing);
  assert.notEqual(resB.framing.communityAt, null);
  assert.notEqual(resB.framing.tensionAt, null);
  assert.notEqual(resB.framing.stakesAt, null);
  const words = resB.framing.codes.map((c) => c.word);
  for (const expected of ['nonetheless', 'widely', 'accepted', 'however', 'although', 'inconsistent', 'anomaly']) {
    assert.ok(words.includes(expected), `missing ${expected} in ${words.join(', ')}`);
  }

  // Bare gap without cost is flagged; gap followed by a cost is NOT flagged.
  const bareGap = readability(sentencesOf('Little is known about courtyard breezes. We measured three blocks.'), 'Academic');
  assert.ok(bareGap.issues.some((i) => i.note.startsWith('Bare gap claim')));
  const costlyGap = readability(sentencesOf('Little is known about courtyard breezes. Ignoring them misestimates pedestrian heat risk.'), 'Academic');
  assert.ok(!costlyGap.issues.some((i) => i.note.startsWith('Bare gap claim')));

  // Chronological lit-review parade without tension is flagged; with tension is NOT flagged.
  const parade = readability(sentencesOf('In 1998, Smith measured roofs. In 2001, Jones modeled walls. In 2005, Lee sampled trees.'), 'Academic');
  assert.ok(parade.issues.some((i) => i.note.startsWith('Uncontested lit-review parade')));
  const contested = readability(sentencesOf('In 1998, Smith measured roofs. However, in 2001, Jones contradicted those wall estimates. In 2005, Lee resolved the bias.'), 'Academic');
  assert.ok(!contested.issues.some((i) => i.note.startsWith('Uncontested lit-review parade')));

  // Light-verb nominalization, descriptive "about" framing, and subject underlining (Book of Amos).
  const weakProse = readability(sentencesOf('This paper is about urban trees. It is important to note that we conduct an analysis of canopy shade, etc.'), 'Academic');
  assert.ok(weakProse.issues.some((i) => i.note.includes('about')));
  assert.ok(weakProse.issues.some((i) => i.note === 'Throat-clearing'));
  assert.ok(weakProse.issues.some((i) => i.fix === 'analyze'));
  assert.ok(weakProse.issues.some((i) => i.note === 'Weak stress ending'));

  const amos = 'In recent years, several attempts have been made to discover an overall pattern.';
  const sub = subjectRange(amos)!;
  assert.equal(amos.slice(sub.from, sub.to), 'several attempts');
});

test('McEnerney coherence, rhythm, thematic strings, orphan headings, openings, and Tutino check', () => {
  // 1. Definition-first, martini-glass, and writer-located problem openings
  const defOpen = readability(sentencesOf('Urban morphology is defined as the physical form of cities. We were curious to measure blocks.'), 'Academic');
  assert.ok(defOpen.issues.some((i) => i.note.startsWith('Definition-first opening')));
  assert.ok(defOpen.issues.some((i) => i.note === 'Writer-located problem'));
  const martini = readability(sentencesOf('Throughout human history, cities have shaped daily life. Blocks vary.'), 'Academic');
  assert.ok(martini.issues.some((i) => i.note.startsWith('Martini-glass')));

  // 2. Choppy stress monotony (5 consecutive ≤ 9-word sentences in one paragraph)
  const choppyTex = 'Grids divide land. Streets carry cars. Trees shade walks. Sensors log wind. Roofs store heat.';
  const choppy = readability(sentencesOf(choppyTex), 'Academic', { tex: choppyTex, paragraphs: paragraphsOf(choppyTex) });
  assert.ok(choppy.issues.some((i) => i.note.startsWith('Choppy stress monotony')));
  // Also scattered subjects across 4+ unrelated sentences
  assert.ok(choppy.issues.some((i) => i.note.startsWith('Scattered subjects')));

  // 3. Long subject chain (A→B, B→C, C→D, D→E, E→F without returning to A) highlights only the subject phrase, not the whole sentence
  const chainTex = [
    'Solar radiation warms dense asphalt canyons.',
    'Asphalt canyons heat the lower boundary layer.',
    'The boundary layer drives nocturnal pressure gradients.',
    'Pressure gradients accelerate regional valley breezes.',
    'Valley breezes redistribute urban aerosol plumes.',
  ].join(' ');
  const chained = readability(sentencesOf(chainTex), 'Academic', { tex: chainTex, paragraphs: paragraphsOf(chainTex) });
  const chainIssue = chained.issues.find((i) => i.note.startsWith('Long subject chain'));
  assert.ok(chainIssue);
  assert.equal(chainTex.slice(chainIssue.from, chainIssue.to), 'Valley breezes');

  // Equation-definition blocks do NOT trigger false scattered-subjects warnings
  const mathSetup = [
    'The site area is $A_s > 0$.',
    'The parcel footprint is $F_j \\subset \\mathbb{R}^2$.',
    'The default wind angle is $\\alpha = 0$.',
    'The crosswind unit vector is $\\mathbf{n}_\\alpha = (-e_{\\alpha,y}, e_{\\alpha,x})$:',
    '\\begin{equation} \\lambda_p = A_p / A_s \\end{equation}',
  ].join(' ');
  const mathIssues = readability(sentencesOf(mathSetup), 'Academic', {
    tex: mathSetup,
    paragraphs: paragraphsOf(mathSetup),
  }).issues;
  assert.ok(!mathIssues.some((i) => i.note.startsWith('Scattered subjects')));

  // 4. Thematic strings, orphan title/heading terms, Conceptual vs Pragmatic stakes, and Tutino check
  const fullPaper = [
    '\\title{ Evaporative Canopy Cooling and Permafrost }',
    '\\section{Canopy Microclimate}',
    'Standard canopy models misestimate daytime cooling across canyons. However, dense canopy shade reduces pedestrian heat risk and provides practical design tools. Canopy cover also stabilizes facade temperatures.',
    '',
    '\\section{Hydrology}',
    'Canopy transpiration lowers afternoon air temperatures. Street canopy corridors improve thermal comfort. Ultimately, canopy geometry governs neighborhood cooling.',
  ].join('\n');
  const full = readability(sentencesOf(fullPaper), 'Academic', {
    tex: fullPaper,
    paragraphs: paragraphsOf(fullPaper),
    sections: sectionsOf(fullPaper),
  });
  assert.ok(full.themes.some((t) => t.word === 'canopy' && t.count >= 5));
  assert.ok(full.orphans.some((o) => o.word === 'Permafrost' && o.where === 'Title'));
  assert.ok(full.orphans.some((o) => o.word === 'Hydrology' && o.where === '§Hydrology'));
  assert.ok((full.framing?.conceptualCount ?? 0) >= 1);
  assert.ok((full.framing?.pragmaticCount ?? 0) >= 1);
  assert.equal(full.tutino?.opening.length, 3);
  assert.equal(full.tutino?.closing.length, 2);
  assert.ok(full.tutino?.sharedTerms.includes('canopy'));
});

test('LaTeX and academic writing issues: quotes, ~ ties, ranges, abbrevs, et al., placeholders, contractions, idioms, tautologies, and lowercase starts', () => {
  const sample = [
    'We test "urban" blocks across seeds 10-20 in Figure \\ref{fig:1} and heat \\cite{oke2017}.',
    'second, Smith et al showed (e.g. for roofs vs. trees) that the end result comprises of two parts..',
    'It doesn\'t accomodate TODO or \\cite{} here.\\cite{late}',
  ].join(' ');
  const slips = readability(sentencesOf(sample), 'Academic', { tex: sample })
    .issues.filter((i) => i.kind === 'slip')
    .map((i) => [sample.slice(i.from, i.to), i.fix]);

  assert.deepEqual(slips, [
    ['"urban"', "``urban''"],
    ['10-20', '10--20'],
    ['Figure \\ref{fig:1}', 'Figure~\\ref{fig:1}'],
    ['heat \\cite{oke2017}', 'heat~\\cite{oke2017}'],
    ['second', 'Second'],
    ['et al', 'et al.'],
    ['e.g. ', 'e.g., '],
    ['vs. ', 'vs.~'],
    ['end result', 'result'],
    ['comprises of', 'comprises'],
    ['..', '.'],
    ["doesn't", 'does not'],
    ['accomodate', 'accommodate'],
    ['TODO', undefined],
    ['\\cite{}', undefined],
    ['here.\\cite{late}', 'here~\\cite{late}.'],
  ]);

  // Negative checks: zero false positives on math, \code, \citet, ISO dates, equations followed by "where", possessives, and Technical-mode contractions
  const clean = [
    'Newton\'s law in \\citet{oke2017} holds on 2026-12-25 for $x = 10-20$ and \\code{"raw" 10-20}.',
    '\\begin{equation} E = mc^2 \\end{equation}',
    'where $m$ is mass and mRNA levels aren\'t flagged in Technical mode...',
  ].join('\n');
  const techSlips = readability(sentencesOf(clean), 'Technical', { tex: clean }).issues.filter((i) => i.kind === 'slip');
  assert.deepEqual(techSlips, []);
});

test('semicolons and colons act as clause stops for difficulty scoring without splitting movable sentences', () => {
  const beforeSemicolon =
    'Inside Rhinoceros and Grasshopper, other toolkits integrate street, plot, and building synthesis into parametric modeling: the DeCodingSpaces Toolbox pairs hierarchical street-network, plot, and building generation with Space Syntax and network analysis~\\cite{abdulmawla2017}, while tensor-field workflows embed contextual constraints such as terrain and infrastructure for rapid tradespace exploration~\\cite{sun2023}.';
  // Still 1 movable sentence, and only the 31-word second clause after ":" is flagged
  assert.equal(sentencesOf(beforeSemicolon).length, 1);
  const beforeHard = readability(sentencesOf(beforeSemicolon), 'Academic').issues.filter((i) => /hard/i.test(i.kind));
  assert.equal(beforeHard.length, 1);
  assert.ok(beforeHard[0].note.includes('clause'));
  assert.ok(beforeHard[0].from > beforeSemicolon.indexOf(':'));

  // Replacing ", while" with "; " splits it into three concise clauses (15, 16, and 14 words) -> zero difficulty warnings, still 1 movable sentence
  const afterSemicolon = beforeSemicolon.replace(', while ', '; ');
  assert.equal(sentencesOf(afterSemicolon).length, 1);
  assert.deepEqual(
    readability(sentencesOf(afterSemicolon), 'Academic').issues.filter((i) => /hard/i.test(i.kind)),
    [],
  );
});

test('adversarial edge cases: macro-wrapped openings, supercite, redundant cref, unescaped %, math ops, and a/an boundaries', () => {
  // 1. Macro-wrapped definition opening maps exact character offsets without slicing mid-brace
  const defTex = '\\emph{Urban canopy} is defined as tree cover.';
  const defIssue = readability(sentencesOf(defTex), 'Academic', { tex: defTex }).issues.find((i) =>
    i.note.startsWith('Definition-first'),
  );
  assert.ok(defIssue);
  assert.equal(defTex.slice(defIssue.from, defIssue.to), '\\emph{Urban canopy} is defined as');

  // 2. \supercite after period and singular chapter-hyphenated Figure 1-2 must NOT be flagged
  const natureStyle = 'Canopy shade cools streets.\\supercite{oke2017} See Figure 1-2 (cf. \\citealp{sun2023}).';
  assert.deepEqual(
    readability(sentencesOf(natureStyle), 'Academic', { tex: natureStyle }).issues.filter((i) => i.kind === 'slip'),
    [],
  );

  // 3. Redundant noun before \cref/\autoref, double-period citation, mismatched quotes, unescaped %, math ops, and nuanced a/an
  const adv = [
    'Section \\cref{sec:a} tests ``urban" blocks with $sin(x) + \\mathrm{sin}(y)$ and an university vs.~a unambiguous gain.',
    'Cooling reached 25% across dense canyons.\\cite{oke2017}.',
  ].join(' ');
  const found = readability(sentencesOf(adv), 'Academic', { tex: adv })
    .issues.filter((i) => i.kind === 'slip')
    .map((i) => [adv.slice(i.from, i.to), i.fix]);
  assert.deepEqual(found, [
    ['Section \\cref{sec:a}', '\\Cref{sec:a}'],
    ['``urban"', "``urban''"],
    ['sin', '\\sin'],
    ['an university', 'a university'],
    ['a unambiguous', 'an unambiguous'],
    ['25%', '25\\%'],
  ]);

  // Fixing 25% -> 25\% reveals the previously commented-out tail and catches its double-period trailing citation cleanly
  const unmasked = adv.replace('25%', '25\\%');
  const tailSlips = readability(sentencesOf(unmasked), 'Academic', { tex: unmasked })
    .issues.filter((i) => i.note === 'Citation placed after period')
    .map((i) => [unmasked.slice(i.from, i.to), i.fix]);
  assert.deepEqual(tailSlips, [['canyons.\\cite{oke2017}.', 'canyons~\\cite{oke2017}.']]);
});
