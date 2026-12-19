# EzBill — Tally Bill Dispatch Automation

![CI](https://github.com/aInfinityk/EzBill/actions/workflows/ci.yml/badge.svg)
![Release](https://img.shields.io/github/v/release/aInfinityk/EzBill?label=release)
![Platform](https://img.shields.io/badge/platform-Windows-0078D4?logo=windows&logoColor=white)
![Python](https://img.shields.io/badge/python-3.11%2B-3776AB?logo=python&logoColor=white)
![React](https://img.shields.io/badge/react-19-61DAFB?logo=react&logoColor=black)
![License](https://img.shields.io/badge/license-Proprietary-8b5cf6)

> **EzBill v4.1.1.0** — Windows desktop invoice-dispatch automation engineered for high-volume Tally accounting workflows.

EzBill streamlines email dispatch for Tally-exported PDF invoices with automated PDF splitting, smart `BuyerName - InvoiceNo.pdf` naming, left-column Remarks highlighting, pooled SMTP delivery, an inline SQLite Customer Registry, smart co-recipient & group suggestions, and a glassmorphic Aetheric desktop UI.

---

## ✨ Key Features

### Core Dispatch & Automation
- **PDF Buyer Extraction**: Extracts suggested recipient names directly from Tally-exported PDF invoices via `pymupdf` (`/api/analyze-pdf`).
- **Smart Co-Recipient & Group Suggestions**: Gmail-style ghost suggestion pills under `To` and `CC` ranked across 4 tiers (dispatch history, saved client email/CC, same `group_of` peers, and non-public corporate domain peers), plus keyboard-navigable `SmartAutocompleteInput`, comma-aware multi-recipient CC autocomplete, and one-click **Add all from Group**.
- **WhatsApp Quick-Share Helper**: Opens a pre-filled WhatsApp dispatch link directly from the bill sender alongside email delivery.
- **Interactive Client Update Prompt**: Detects Email, Phone, Group, or CC changes for existing Registry clients during dispatch and offers selective updates (Append / Replace / Skip for CC lists).
- **SMTP Connection Pool**: Thread-safe `SMTPPoolManager` with `NOOP` health checks, automatic STARTTLS (`587`) / SSL (`465`) fallback, and auto-recycling after 50 emails or 5 minutes idle.
- **Multi-Sender & Template Engine**: Manage multiple company sender profiles and assign `{name}` / `{company}` email templates per sender.

### Document Studio
- **Auto-Split & Smart Rename**: Splits multi-page Tally PDFs and names files as `BuyerName - InvoiceNo.pdf` (`pymupdf`-powered), bundling outputs into timestamped `.zip` archives.
- **Remarks Highlighter**: Highlights remarks vertically between `"Remarks:"` and `"Company's PAN"` while constraining horizontally to the left column so adjacent bank details are never touched; includes 6 color presets, a custom color picker, and live preview.
- **Settings Persistence**: Persists Auto-Rename, Remarks Highlighter toggle, highlight color, and Document Studio output folder via `PATCH /api/settings` and local state, while isolating and cleaning temporary job folders.

### Customer Registry, Segregated History & 3-Tier Backups
- **SQLite Registry (WAL Mode)**: Stores client records (`name`, `email`, `cc`, `phone`, `group_of`, `birthday`, `anniversary`, `wishes_opt_out`) and categorized dispatch history (`invoice`, `wish`, `milestone`) under `%APPDATA%\EzBill\app_data.db` in packaged builds.
- **Segregated History View**: Filterable History table with live category pills (`All`, `Invoices`, `Wishes`, `Milestones`) backed by `/api/history` and `/api/history/counts`.
- **2-Step CSV Import**: Analyze → Preview → Execute workflow with header aliasing, missing-name fallback, duplicate detection, and conflict resolution.
- **Inline Editing & Batch Actions**: Spreadsheet-like inline editing (including birthday, anniversary, and wish opt-out status), batch delete with glass `<ConfirmDialog />` guards, and selected CSV export.
- **3-Tier Backup & Revert**:
  - **Continuous**: Automatic SQLite `.backup()` snapshot before write operations.
  - **Interval**: Reactive `asyncio.Event`-driven periodic backups (`15m`, `30m`, `1h`, `6h`, `24h`, or custom).
  - **Pre-Import**: Automatic checkpoint before CSV or JSON imports, plus selective 7-table JSON export/import (`EzBill_Backup_*.json` covering `settings`, `clients`, `dispatch_history`, `wish_templates`, `wish_campaigns`, `wish_milestone_rules`, `wish_logs`) and one-click revert.

### Client Wishes & Occasion Automation
- **Template Studio**: Create and manage email-only wish templates (`festival`, `occasion`, `birthday`, `anniversary`) with 6 seeded defaults, clickable placeholder chips (`{name}`, `{company}`, `{group}`, `{occasion}`, `{year}`), image/PDF banner attachments, and live sample preview.
- **Quick Wishes, Scheduled Campaigns & Milestone Rules**: Send targeted one-off wishes (`all`, `groups`, `clients`), schedule one-time or yearly festival campaigns (`YYYY-MM-DD` / `MM-DD` with Feb 29 leap-year fallback), and automate daily client Birthday & Anniversary greetings.
- **Due Queue, Snooze & Dry-Run Preview**: Live sidebar due-count badge, 1–365 day snooze, dry-run preview modal with eligible/skipped breakdown (`already_sent`, `opted_out`, `missing_email`, `duplicate_email`) and daily cap headroom, plus cancelable WebSocket-tracked batch runs.
- **Reactive Scheduler & Safety Controls**: `asyncio.Event`-driven `wish_scheduler_loop` with configurable send hour, grace window, batch delay, daily cap, master `"Always prompt before scheduled sends"` guard, mandatory preview confirmation before enabling `auto` mode, and active-source concurrency locks.

### Desktop Experience & Aetheric UI
- **Native Windows Shell**: `pywebview` window + `pystray` system tray (close-to-tray), `--minimized` / `--background` silent tray auto-start (`HKCU\...\Run` integration via `"Start minimized to system tray"`), single-instance port lock (`42069` with `WAKE_UP` restore), auto-port discovery (`8000–8050`), and persisted window geometry.
- **Aetheric Dark & Light Themes**: Modular CSS custom properties (`tokens.css`, `base-layout.css`, `components.css`) with high-contrast Light Mode, `prefers-reduced-motion` support, real-time WebSocket task cards, floating status toasts, and the 7-click logo Easter Egg (`Made by aInfinityk`).

---

## 🏗️ Architecture Overview

### Backend (`backend/`)
- `config.py`: App directory (`%APPDATA%\EzBill` when frozen), wish banner assets dir (`wish_assets`), resource path resolution, defaults, 7 exportable table definitions, and SMTP host mappings.
- `db.py`: Thread-safe SQLite WAL connection management, schema initialization & migrations, 3-tier backup/restore, and 7-table JSON export/import validation.
- `repositories/`: Data-access layer split into `clients.py`, `settings.py`, `history.py`, `suggestions.py`, and `wishes.py`.
- `services/`: Business logic split into `smtp_service.py` (pooled SMTP & dispatch task runner), `pdf_service.py` (pure `pymupdf` extraction, splitting, smart naming, and Remarks highlighting), and `wish_service.py` (recipient resolution, dry-run preview, batch dispatch, and scheduler tick).
- `main.py`: FastAPI REST endpoints (`/api/*`, `/api/wishes/*`), `/ws/tasks` WebSocket broadcast channel, lifespan startup/shutdown (backup + wish scheduler loops), and static `frontend/dist` serving.
- `launcher.py`: `EzBillApp` and `NativeAPI` desktop wrapper (`pywebview`, `pystray`, `--minimized`/`--background` silent tray startup, single-instance lock, capped `ezbill.log`).

### Frontend (`frontend/src/`)
- `styles/`: Modular Aetheric stylesheets (`tokens.css`, `base-layout.css`, `components.css`) imported via `index.css`.
- `utils/emailHelpers.js`: Email parsing, comma-segment helpers, and template interpolation.
- `hooks/`: Shared `useRegistry.js` and debounced `useRecipientSuggestions.js` with `AbortController` cancellation.
- `components/dispatch/`: `SmartAutocompleteInput.jsx` (full keyboard navigation), `GhostSuggestionsRow.jsx`, and `ClientPrompts.jsx`.
- `components/wishes/`: `DueQuickSendPanel.jsx`, `CampaignsMilestonesPanel.jsx`, `TemplateStudioPanel.jsx`, `LogsPreferencesPanel.jsx`, and `WishPreviewModal.jsx`.
- `components/`: `BillSender.jsx`, `PDFSplitter.jsx` (Document Studio), `Wishes.jsx`, `CustomerRegistry.jsx`, `Settings.jsx`, `History.jsx`, `TaskMonitor.jsx`, `StatusToast.jsx`, and `ConfirmDialog.jsx`.

### Verification Suite (`tests/`)
- `conftest.py`, `test_repositories.py`, `test_settings_and_backup.py`, `test_pdf_service.py`, `test_api.py`: Focused `pytest` suite covering repositories, settings/backups, `pymupdf` PDF workflows, and FastAPI endpoints.

### Packaging (`Installer/`)
- `build.py` & `setup.iss`: Bundles the production Vite build and Python backend via PyInstaller (`EzBill.exe`) and compiles the Windows installer via Inno Setup 6 (`EzBill_Setup.exe`). See [Installer/README.md](Installer/README.md).

---

## 📦 Download & Install (Windows)

For everyday use, grab the latest installer from the [Releases](https://github.com/aInfinityk/EzBill/releases/latest) page:

1. Download **`EzBill_Setup.exe`**.
2. Run the installer (if Windows SmartScreen prompts for an unsigned app, click **More info → Run anyway**).
3. Launch **EzBill** from the Start Menu or Desktop shortcut and configure your sender profile(s) under **Settings**.

> Local database and 3-tier safety backups are stored under `%APPDATA%\EzBill\` so uninstalling/upgrading preserves your backup safety net.

---

## 🚀 Quick Start (Development)

### Prerequisites
- **Python 3.11+**
- **Node.js 20+** (Node 22 recommended)
- **Inno Setup 6** (optional, only required to compile `EzBill_Setup.exe`)

### Windows One-Command Launch
```bat
:: Normal start (creates venv and installs/builds only if missing)
start.bat

:: Force reinstall Python & Node dependencies and rebuild frontend
start.bat --setup
```

### Manual Development Setup
```bash
# 1. Clone the repository
git clone https://github.com/aInfinityk/EzBill.git
cd EzBill

# 2. Backend
cd backend
python -m venv venv
venv\Scripts\activate        # Windows (source venv/bin/activate on Linux/macOS)
pip install -r requirements.txt
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000

# 3. Frontend (in a second terminal)
cd frontend
npm install
npm run dev
```
Open `http://127.0.0.1:8000` (production bundle served by FastAPI) or the Vite dev URL printed by `npm run dev`.

### Verification & Linting
```bash
# Backend compile, Ruff lint, and unit tests
pip install -r backend/requirements.txt pytest ruff httpx
python -m compileall -q backend tests Installer/build.py
ruff check backend tests Installer/build.py
pytest -v

# Frontend lint and production build
cd frontend
npm run lint
npm run build
```

### Production Build (`EzBill.exe` & `EzBill_Setup.exe`)
```bash
# Always rebuilds frontend/dist before bundling via PyInstaller + Inno Setup
python Installer/build.py

# Reuse an already-built frontend/dist (fails fast if frontend/dist is missing)
python Installer/build.py --skip-frontend
```
Outputs are written to `Installer/output/EzBill.exe` and `Installer/output/EzBill_Setup.exe`.

---

## 🔧 API Endpoints

The backend serves REST endpoints under `http://127.0.0.1:8000/api` and WebSocket updates at `/ws/tasks`:

| Endpoint | Method | Description |
| --- | --- | --- |
| `/api/health` | `GET` | Server health and version status |
| `/api/settings` | `GET` / `POST` / `PATCH` | Read, replace, or partially update settings & Document Studio preferences |
| `/api/registry` | `GET` / `POST` | List all clients or add single/batch clients |
| `/api/registry/{client_id}` | `PUT` / `DELETE` | Update or delete a single client |
| `/api/registry/batch-delete` | `POST` | Delete multiple clients by ID list |
| `/api/registry/import-csv/analyze` | `POST` | Parse CSV upload and detect duplicates / missing names |
| `/api/registry/import-csv/execute` | `POST` | Commit analyzed CSV creates and updates |
| `/api/recipient-suggestions` | `GET` | 4-tier smart co-recipient and recent recipient suggestions |
| `/api/database/backups` | `GET` | List metadata for continuous, interval, and pre-import backups |
| `/api/database/export` | `POST` | Export selected tables to `EzBill_Backup_*.json` |
| `/api/database/import` | `POST` | Validate and import a JSON backup (`overwrite`, `append_skip`, `append_update`) |
| `/api/database/revert` | `POST` | Restore database from `pre_import`, `continuous`, or `interval` backup |
| `/api/analyze-pdf` | `POST` | Extract suggested buyer name from a PDF invoice |
| `/api/process-pdf` | `POST` | Split, smart-rename, highlight remarks, and archive PDFs to `.zip` |
| `/api/open-folder` | `POST` | Open and select a generated file in Windows Explorer |
| `/api/send-bill` | `POST` | Enqueue background SMTP dispatch with attachments |
| `/api/test-connection` | `POST` | Verify SMTP credentials for a configured sender profile |
| `/api/history` | `GET` | Fetch paginated dispatch history (optional `category` filter: `invoice`, `wish`, `milestone`) |
| `/api/history/counts` | `GET` | Return dispatch history counts (`all`, `invoice`, `wish`, `milestone`) |
| `/api/wishes/templates` | `GET` / `POST` | List or create wish email templates |
| `/api/wishes/templates/{template_id}` | `PUT` / `DELETE` | Update or delete a wish email template |
| `/api/wishes/campaigns` | `GET` / `POST` | List or create scheduled wish campaigns |
| `/api/wishes/campaigns/{campaign_id}` | `PUT` / `DELETE` | Update or delete a scheduled wish campaign |
| `/api/wishes/milestones` | `GET` | List Birthday / Anniversary milestone rules |
| `/api/wishes/milestones/{rule_id}` | `PUT` | Update a milestone rule configuration |
| `/api/wishes/due` | `GET` | List due wish campaigns and milestone rules for today/grace window |
| `/api/wishes/due/snooze` | `POST` | Snooze a due campaign or milestone rule (`1–365` days) |
| `/api/wishes/preview` | `POST` | Dry-run preview of eligible/skipped recipients, sample message, and daily cap headroom |
| `/api/wishes/send-now` | `POST` | Enqueue background wish dispatch (returns `409` if source is already active) |
| `/api/wishes/cancel/{task_id}` | `POST` | Request cooperative cancellation of an active wish batch |
| `/api/wishes/logs` | `GET` | Fetch wish send logs (optional `limit` and `source_type` filters) |
| `/api/wishes/attachments` | `POST` | Upload an image or PDF banner attachment for wish templates/campaigns |
| `/ws/tasks` | `WS` | Real-time task progress stream (`task_id`, `progress`, `status`) |

---

## 📋 Roadmap & Security

- See [ROADMAP.md](ROADMAP.md) for completed phases, locked product decisions, and upcoming priorities (Gmail OAuth2 integration, deferred Tally XML browsing).
- See [CHANGELOG.md](CHANGELOG.md) for release history.
- See [SECURITY.md](SECURITY.md) for vulnerability reporting and credential-rotation guidance.

---

## 👨‍💻 Credits

**Made by aInfinityk**

Built with:
- FastAPI & Uvicorn
- React & Vite
- PyMuPDF (`pymupdf`)
- pywebview & pystray
- PyInstaller & Inno Setup

---

## License

Copyright (c) 2026 Chirag Kumar. All Rights Reserved.
This project is proprietary and confidential. Unauthorized copying, distribution, or usage is strictly prohibited.
