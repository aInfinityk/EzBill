# Project EzBill — Development Roadmap

> EzBill v4.0 — Tally Invoice Dispatch Automation
> *Optimized for high-volume accounting workflows.*

---

## Phase 1: Core Invoicing Engine ✅

- [X] **CSV & PDF-Text Ledger Parsing**: Imports contacts/ledgers via CSV, and extracts customer names directly from Tally-exported PDF invoice texts.
- [X] **PDF Batch Splitter**: Splits combined Tally PDFs into individual client files using `PyPDF2`.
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

- [X] **pywebview Native Window**: Desktop app wrapper with `launcher.py` (320 lines).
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

## 🐛 Bug Fixes & UI Polishing Completed ✅

All 15 issues identified in audits & hardening sessions have been resolved and verified:

| # | Issue                                                                                                                                      | Location                                                                                                                                 | Status      |
| - | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| 1 | **Registry name wrapping**: `word-break: break-all` fixed with `overflow-wrap: break-word`                                       | [index.css](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/index.css)                                  | ✅ Resolved |
| 2 | **Import preview layout cut off**: Modal width set to `920px`, table `minWidth: 800px` with adjusted columns for optimal viewing | [CustomerRegistry.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/components/CustomerRegistry.jsx) | ✅ Resolved |
| 3 | **Dispatch History "Refresh Log" alignment**: Toolbar padding and button styling aligned                                             | [History.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/components/History.jsx)                   | ✅ Resolved |
| 4 | **Table header spacing**: Unified padding across Registry, History, and Import Preview                                               | Multiple files                                                                                                                           | ✅ Resolved |
| 5 | **Translucent button styling**: Standardized `.secondary-btn` glass look                                                           | [index.css](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/index.css)                                  | ✅ Resolved |
| 6 | **Delete confirmation for single client**: Added confirmation modal dialog for individual row deletion                               | [CustomerRegistry.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/components/CustomerRegistry.jsx) | ✅ Resolved |
| 7 | **WhatsApp button validation**: Disabled with tooltip when receiver phone number is missing                                          | [BillSender.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/components/BillSender.jsx)             | ✅ Resolved |
| 8 | **`group_of` missing from EXPORTABLE_TABLES**: Column added to `clients` export definition                                       | [database.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/database.py)                                   | ✅ Resolved |
| 9 | **Duplicate imports in main.py**: Redundant `BaseModel` and `List` imports removed                                               | [main.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/main.py)                                           | ✅ Resolved |
| 10 | **Document Studio persistence & temp cleanup**: Persisted rename/highlight/color/output_path via `PATCH /api/settings` + `localStorage`, isolated & cleaned up `process_pdf` temp directories | [PDFSplitter.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/components/PDFSplitter.jsx), [main.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/main.py), [database.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/database.py) | ✅ Resolved |
| 11 | **WAL-consistent backups, legacy migration & interval revert**: Switched backups/restore to SQLite `.backup()` under lock, fixed `"interval"` revert & legacy `"CommandCenter"` recovery/import | [database.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/database.py), [main.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/main.py), [launcher.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/launcher.py) | ✅ Resolved |
| 12 | **Event-loop responsiveness & UI hardening**: Offloaded blocking PDF/CSV/SMTP I/O, added `TabErrorBoundary`, lazy tab mounting, `AbortController`, memoized filters, immutable Settings state, and Light-mode control fixes | [main.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/main.py), [App.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/App.jsx), [BillSender.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/components/BillSender.jsx), [CustomerRegistry.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/components/CustomerRegistry.jsx), [Settings.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/components/Settings.jsx), [History.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/components/History.jsx), [index.css](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/index.css) | ✅ Resolved |
| 13 | **Off-screen window restore after minimize**: Ignored Windows minimized sentinel coords (`-32000, -32000`) in `_on_moved`/`_on_resized` and validated saved geometry against active virtual screen bounds on startup & tray wake | [launcher.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/launcher.py) | ✅ Resolved |
| 14 | **Intermittent desktop app startup freeze**: Removed cross-thread `window.x`/`window.y` reads (`shown.wait(15)`) in `_on_resized`/`_on_open` in favor of locked `minimized`/`maximized`/`restored` event state, switched to persistent WebView2 profile (`private_mode=False`, `storage_path=%APPDATA%/EzBill/webview_cache`), guarded `uvicorn` logging under `--noconsole`, checked `/api/health` readiness, deferred tray startup until `shown` & close-to-tray hide, added capped `ezbill.log` diagnostics, non-blocking `PASSIVE` WAL checkpoint, and 4s fetch timeout | [launcher.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/launcher.py), [database.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/database.py), [main.py](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/backend/main.py), [App.jsx](file:///c:/Users/91748/.gemini/antigravity/scratch/EzBill/frontend/src/App.jsx) | ✅ Resolved |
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

| Component          | File                                             | Size       |
| ------------------ | ------------------------------------------------ | ---------- |
| Backend API        | `backend/main.py`                              | 1056 lines |
| Database Layer     | `backend/database.py`                          | 1116 lines |
| Desktop Launcher   | `backend/launcher.py`                          | 602 lines  |
| Design System      | `frontend/src/index.css`                       | 1526 lines |
| App Shell          | `frontend/src/App.jsx`                         | 332 lines  |
| Bill Sender UI     | `frontend/src/components/BillSender.jsx`       | 1553 lines |
| Document Studio UI | `frontend/src/components/PDFSplitter.jsx`       | 454 lines  |
| Client Registry UI | `frontend/src/components/CustomerRegistry.jsx` | 818 lines  |
| Settings UI        | `frontend/src/components/Settings.jsx`         | 815 lines  |
| History UI         | `frontend/src/components/History.jsx`          | 147 lines  |
| Task Monitor UI    | `frontend/src/components/TaskMonitor.jsx`      | 173 lines  |
| Status Toast UI    | `frontend/src/components/StatusToast.jsx`      | 54 lines   |
| Build Script       | `Installer/build.py`                           | 191 lines  |

---

*Last updated: December 19, 2026*
