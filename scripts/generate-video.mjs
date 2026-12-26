import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { buildSync } from 'esbuild';

const root = process.cwd();
const logoSvg = fs.readFileSync(path.join(root, 'src/logo.svg'), 'utf8');
const logoDataUrl = `data:image/svg+xml;base64,${Buffer.from(logoSvg).toString('base64')}`;

// Bundle Overleaf CodeMirror 6 harness + Draftwork extension directly so it runs deterministically at 1920x1080
const overleafBundle = buildSync({
  entryPoints: [path.join(root, 'test/overleaf.ts')],
  bundle: true,
  write: false,
}).outputFiles[0].text;

const extensionMain = fs.readFileSync(path.join(root, 'extension/main.js'), 'utf8');

const MANUSCRIPT = [
  '\\section{Urban Canyon Microclimate}',
  '\\label{sec:canyon}',
  'In order to quantify canyon cooling, we modeled the Regular Orthogonal pipeline of \\cref{sec:methods} in \\emph{Python} on a $200\\times 200\\,\\mathrm{m}$ site (\\code{run\\_lcz\\_benchmark.py}). Street trees shade pedestrians and lower mean radiant temperature across dense canyon blocks.',
  '',
  'Thermal storage within unshaded facades warms the boundary layer after sunset. Pervious courtyard plantings offset nocturnal heat retention.',
  '',
  '\\section{Sensitivity Across Canyon Widths}',
  'We varied canyon width $w = 10$--$20\\,\\mathrm{m}$ and aspect ratio $H/W \\in \\{0.5, 1.0, 2.0\\}$ across five random seeds. Narrow canyons reduced daytime peak surface temperature by $4.2\\,\\mathrm{K}$.',
  '',
  '\\begin{itemize}',
  '  \\item Aspect ratios above $1.5$ trap longwave radiation at night.',
  '  \\item Street trees cool shaded sidewalks by $2.8\\,\\mathrm{K}$.',
  '\\end{itemize}',
].join('\n');

const HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1920px;
    height: 1080px;
    overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
    background: radial-gradient(125% 130% at 18% 15%, #1e5180 0%, #113250 55%, #091b2c 100%);
    user-select: none;
  }

  /* Studio stage holding the Overleaf window */
  #stage {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 36px 56px 92px;
  }

  #app-shell {
    width: 1760px;
    height: 916px;
    border-radius: 16px;
    overflow: hidden;
    background: #ffffff;
    box-shadow: 0 34px 90px rgba(3, 10, 20, 0.62), 0 0 0 1px rgba(255, 255, 255, 0.18);
    display: flex;
    flex-direction: column;
    transform-origin: center center;
  }

  /* Overleaf top toolbar */
  .ol-topbar {
    height: 48px;
    background: #1e2530;
    color: #e9eef5;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 20px;
    font-size: 14px;
    flex-shrink: 0;
  }
  .ol-topbar-left {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .ol-file {
    font-weight: 650;
    letter-spacing: -0.01em;
    color: #ffffff;
  }
  .ol-pill {
    padding: 4px 10px;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.1);
    color: #cbd5e1;
    font-size: 12.5px;
    font-weight: 500;
  }
  .ol-recompile {
    padding: 6px 14px;
    border-radius: 6px;
    background: #2f855a;
    color: #ffffff;
    font-weight: 650;
    font-size: 13px;
  }

  /* Split editor + PDF preview */
  .ol-workspace {
    flex: 1;
    display: grid;
    grid-template-columns: 1180px 1fr;
    min-height: 0;
    background: #f4f6f8;
  }
  #editor-host {
    position: relative;
    height: 100%;
    background: #ffffff;
    border-right: 1px solid #d4dce3;
    overflow: hidden;
  }
  #editor-host .cm-editor {
    height: 100% !important;
    font-size: 15px;
  }
  #editor-host .cm-scroller {
    font-family: "JetBrains Mono", "SF Mono", Menlo, Consolas, monospace;
    line-height: 1.62;
    padding: 18px 26px 40px 18px;
  }

  /* Live compiled PDF pane */
  .ol-pdf-wrap {
    background: #e3e7ec;
    padding: 26px 32px;
    overflow: hidden;
    display: flex;
    justify-content: center;
  }
  .ol-pdf-page {
    width: 100%;
    background: #ffffff;
    border-radius: 3px;
    box-shadow: 0 4px 18px rgba(15, 23, 42, 0.12);
    padding: 44px 46px;
    color: #182026;
    font-family: "Georgia", "Times New Roman", serif;
    font-size: 14.5px;
    line-height: 1.58;
  }
  .ol-pdf-page h2 {
    font-size: 18px;
    margin: 0 0 12px;
    font-weight: 700;
  }
  .ol-pdf-page h2.sec2 {
    margin-top: 24px;
  }
  .ol-pdf-page p {
    margin-bottom: 12px;
    text-align: justify;
  }
  .ol-pdf-page ul {
    margin: 8px 0 0 20px;
  }
  .ol-pdf-page li {
    margin-bottom: 6px;
  }
  .ol-pdf-page code {
    font-family: "SF Mono", Menlo, monospace;
    font-size: 13px;
  }

  /* Bottom glass callout bar */
  #callout {
    position: fixed;
    left: 50%;
    bottom: 22px;
    transform: translateX(-50%);
    z-index: 9000;
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 11px 24px 11px 14px;
    border-radius: 999px;
    background: rgba(11, 28, 46, 0.92);
    border: 1px solid rgba(143, 198, 239, 0.34);
    box-shadow: 0 14px 36px rgba(3, 10, 20, 0.5);
    color: #ffffff;
    transition: opacity 0.25s ease;
  }
  #callout .step-badge {
    padding: 5px 13px;
    border-radius: 999px;
    background: #ff8b47;
    color: #0e1d2c;
    font-weight: 800;
    font-size: 14px;
    letter-spacing: -0.01em;
    white-space: nowrap;
  }
  #callout .step-text {
    font-size: 17px;
    font-weight: 550;
    color: #eef5fb;
    letter-spacing: -0.01em;
    white-space: nowrap;
  }

  /* Intro & Outro full-bleed cards */
  .bookend {
    position: fixed;
    inset: 0;
    z-index: 9500;
    background: radial-gradient(115% 130% at 20% 18%, #1f5385 0%, #123454 56%, #0a1e31 100%);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    color: #ffffff;
    padding: 60px;
    pointer-events: none;
  }
  .bookend-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 26px;
    max-width: 1120px;
  }
  .bookend-brand {
    display: flex;
    align-items: center;
    gap: 28px;
  }
  .bookend-brand img {
    width: 108px;
    height: 108px;
    filter: drop-shadow(0 14px 30px rgba(0, 0, 0, 0.36));
  }
  .bookend-brand-text {
    text-align: left;
  }
  .bookend-brand-text h1 {
    font-size: 74px;
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1.02;
  }
  .bookend-brand-text p {
    font-size: 32px;
    font-weight: 600;
    color: #8fc6ef;
    margin-top: 4px;
  }
  .bookend-tag {
    font-size: 30px;
    line-height: 1.42;
    color: #eaf2f9;
    font-weight: 450;
    max-width: 920px;
    letter-spacing: -0.01em;
  }
  .bookend-pills {
    display: flex;
    gap: 14px;
    margin-top: 6px;
  }
  .bookend-pill {
    padding: 11px 22px;
    border-radius: 999px;
    font-size: 19px;
    font-weight: 650;
    background: rgba(255, 255, 255, 0.11);
    border: 1px solid rgba(255, 255, 255, 0.17);
    color: #e9f2fa;
  }
  .bookend-pill.accent {
    background: rgba(255, 139, 71, 0.2);
    border-color: rgba(255, 159, 102, 0.42);
    color: #ffb482;
  }
  .bookend-sub {
    margin-top: 6px;
    font-size: 19px;
    font-weight: 600;
    color: #8fc6ef;
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }

  /* Smooth vector cursor + click ripple */
  #cursor {
    position: fixed;
    left: 0;
    top: 0;
    width: 34px;
    height: 34px;
    z-index: 9300;
    pointer-events: none;
    filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.42));
  }
  #ripple {
    position: fixed;
    left: 0;
    top: 0;
    width: 48px;
    height: 48px;
    margin-left: -24px;
    margin-top: -24px;
    border-radius: 50%;
    border: 3px solid #ff8b47;
    background: rgba(255, 139, 71, 0.22);
    z-index: 9290;
    pointer-events: none;
    opacity: 0;
  }
