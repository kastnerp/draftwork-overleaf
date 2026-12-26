import { chromium, expect, test as base, type Page } from '@playwright/test';
import { buildSync } from 'esbuild';

const page$ = buildSync({ entryPoints: ['test/overleaf.ts'], bundle: true, write: false }).outputFiles[0].text;

/** The real extension in a real browser, on a page that only pretends to be Overleaf. */
const test = base.extend<{ page: Page }>({
  page: async ({}, use) => {
    const folder = `${process.cwd()}/extension`;
    const context = await chromium.launchPersistentContext('', { channel: 'chromium', args: [`--disable-extensions-except=${folder}`, `--load-extension=${folder}`] });
    await context.route('**/*', (route) =>
      route.request().url().endsWith('/page.js')
        ? route.fulfill({ body: page$, contentType: 'text/javascript' })
        : route.fulfill({ body: '<!doctype html><body><script src="/page.js"></script>', contentType: 'text/html' }),
    );
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
    await page.goto('https://www.overleaf.com/project/abc123');
    await page.getByRole('button', { name: 'Rewrite' }).click();
    await use(page);
    expect(errors).toEqual([]);
    await context.close();
  },
});

const MIDDLE = 'In order to win, rivers cool~\\cite{a} cities.';
const MIDDLE_RENDERED = 'In order to win, rivers cool [a] cities.';
const text = (page: Page) => page.evaluate(() => (window as any).view.state.doc.toString() as string);
const cursor = (page: Page, at: number) => page.evaluate((anchor) => (window as any).view.dispatch({ selection: { anchor } }), at);
const edit = (page: Page, from: number, to: number, insert: string) => page.evaluate((changes) => (window as any).view.dispatch({ changes, userEvent: 'input' }), { from, to, insert });

async function addVersion(page: Page, words: string) {
  await cursor(page, 20);
  await page.getByRole('button', { name: '+ New version' }).click();
  await expect(page.getByRole('textbox', { name: 'Version 1' })).toBeFocused();
  await expect(page.getByRole('textbox', { name: 'Version 1' })).toHaveValue(MIDDLE);
  await page.keyboard.type(words);
}

test('a version takes the place of the sentence, and undo keeps both', async ({ page }) => {
  await addVersion(page, 'Rivers win.');
  expect(await text(page)).toContain(MIDDLE);
  await page.getByRole('button', { name: 'Use version 1' }).click();
  expect(await text(page)).toBe('One is here. Rivers win. Three is here.');
  await expect(page.getByRole('textbox', { name: 'Version 1' })).toHaveValue(MIDDLE);

  await page.locator('.cm-content').focus();
  await page.keyboard.press('ControlOrMeta+z');
  expect(await text(page)).toContain(MIDDLE);
  await expect(page.getByRole('textbox', { name: 'Version 1' })).toHaveValue('Rivers win.');
});

test('versions follow edits in the paper, and are there after a reload', async ({ page }) => {
  await addVersion(page, 'Rivers win.');
  await page.locator('.cm-content').focus();
  await edit(page, 0, 0, 'Zero. ');
  await edit(page, 6 + 13, 6 + 13 + 'In order to win'.length, 'To win');
  await expect(page.locator('.chosen')).toHaveText('To win, rivers cool [a] cities.');
  await expect(page.getByRole('textbox', { name: 'Version 1' })).toHaveValue('Rivers win.');

  await page.evaluate((doc) => sessionStorage.setItem('doc', doc), await text(page));
  await page.reload();
  await expect(page.getByText('Versions of sentences not in this file (1)')).toBeVisible();
  await page.evaluate(() => (window as any).openFile(sessionStorage.getItem('doc')));
  await cursor(page, 25);
  await expect(page.getByRole('textbox', { name: 'Version 1' })).toHaveValue('Rivers win.');
});

