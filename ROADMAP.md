# Project EzBill — Development Roadmap

> EzBill v4.1.1.1 — Tally Invoice Dispatch Automation
> *Optimized for high-volume accounting workflows.*

---

## Phase 1: Core Invoicing Engine ✅

- [X] **CSV & PDF-Text Ledger Parsing**: Imports contacts/ledgers via CSV, and extracts customer names directly from Tally-exported PDF invoice texts.
- [X] **PDF Batch Splitter**: Splits combined Tally PDFs into individual client files using `pymupdf`.
- [X] **SMTP Dispatch Core**: High-performance email delivery with attachment handling. Includes `SMTPPoolManager` with connection health-checks (NOOP), auto-recycling after 50 emails or 5 min idle.
- [X] **Registry System**: Local SQLite database (WAL mode) for persistent customer metadata. Auto-migration from legacy JSON files (`registry.json`, `settings.json`).

---

## Phase 2: Professional Automation ✅

- [X] **Multi-Sender Support**: Manage multiple company profiles and SMTP configs via the Settings panel.
- [X] **Template Engine**: Dynamic subject/body formatting with `{name}` and `{company}` placeholders. Templates are assigned per-sender.
- [X] **Smart PDF Naming**: Split PDF output files are auto-named as `BuyerName - InvoiceNo.pdf` using Tally "Buyer" field extraction.
- [X] **Document Studio**: One-stop PDF toolkit overhauling the Split PDF menu. Integrates Auto-Split, Auto-Rename toggle, and Remarks Highlighter (with 6 color presets, custom color picker, live preview box, and configurable output folder).
- [X] **Native TDL Signature Integration**: Managed directly via Tally TDL for exact native company-based stamp rendering on exported invoices.

---

## Phase 3: Desktop Migration ✅

- [X] **pywebview Native Window**: Desktop app wrapper with `backend/launcher.py` (626 lines).
- [X] **System Tray Integration**: `pystray`-based tray icon with "Open Dashboard" and "Exit" menu. Close-to-tray behavior.
- [X] **Single-Instance Mutex**: Prevents multiple instances via port binding (port 42069).
- [X] **Smart Window Persistence**: Size and position saved to SQLite across launches.
- [X] **Native Registry Support**: "Launch on Startup" via Windows Registry manipulation (`NativeAPI.set_auto_start()`).
- [X] **Auto-Port Discovery**: Scans 8000–8050 for free port on startup.
- [X] **Installer**: Inno Setup-based installer (`EzBill_Setup.exe`). Automated venv-isolated build pipeline: `npm build → PyInstaller (venv + hidden imports) → Inno Setup`.

---

## Phase 4: UX & Aesthetics ✅

- [X] **Glassmorphism UI**: Premium dark + light mode with CSS variables, glassmorphism panels, and vibrant accent colors.
- [X] **Real-time Task Monitor**: WebSocket-connected progress cards with auto-reconnect, progress bar animations, and auto-cleanup after 12 seconds.
- [X] **Status Toasts**: Floating pill notifications with spinner/success/error icons, auto-dismiss after 5s.
- [X] **Dark/Light Theme Toggle**: Full theme system with CSS custom properties.
- [X] **Easter Egg**: 7 clicks on the logo → "Made by aInfinityk" reveal.

---

## Phase 5: Hardening & Tooling ✅

- [X] **Interactive CSV Import Engine**: 2-step workflow (Analyze → Execute) with duplicate detection, missing name extraction, and conflict resolution (Skip/Overwrite).
- [X] **CSV Import Preview**: Scrollable data preview table in the Import Analysis modal showing all fields (Name, Group, Email, CC, Phone) with search filter, status color-coding, and custom columns configured for high-density reading.
- [X] **Inline Registry Editing**: Fast, spreadsheet-like editing of client records directly in the table.
- [X] **3-Tier Backup System**:
  - **Latest Auto-Backup (Continuous)**: Triggered before every database write operation.
  - **Interval Backups**: Configurable timer with preset chips (Off, 15m, 30m, 1h, 6h, 24h) + custom numeric input.
  - **Pre-Import Checkpoint**: Snapshot taken before every CSV import execution.
