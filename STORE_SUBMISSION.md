# Store Submission Guide (Chrome Web Store & Firefox Add-ons)

Run `npm run pack` to build the verified upload archives in `dist/`:

- **`dist/draftwork-overleaf-0.4.25-extension.zip`** — Upload this to **Chrome Web Store** AND as the add-on package on **Firefox Add-ons (AMO)**. (`manifest.json` sits at the zip root, required by AMO.)
- **`dist/draftwork-overleaf-0.4.25-source.zip`** — Upload this on **Firefox Add-ons (AMO)** when prompted *"Do you need to submit source code? → Yes"*.

Visual store assets in `store/` (built via `node scripts/generate-promos.mjs` & `node scripts/generate-video.mjs`, following all Chrome Web Store quality listing guidelines):

- **Store Icon (`128×128` PNG with CWS-standard `96×96` mark + `16px` transparent padding):** `store/store-icon-128x128.png` *(full-bleed PNGs also at `store/logo-128.png`, `store/logo-256.png`, `store/logo-512.png`)*
- **5 Full-Bleed `1280×800` Screenshots (24-bit RGB PNG, no alpha, square corners, zero padding, minimal visual callout aids):**
  1. `store/screenshot-1-outline.png` — Interactive Outline, Visual LaTeX preview, and drag/step reordering
  2. `store/screenshot-2-lenses.png` — Outline `Topics` & `Subjects` lenses for scanning paragraph structure
  3. `store/screenshot-3-versions.png` — Alternate Sentence Versions & `% alt:` source comment pinning
  4. `store/screenshot-4-rewrite.png` — LaTeX-aware prose suggestions, Opening value codes, and one-click Disregard
  5. `store/screenshot-5-themes.png` — Thematic string highlighting & Opening-to-Conclusion alignment check
- **Small Promo Tile (`440×280`, 24-bit RGB PNG, no alpha — saturated colors, defined edges, legible at half size, omits "Academic Readability"):** `store/promo-small-2-440x280.png`
- **Marquee Promo Tile (`1400×560`, 24-bit RGB PNG, no alpha — uncluttered vector illustration, saturated colors, legible at half size, omits "Academic Readability"):** `store/promo-marquee-1400x560.png`
- **15-Second 1080p Promo Video (`1920×1080`, 16:9 MP4):** `store/promo-video-15s.mp4`

---

## 1. Chrome Web Store (Developer Dashboard)

1. Open https://chrome.google.com/webstore/devconsole.
2. Upload `dist/draftwork-overleaf-0.4.25-extension.zip`.

### Store Listing Tab

- **Title (22 chars — concise, descriptive, unique):**
  `Draftwork for Overleaf`
- **Summary (84 / 132 chars — plain text, action-focused, zero superlatives):**
  `Outline LaTeX sections, compare sentence versions, and refine prose inside Overleaf.`
- **Category:** `Productivity → Tools` (or `Productivity → Workflow & Planning`)
- **Language:** `English`
- **Description (~675 chars — concise overview + 5 one-line bullets + privacy note):**
  ```text
  Draftwork adds a resizable Outline and Rewrite sidebar inside Overleaf's LaTeX editor without covering your PDF preview.

  Features
  - Outline & Reorder: Fold sections open and drag sections, paragraphs, or sentences into place.
  - Topic & Subject Lenses: Scan topic sentences or grammatical subjects across paragraphs.
  - Sentence Versions: Compare alternatives side by side, swap in one click, or pin as % alt: in .tex.
  - Visual LaTeX: Renders \emph, \texttt, \cref, \cite, lists, and inline math ($...$) in cards.
  - 100% Local & LaTeX-Aware: Runs entirely in your browser and turns off inside figures, tables, equations, and BibTeX.

  Independent extension; not affiliated with Overleaf.
  ```
- **Store Icon:** Upload `store/store-icon-128x128.png` (`96×96` icon centered in `16px` transparent padding per Chrome Web Store icon guidelines).
- **Screenshots (upload all 5 in order):**
  1. `store/screenshot-1-outline.png`
  2. `store/screenshot-2-lenses.png`
  3. `store/screenshot-3-versions.png`
  4. `store/screenshot-4-rewrite.png`
  5. `store/screenshot-5-themes.png`
