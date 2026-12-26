import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { chromium } from '@playwright/test';
import { buildSync } from 'esbuild';

const root = process.cwd();
const logoSvg = fs.readFileSync(path.join(root, 'src/logo.svg'), 'utf8');
const logoDataUrl = `data:image/svg+xml;base64,${Buffer.from(logoSvg).toString('base64')}`;

/** Encode raw RGBA Uint8Array (width * height * 4) into a 24-bit RGB PNG (color type 2, no alpha). */
function encodeRgb24Png(width, height, rgba) {
  const rowBytes = 1 + width * 3;
  const raw = Buffer.allocUnsafe(rowBytes * height);
  for (let y = 0; y < height; y++) {
    const rowOffset = y * rowBytes;
    raw[rowOffset] = 0;
    for (let x = 0; x < width; x++) {
      const src = (y * width + x) * 4;
      const dst = rowOffset + 1 + x * 3;
      raw[dst] = rgba[src];
      raw[dst + 1] = rgba[src + 1];
      raw[dst + 2] = rgba[src + 2];
    }
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(body) >>> 0, 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2; // 24-bit truecolor RGB, NO alpha
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function capturePageAsRgb24(page, width, height, outPath) {
  const png2x = await page.screenshot({ type: 'png' });
  const b64 = png2x.toString('base64');
  const rgbaArray = await page.evaluate(
    async ({ b64Data, w, h }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64Data}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { alpha: false });
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);
      return Array.from(ctx.getImageData(0, 0, w, h).data);
    },
    { b64Data: b64, w: width, h: height },
  );
  fs.writeFileSync(outPath, encodeRgb24Png(width, height, rgbaArray));
}

async function renderRgb24Tile(browser, width, height, html, outPath) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  await capturePageAsRgb24(page, width, height, outPath);
  await context.close();
}