- [X] **Reactive Backup Loop**: Background `asyncio.Event`-driven backup task that wakes up instantly when settings are saved, instead of rigid 60-second polling.
- [X] **Revert Database UI**: Standardized interface showing all three backup types with existence indicators.
- [X] **Batch Operations**: Bulk delete with confirmation, batch CSV export of selected clients.
- [X] **Deletion Guards**: Confirmation dialogs for Senders, Templates, and bulk client delete.
- [X] **Auto-Focus**: New items appear at top and auto-focus for immediate editing.
- [X] **Group Support**: `group_of` field on clients, mapped during CSV import, displayed in Registry and Import Preview (used for categorizing client lists).
- [X] **Interactive Client Update Prompt**: Detects changes (Email, Phone, Group, CC) for existing Registry entities on invoice dispatch and offers a selective update checklist (with Append/Replace/Skip strategies for CC emails).
- [X] **Smart Co-Recipient Ghost Suggestions & Context-Aware Group Autocomplete**: Gmail-style muted dashed ghost pills under `To` and `CC` ranked via `GET /api/recipient-suggestions` (usual history co-recipients → saved CCs → same-group peers → corporate domain peers, excluding public email domains), comma-aware multi-recipient CC autocomplete with one-click "Add all from Group", and clash-free group name suggestions across Bill Sender (`Group Filter`, `Receiver Name`, `Receiver Email`, `CC Email`) and Client Registry (`Add Client` modal & inline editing).

---

## Phase 6: Modernization, Architecture & CI (v4.0) ✅

- [X] **Phase 1 — GitHub, Repository Hygiene, Security & CI**: Untracked `frontend/node_modules/`, `frontend/dist/`, and `.bak` files from Git; removed stray `backend/ezbill.log`, unused `frontend/public/icons.svg`, and design reference leftovers; expanded `.gitignore`; added `.gitattributes`, `.editorconfig`, `pyproject.toml`, `CHANGELOG.md`, `SECURITY.md`, `.github/ISSUE_TEMPLATE/`, and `.github/workflows/ci.yml`; dropped `PyPDF2` and pinned bounds in `backend/requirements.txt`; added `--setup` to `start.bat` and `--skip-frontend` to `Installer/build.py`; rewrote `README.md` with accurate endpoints and removed all legacy branding references.
- [X] **Phase 2 — Backend Decomposition, `pymupdf` Migration & Unit Tests**: Replaced monolithic `database.py` and `main.py` logic with modular `config.py`, `db.py`, `repositories/` (`clients.py`, `settings.py`, `history.py`, `suggestions.py`), `services/` (`smtp_service.py`, `pdf_service.py`), thin `main.py`, and `launcher.py`; migrated all PDF extraction, splitting, smart naming, and left-column Remarks highlighting directly onto `pymupdf`; added `tests/` unit suite (`conftest.py`, `test_repositories.py`, `test_settings_and_backup.py`, `test_pdf_service.py`, `test_api.py`).
- [X] **Phase 3 — Frontend Decomposition, Design System & UX Polish**: Extracted `utils/emailHelpers.js`, `hooks/useRegistry.js`, `hooks/useRecipientSuggestions.js`, `components/dispatch/` (`SmartAutocompleteInput.jsx` with full keyboard navigation, `GhostSuggestionsRow.jsx`, `ClientPrompts.jsx`), and reusable glass `<ConfirmDialog />` (replacing all `window.confirm()` calls); split `index.css` into `styles/tokens.css`, `styles/base-layout.css`, and `styles/components.css`; fixed Light Mode contrast, reduced stacked `backdrop-filter` overhead, added `prefers-reduced-motion`, and fixed the collapsed-sidebar 7-click Easter Egg reveal.

---

## Phase 7: Client Wishes & Occasion Automation ✅

