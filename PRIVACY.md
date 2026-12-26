# Privacy Policy — Draftwork for Overleaf

**Last updated:** December 25, 2026

Draftwork for Overleaf processes your LaTeX documents **entirely locally inside your browser**.

## Data Collection and Transmission

- **No data leaves your browser.** Draftwork for Overleaf makes zero network requests, operates no servers, and includes no analytics, telemetry, trackers, or third-party scripts.
- **Document content:** Your Overleaf manuscripts are read only in memory within your active Overleaf tab to display the document outline, readability highlights, and sentence versions.
- **Local browser storage:** Extension preferences (such as sidebar width and target audience) and private alternate sentence versions are stored solely in your browser's `localStorage` on `overleaf.com` (or directly in your `.tex` file as `% alt:` comments if you explicitly click **Pin as %**). Clearing site data for `overleaf.com` deletes locally stored versions and settings.

## Permissions

- **`https://*.overleaf.com/project/*` (content script):** Used exclusively to attach Draftwork's sidebar and CodeMirror editor plugin inside Overleaf project pages.

## Contact

For questions or issues, please open an issue at https://github.com/kastnerp/draftwork-overleaf/issues.
