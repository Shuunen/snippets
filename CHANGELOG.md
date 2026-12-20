# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

### Added

- review-loop skill backup: reviews the branch with `/code-review`, fixes the important findings in at most 3 passes, then makes one fix commit without pushing
- thunar actions backup: "Extraire l'archive" and "Créer une archive zip" with a zenity progress bar, cancel support and nested `.tar.gz` handling; zips are created and extracted with Bun (1.4.6+, about 7× faster than 7z), 7z stays the fallback for the other formats and when Bun fails

### Changed

- Update dependencies (wrap-ansi 11, typescript 7.1, oxlint 1.98, vitest 5.1.2, turbo 2.11.17, pnpm 12.30.1), Node 26.15.1 in `.nvmrc`, drop the stale knip release-age exclusion; turn off `vitest/padding-around-all` and `vitest/padding-around-expect-groups` (they contradict the no-blank-lines-in-tests rule), fix the other new oxlint rules
- vscode settings backup: markdown files open in the preview editor
- claude settings backup: allows the `rtk grep` command and drops a leftover gstack marker from a hook
- fix-projects skill backup: skips the nitpick checks
- fix-projects skill backup: opens each review window as the only command of its background call, so its completion means the window closed
- claude skill fix-projects: applies its fixes on top of projects that already have uncommitted changes, treats runner or network CI failures as infra (one rerun, then reported), replaces `/verify` with `pnpm check`, never pushes after a failed `pnpm check`, leaves the repo-checker docs uncommitted when it is not on its default branch, and writes conventional commits with a changelog entry
- Stop ignoring the `.github` folder in git
- Format the CI workflow
- Drop the redundant `run_install` option from the CI
- Drop the eslint leftovers: the ignored cache file, the recommended extension and a lint directive in the sync CLI
- Stop reporting the compressed size of the files at build time
- Color the VS Code window from the theme color: title bar, activity bar, status bar, badges and active tab
- merge tool: reserves one more row under the panel for the cursor row left by its trailing newline
- fix-projects skill backup: on Windows, temp files go to the scratchpad and `bun` and `node` get `C:/` paths
- claude hooks backup: `check-before-commit.sh`, `format-after-edit.sh` and `ship-no-pr-override.sh` are saved, so every machine gets the scripts the settings call
- fix-projects skill backup: commits carry no attribution line mentioning Claude, even when the session asks for one
- claude hooks: the scripts read their JSON with `node` instead of `jq`, a new `bootstrap.sh` installs rtk when missing, and the settings use `$HOME` paths, so the same hooks run on Linux and Windows

## [0.7.0] - 2026-11-02

### Added in 0.7.0

- md-dit: a native GTK4 markdown viewer for Linux (no webview), with syntax highlighting, tables, a table of contents sidebar, live reload and inline images, only http, https and mailto links are opened

### Changed in 0.7.0

- readme: removed the Code Climate maintainability badge

## [0.6.3] - 2026-11-02

### Changed in 0.6.3

- bench-drive: the drive type (NVMe SSD, SATA SSD, HDD, Portable SSD, Flash Key...) is classified and shown, usable drives are listed first and a USB flash key is upgraded to a portable SSD when its sustained write speed stays high
- bench-drive: the selected drive is highlighted with bright colors and the prompt is spaced

## [0.6.2] - 2026-11-01

### Fixed in 0.6.2

- net-scan: the reverse DNS name is also asked to the default gateway, so the DHCP names known by the router (like a phone on a randomized MAC) are found when the system resolver ignores the router

## [0.6.1] - 2026-10-30

### Changed in 0.6.1

- Dependencies updated: `es-toolkit` 1.52 → 1.53, `exiftool-vendored` 39.0 → 39.1, `knip` 6.42 → 6.44, `oxfmt` 0.74 → 0.75, `oxlint` 1.89 → 1.90, `@types/node` 26.6.6
- `packageManager` bumped to pnpm 12.16.1, `.nvmrc` and CI to Node 26 (new LTS)
- TypeScript target and lib of the Node config bumped to ES2025

## [0.6.0] - 2026-10-30

### Added in 0.6.0

- `net-scan` scans every active network of the machine (wifi, ethernet...) and lists the living devices with their IP, response time and MAC address, like SoftPerfect Network Scanner does
- Names come from mDNS, NetBIOS and reverse DNS, the vendor from the IEEE MAC database, and the names you give to devices are stored in a text file (`MAC=name`) that is backed up before the first save
- Live mode scans again every 30 seconds and shows a desktop notification and a sound when a new device appears, `l` turns it on or off, `--once` prints the report and leaves
- Select a device with the arrow keys and press enter to rename it, new devices are shown in green and unknown ones in yellow
- Optional `hints` (`h`) and `network` (`n`) columns show everything else known about a device: other names, vendor, open services, random MAC address and tracking, `--hints` and `--network` start with them shown
- The table fits the terminal: names end with an ellipsis, the rows scroll around the selected device with a count of the hidden ones, and emoji and wide characters are measured correctly
- Arguments are checked, `--help` shows the usage and the keys

## [0.5.0] - 2026-10-30