- [X] **Template Studio**: Full CRUD for email-only wish templates (`festival`, `occasion`, `birthday`, `anniversary`) with 6 seeded defaults, clickable placeholder chips (`{name}`, `{company}`, `{group}`, `{occasion}`, `{year}`), image/PDF banner attachments (`/api/wishes/attachments`), and live sample preview.
- [X] **Scheduled Campaigns & Quick One-Off Wishes**: Targeted delivery (`all`, `groups`, `clients`), `none`/`yearly` recurrence (`YYYY-MM-DD` / `MM-DD` with Feb 29 non-leap-year fallback), `include_cc` toggle, `prompt` vs `auto` delivery modes, and live batch cancellation (`/api/wishes/cancel/{task_id}`).
- [X] **Birthday & Anniversary Milestone Rules**: Configurable `Client Birthdays` and `Client Anniversaries` rules with per-rule enable toggle, sender/template/CC selection, and `prompt` vs `auto` delivery modes.
- [X] **Due Queue, Snooze & Dry-Run Preview**: Sidebar `Wishes` due-count badge (`GET /api/wishes/due`), 1–365 day snooze (`POST /api/wishes/due/snooze`), dry-run preview modal (`POST /api/wishes/preview`) showing eligible/skipped breakdowns (`already_sent`, `opted_out`, `missing_email`, `duplicate_email`) and daily cap headroom, plus mandatory preview confirmation before enabling `auto` mode.
- [X] **Reactive Scheduler Loop & Concurrency Guards**: `asyncio.Event`-driven `wish_scheduler_loop` (15-min wakeup + instant signaling on settings, campaign, milestone, snooze, and DB import/revert updates), configurable send hour, grace window, batch delay, daily cap, master `"Always prompt before scheduled sends"` safety toggle, and active-source locking (`409` on concurrent dispatch).
- [X] **Background `--minimized` / `--background` Tray Auto-Start**: Silent hidden-window startup in `backend/launcher.py`, `"Start minimized to system tray"` toggle in `Settings.jsx` (`HKCU\...\Run` `--minimized` registration), and single-instance `WAKE_UP` restoration preserving maximized state.
- [X] **Registry, Segregated History & 7-Table Backup Sync**: Synced `birthday`, `anniversary`, and `wishes_opt_out` across Client Registry (Add modal, View mode, Inline Edit mode, CSV Import Preview/Execution, Batch CSV Export), added category filters & live counts (`All`, `Invoices`, `Wishes`, `Milestones`) to `History.jsx` (`/api/history`, `/api/history/counts`), and expanded Settings export/import to all 7 `EXPORTABLE_TABLES` (`wish_templates`, `wish_campaigns`, `wish_milestone_rules`, `wish_logs`).

---

## 🐛 Bug Fixes & UI Polishing Completed ✅

All 15 issues identified in audits & hardening sessions have been resolved and verified:

