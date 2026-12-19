# Changelog

All notable changes to **EzBill** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