test('a deleted sentence keeps its versions, also when the file is changed at once', async ({ page }) => {
  await addVersion(page, 'Rivers win.');
  await page.evaluate((length) => {
    const { view, openFile } = window as any;
    view.dispatch({ changes: { from: 13, to: 13 + length } });
    openFile('Another file.');
  }, MIDDLE.length);
  await page.getByText('Versions of sentences not in this file (1)').click();
  await expect(page.locator('.lost')).toContainText('Rivers win.');
});

test('highlights follow the switch, and simpler wording can be used', async ({ page }) => {
  await cursor(page, 20);
  await expect(page.locator('.draftwork-simpler')).toHaveText('In order to');
  await page.getByRole('checkbox', { name: 'Highlight in the text' }).uncheck();
  await expect(page.locator('.draftwork-simpler')).toHaveCount(0);
  await page.getByRole('button', { name: 'Use “To”' }).click();
  expect(await text(page)).toBe('One is here. To win, rivers cool~\\cite{a} cities. Three is here.');
});

test('an issue can be disregarded across edits and reloads, and restored', async ({ page }) => {
  await cursor(page, 20);
  await expect(page.locator('.draftwork-simpler')).toHaveText('In order to');
  await expect(page.locator('.card.simpler')).toContainText('1 word with a simpler alternative.');
  await page.getByRole('button', { name: 'Disregard Simpler wording' }).click();
  await expect(page.locator('.draftwork-simpler')).toHaveCount(0);
  await expect(page.locator('.card.simpler')).toContainText('0 words with a simpler alternative.');
  await edit(page, 0, 0, 'Zero is here. ');
  await page.waitForTimeout(250);
  await expect(page.locator('.draftwork-simpler')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Disregarded (1)')).toBeVisible();
  await page.getByText('Disregarded (1)').click();
  await page.getByRole('button', { name: /Restore/ }).click();
  await expect(page.locator('.card.simpler')).toContainText('1 word with a simpler alternative.');
  await expect(page.locator('.draftwork-simpler')).toHaveText('In order to');

  // Disregarding a raw % slip preserves the full % note inside the Disregarded drawer (not stripped as a comment)
  await open(page, 'Cooling reached 25% across dense canyons.');
  await cursor(page, 5);
  await page.getByRole('button', { name: /Disregard Unescaped %/ }).click();
  await page.getByText('Disregarded (1)').click();
  await expect(page.locator('.disregarded-row .issue-note')).toContainText('“25%”: Unescaped % comments out the rest of the line in LaTeX');
});

test('previous and next go through the sentences', async ({ page }) => {
  await page.getByRole('button', { name: 'Next sentence' }).click();
  await expect(page.locator('.chosen')).toHaveText(MIDDLE_RENDERED);
  await page.getByRole('button', { name: 'Next sentence' }).click();
  await expect(page.locator('.chosen')).toHaveText('Three is here.');
  await page.getByRole('button', { name: 'Previous sentence' }).click();
  await expect(page.locator('.chosen')).toHaveText(MIDDLE_RENDERED);
});

test('renders emph, bold, code, references, citations and inline math cleanly', async ({ page }) => {
  const sample = String.raw`To indicate which parameter ranges bring the orthogonal model near common classes of urban form, we implemented the Regular Orthogonal pipeline of \cref{sec:core-math} in \emph{Python} and ran it on an idealized $200\times 200\,\mathrm{m}$ site (\code{run\_lcz\_benchmark.py} in the supplementary directory \code{lcz-benchmark}) with $D \in \{4, 5\}$ and $A_{\min} = 400\,\mathrm{m}^2$~\cite{grimmond1999} , too.`;
  await open(page, sample);
  await cursor(page, 10);
  const chosen = page.locator('.chosen');
  await expect(chosen.locator('em')).toHaveText('Python');
  await expect(chosen.locator('code')).toHaveText(['run_lcz_benchmark.py', 'lcz-benchmark']);
  await expect(chosen.locator('.chip.ref')).toHaveText('§core-math');
  await expect(chosen).toContainText('[grimmond1999], too.');
  await expect(chosen.locator('.math').first()).toContainText('200 × 200');
  await expect(chosen.locator('.math').nth(1)).toContainText('D ∈ {4, 5}');
  await expect(chosen.locator('.math').nth(2)).toContainText('400');
  await expect(chosen.locator('.math sup')).toHaveText('2');
  await page.getByRole('button', { name: 'Outline' }).click();
  const row = page.locator('.sentence').first();
  await expect(row.locator('em')).toHaveText('Python');
  await expect(row.locator('code').first()).toHaveText('run_lcz_benchmark.py');
});

test('renders inline numbered lists, itemize bullets and enumerate numbers', async ({ page }) => {
  const doc = String.raw`We provide two things: (1) watertight geometry layers for parcels and streets; and (2) native plan-area indices~\cite{grimmond1999}, ready for wind studies.

\begin{enumerate}
  \item First pipeline stage builds centerlines.
  \item Second stage subdivides blocks.
\end{enumerate}

\begin{itemize}
  \item Aspect ratios trap radiation at night.
\end{itemize}`;
  await open(page, doc);
  await cursor(page, 10);
  await expect(page.locator('.chosen .inline-item')).toHaveCount(2);
  await expect(page.locator('.chosen .list-mark')).toHaveText(['(1)', '(2)']);
  await page.getByRole('button', { name: 'Outline' }).click();
  await expect(page.locator('.rows .item > .list-mark')).toHaveText(['1.', '2.', '•']);
});

test('a file that is read only stays as it is', async ({ page }) => {
  await page.evaluate(() => (window as any).openFile('In order to win. Two is here.', true));
  await expect(page.getByRole('button', { name: '+ New version' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Use “To”' })).toHaveCount(0);
});

test('someone else typing does not take the field away', async ({ page }) => {
  await addVersion(page, 'Rivers');
  await edit(page, 0, 0, 'Zero. ');
  await page.waitForTimeout(400);
  await page.keyboard.type(' win.');
  await page.getByRole('button', { name: 'Use version 1' }).click();
  expect(await text(page)).toBe('Zero. One is here. Rivers win. Three is here.');
});

const open = (page: Page, doc: string) => page.evaluate((d) => (window as any).openFile(d), doc);

test('a sentence moves with the bar and the shortcut, and takes its versions along', async ({ page }) => {
  await addVersion(page, 'Rivers win.');
  await page.getByRole('button', { name: 'Move sentence up' }).click();
  expect(await text(page)).toBe(`${MIDDLE} One is here. Three is here.`);
  await expect(page.getByRole('textbox', { name: 'Version 1' })).toHaveValue('Rivers win.');
  await page.locator('.cm-content').focus();
  await page.keyboard.press('Control+Shift+ArrowDown');
  await page.keyboard.press('Control+Shift+ArrowDown');
  expect(await text(page)).toBe(`One is here. Three is here. ${MIDDLE}`);
  await expect(page.locator('.draftwork-here').first()).toContainText('In order to');
  await page.keyboard.press('ControlOrMeta+z');
  expect(await text(page)).toBe(`One is here. ${MIDDLE} Three is here.`);
});

test('a sentence can be dragged to another paragraph', async ({ page }) => {
  await open(page, 'One is here. Two is here.\n\nThree is here. Four is here.');
  await cursor(page, 3);
  await page.getByText('⠿ Sentence').hover();
  await page.mouse.down();
  const place = await page.evaluate(() => (window as any).view.coordsAtPos(28));
  await page.mouse.move(place.left + 40, place.top + 5, { steps: 6 });
  await expect(page.locator('.draftwork-drop')).toBeVisible();
  await page.mouse.move(place.left + 2, place.top + 5, { steps: 3 });
  await page.mouse.up();
  expect(await text(page)).toBe('Two is here.\n\nOne is here. Three is here. Four is here.');
  await expect(page.locator('.draftwork-drop')).toBeHidden();
});

test('a paragraph moves with the bar, by dragging and with the shortcut', async ({ page }) => {
  await open(page, 'One is here. Two is here.\n\nThree is here.\n\nFour is here.');
  await cursor(page, 3);
  await page.getByRole('button', { name: 'Move paragraph down' }).click();
  expect(await text(page)).toBe('Three is here.\n\nOne is here. Two is here.\n\nFour is here.');
  await page.getByText('⠿ Paragraph').hover();
  await page.mouse.down();
  const place = await page.evaluate(() => (window as any).view.coordsAtPos(54));
  await page.mouse.move(place.left + 30, place.top + 5, { steps: 6 });
  await page.mouse.up();
  expect(await text(page)).toBe('Three is here.\n\nFour is here.\n\nOne is here. Two is here.');
  await page.locator('.cm-content').focus();
  await page.keyboard.press('Control+Alt+Shift+ArrowUp');
  expect(await text(page)).toBe('Three is here.\n\nOne is here. Two is here.\n\nFour is here.\n\n');
});

test('on a heading the panel shows the sentence below it', async ({ page }) => {
  await open(page, 'One is here.\n\n\\section{Middle}\n\nTwo is here.');
  await cursor(page, 25);
  await expect(page.locator('.chosen')).toHaveText('Two is here.');
});

test('the bar hides while typing and when the sidebar is closed', async ({ page }) => {
  await cursor(page, 5);
  const bar = page.getByText('⠿ Sentence');
  await expect(bar).toBeVisible();
  await page.locator('.cm-content').focus();
  await page.keyboard.type('x');
  await expect(bar).toBeHidden();
  await page.keyboard.press('ArrowRight');
  await expect(bar).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(bar).toBeHidden();
});

test('figures, tables and BibTeX files turn Draftwork off', async ({ page }) => {
  const doc = 'Before table.\n\n\\begin{table}[H]\n\\centering\n\\caption{Multi-seed sensitivity across seeds 29--33. Deltas are 20 m minus 10 m.}\n\\begin{tabular}{cc}1 & 2\\end{tabular}\n\\end{table}\n\nAfter table.';
  await open(page, doc);
  await cursor(page, doc.indexOf('Multi-seed') + 3);
  await expect(page.getByText('⠿ Sentence')).toBeHidden();
  await expect(page.locator('.draftwork-here')).toHaveCount(0);
  await expect(page.getByText('Turned off inside figures, tables and formulas.')).toBeVisible();
  await expect(page.getByRole('button', { name: '+ New version' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Next sentence' }).click();
  await expect(page.locator('.chosen')).toHaveText('After table.');

  await open(page, '@article{smith2024,\n  title = {Rivers cool cities in summer.},\n  author = {Smith, Jane}\n}');
  await expect(page.locator('aside')).toBeHidden();
  expect(await page.evaluate(() => document.querySelector('.cm-scroller')!.getBoundingClientRect().left)).toBeLessThan(20);
});

test('a version can be pinned as a % alt comment in .tex, used and undone', async ({ page }) => {
  await addVersion(page, 'Rivers win.');
  await page.getByRole('button', { name: 'Pin version 1' }).click();
  expect(await text(page)).toBe(`One is here.\n% alt: Rivers win.\n${MIDDLE} Three is here.`);
  await expect(page.getByRole('button', { name: 'Unpin version 1' })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Use version 1' }).click();
  expect(await text(page)).toBe(`One is here.\n% alt: ${MIDDLE}\nRivers win. Three is here.`);

  await page.locator('.cm-content').focus();
  await page.keyboard.press('ControlOrMeta+z');
  expect(await text(page)).toBe(`One is here.\n% alt: Rivers win.\n${MIDDLE} Three is here.`);

  await page.getByRole('button', { name: 'Unpin version 1' }).click();
  expect(await text(page)).toBe(`One is here.\n${MIDDLE} Three is here.`);
});

test('sentences on lines of their own stay on them', async ({ page }) => {
  await open(page, 'One is here.\nTwo is here.\nThree is here.');
  await cursor(page, 15);
  await page.getByRole('button', { name: 'Move sentence up' }).click();
  expect(await text(page)).toBe('Two is here.\nOne is here.\nThree is here.');
  await page.getByRole('button', { name: 'Move sentence down' }).click();
  await page.getByRole('button', { name: 'Move sentence down' }).click();
  expect(await text(page)).toBe('One is here.\nThree is here.\nTwo is here.');
});

const PAPER = '\\section{First}\n\nAlpha is here. Beta is here.\n\n\\section{Second}\n\nGamma is here.\n\n\\section{Third}\n\nDelta is here.\n';
const row = (page: Page, name: string) => page.locator('.title', { hasText: name });

/** With real mouse moves, as a drag needs several. */
async function drag(page: Page, from: ReturnType<Page['locator']>, to: ReturnType<Page['locator']>, part = 0.5) {
  await from.hover();
  await page.mouse.down();
  const box = (await to.boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + box.height * part - 4, { steps: 5 });
  await page.mouse.move(box.x + 62, box.y + box.height * part, { steps: 2 });
  await page.mouse.up();
}

test('a section is dragged and stepped in the outline', async ({ page }) => {
  await open(page, PAPER);
  await page.getByRole('button', { name: 'Outline' }).click();
  await expect(page.locator('.title')).toHaveCount(3);
  await drag(page, row(page, 'First').locator('.grip'), row(page, 'Third'), 0.9);
  expect(await text(page)).toBe('\\section{Second}\n\nGamma is here.\n\n\\section{Third}\n\nDelta is here.\n\n\\section{First}\n\nAlpha is here. Beta is here.\n\n');
  await row(page, 'First').hover();
  await page.getByRole('button', { name: 'Move First up' }).click();
  await expect(page.locator('.title .name')).toHaveText(['Second', 'First', 'Third']);
  await page.locator('.cm-content').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  expect(await text(page)).toBe(PAPER);
});

test('sentences and paragraphs are dragged in the outline', async ({ page }) => {
  await open(page, PAPER);
  await page.getByRole('button', { name: 'Outline' }).click();
  await page.getByRole('button', { name: 'Show what is in First' }).click();
  await drag(page, page.locator('.sentence', { hasText: 'Beta' }), page.locator('.sentence', { hasText: 'Alpha' }), 0.1);
  expect(await text(page)).toContain('Beta is here. Alpha is here.');
  await drag(page, page.locator('.sentence', { hasText: 'Alpha' }), row(page, 'Third'));
  expect(await text(page)).toContain('Delta is here.\n\nAlpha is here.');
  await drag(page, page.locator('.card .grip:visible'), row(page, 'Second'));
  expect(await text(page)).toContain('Gamma is here.\n\nBeta is here.\n\n\\section{Third}');
});

test('a sentence is dragged from the outline into the text', async ({ page }) => {
  await open(page, PAPER);
  await page.getByRole('button', { name: 'Outline' }).click();
  await page.getByRole('button', { name: 'Show what is in First' }).click();
  await page.locator('.sentence', { hasText: 'Beta' }).hover();
  await page.mouse.down();
  const place = await page.evaluate((at) => (window as any).view.coordsAtPos(at), PAPER.indexOf('Delta') + 1);
  await page.mouse.move(place.left + 20, place.top + 5, { steps: 6 });
  await page.mouse.move(place.left, place.top + 5, { steps: 2 });
  await page.mouse.up();
  expect(await text(page)).toContain('Beta is here. Delta is here.');
});

test('the outline adds a section, and gives its room back when closed', async ({ page }) => {
  await open(page, PAPER);
  await page.getByRole('button', { name: 'Outline' }).click();
  await page.getByRole('textbox', { name: 'Add a section' }).fill('Fourth');
  await page.keyboard.press('Enter');
  expect(await text(page)).toContain('Delta is here.\n\n\\section{Fourth}\n');
  const left = () => page.evaluate(() => document.querySelector('.cm-scroller')!.getBoundingClientRect().left);
  expect(await left()).toBeGreaterThan(200);
  await page.getByRole('button', { name: 'Close' }).click();
  expect(await left()).toBeLessThan(20);
  await page.getByRole('button', { name: 'Outline' }).click();
  await expect(page.locator('.title')).toHaveCount(4);
});

test('the cards count, hide and go to what they found', async ({ page }) => {
  await open(page, 'This is really the the end. It was clearly done by us. We utilize a old car.');
  await expect(page.getByRole('combobox', { name: 'Written for' })).toBeHidden();
  await expect(page.locator('.verdict')).toHaveText('Good for Academic');
  await expect(page.locator('.card.weak')).toContainText('2 weakeners.');
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('combobox', { name: 'Written for' })).toHaveValue('Academic');
  await page.getByRole('combobox', { name: 'Written for' }).selectOption('Technical');
  await expect(page.locator('.card.weak')).toContainText('3 weakeners.');
  await expect(page.locator('.card.slip')).toContainText('2 writing issues.');
  await expect(page.locator('.card.simpler')).toContainText('1 word with a simpler alternative.');
  await expect(page.locator('.card.veryHard')).toContainText('0 of 3 sentences are very difficult to read.');
  await expect(page.locator('.verdict')).toHaveText('Good for Technical');
  await expect(page.locator('.level')).toHaveText('Reads as Accessible');
  await expect(page.locator('aside')).not.toContainText(/grade/i);
  await page.getByRole('button', { name: /2 writing issues/ }).click();
  await page.getByRole('button', { name: 'Use “the”' }).click();
  expect(await text(page)).toContain('This is really the end.');
  await page.getByText('View details').click();
  const weak = await page.locator('.draftwork-weak').count();
  await page.getByRole('button', { name: 'Highlight passive voice' }).click();
  await expect(page.getByText('View details (1 hidden)')).toBeVisible();
  expect(await page.locator('.draftwork-weak').count()).toBeLessThan(weak);
  // Even when all weakener highlights are hidden via the eye button, jumping to weakeners spotlights the exact adverb word
  await page.getByRole('button', { name: 'Highlight weakeners' }).click();
  await expect(page.locator('.draftwork-weak')).toHaveCount(0);
  await page.getByRole('button', { name: 'Next: adverbs' }).click();
  await expect(page.locator('.draftwork-focus')).toHaveText('clearly');
  await page.getByRole('button', { name: 'Next: adverbs' }).click();
  await expect(page.locator('.draftwork-focus')).toHaveText('really');
  await page.getByText('Show more stats').click();
  await expect(page.locator('dl')).toContainText('Reading time:0h 0m 4s');
});

test('the audience decides what is difficult, and is remembered', async ({ page }) => {
  await open(page, 'The people who live near the river often walk along its banks in the evening because the air there is cooler than elsewhere.');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('combobox', { name: 'Written for' }).selectOption('Accessible');
  await expect(page.locator('.verdict')).toContainText('difficult for Accessible');
  await page.getByRole('combobox', { name: 'Written for' }).selectOption('Standard');
  await expect(page.reload()).resolves.not.toThrow();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('combobox', { name: 'Written for' })).toHaveValue('Standard');
});

test('each sentence gets a line of its own, with one undo', async ({ page }) => {
  await open(page, 'One is here. Two is here. Three is here.');
  await page.getByRole('button', { name: 'Outline' }).click();
  const button = page.getByRole('button', { name: 'Start each sentence on a new line' });
  await button.click();
  expect(await text(page)).toBe('One is here.\nTwo is here.\nThree is here.');
  await expect(button).toBeHidden();
  await page.locator('.cm-content').focus();
  await page.keyboard.press('ControlOrMeta+z');
  expect(await text(page)).toBe('One is here. Two is here. Three is here.');
});

test('McEnerney opening value codes and Outline Topics and Subjects lenses work', async ({ page }) => {
  const doc = [
    '\\section{Introduction}',
    'Standard urban models assume uniform street widths. However, real blocks diverge from this assumption and bias wind risk estimates. We provide open urban tools to resolve this error. Street trees also cool urban sidewalks.',
    '',
    'In recent years, several attempts have divided the city into zones. These studies reveal sharp microclimate contrasts.',
  ].join('\n');
  await open(page, doc);
  const openingBox = page.locator('.framing-box.opening');
  await expect(openingBox).toContainText('✓ Community');
  await expect(openingBox).toContainText('✓ Tension');
  await expect(openingBox).toContainText('✓ Stakes');

  await page.getByRole('button', { name: 'Outline' }).click();
  await page.getByRole('button', { name: 'Show what is in Introduction' }).click();
  await expect(page.locator('.rows .sentence')).toHaveCount(6);

  await page.getByRole('button', { name: 'Topics' }).click();
  await expect(page.locator('.rows .sentence')).toHaveCount(2);
  await expect(page.locator('.rows .more').first()).toContainText('+3 more sentences');

  await page.getByRole('button', { name: 'Subjects' }).click();
  await expect(page.locator('.rows .sentence')).toHaveCount(6);
  await expect(page.locator('.rows .subj').nth(4)).toHaveText('several attempts');

  // Switch back to Rewrite and test Thematic Strings editor highlighting + Tutino drawer
  await page.getByRole('button', { name: 'Rewrite' }).click();
  await expect(page.locator('.framing-box.tutino')).toContainText('Opening ↔ conclusion (Tutino)');
  await page.locator('.framing-box.themes summary').click();
  const themeBtn = page.locator('.code-chip.theme').first();
  await expect(themeBtn).toContainText('urban ×3');
  await themeBtn.click();
  await expect(page.locator('.draftwork-theme')).toHaveCount(3);
  await themeBtn.click();
  await expect(page.locator('.draftwork-theme')).toHaveCount(0);
});

test('the unified sidebar can be made wider inside the editor, and stays so', async ({ page }) => {
  const width = async () => (await page.locator('aside').boundingBox())!.width;
  const initial = await width();
  const box = (await page.getByRole('separator', { name: 'Width of the sidebar' }).boundingBox())!;
  await page.mouse.move(box.x + 4, 300);
  await page.mouse.down();
  await page.mouse.move(box.x + 4 + 80, 300, { steps: 4 });
  await page.mouse.up();
  await page.reload();
  await expect(page.locator('aside')).toBeVisible();
  expect(await width()).toBe(initial + 80);
  expect(await page.evaluate(() => document.querySelector('.cm-scroller')!.getBoundingClientRect().left)).toBeGreaterThanOrEqual(initial + 80);
  await page.getByRole('separator', { name: 'Width of the sidebar' }).focus();
  await page.keyboard.press('ArrowLeft');
  expect(await width()).toBe(initial + 60);
});

test('dark mode is active from the very start and reacts to live Overleaf theme switches without clicking', async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.dataset.bsTheme = 'dark';
    });
  });
  await page.reload();
  await expect(page.locator('draftwork-sidebar')).toHaveCSS('color-scheme', 'dark');

  // Also switches immediately on live editor background / attribute changes with zero editor clicks
  await page.evaluate(() => {
    delete document.documentElement.dataset.bsTheme;
  });
  await expect(page.locator('draftwork-sidebar')).toHaveCSS('color-scheme', 'light');

  await page.evaluate(() => {
    (document.querySelector('.cm-editor') as HTMLElement).style.backgroundColor = 'rgb(28, 33, 39)';
  });
  await expect(page.locator('draftwork-sidebar')).toHaveCSS('color-scheme', 'dark');
});