| # | Issue | Location | Status |
| - | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| 1 | **Registry name wrapping**: `word-break: break-all` fixed with `overflow-wrap: break-word` | [components.css](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/styles/components.css) | ✅ Resolved |
| 2 | **Import preview layout cut off**: Modal width set to `920px`, table `minWidth: 800px` with adjusted columns for optimal viewing | [CustomerRegistry.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/components/CustomerRegistry.jsx) | ✅ Resolved |
| 3 | **Dispatch History "Refresh Log" alignment**: Toolbar padding and button styling aligned | [History.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/components/History.jsx) | ✅ Resolved |
| 4 | **Table header spacing**: Unified padding across Registry, History, and Import Preview | Multiple files | ✅ Resolved |
| 5 | **Translucent button styling**: Standardized `.secondary-btn` glass look | [components.css](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/styles/components.css) | ✅ Resolved |
| 6 | **Delete confirmation for single client**: Added confirmation modal dialog for individual row deletion | [CustomerRegistry.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/components/CustomerRegistry.jsx) | ✅ Resolved |
| 7 | **WhatsApp button validation**: Disabled with tooltip when receiver phone number is missing | [BillSender.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/components/BillSender.jsx) | ✅ Resolved |
| 8 | **`group_of` missing from EXPORTABLE_TABLES**: Column added to `clients` export definition | [config.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/config.py) | ✅ Resolved |
| 9 | **Duplicate imports in main.py**: Redundant `BaseModel` and `List` imports removed | [main.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/main.py) | ✅ Resolved |
| 10 | **Document Studio persistence & temp cleanup**: Persisted rename/highlight/color/output_path via `PATCH /api/settings` + `localStorage`, isolated & cleaned up `process_pdf` temp directories | [PDFSplitter.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/components/PDFSplitter.jsx), [main.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/main.py), [pdf_service.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/services/pdf_service.py) | ✅ Resolved |
| 11 | **WAL-consistent backups & interval revert**: Switched backups/restore to SQLite `.backup()` under lock, fixed `"interval"` revert, and standardized `"EzBill"` export/import validation | [db.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/db.py), [main.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/main.py), [launcher.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/launcher.py) | ✅ Resolved |
| 12 | **Event-loop responsiveness & UI hardening**: Offloaded blocking PDF/CSV/SMTP I/O, added `TabErrorBoundary`, lazy tab mounting, `AbortController`, memoized filters, immutable Settings state, and Light-mode control fixes | [main.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/main.py), [App.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/App.jsx), [BillSender.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/components/BillSender.jsx), [CustomerRegistry.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/components/CustomerRegistry.jsx), [Settings.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/components/Settings.jsx), [History.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/components/History.jsx), [components.css](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/styles/components.css) | ✅ Resolved |
| 13 | **Off-screen window restore after minimize**: Ignored Windows minimized sentinel coords (`-32000, -32000`) in `_on_moved`/`_on_resized` and validated saved geometry against active virtual screen bounds on startup & tray wake | [launcher.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/launcher.py) | ✅ Resolved |
| 14 | **Intermittent desktop app startup freeze**: Removed cross-thread `window.x`/`window.y` reads (`shown.wait(15)`) in `_on_resized`/`_on_open` in favor of locked `minimized`/`maximized`/`restored` event state, switched to persistent WebView2 profile (`private_mode=False`, `storage_path=%APPDATA%/EzBill/webview_cache`), guarded `uvicorn` logging under `--noconsole`, checked `/api/health` readiness, deferred tray startup until `shown` & close-to-tray hide, added capped `ezbill.log` diagnostics, non-blocking `PASSIVE` WAL checkpoint, and 4s fetch timeout | [launcher.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/launcher.py), [db.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/db.py), [main.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/main.py), [App.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/App.jsx) | ✅ Resolved |
| 15 | **`NativeAPI.window` JS-bridge recursion bomb (`EzBill (Not Responding)` on startup)**: Renamed `NativeAPI.window` → `NativeAPI._window` so `pywebview`'s `inject_pywebview()` stops recursively serializing the entire WinForms/WebView2 .NET object graph on startup (eliminated `RecursionError` floods and cross-thread `ICoreWebView2Controller` `E_NOINTERFACE` exceptions; exposed only `pick_folder` and `set_auto_start`) | [launcher.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/launcher.py) | ✅ Resolved |

---

## 📅 Remaining / Future Work & Wishlist

### Priority: Unfinished Integration

- [ ] **Gmail/OAuth Integration**: Replace plain App Password auth with secure OAuth2 flow for Gmail senders.

### Archived / Future Wishlist Features

- [ ] **Live Tally XML Fetching & Nested Browsing**: Connect directly to local Tally Prime/ERP instance (default port 9000), support multi-level nested navigation of Groups, Ledgers, and Outstanding Vouchers directly inside EzBill, and sync contact cards with Registry.
- [ ] **XML Ledger Extraction**: Offline robust parser for Tally-exported XML ledger files (as opposed to PDF text extraction).
- [ ] **Advanced Analytics Dashboard**: Add data visualization charts for dispatch success rates, volume over time, sender performance.
- [ ] **Pagination**: Server-side pagination for Registry and History lists to maintain performance as records scale.
- [ ] **Retry Queue**: Automated retry queue handler for failed email dispatches.
- [ ] **Email Scheduling**: Deferred/scheduled dispatch capability.
- [ ] **Attachment Preview**: Preview PDF files in-app before sending.

---

## 📐 Architecture Reference

### Backend (`backend/`)

| Component | File | Size |
| --- | --- | --- |
| Configuration & Constants | `backend/config.py` | 340 lines |
| SQLite Core & 3-Tier Backups | `backend/db.py` | 560 lines |
| Desktop Launcher & Tray | `backend/launcher.py` | 626 lines |
| FastAPI App & WebSocket | `backend/main.py` | 1024 lines |
| Repositories Package Init | `backend/repositories/__init__.py` | 4 lines |
| Clients Repository & CSV Engine | `backend/repositories/clients.py` | 393 lines |
| Dispatch History Repository | `backend/repositories/history.py` | 93 lines |
| Settings Repository | `backend/repositories/settings.py` | 79 lines |
| Recipient Suggestions Repository | `backend/repositories/suggestions.py` | 317 lines |
| Wishes Repository | `backend/repositories/wishes.py` | 645 lines |
| Services Package Init | `backend/services/__init__.py` | 4 lines |
| PyMuPDF Document Service | `backend/services/pdf_service.py` | 283 lines |
| Pooled SMTP Dispatch Service | `backend/services/smtp_service.py` | 354 lines |
| Wishes Automation Service | `backend/services/wish_service.py` | 596 lines |
| Python Dependencies | `backend/requirements.txt` | 9 lines |