### Added in 0.5.0

- `bench-drive` benchmarks a drive or USB key and shows sequential and random read/write speeds, sustained write speed (size of the fast write cache), and small files rate, without touching existing data: a temporary 1 GB file is written, read back with a content check, then deleted
- Pick the drive interactively or pass a folder to benchmark the drive hosting it, drives with too little free space or no writable folder are not selectable
- Warns when a USB 3 drive runs in a slower USB 2 mode
- Results can be copied as a tab-separated row ready to paste in the drives spreadsheet, with brand, model, serial, size, OS and filesystem detected automatically on Linux and Windows

## [0.4.1] - 2026-10-24

### Changed in 0.4.1

- Dependencies updated: `shuutils` 11 → 12, `oxfmt` 0.73 → 0.74, `oxlint` 1.88 → 1.89, `turbo`, `vite`, `bun` and other patch bumps
- `packageManager` bumped to pnpm 12.15.0, `.nvmrc` to Node 24.22.1
- Code adjusted for new oxlint rules `prefer-string-raw` and `prefer-string-replace-all`

## [0.4.0] - 2026-10-23

### Added in 0.4.0

- `catalog-media` scans your movie and tv show folders (local paths or `smb://` shares) and builds one `catalog-media.html` page with posters, ratings and the best resolution found for each title
- When a title lives in several folders, the copy with the best quality is the one listed
- Posters and video resolutions are cached between runs, `--no-cache` forces a fresh scan

## [0.3.1] - 2026-10-20

### Changed in 0.3.1

- Dependencies updated: `exiftool-vendored` 38 → 39, `oxfmt` 0.71 → 0.73, `oxlint` 1.86 → 1.88, `vitest` 5.0.3 → 5.0.5, `turbo`, `vite`, `bun` and other patch bumps
- `packageManager` bumped to pnpm 12.14.0

## [0.3.0] - 2026-09-20

### Added in 0.3.0

- `pnpm cs` now opens a full-screen terminal merge UI (à la Meld) for any config file that's out of sync on both sides: side-by-side boxes with syntax highlighting, block-by-block navigation and left/right selection, live color-coded diff gutters, text wrapping, and a fallback to an external tool (meld, kdiff3, diffuse, bcompare, araxis merge) when you'd rather use one

### Changed in 0.3.0

- `configs/bin/*` rewritten from JS to TypeScript, split into small focused modules (sync, merge)
- Config sync writes are now crash-safe: the merge UI and CRLF-fix pass write through a temp-file-then-rename instead of truncating in place, and the sync CLI now exits non-zero on a failed run instead of silently reporting success

## [0.2.0] - 2026-08-16

### Added in 0.2.0

- `src/compress-all-images.sh` — batch image compressor: backs each file up, then re-compresses it in place. JPEG stays JPEG and PNG stays PNG so transparency is never flattened, lossy PNG candidates must clear a PSNR gate, and EXIF is kept unless `--strip-metadata` is passed. Supports `--dry-run`, `--quality`, `--gate`, and parallel jobs.
- `src/compress-all-images.bats` — 23 black-box tests covering the CLI surface, compression behaviour, transparency, files the script must not touch, and re-run safety
- `test:shell` task (bats) wired into `pnpm check`, turbo, and CI, with ImageMagick/pngquant/jpegoptim installed in the CI job

## [0.1.0] - 2026-05-25

### Added in 0.1.0

- `src/bin/lint.cli.ts` — custom markdown linter for manuals (single H1, has content, no TODOs, kebab-case filenames)
- `src/plugins/unique-mark.ts` — vitest plugin ensuring unique test markers
- `src/http-proxy.cli.ts` — local HTTP proxy for forwarding webhook POST requests
- `src/check-souvenirs.cli.ts` — media file checker with timezone offset formatting and MKV metadata editing
- `src/clean-ytdl.cli.ts` — youtube-dl output cleaner
- `src/stock-infos.cli.ts` — stock information fetcher
- `src/eslint-cleaner.cli.ts` — removes unused ESLint disable comments
- New manuals: `epomaker-split65-keyboard.md`, `fnirsi-fnb58-usb-meter.md`, `google-photos-takeout.md`, `preventing-sleep-wake.md`, `sizes.md`, `tx401-v2.md`
- New ComfyUI workflow configs and phomemo printer PPD
- pnpm workspace + turbo pipeline replacing bun workspaces and nx

### Changed in 0.1.0

- Renamed `one-file/` directory to `src/` for all scripts
- Switched package manager from bun to pnpm (`pnpm@10.30.3`)
- Replaced biome with oxlint + oxfmt for linting and formatting
- Replaced nx with turbo for task orchestration
- Upgraded to TypeScript 6, Vite 8, Vitest 4
- CI updated to Node 24, pnpm cache, and `pnpm run check`
- Updated configs: vscode settings, espanso, qBittorrent, mpv, gitconfig, bashrc, bash aliases

### Removed in 0.1.0

- `one-file/` directory (all files moved to `src/`)
- `biome.json`, `.nvmrc`, `vitest.config.ts` (replaced by `vite.config.ts`)
- nx configuration and bun.lock