</style>
</head>
<body>
  <div id="stage">
    <div id="app-shell">
      <div class="ol-topbar">
        <div class="ol-topbar-left">
          <span class="ol-file">canyon-microclimate.tex</span>
          <span class="ol-pill">Code / Visual</span>
        </div>
        <span class="ol-recompile">Recompile · PDF</span>
      </div>
      <div class="ol-workspace">
        <div id="editor-host"></div>
        <div class="ol-pdf-wrap">
          <div class="ol-pdf-page">
            <h2>1 &nbsp;Urban Canyon Microclimate</h2>
            <p id="pdf-p1">
              In order to quantify canyon cooling, we modeled the Regular Orthogonal pipeline of Section 2 in <em>Python</em> on a 200 &times; 200 m site (<code>run_lcz_benchmark.py</code>). Street trees shade pedestrians and lower mean radiant temperature across dense canyon blocks.
            </p>
            <p>
              Thermal storage within unshaded facades warms the boundary layer after sunset. Pervious courtyard plantings offset nocturnal heat retention.
            </p>
            <h2 class="sec2">2 &nbsp;Sensitivity Across Canyon Widths</h2>
            <p>
              We varied canyon width <em>w</em> = 10–20 m and aspect ratio <em>H/W</em> &isin; {0.5, 1.0, 2.0} across five random seeds. Narrow canyons reduced daytime peak surface temperature by 4.2 K.
            </p>
            <ul>
              <li>Aspect ratios above 1.5 trap longwave radiation at night.</li>
              <li>Street trees cool shaded sidewalks by 2.8 K.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  </div>

  <div id="callout">
    <span class="step-badge" id="callout-badge">Interactive Outline</span>
    <span class="step-text" id="callout-text">Inspect structure, switch Topics & Subjects lenses, and reorder sentences</span>
  </div>

  <div id="ripple"></div>
  <svg id="cursor" viewBox="0 0 28 28" xmlns="http://www.w3.org/2000/svg">
    <path d="M5.5 3.2L22.2 14.6L14.5 16.3L18.4 24.1L15.1 25.7L11.2 17.9L5.5 22.8Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.8" stroke-linejoin="round"/>
  </svg>

  <div class="bookend" id="intro" style="opacity: 0">
    <div class="bookend-card" id="intro-card">
      <div class="bookend-brand">
        <img src="${logoDataUrl}" alt="">
        <div class="bookend-brand-text">
          <h1>Draftwork</h1>
          <p>for Overleaf</p>
        </div>
      </div>
      <p class="bookend-tag">
        Outline sections, compare alternate sentence versions, and refine LaTeX prose—right inside Overleaf.
      </p>
      <div class="bookend-pills">
        <span class="bookend-pill">Outline &amp; Reorder</span>
        <span class="bookend-pill">Sentence Versions</span>
        <span class="bookend-pill">Visual LaTeX</span>
        <span class="bookend-pill accent">100% Local</span>
      </div>
    </div>
  </div>

  <div class="bookend" id="outro" style="opacity: 0">
    <div class="bookend-card" id="outro-card">
      <div class="bookend-brand">
        <img src="${logoDataUrl}" alt="">
        <div class="bookend-brand-text">
          <h1>Draftwork</h1>
          <p>for Overleaf</p>
        </div>
      </div>
      <p class="bookend-tag">
        Restructure manuscripts and test alternate phrasings without covering your PDF preview.
      </p>
      <div class="bookend-pills">
        <span class="bookend-pill">Outline &amp; Reorder</span>
        <span class="bookend-pill">Sentence Versions</span>
        <span class="bookend-pill">Visual LaTeX</span>
        <span class="bookend-pill accent">100% Local</span>
      </div>
      <p class="bookend-sub">Available on Chrome Web Store &amp; Firefox Add-ons</p>
    </div>
  </div>