### Frontend (`frontend/src/`)

| Component | File | Size |
| --- | --- | --- |
| Entry Point | `frontend/src/main.jsx` | 11 lines |
| App Shell & Navigation | `frontend/src/App.jsx` | 403 lines |
| Stylesheet Entry | `frontend/src/index.css` | 3 lines |
| Aetheric Design Tokens | `frontend/src/styles/tokens.css` | 123 lines |
| Base Layout & Animations | `frontend/src/styles/base-layout.css` | 436 lines |
| Component & Modal Styles | `frontend/src/styles/components.css` | 2506 lines |
| Email Parsing & Template Helpers | `frontend/src/utils/emailHelpers.js` | 64 lines |
| Registry State Hook | `frontend/src/hooks/useRegistry.js` | 86 lines |
| Recipient Suggestions Hook | `frontend/src/hooks/useRecipientSuggestions.js` | 41 lines |
| Bill Sender Coordinator | `frontend/src/components/BillSender.jsx` | 1314 lines |
| Keyboard Autocomplete Input | `frontend/src/components/dispatch/SmartAutocompleteInput.jsx` | 211 lines |
| Ghost Suggestions Row | `frontend/src/components/dispatch/GhostSuggestionsRow.jsx` | 72 lines |
| Client Add/Update Prompts | `frontend/src/components/dispatch/ClientPrompts.jsx` | 192 lines |
| Document Studio UI | `frontend/src/components/PDFSplitter.jsx` | 491 lines |
| Client Registry UI | `frontend/src/components/CustomerRegistry.jsx` | 1217 lines |
| Settings UI | `frontend/src/components/Settings.jsx` | 1109 lines |
| History UI | `frontend/src/components/History.jsx` | 233 lines |
| Wishes Coordinator UI | `frontend/src/components/Wishes.jsx` | 500 lines |
| Due Queue & Quick Wish Panel | `frontend/src/components/wishes/DueQuickSendPanel.jsx` | 532 lines |
| Campaigns & Milestones Panel | `frontend/src/components/wishes/CampaignsMilestonesPanel.jsx` | 1128 lines |
| Wish Template Studio Panel | `frontend/src/components/wishes/TemplateStudioPanel.jsx` | 532 lines |
| Wish Logs & Preferences Panel | `frontend/src/components/wishes/LogsPreferencesPanel.jsx` | 414 lines |
| Scalable Target Audience Picker | `frontend/src/components/wishes/TargetAudiencePicker.jsx` | 404 lines |
| Wish Dry-Run Preview Modal | `frontend/src/components/wishes/WishPreviewModal.jsx` | 383 lines |
| Task Monitor UI | `frontend/src/components/TaskMonitor.jsx` | 179 lines |
| Status Toast UI | `frontend/src/components/StatusToast.jsx` | 70 lines |
| Reusable Confirm Dialog | `frontend/src/components/ConfirmDialog.jsx` | 113 lines |

### Tests & Packaging (`tests/`, `Installer/`)

| Component | File | Size |
| --- | --- | --- |
| Pytest Fixtures & Temp DB Isolation | `tests/conftest.py` | 41 lines |
| API Endpoint Tests | `tests/test_api.py` | 186 lines |
| PyMuPDF Service & Sample Tests | `tests/test_pdf_service.py` | 226 lines |
| Repository & Suggestions Tests | `tests/test_repositories.py` | 188 lines |
| Settings, Export & Backup Tests | `tests/test_settings_and_backup.py` | 132 lines |
| Client Wishes & History Tests | `tests/test_wishes.py` | 445 lines |
| Build Pipeline Script | `Installer/build.py` | 206 lines |
| Inno Setup Script | `Installer/setup.iss` | 86 lines |
| Installer Guide | `Installer/README.md` | 37 lines |

---

*Last updated: December 19, 2026*
