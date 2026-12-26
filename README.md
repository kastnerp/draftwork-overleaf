<div align="center">
  <img src="src/logo.svg" width="64" height="64" alt="Draftwork logo" />
  <h1>Draftwork for Overleaf</h1>
  <p><strong>Outline LaTeX sections, compare sentence versions, and refine prose inside Overleaf—100% locally.</strong></p>
  <p>
    <a href="https://addons.mozilla.org/en-US/firefox/addon/draftwork-for-overleaf/versions/"><img src="https://img.shields.io/badge/Firefox_Add--ons-available-ff7139?logo=firefox&logoColor=white" alt="Firefox Add-ons" /></a>
    <a href="https://github.com/kastnerp/draftwork-overleaf/releases"><img src="https://img.shields.io/github/v/release/kastnerp/draftwork-overleaf?color=1d4f7c&label=release" alt="GitHub Release" /></a>
    <a href="https://github.com/kastnerp/draftwork-overleaf/actions/workflows/ci.yml"><img src="https://github.com/kastnerp/draftwork-overleaf/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <img src="https://img.shields.io/badge/Manifest-V3-2f855a" alt="Manifest V3" />
    <a href="PRIVACY.md"><img src="https://img.shields.io/badge/privacy-100%25_local-0f2a44" alt="100% Local Privacy" /></a>
  </p>
</div>

<p align="center">
  <a href="store/promo-video-15s.mp4">
    <img src="store/promo-demo.gif" width="880" alt="Draftwork for Overleaf 15-second demo (click for 1080p MP4)" />
  </a>
  <br />
  <sub>Click preview to open the full <a href="store/promo-video-15s.mp4">15-second 1080p MP4</a>.</sub>
</p>

## Features

- **Interactive Outline & Reordering** — Resizable left sidebar inside the editor (never covers Overleaf's PDF preview). Drag sections, paragraphs, list items, or sentences, or step them with `Ctrl+Shift+↑/↓` and `Ctrl+Alt+Shift+↑/↓`.
- **Topics & Subjects Lenses** — Switch between **All** sentences, opening **Topics**, or underlined grammatical **Subjects** to audit paragraph flow.
- **Sentence Versions & `% alt:` Pinning** — Keep multiple phrasings beside any sentence, swap in one click with Overleaf Undo/Redo, or pin versions as `% alt:` comments in `.tex`.
- **Visual LaTeX & Math** — Renders `\emph`, `\textbf`, `\texttt`, `\cref`, `\cite`, lists, and inline math (`$...$`) cleanly inside cards.
- **LaTeX-Aware Prose Tools** — Highlights recurring thematic anchors, checks opening-to-conclusion alignment, suggests concise wording, and stays quiet inside figures, tables, equations, and BibTeX.

## Screenshots

| Interactive Outline | Topics & Subjects Lenses |
| --- | --- |
| ![Interactive Outline](store/screenshot-1-outline.png) | ![Topics and Subjects Lenses](store/screenshot-2-lenses.png) |

| Sentence Versions & `% alt:` | LaTeX-Aware Revision |
| --- | --- |
| ![Sentence Versions](store/screenshot-3-versions.png) | ![LaTeX-Aware Revision](store/screenshot-4-rewrite.png) |

<p align="center">
  <img src="store/screenshot-5-themes.png" width="880" alt="Thematic string highlighting and Opening-to-Conclusion check" />
</p>

## Local Install & Development

Requires **Node.js 22.18+**.

```bash
npm ci
npm run build      # builds extension/main.js
npm test           # unit tests
npm run e2e        # Playwright Chromium e2e suite
npm run pack       # builds release & source zips in dist/
```

- **Chrome / Brave:** `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select `extension/`.
- **Firefox 128+:** install from [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/draftwork-for-overleaf/versions/), or open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on** → select `extension/manifest.json`.

## Privacy

Runs **100% locally** in your browser with zero network requests or telemetry. See [PRIVACY.md](PRIVACY.md).

<sub>Independent extension; not affiliated with or endorsed by Overleaf or Digital Science.</sub>
