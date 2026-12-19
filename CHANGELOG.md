# Changelog

All notable changes to **EzBill** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [4.1.1.1] - 2026-12-19

### Fixed
- **Opaque Sticky `ACTIONS` Header**: Replaced semi-transparent `var(--table-header-bg)` on `.registry-table th.registry-col-actions` with opaque Dark/Light backgrounds (`#0d0911` / `#f3edf6`, `z-index: 3`, subtle left shadow) so scrolling headers never bleed behind `ACTIONS`.
- **Full-Width Registry & History Layouts**: Moved `.wide-page` onto the direct tab wrapper `<div>`s in `App.jsx` so `.main-content > div.wide-page` (`max-width: 1680px`) actually applies instead of constraining tables to `1200px`.
- **Dispatch `CC Email` Placeholder**: Shortened placeholder text to `"Ex. manager@acme.com, or group name..."` so it fits without clipping.

## [4.1.1.0] - 2026-12-19

### Fixed & Polished
- **Scalable Target Audience Picker**: Replaced flat pill walls in Wishes Quick Send and Campaigns with shared `TargetAudiencePicker.jsx` (segmented mode control, searchable bounded-height checklists, `Selected (N)` filter, `Select visible`, `Clear`, removable chip strip, accurate eligible counts, and consistent `Opted Out` / `No Email` badges).
- **Gradient Pill Edge Leak**: Fixed flipped gradient edge slivers on rounded pill/gradient buttons using `background-origin: border-box`, `background-clip: border-box`, and `background-repeat: no-repeat`.
- **Dirty / Saved Apply & Save Button States**: Added unified `.save-state-btn` states (calm muted `✓ Saved` / `✓ All Saved` when clean vs vivid gradient + amber ring + pulsing indicator when dirty) across `Settings`, `Logs & Preferences`, `Campaigns & Milestones`, and `Template Studio`.
- **Client Registry & History Widescreen Layout**: Added `.wide-page` (`max-width: 1680px`), explicit column widths without mid-word name wrapping, sticky right-aligned `Actions` column, quiet `Active` status text, and a persisted `Show Wish Columns` toggle (keeping View and Inline Edit columns in sync) with inline `🎂` / `🎉` / `🔕` indicators when collapsed.
- **Centralized Versioning**: Added `config.APP_VERSION` (`x.y.z.w` scheme) powering `/api/health`, JSON export metadata, and `test_api.py`.

## [4.1.0.0] - 2026-12-19

### Added
- **Client Wishes & Occasion Automation**: Added dedicated `Wishes` tab with Due & Quick Send, Scheduled Campaigns, Personal Milestone Rules (Birthdays & Anniversaries), master `"Always prompt before scheduled sends"` override toggle, Template Studio (6 starters, placeholder chips, optional banner attachments), Dry-Run Preview modal, pacing delay, daily cap, idempotent `wish_logs`, and cooperative cancellation.
- **Segregated History Categories**: Added `category` column (`invoice`, `wish`, `milestone`) plus `All | Invoices | Wishes | Milestones` filter pills with counts.
- **Background Auto-Start**: Added `--minimized` / `--background` launch flag and `"Start minimized to system tray"` Registry auto-start support.
- **Registry Wish Fields**: Synced `birthday`, `anniversary`, and `wishes_opt_out` across SQLite, JSON export/import (backward-compatible), CSV import/export, Add Client modal, Table View, and Inline Edit.
- **Tests**: Added `tests/test_wishes.py` and isolated `WISH_ASSETS_DIR` in `tests/conftest.py`.

## [4.0.0] - 2026-12-19

### Added
- **Repository Hygiene & CI**: Added `.gitattributes`, `.editorconfig`, `pyproject.toml` (Ruff + pytest), `SECURITY.md`, GitHub issue templates, and GitHub Actions CI (`frontend` lint/build and `backend` compile/lint/pytest).
- **Modular Backend Architecture**: Split monolithic backend logic into `config.py`, `db.py`, `repositories/` (`clients`, `settings`, `history`, `suggestions`), `services/` (`smtp_service`, `pdf_service`), thin `main.py`, and `launcher.py`, backed by a focused `tests/` unit suite.
- **Modular Frontend & Shared UX**: Extracted `utils/emailHelpers.js`, `hooks/useRegistry.js`, `hooks/useRecipientSuggestions.js`, `components/ConfirmDialog.jsx`, `components/dispatch/*`, and modularized `styles/` (`tokens.css`, `base-layout.css`, `components.css`) with `prefers-reduced-motion` support.
- **Smart Co-Recipient & Group Suggestions**: Gmail-style ghost suggestion pills under `To` and `CC` ranked across dispatch history, saved CCs, group peers, and corporate domains, plus keyboard-navigable `SmartAutocompleteInput`.
- **Document Studio Persistence**: Persisted Auto-Rename, Remarks Highlighter toggle, highlight color, and output folder via `PATCH /api/settings` and local storage, with isolated temporary job cleanup.
- **Build & Dev Tooling**: Added `--setup` flag to `start.bat` and `--skip-frontend` flag to `Installer/build.py` (rebuilding `frontend/dist` by default).

### Changed
- **Pure `pymupdf` PDF Engine**: Migrated PDF text extraction, single-page splitting, `BuyerName - InvoiceNo.pdf` naming, and left-column Remarks Highlighter completely onto `pymupdf`, removing `PyPDF2` and `fitz` compatibility imports.
- **Light Mode & Performance Polish**: Improved Light Mode contrast across tables, form controls, and Document Studio cards; reduced stacked `backdrop-filter` overhead; fixed the collapsed-sidebar 7-click Easter Egg reveal.
- **App Naming Alignment**: Standardized remaining internal identifiers and backup validation strictly on `"EzBill"` (removing legacy branding references).

### Security
- Untracked `frontend/node_modules/`, `frontend/dist/`, and `.bak` backup files from Git and documented SMTP App Password rotation and repository history cleanup in `SECURITY.md`.

### Removed
- Removed `PyPDF2` dependency, unused `frontend/public/icons.svg`, legacy design reference folder, and stray `backend/ezbill.log`.

## [3.0.0] - 2026-07-01

### Added
- **Native Windows Desktop Shell**: Wrapped the FastAPI + React stack in `pywebview` with `pystray` system tray integration, close-to-tray behavior, single-instance socket mutex (port `42069`), auto-port discovery (`8000–8050`), persisted window geometry, and Windows Registry auto-start support.
- **Packaging Pipeline**: Automated PyInstaller standalone executable (`EzBill.exe`) and Inno Setup installer (`EzBill_Setup.exe`).
- **3-Tier Backup & Revert**: Continuous pre-write snapshots, `asyncio.Event`-driven interval backups, pre-import checkpoints, and selective JSON export/import/revert.

## [2.0.0] - 2026-05-01

### Added
- **Document Studio**: Combined PDF auto-splitter, `BuyerName - InvoiceNo.pdf` smart naming, and Remarks Highlighter with preset/custom colors and live preview.
- **Multi-Sender & Template Engine**: Per-sender SMTP profiles and `{name}` / `{company}` email templates.
- **Interactive CSV Import & Inline Editing**: Two-step Analyze → Execute CSV import with duplicate detection, `group_of` support, and spreadsheet-style inline registry editing.

## [1.0.0] - 2026-03-01

### Added
- **Core Invoicing Engine**: FastAPI REST API, SQLite (WAL mode) customer registry, Tally PDF Buyer name extraction, and pooled SMTP dispatch with WebSocket task progress.