async function renderLogoPng(browser, size, outPath, padding = 0) {
  const context = await browser.newContext({
    viewport: { width: size, height: size },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const inner = size - padding * 2;
  const shadow = padding > 0 ? 'filter: drop-shadow(0 3px 6px rgba(8, 22, 38, 0.28));' : '';
  await page.setContent(
    `<!doctype html><style>html,body{margin:0;padding:0;width:${size}px;height:${size}px;background:transparent;overflow:hidden;display:flex;align-items:center;justify-content:center}img{display:block;width:${inner}px;height:${inner}px;${shadow}}</style><img src="${logoDataUrl}">`,
    { waitUntil: 'load' },
  );
  await page.screenshot({ path: outPath, type: 'png', omitBackground: true });
  await context.close();
}

// 1. Small Promo Tile (440x280) — saturated brand palette, minimal bold text legible at 220x140 (half size), defined border, no white/gray blocks
const smallHtml = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 440px;
    height: 280px;
    overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
    background: radial-gradient(125% 125% at 15% 12%, #2667a0 0%, #153c61 56%, #0c233a 100%);
    color: #ffffff;
  }
  .frame {
    width: 440px;
    height: 280px;
    padding: 26px 28px 24px;
    border: 1.5px solid rgba(154, 208, 245, 0.28);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    position: relative;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .brand img {
    width: 54px;
    height: 54px;
    flex-shrink: 0;
    filter: drop-shadow(0 6px 14px rgba(4, 12, 22, 0.36));
  }
  .brand-text h1 {
    font-size: 30px;
    font-weight: 800;
    letter-spacing: -0.025em;
    line-height: 1.04;
    color: #ffffff;
  }
  .brand-text p {
    margin-top: 2px;
    font-size: 16px;
    font-weight: 700;
    color: #8fd0ff;
    letter-spacing: -0.005em;
  }
  .headline {
    font-size: 23px;
    line-height: 1.28;
    font-weight: 750;
    letter-spacing: -0.02em;
    color: #f4f9fe;
  }
  .headline span {
    color: #ff9d63;
  }
  .badges {
    display: flex;
    align-items: center;
    gap: 9px;
  }
  .badge {
    padding: 7px 13px;
    border-radius: 999px;
    font-size: 13.5px;
    font-weight: 700;
    background: rgba(15, 42, 68, 0.72);
    border: 1.5px solid rgba(143, 198, 239, 0.32);
    color: #eaf4fc;
    white-space: nowrap;
  }
  .badge.accent {
    background: #ff8b47;
    border-color: #ffa56e;
    color: #0d2033;
  }
</style>
</head>
<body>
  <div class="frame">
    <div class="brand">
      <img src="${logoDataUrl}" alt="">
      <div class="brand-text">
        <h1>Draftwork</h1>
        <p>for Overleaf</p>
      </div>
    </div>
    <p class="headline">
      Outline sections &amp; compare <span>sentence versions</span> in LaTeX.
    </p>
    <div class="badges">
      <span class="badge">Outline</span>
      <span class="badge">Versions</span>
      <span class="badge accent">100% Local</span>
    </div>
  </div>
</body>
</html>`;

// 2. Marquee Promo Tile (1400x560) — saturated brand palette, uncluttered dark-mode vector card graphic (NOT a raw white screenshot!), bold half-size-legible type, defined edge
const marqueeHtml = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1400px;
    height: 560px;
    overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
    background: radial-gradient(115% 135% at 16% 16%, #2668a3 0%, #143a5e 54%, #0b2136 100%);
    color: #ffffff;
  }
  .frame {
    width: 1400px;
    height: 560px;
    border: 2px solid rgba(154, 208, 245, 0.26);
    padding: 58px 74px;
    display: grid;
    grid-template-columns: 600px 1fr;
    gap: 58px;
    align-items: center;
  }
  .left {
    display: flex;
    flex-direction: column;
    gap: 30px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 24px;
  }
  .brand img {
    width: 92px;
    height: 92px;
    flex-shrink: 0;
    filter: drop-shadow(0 10px 24px rgba(4, 12, 22, 0.42));
  }
  .brand-text h1 {
    font-size: 62px;
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1.02;
    color: #ffffff;
  }
  .brand-text p {
    margin-top: 4px;
    font-size: 27px;
    font-weight: 700;
    color: #8fd0ff;
  }
  .headline {
    font-size: 34px;
    line-height: 1.3;
    font-weight: 750;
    letter-spacing: -0.02em;
    color: #f3f8fd;
  }
  .headline span {
    color: #ff9d63;
  }
  .badges {
    display: flex;
    gap: 12px;
  }
  .badge {
    padding: 11px 20px;
    border-radius: 999px;
    font-size: 18px;
    font-weight: 700;
    background: rgba(12, 34, 56, 0.72);
    border: 1.5px solid rgba(143, 198, 239, 0.34);
    color: #ebf4fc;
  }
  .badge.accent {
    background: #ff8b47;
    border-color: #ffa773;
    color: #0d2033;
  }

  /* Stylized vector product graphic: saturated dark-navy cards, zero tiny text, bold visual hierarchy */
  .graphic {
    display: flex;
    flex-direction: column;
    gap: 18px;
    padding: 28px;
    border-radius: 22px;
    background: linear-gradient(160deg, rgba(16, 44, 72, 0.92), rgba(9, 26, 44, 0.95));
    border: 1.5px solid rgba(143, 198, 239, 0.28);
    box-shadow: 0 28px 64px rgba(3, 10, 20, 0.52);
  }
  .g-tabs {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 4px;
  }
  .g-switch {
    display: inline-flex;
    padding: 4px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.07);
    gap: 4px;
  }
  .g-tab {
    padding: 8px 20px;
    border-radius: 9px;
    font-size: 16px;
    font-weight: 750;
    color: #9ec8ea;
  }
  .g-tab.active {
    background: #256399;
    color: #ffffff;
  }
  .g-tag {
    font-size: 15px;
    font-weight: 700;
    color: #8fd0ff;
    padding: 6px 14px;
    border-radius: 999px;
    background: rgba(37, 99, 153, 0.32);
  }
  .g-card {
    padding: 18px 22px;
    border-radius: 15px;
    background: rgba(255, 255, 255, 0.06);
    border: 1.5px solid rgba(143, 198, 239, 0.18);
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .g-card.highlight {
    background: linear-gradient(135deg, rgba(255, 139, 71, 0.18), rgba(37, 99, 153, 0.28));
    border-color: #ff9454;
    box-shadow: 0 10px 28px rgba(255, 139, 71, 0.14);
  }
  .g-grip {
    display: grid;
    grid-template-columns: 5px 5px;
    gap: 4px;
    opacity: 0.65;
    flex-shrink: 0;
  }
  .g-grip i {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: #9ec8ea;
    display: block;
  }
  .g-card.highlight .g-grip i {
    background: #ffb282;
  }
  .g-lines {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 9px;
  }
  .g-title {
    font-size: 19px;
    font-weight: 750;
    color: #ffffff;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .g-pill {
    font-size: 13.5px;
    font-weight: 800;
    padding: 4px 11px;
    border-radius: 999px;
    background: #ff8b47;
    color: #0d2033;
  }
  .g-pill.subtle {
    background: rgba(143, 208, 255, 0.18);
    color: #9ed4ff;
  }
  .g-bar {
    height: 9px;
    border-radius: 999px;
    background: rgba(203, 228, 248, 0.24);
    width: 88%;
  }
  .g-bar.short {
    width: 62%;
  }
  .g-card.highlight .g-bar {
    background: rgba(255, 198, 163, 0.48);
  }
</style>
</head>
<body>
  <div class="frame">
    <div class="left">
      <div class="brand">
        <img src="${logoDataUrl}" alt="">
        <div class="brand-text">
          <h1>Draftwork</h1>
          <p>for Overleaf</p>
        </div>
      </div>
      <p class="headline">
        Restructure LaTeX sections &amp; test <span>sentence versions</span> side by side.
      </p>
      <div class="badges">
        <span class="badge">Outline &amp; Reorder</span>
        <span class="badge">Sentence Versions</span>
        <span class="badge accent">100% Local</span>
      </div>
    </div>

    <div class="graphic">
      <div class="g-tabs">
        <div class="g-switch">
          <span class="g-tab active">Outline</span>
          <span class="g-tab">Rewrite</span>
        </div>
        <span class="g-tag">\section · LaTeX</span>
      </div>
      <div class="g-card">
        <div class="g-grip"><i></i><i></i><i></i><i></i><i></i><i></i></div>
        <div class="g-lines">
          <div class="g-title">
            <span>1. Urban Canyon Microclimate</span>
            <span class="g-pill subtle">Topics · Subjects</span>
          </div>
          <div class="g-bar"></div>
        </div>
      </div>
      <div class="g-card highlight">
        <div class="g-grip"><i></i><i></i><i></i><i></i><i></i><i></i></div>
        <div class="g-lines">
          <div class="g-title">
            <span>Alternate Sentence Version</span>
            <span class="g-pill">Swap · % alt:</span>
          </div>
          <div class="g-bar"></div>
          <div class="g-bar short"></div>
        </div>
      </div>
      <div class="g-card">
        <div class="g-grip"><i></i><i></i><i></i><i></i><i></i><i></i></div>
        <div class="g-lines">
          <div class="g-title">
            <span>2. Sensitivity Across Street Widths</span>
            <span class="g-pill subtle">PDF Uncovered</span>
          </div>
          <div class="g-bar short"></div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;

// 3. Five Full-Bleed 1280x800 Screenshots (square corners, zero outer padding, brand-matched visual callout badge)
const overleafBundle = buildSync({
  entryPoints: [path.join(root, 'test/overleaf.ts')],
  bundle: true,
  write: false,
}).outputFiles[0].text;

const extensionMain = fs.readFileSync(path.join(root, 'extension/main.js'), 'utf8');

const MANUSCRIPT = [
  '\\section{Urban Canyon Microclimate}',
  '\\label{sec:canyon}',
  'Standard canyon models assume uniform street widths. However, real blocks diverge from this assumption and bias wind risk estimates. In order to quantify canyon cooling, we modeled the Regular Orthogonal pipeline of \\cref{sec:methods} in \\emph{Python} on a $200\\times 200\\,\\mathrm{m}$ site (\\code{run\\_lcz\\_benchmark.py}). Street trees shade pedestrians and lower mean radiant temperature across dense canyon blocks.',
  '',
  'Thermal storage within unshaded facades warms the boundary layer after sunset. Pervious courtyard plantings offset nocturnal heat retention.',
  '',
  '\\section{Sensitivity Across Canyon Widths}',
  'We varied canyon width $w = 10$--$20\\,\\mathrm{m}$ and aspect ratio $H/W \\in \\{0.5, 1.0, 2.0\\}$ across five random seeds. Narrow canyons reduced daytime peak surface temperature by $4.2\\,\\mathrm{K}$.',
  '',
  '\\begin{itemize}',
  '  \\item Aspect ratios above $1.5$ trap longwave radiation at night.',
  '  \\item Street trees cool shaded canyon sidewalks by $2.8\\,\\mathrm{K}$.',
  '\\end{itemize}',
].join('\n');

const SCREENSHOT_SHELL = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1280px;
    height: 800px;
    overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
    background: #ffffff;
  }
  .ol-topbar {
    height: 42px;
    background: #1e2530;
    color: #e9eef5;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 16px;
    font-size: 13px;
  }
  .ol-topbar-left {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .ol-file { font-weight: 650; color: #ffffff; }
  .ol-pill {
    padding: 3px 9px;
    border-radius: 5px;
    background: rgba(255, 255, 255, 0.1);
    color: #cbd5e1;
    font-size: 12px;
  }
  .ol-recompile {
    padding: 5px 12px;
    border-radius: 5px;
    background: #2f855a;
    color: #ffffff;
    font-weight: 650;
    font-size: 12.5px;
  }
  .ol-workspace {
    height: 758px;
    display: grid;
    grid-template-columns: 880px 400px;
    background: #f4f6f8;
  }
  #editor-host {
    position: relative;
    height: 758px;
    background: #ffffff;
    border-right: 1px solid #d4dce3;
    overflow: hidden;
  }
  #editor-host .cm-editor {
    height: 100% !important;
    font-size: 13.5px;
  }
  #editor-host .cm-scroller {
    font-family: "JetBrains Mono", "SF Mono", Menlo, Consolas, monospace;
    line-height: 1.58;
    padding: 14px 18px 36px 14px;
  }
  .ol-pdf-wrap {
    background: #e3e7ec;
    padding: 20px 22px;
    overflow: hidden;
    display: flex;
    justify-content: center;
  }
  .ol-pdf-page {
    width: 100%;
    background: #ffffff;
    border-radius: 2px;
    box-shadow: 0 3px 14px rgba(15, 23, 42, 0.12);
    padding: 30px 30px;
    color: #182026;
    font-family: "Georgia", "Times New Roman", serif;
    font-size: 12.5px;
    line-height: 1.55;
  }
  .ol-pdf-page h2 { font-size: 15.5px; margin: 0 0 10px; font-weight: 700; }
  .ol-pdf-page h2.sec2 { margin-top: 18px; }
  .ol-pdf-page p { margin-bottom: 10px; text-align: justify; }
  .ol-pdf-page ul { margin: 6px 0 0 18px; }
  .ol-pdf-page li { margin-bottom: 5px; }
  .ol-pdf-page code { font-family: "SF Mono", Menlo, monospace; font-size: 11.5px; }

  /* Brand-consistent visual aid pill (CWS guideline: clear visual aid without overwhelming text) */
  #aid {
    position: fixed;
    right: 18px;
    bottom: 16px;
    z-index: 9000;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 16px 8px 10px;
    border-radius: 999px;
    background: linear-gradient(135deg, #153c61, #0d253d);
    border: 1.5px solid rgba(143, 208, 255, 0.42);
    box-shadow: 0 10px 26px rgba(9, 24, 40, 0.38);
    color: #ffffff;
  }
  #aid img {
    width: 22px;
    height: 22px;
  }
  #aid .tag {
    padding: 3px 9px;
    border-radius: 999px;
    background: #ff8b47;
    color: #0d2033;
    font-size: 12px;
    font-weight: 800;
  }
  #aid .caption {
    font-size: 13px;
    font-weight: 650;
    color: #f0f7fd;
    letter-spacing: -0.005em;
  }
</style>
</head>
<body>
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
        <p>
          Standard canyon models assume uniform street widths. However, real blocks diverge from this assumption and bias wind risk estimates. In order to quantify canyon cooling, we modeled the Regular Orthogonal pipeline of Section 2 in <em>Python</em> on a 200 &times; 200 m site (<code>run_lcz_benchmark.py</code>). Street trees shade pedestrians and lower mean radiant temperature across dense canyon blocks.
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
          <li>Street trees cool shaded canyon sidewalks by 2.8 K.</li>
        </ul>
      </div>
    </div>
  </div>
  <div id="aid">
    <img src="${logoDataUrl}" alt="">
    <span class="tag" id="aid-tag">Interactive Outline</span>
    <span class="caption" id="aid-caption">Drag sections &amp; sentences — PDF stays uncovered</span>
  </div>
</body>
</html>`;

async function generateFiveScreenshots(browser) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
  });
  await context.route('https://www.overleaf.com/**', (route) => {
    const url = route.request().url();
    if (url.endsWith('/ext.js')) return route.fulfill({ body: extensionMain, contentType: 'text/javascript' });
    if (url.endsWith('/overleaf.js')) return route.fulfill({ body: overleafBundle, contentType: 'text/javascript' });
    return route.fulfill({
      body: SCREENSHOT_SHELL.replace(
        '</body>',
        `<script>
          localStorage.setItem('draftwork.settings', JSON.stringify({
            open: true,
            tab: 'outline',
            sidebarWidth: 336,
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
  await page.goto('https://www.overleaf.com/project/cwsdemo', { waitUntil: 'load' });
  await page.evaluate((doc) => {
    const host = document.getElementById('editor-host');
    host.appendChild(window.view.dom);
    window.openFile(doc);
    // Place cursor inside "In order to quantify canyon cooling..." sentence
    const idx = doc.indexOf('In order to quantify');
    window.view.dispatch({ selection: { anchor: idx + 12 } });
  }, MANUSCRIPT);

  const setAid = (tag, caption) =>
    page.evaluate(
      ({ t, c }) => {
        document.getElementById('aid-tag').textContent = t;
        document.getElementById('aid-caption').textContent = c;
      },
      { t: tag, c: caption },
    );

  // Add & pin an alternate version so the badge "1 version" shows in Outline too
  await page.getByRole('button', { name: 'Rewrite' }).click();
  await page.getByRole('button', { name: '+ New version' }).click();
  const vArea = page.getByRole('textbox', { name: 'Version 1' });
  await vArea.fill('Canopy shading simulations in \\emph{Python} (\\cref{sec:methods}) quantify cooling across a $200\\times 200\\,\\mathrm{m}$ canyon grid.');
  await vArea.dispatchEvent('change');
  await page.getByRole('button', { name: 'Pin version 1' }).click();

  // Screenshot 1: Interactive Outline (All lens, sections expanded, Visual LaTeX chips + floating move bar)
  await page.getByRole('button', { name: 'Outline' }).click();
  await page.getByRole('button', { name: 'Show what is in Urban Canyon Microclimate' }).click();
  await page.getByRole('button', { name: 'Show what is in Sensitivity Across Canyon Widths' }).click();
  await setAid('1 · Interactive Outline', 'Drag sections, paragraphs, or sentences — PDF stays uncovered');
  await capturePageAsRgb24(page, 1280, 800, path.join(root, 'store/screenshot-1-outline.png'));

  // Screenshot 2: Outline Subjects Lens (underlined grammatical subjects across paragraphs)
  await page.getByRole('button', { name: 'Subjects' }).click();
  await setAid('2 · Topics & Subjects Lenses', 'Scan opening topic sentences and grammatical subjects at a glance');
  await capturePageAsRgb24(page, 1280, 800, path.join(root, 'store/screenshot-2-lenses.png'));
  await page.getByRole('button', { name: 'All' }).click();

  // Screenshot 3: Alternate Sentence Versions & % alt: Pinning
  await page.getByRole('button', { name: 'Rewrite' }).click();
  await page.evaluate(() => {
    const body = document.querySelector('draftwork-sidebar')?.shadowRoot?.querySelector('.body');
    if (body) body.scrollTop = 430;
  });
  await setAid('3 · Sentence Versions', 'Compare alternate phrasings side by side or pin as % alt: in .tex');
  await capturePageAsRgb24(page, 1280, 800, path.join(root, 'store/screenshot-3-versions.png'));

  // Screenshot 4: LaTeX-Aware Prose Checks, Opening Value Codes & Disregard
  await page.evaluate(() => {
    const body = document.querySelector('draftwork-sidebar')?.shadowRoot?.querySelector('.body');
    if (body) body.scrollTop = 0;
  });
  await page.locator('.framing-box.opening summary').click();
  await setAid('4 · LaTeX-Aware Revision', 'Check opening framing & simplify wording — ignores math, figures & BibTeX');
  await capturePageAsRgb24(page, 1280, 800, path.join(root, 'store/screenshot-4-rewrite.png'));
  await page.locator('.framing-box.opening summary').click();

  // Screenshot 5: Thematic Strings Highlighting & Opening <-> Conclusion Alignment
  await page.locator('.framing-box.themes summary').click();
  await page.locator('.code-chip.theme').first().click();
  await page.locator('.framing-box.tutino summary').click();
  await setAid('5 · Thematic Threads', 'Highlight recurring anchor terms & check opening-to-conclusion alignment');
  await capturePageAsRgb24(page, 1280, 800, path.join(root, 'store/screenshot-5-themes.png'));

  await context.close();
}

const browser = await chromium.launch();
try {
  // CWS-compliant Store Icon: 128x128 canvas with 96x96 icon + 16px transparent margin on all sides
  await renderLogoPng(browser, 128, path.join(root, 'store/store-icon-128x128.png'), 16);
  await renderLogoPng(browser, 128, path.join(root, 'store/logo-128.png'), 0);
  await renderLogoPng(browser, 256, path.join(root, 'store/logo-256.png'), 0);
  await renderLogoPng(browser, 512, path.join(root, 'store/logo-512.png'), 0);

  await renderRgb24Tile(browser, 440, 280, smallHtml, path.join(root, 'store/promo-small-2-440x280.png'));
  await renderRgb24Tile(browser, 1400, 560, marqueeHtml, path.join(root, 'store/promo-marquee-1400x560.png'));
  await generateFiveScreenshots(browser);
} finally {
  await browser.close();
}
console.log('Generated CWS-padded store icon, promo tiles, and 5 full-bleed 1280x800 screenshots in store/');
