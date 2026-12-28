# Third-Party Notices & Attributions

While the HissClub application source code, UI, and brand assets remain proprietary (see [`LICENSE`](./LICENSE)), the **local Persian spellcheck rules and word-list assets** under `public/spell/` are built from the following open-source projects:

| Project | Used for | License |
|---|---|---|
| [mallahyari/ghalatyab](https://github.com/mallahyari/ghalatyab) | `rules/rules.json` (50,541 misspelling entries, neighbour context pairs, half-space rules, and Arabic character checks) and the rule-engine design behind `src/lib/spellcheck.ts` | **MIT** ([`licenses/ghalatyab-MIT.txt`](./licenses/ghalatyab-MIT.txt)) — upstream font is SIL OFL 1.1 (not bundled here) |
| [roshan-research/hazm](https://github.com/roshan-research/hazm) | Valid Persian word frequencies and verb stems (`hazm-words.dat`, `hazm-verbs.dat`, redistributed via `ghalatyab`) compiled into `public/spell/dict.json` | **MIT** ([`licenses/hazm-MIT.txt`](./licenses/hazm-MIT.txt)) |
| [b00f/lilak](https://github.com/b00f/lilak) | Upstream reference dictionary used by `ghalatyab` to verify word validity (not bundled in this repository) | Apache 2.0 |
| [rastikerdar/vazirmatn](https://github.com/rastikerdar/vazirmatn) | Bundled webfont (`@fontsource/vazirmatn`) and upstream letter shapes referenced by `ghalatyab` | SIL OFL 1.1 |

## What HissClub Changed

- Replaced the font-based rendering approach with a **Web Worker (`src/workers/spellWorker.ts`) + CSS Custom Highlight API** engine so spellchecking works across all 9 Persian fonts, keeps Bold/Italic formatting intact, and avoids `contenteditable` ZWNJ rendering glitches in Chromium/Safari.
- Added a **frequency-ranked valid Persian dictionary** (`public/spell/dict.json`, generated via `scripts/build-spell-assets.mjs`) with a **phonetic homophone skeleton index** (catches unseen homophone errors such as `حزور → حضور`) and bounded **Damerau-Levenshtein edit-distance-1** typo suggestions.
- Added an **optional, default-off colloquial-to-formal toggle** (`تشخیص محاوره`) for everyday forms such as `میخام → می‌خواهم`.
- Integrated HissClub-specific **non-prose masking** so URLs, emails, DOIs, inline code, `[@ref]`, `[^fn]`, and `{{font:...}}` markers are never flagged or corrupted.
- Added **per-document ignore lists** (`ignoredWords`, persisted in `IndexedDB` and JSON backups) and **1-click Undo checkpoints**.