- **YouTube URL:** Upload `store/promo-video-15s.mp4` to YouTube as **Public** or **Unlisted**, then paste `https://www.youtube.com/watch?v=YOUR_VIDEO_ID`.
- **Small Promo Tile (`440×280`):** Upload `store/promo-small-2-440x280.png`.
- **Marquee Promo Tile (`1400×560`):** Upload `store/promo-marquee-1400x560.png`.
- **Official URL / Website:** `https://github.com/kastnerp/draftwork-overleaf`
- **Support URL:** `https://github.com/kastnerp/draftwork-overleaf/issues`

### Privacy Practices Tab

- **Single Purpose Description:**
  ```text
  Adds an in-editor document outline, sentence version manager, and local LaTeX prose revision sidebar inside Overleaf project pages.
  ```
- **Host Permission Justification (`https://*.overleaf.com/project/*`):**
  ```text
  Draftwork runs solely on Overleaf project editor pages (`https://*.overleaf.com/project/*`) in the MAIN execution world so it can listen for Overleaf's `UNSTABLE_editor:extensions` CustomEvent and register a CodeMirror 6 ViewPlugin inside the LaTeX editor. All processing runs locally in memory; no data is transmitted off the page.
  ```
- **Are you using remote code?** Select **No, I am not using remote code**.
- **Data Usage:** Leave every data-collection checkbox **unchecked**, and check all three certification boxes confirming you do not collect or sell user data.
- **Privacy Policy URL:** `https://github.com/kastnerp/draftwork-overleaf/blob/main/PRIVACY.md`

---

## 2. Firefox Add-ons (`addons.mozilla.org`)

1. Open https://addons.mozilla.org/developers/addon/submit/distribution.
2. Choose **On this site** (listed on AMO) and upload `dist/draftwork-overleaf-0.4.25-extension.zip`.
3. **Do you need to submit source code?** Select **Yes** and upload `dist/draftwork-overleaf-0.4.25-source.zip`.
4. **Notes to Reviewer (mandatory when submitting source code — copy-paste):**
   ```text
   Build environment: Node.js 22.18 or later (tested on macOS / Linux with Node 22+).

   Exact steps to reproduce `extension/main.js` from the uploaded source zip:
   1. Unzip the source archive and `cd` into the directory.
   2. Run `npm ci` (installs TypeScript and esbuild from package-lock.json).
   3. Run `npm run build` (runs `tsc` typecheck and bundles `src/main.ts` into `extension/main.js` via esbuild, inlining `src/*.css` and `src/logo.svg` as text).

   Architecture note: The content script runs at `document_start` in `world: "MAIN"` on `https://*.overleaf.com/project/*` solely to receive Overleaf's `UNSTABLE_editor:extensions` CustomEvent and register a CodeMirror 6 ViewPlugin. The extension makes zero network requests and stores data only in `localStorage` on `overleaf.com`.
   ```
5. Paste the same Summary, Description, all 5 Screenshots (`store/screenshot-1-outline.png` .. `store/screenshot-5-themes.png`), Homepage URL, Support URL, and Privacy Policy text from `PRIVACY.md`.

---

## 3. Automated Publishing via GitHub Actions

Once your first version has been manually created on the Chrome Web Store, `.github/workflows/publish.yml` automates every future release whenever you push a `v*.*.*` tag (or trigger **Publish Extension** manually under the **Actions** tab):

```bash
git commit -am "Release v0.4.25"
git tag v0.4.25
git push origin main --tags
```

### Required GitHub Secrets (`Settings → Secrets and variables → Actions`)

**For Firefox Add-ons (AMO):**
- `AMO_API_KEY` — Your **JWT issuer** from https://addons.mozilla.org/developers/addon/api/key/
- `AMO_API_SECRET` — Your **JWT secret** from the same page

**For Chrome Web Store (API v2):**
- `CWS_PUBLISHER_ID` — Your Publisher ID (Chrome Web Store Developer Dashboard → **Account**)
- `CWS_EXTENSION_ID` — Your 32-character Extension ID (shown on the item page after first upload)
- **Authentication (choose either OAuth Refresh Token secrets OR Google Cloud OIDC variables):**
  - *Option A (OAuth secrets):* `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN`
  - *Option B (Keyless Google Cloud OIDC repository variables):* `CWS_WIF_PROVIDER` and `CWS_SERVICE_ACCOUNT`
