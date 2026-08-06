# EzBill — Tally Bill Dispatch Automation

> **Tally Bill Dispatch EzBill v4.0** — Optimized for high-volume accounting workflows.

EzBill is a professional desktop application that automates the dispatch of Tally-generated invoices via email. It features PDF splitting, smart renaming, SMTP pool management, customer registry, and a modern glassmorphism UI.

---

## ✨ Features

### Core Capabilities
- **CSV & PDF-Text Ledger Parsing**: Import contacts/ledgers via CSV or extract customer names directly from Tally-exported PDF invoices
- **PDF Batch Splitter**: Split combined Tally PDFs into individual client files automatically
- **SMTP Dispatch Core**: High-performance email delivery with connection pooling, health-checks, and auto-recycling
- **Smart PDF Naming**: Auto-name split PDFs as `Group_BuyerName - InvoiceNo.pdf`
- **Multi-Sender Support**: Manage multiple company profiles and SMTP configurations
- **Template Engine**: Dynamic email subject/body with `{name}` and `{company}` placeholders

### Desktop Experience
- **Native Windows App**: pywebview-based desktop window with system tray integration
- **Single-Instance**: Prevents multiple instances via port binding
- **Auto-Launch**: Native Windows Registry startup support
- **Smart Window Persistence**: Saves size and position across launches

### Document Studio
- **Auto-Split & Rename**: One-click PDF processing
- **Remarks Highlighter**: 6 color presets + custom color picker with live preview
- **PDF Toolkit**: Integrated document manipulation tools

### Data Management
- **SQLite Registry**: Persistent customer metadata with WAL mode
- **Interactive CSV Import**: 2-step workflow with duplicate detection and conflict resolution
- **Inline Editing**: Spreadsheet-like editing of client records
- **3-Tier Backup System**:
  - Continuous auto-backup before every database write
  - Configurable interval backups (15m, 30m, 1h, 6h, 24h)
  - Pre-import checkpoint snapshots
- **Batch Operations**: Bulk delete, CSV export, confirmation dialogs

### Modern UI/UX
- **Glassmorphism Design**: Premium dark + light themes with CSS variables
- **Real-time Task Monitor**: WebSocket-connected progress cards with animations
- **Status Toasts**: Floating notifications with auto-dismiss
- **Dark/Light Theme Toggle**: Full theme system
- **Easter Egg**: 7 clicks on logo → "Made by aInfinityk" reveal

---

### Tech Stack

**Backend**
- Python FastAPI
- SQLite (WAL mode)
- PyPDF2 / PyMuPDF
- SMTP with connection pooling
- WebSockets for real-time updates

**Frontend**
- React 19
- Vite
- CSS Custom Properties (Glassmorphism)

**Desktop**
- pywebview (native window)
- pystray (system tray)
- PyInstaller (bundling)
- Inno Setup (Windows installer)

---

## 🚀 Quick Start

### Development Mode

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd EzBill
   ```

2. **Run the application**
   ```bash
   # Windows
   start.bat

   # Manual (cross-platform)
   # Terminal 1 - Backend
   cd backend
   python -m venv venv
   venv\Scripts\activate  # Windows
   # source venv/bin/activate  # Linux/Mac
   pip install -r requirements.txt
   python -m uvicorn main:app --host 127.0.0.1 --port 8000

   # Terminal 2 - Frontend (if not building)
   cd frontend
   npm install
   npm run dev
   ```

3. **Access the application**
   - Open browser to `http://127.0.0.1:8000`

### Production Build

1. **Build the installer**
   ```bash
   python Installer/build.py
   ```

2. **Requirements**
   - Node.js (for frontend build)
   - Python 3.8+ with virtual environment
   - Inno Setup 6 (optional, for `.exe` installer)

3. **Output**
   - `Installer/output/EzBill.exe` — Standalone executable
   - `Installer/output/EzBill_Setup.exe` — Professional Windows installer (requires Inno Setup)

---

## ⚙️ Configuration

### SMTP Settings
Configure multiple sender profiles in the Settings panel:
- SMTP Host & Port
- Username & App Password
- Sender Name & Email
- Company-specific templates

### Backup Settings
- **Continuous**: Auto-backup before every database write
- **Interval**: 15m, 30m, 1h, 6h, 24h, or custom
- **Pre-Import**: Automatic checkpoint before CSV imports

### PDF Processing
- **Auto-Split**: Enable/disable automatic PDF splitting
- **Auto-Rename**: Use Tally Buyer field for naming
- **Remarks Highlighter**: Configure colors and output folder

---

## 🔧 API Endpoints

The backend exposes REST APIs at `http://127.0.0.1:8000/api`:

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/settings` | GET/POST | System configuration |
| `/senders` | GET/POST/DELETE | Email sender profiles |
| `/templates` | GET/POST/DELETE | Email templates |
| `/clients` | GET/POST/PUT/DELETE | Customer registry |
| `/import/analyze` | POST | CSV import analysis |
| `/import/execute` | POST | Execute CSV import |
| `/dispatch` | POST | Send emails with PDFs |
| `/split-pdf` | POST | Split combined PDF |
| `/history` | GET | Dispatch log history |
| `/backup` | POST | Trigger manual backup |
| `/revert-db` | POST | Restore from backup |

WebSocket: `/ws` — Real-time task progress updates

---

## 🛠️ Development

### Backend Development
```bash
cd backend
python -m venv venv
source venv/bin/activate  # or venv\Scripts\activate on Windows
pip install -r requirements.txt
python -m uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

### Frontend Development
```bash
cd frontend
npm install
npm run dev
```

### Building for Production
```bash
# Build frontend
cd frontend
npm run build

# Bundle with PyInstaller
cd ..
python Installer/build.py
```

---

## 📋 Roadmap

### Completed ✅
- Phase 1: Core Invoicing Engine
- Phase 2: Professional Automation
- Phase 3: Desktop Migration
- Phase 4: UX & Aesthetics
- Phase 5: Hardening & Tooling

### Future Considerations
- Gmail OAuth2 Integration
- Live Tally XML Fetching
- Advanced Analytics Dashboard
- Pagination for large datasets
- Retry Queue for failed dispatches
- Email Scheduling
- Attachment Preview

See [ROADMAP.md](ROADMAP.md) for detailed planning.

---

## 🐛 Troubleshooting

### Common Issues

**Port already in use**
```bash
# Kill process on port 8000 (Windows)
netstat -ano | findstr :8000
taskkill /PID <PID> /F
```

**Frontend not loading**
```bash
cd frontend
npm run build
```

**Missing Python dependencies**
```bash
cd backend
pip install -r requirements.txt
```

**Inno Setup not found**
- Download from: https://jrsoftware.org/isdl.php
- Install with default settings
- Re-run `python Installer/build.py`

---

## 👨‍💻 Credits

**Made by aInfinityk**

Special thanks to the open-source community for:
- FastAPI
- React
- PyPDF2 / PyMuPDF
- pywebview
- Inno Setup

---

*Last updated: August 2025*

---

## License
Copyright (c) 2026 Chirag Kumar. All Rights Reserved.
This project is proprietary and confidential. Unauthorized copying, distribution, or usage is strictly prohibited.