</body>
</html>`;

const FPS = 30;
const DURATION = 15;
const TOTAL_FRAMES = FPS * DURATION; // 450 frames = 15.00s

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'draftwork-video-'));
console.log(`Rendering ${TOTAL_FRAMES} frames at 1920x1080 (${FPS}fps) in ${tmpDir}...`);

const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  await context.route('https://www.overleaf.com/**', (route) => {
    const url = route.request().url();
    if (url.endsWith('/ext.js')) {
      return route.fulfill({ body: extensionMain, contentType: 'text/javascript' });
    }
    if (url.endsWith('/overleaf.js')) {
      return route.fulfill({ body: overleafBundle, contentType: 'text/javascript' });
    }
    return route.fulfill({
      body: HTML.replace(
        '</body>',
        `<script>
          localStorage.setItem('draftwork.settings', JSON.stringify({
            open: true,
            tab: 'outline',
            sidebarWidth: 390,
            audience: 'Academic',
            highlights: true,
            hidden: [],
            stats: false,
            lens: 'all'
          }));
        </script>
        <script src="/ext.js"></script>
        <script src="/overleaf.js"></script>
        </body>`,
      ),
      contentType: 'text/html',
    });
  });

  const page = await context.newPage();
  await page.goto('https://www.overleaf.com/project/demo123', { waitUntil: 'load' });

  // Move CodeMirror view into #editor-host and load the showcase manuscript + pre-seed an alternate sentence version
  await page.evaluate((doc) => {
    const host = document.getElementById('editor-host');
    const view = window.view;
    host.appendChild(view.dom);
    window.openFile(doc);
    // Position cursor inside sentence 1
    view.dispatch({ selection: { anchor: 62 } });
  }, MANUSCRIPT);

  // Open both sections in Outline so cards are immediately visible, and pre-create 1 sharp alternate version
  await page.getByRole('button', { name: 'Show what is in Urban Canyon Microclimate' }).click();
  await page.getByRole('button', { name: 'Show what is in Sensitivity Across Canyon Widths' }).click();

  // Switch briefly to Rewrite to add an alternate version, then return to Outline for frame 0
  await page.getByRole('button', { name: 'Rewrite' }).click();
  await page.getByRole('button', { name: '+ New version' }).click();
  const vArea = page.getByRole('textbox', { name: 'Version 1' });
  await vArea.fill('Canopy shading simulations in \\emph{Python} (\\cref{sec:methods}) quantify cooling across a $200\\times 200\\,\\mathrm{m}$ canyon grid.');
  await vArea.dispatchEvent('change');
  await page.getByRole('button', { name: 'Outline' }).click();

  // Helper to get center coordinates of any locator inside page or shadow DOM
  async function centerOf(locator) {
    const box = await locator.boundingBox();
    if (!box) return { x: 420, y: 320 };
    return { x: Math.round(box.x + box.width * 0.5), y: Math.round(box.y + box.height * 0.5) };
  }

  // Measure initial UI target positions in Outline
  const posTopics = await centerOf(page.getByRole('button', { name: 'Topics' }));
  const posSubjects = await centerOf(page.getByRole('button', { name: 'Subjects' }));
  const posAll = await centerOf(page.getByRole('button', { name: 'All' }));
  const posRewriteTab = await centerOf(page.getByRole('button', { name: 'Rewrite' }));

  // Scheduled discrete actions at specific frame indices, returning updated target positions dynamically
  let posStepDown = { x: 640, y: 215 };
  let posUseSimpler = { x: 110, y: 660 };
  let posPinAlt = { x: 135, y: 815 };
  let posUseVersion = { x: 62, y: 815 };
  let posThemesSummary = { x: 180, y: 295 };
  let posCanyonChip = { x: 95, y: 375 };

  // Measure floating bar 'Move sentence down' button
  {
    const btn = page.getByRole('button', { name: 'Move sentence down' });
    if (await btn.count()) posStepDown = await centerOf(btn);
  }

  const clicks = []; // frame indices where a click ripple fires

  // Waypoints: [frame, () => {x, y}]
  // We compute smooth cursor interpolation segment-by-segment as actions happen!
  let cursorFrom = { x: 520, y: 420 };
  let cursorTo = posTopics;
  let segStart = 42;
  let segEnd = 82;

  function setSegment(startFrame, endFrame, nextTarget) {
    cursorFrom = { ...currentCursor };
    cursorTo = nextTarget;
    segStart = startFrame;
    segEnd = endFrame;
  }

  let currentCursor = { ...cursorFrom };
  let lastClickFrame = -100;
  let lastClickPos = { x: 0, y: 0 };

  function calloutForFrame(f) {
    if (f < 192) {
      return {
        badge: '1 · Interactive Outline',
        text: 'Switch All / Topics / Subjects lenses and reorder LaTeX sentences in place',
        opacity: f < 46 ? 0 : f > 184 ? clamp01((192 - f) / 8) : clamp01((f - 46) / 10),
      };
    }
    if (f < 332) {
      return {
        badge: '2 · Sentence Versions',
        text: 'Compare alternate phrasings side by side, swap in one click, or pin as % alt:',
        opacity: f < 200 ? clamp01((f - 192) / 8) : f > 324 ? clamp01((332 - f) / 8) : 1,
      };
    }
    return {
      badge: '3 · Thematic Threads',
      text: 'Highlight recurring anchor terms across your manuscript — 100% local & private',
      opacity: f < 340 ? clamp01((f - 332) / 8) : f > 392 ? clamp01((402 - f) / 10) : 1,
    };
  }

  for (let f = 0; f < TOTAL_FRAMES; f++) {
    // Trigger live extension interactions at exact frame cues
    if (f === 84) {
      await page.getByRole('button', { name: 'Topics' }).click();
      lastClickFrame = f;
      lastClickPos = { ...posTopics };
      setSegment(94, 118, posSubjects);
    } else if (f === 120) {
      await page.getByRole('button', { name: 'Subjects' }).click();
      lastClickFrame = f;
      lastClickPos = { ...posSubjects };
      setSegment(134, 152, posAll);
    } else if (f === 154) {
      await page.getByRole('button', { name: 'All' }).click();
      lastClickFrame = f;
      lastClickPos = { ...posAll };
      const btn = page.getByRole('button', { name: 'Move sentence down' });
      if (await btn.count()) posStepDown = await centerOf(btn);
      setSegment(158, 174, posStepDown);
    } else if (f === 176) {
      const btn = page.getByRole('button', { name: 'Move sentence down' });
      if (await btn.count()) await btn.click();
      lastClickFrame = f;
      lastClickPos = { ...posStepDown };
      setSegment(184, 204, posRewriteTab);
    } else if (f === 206) {
      // Move sentence back up cleanly so sentence 1 is selected for Rewrite showcase, then open Rewrite tab
      const upBtn = page.getByRole('button', { name: 'Move sentence up' });
      if (await upBtn.count()) await upBtn.click();
      await page.getByRole('button', { name: 'Rewrite' }).click();
      lastClickFrame = f;
      lastClickPos = { ...posRewriteTab };
      // Scroll Rewrite body so "This sentence", "Use To", and Version 1 are framed cleanly
      await page.evaluate(() => {
        const body = document.querySelector('draftwork-sidebar')?.shadowRoot?.querySelector('.body');
        if (body) body.scrollTop = 360;
      });
      const useTo = page.getByRole('button', { name: 'Use “To”' });
      if (await useTo.count()) posUseSimpler = await centerOf(useTo);
      setSegment(214, 238, posUseSimpler);
    } else if (f === 240) {
      const useTo = page.getByRole('button', { name: 'Use “To”' });
      if (await useTo.count()) await useTo.click();
      lastClickFrame = f;
      lastClickPos = { ...posUseSimpler };
      const pinBtn = page.getByRole('button', { name: 'Pin version 1' });
      if (await pinBtn.count()) posPinAlt = await centerOf(pinBtn);
      setSegment(248, 272, posPinAlt);
    } else if (f === 274) {
      const pinBtn = page.getByRole('button', { name: 'Pin version 1' });
      if (await pinBtn.count()) await pinBtn.click();
      lastClickFrame = f;
      lastClickPos = { ...posPinAlt };
      const useV1 = page.getByRole('button', { name: 'Use version 1' });
      if (await useV1.count()) posUseVersion = await centerOf(useV1);
      setSegment(284, 304, posUseVersion);
    } else if (f === 306) {
      const useV1 = page.getByRole('button', { name: 'Use version 1' });
      if (await useV1.count()) await useV1.click();
      await page.evaluate(() => {
        const p1 = document.getElementById('pdf-p1');
        if (p1) {
          p1.innerHTML =
            'Canopy shading simulations in <em>Python</em> (Section 2) quantify cooling across a 200 &times; 200 m canyon grid. Street trees shade pedestrians and lower mean radiant temperature across dense canyon blocks.';
        }
      });
      lastClickFrame = f;
      lastClickPos = { ...posUseVersion };
    } else if (f === 334) {
      // Scroll Rewrite panel back to top to showcase Thematic Strings
      await page.evaluate(() => {
        const body = document.querySelector('draftwork-sidebar')?.shadowRoot?.querySelector('.body');
        if (body) body.scrollTop = 0;
      });
      const summary = page.locator('.framing-box.themes summary');
      if (await summary.count()) posThemesSummary = await centerOf(summary);
      setSegment(334, 352, posThemesSummary);
    } else if (f === 354) {
      const summary = page.locator('.framing-box.themes summary');
      if (await summary.count()) await summary.click();
      lastClickFrame = f;
      lastClickPos = { ...posThemesSummary };
      const chip = page.locator('.code-chip.theme').first();
      if (await chip.count()) posCanyonChip = await centerOf(chip);
      setSegment(358, 372, posCanyonChip);
    } else if (f === 374) {
      const chip = page.locator('.code-chip.theme').first();
      if (await chip.count()) await chip.click();
      lastClickFrame = f;
      lastClickPos = { ...posCanyonChip };
    }

    // Interpolate cursor position smoothly
    const segT = segEnd > segStart ? clamp01((f - segStart) / (segEnd - segStart)) : 1;
    const eased = easeInOut(segT);
    currentCursor = {
      x: cursorFrom.x + (cursorTo.x - cursorFrom.x) * eased,
      y: cursorFrom.y + (cursorTo.y - cursorFrom.y) * eased,
    };

    // Intro opacity (0..36 full -> fade out 36..52)
    const introOpacity = f < 36 ? 1 : f < 52 ? 1 - easeInOut((f - 36) / 16) : 0;
    const introScale = f < 36 ? 0.96 + 0.04 * easeOut(clamp01(f / 22)) : 1 + 0.03 * easeInOut((f - 36) / 16);

    // App shell subtle entrance zoom (36..56)
    const shellScale = f < 36 ? 0.965 : f < 58 ? 0.965 + 0.035 * easeOut((f - 36) / 22) : 1;

    // Outro opacity (fade in 400..416 -> hold 416..449)
    const outroOpacity = f < 400 ? 0 : f < 416 ? easeInOut((f - 400) / 16) : 1;
    const outroScale = f < 400 ? 0.97 : 0.97 + 0.03 * easeOut(clamp01((f - 400) / 24));

    // Click ripple animation (12 frames)
    const sinceClick = f - lastClickFrame;
    const rippleActive = sinceClick >= 0 && sinceClick <= 12;
    const rippleProgress = rippleActive ? sinceClick / 12 : 0;
    const cursorPress = sinceClick >= 0 && sinceClick <= 4 ? 0.88 : 1;

    const callout = calloutForFrame(f);

    await page.evaluate(
      ({
        introOpacity,
        introScale,
        outroOpacity,
        outroScale,
        shellScale,
        cx,
        cy,
        cursorPress,
        cursorVisible,
        rippleActive,
        rippleProgress,
        rx,
        ry,
        callout,
      }) => {
        const intro = document.getElementById('intro');
        const introCard = document.getElementById('intro-card');
        intro.style.opacity = String(introOpacity);
        introCard.style.transform = `scale(${introScale.toFixed(4)})`;

        const outro = document.getElementById('outro');
        const outroCard = document.getElementById('outro-card');
        outro.style.opacity = String(outroOpacity);
        outroCard.style.transform = `scale(${outroScale.toFixed(4)})`;

        const shell = document.getElementById('app-shell');
        shell.style.transform = `scale(${shellScale.toFixed(4)})`;

        const cursor = document.getElementById('cursor');
        cursor.style.opacity = cursorVisible ? '1' : '0';
        cursor.style.transform = `translate(${cx.toFixed(1)}px, ${cy.toFixed(1)}px) scale(${cursorPress})`;

        const ripple = document.getElementById('ripple');
        if (rippleActive) {
          ripple.style.opacity = String((1 - rippleProgress) * 0.95);
          ripple.style.transform = `translate(${rx}px, ${ry}px) scale(${(0.45 + rippleProgress * 1.15).toFixed(3)})`;
        } else {
          ripple.style.opacity = '0';
        }

        const cEl = document.getElementById('callout');
        const cBadge = document.getElementById('callout-badge');
        const cText = document.getElementById('callout-text');
        cBadge.textContent = callout.badge;
        cText.textContent = callout.text;
        cEl.style.opacity = String(callout.opacity);
      },
      {
        introOpacity,
        introScale,
        outroOpacity,
        outroScale,
        shellScale,
        cx: currentCursor.x,
        cy: currentCursor.y,
        cursorPress,
        cursorVisible: f >= 46 && f <= 398,
        rippleActive,
        rippleProgress,
        rx: lastClickPos.x,
        ry: lastClickPos.y,
        callout,
      },
    );

    const framePath = path.join(tmpDir, `frame-${String(f).padStart(4, '0')}.jpg`);
    await page.screenshot({ path: framePath, type: 'jpeg', quality: 96 });
  }

  await context.close();
} finally {
  await browser.close();
}

const outMp4 = path.join(root, 'store/promo-video-15s.mp4');
execFileSync(
  'ffmpeg',
  [
    '-y',
    '-framerate',
    String(FPS),
    '-i',
    path.join(tmpDir, 'frame-%04d.jpg'),
    '-f',
    'lavfi',
    '-i',
    'anullsrc=channel_layout=stereo:sample_rate=48000',
    '-t',
    String(DURATION),
    '-c:v',
    'libx264',
    '-profile:v',
    'high',
    '-crf',
    '17',
    '-preset',
    'slow',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-shortest',
    '-movflags',
    '+faststart',
    outMp4,
  ],
  { stdio: 'inherit' },
);

fs.rmSync(tmpDir, { recursive: true, force: true });

const outGif = path.join(root, 'store/promo-demo.gif');
execFileSync(
  'ffmpeg',
  [
    '-y',
    '-i',
    outMp4,
    '-vf',
    'fps=15,scale=960:-1:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle',
    '-loop',
    '0',
    outGif,
  ],
  { stdio: 'inherit' },
);
console.log(`Saved 15s 1080p promo video to ${outMp4} and README GIF to ${outGif}`);
