# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import os
import sys
import json
import smtplib
import shutil
import uuid
import time
import asyncio
import threading
import subprocess
import csv
import io
from datetime import datetime
from typing import List, Optional
from contextlib import asynccontextmanager
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.application import MIMEApplication

from fastapi import FastAPI, UploadFile, File, Form, HTTPException, BackgroundTasks, WebSocket, WebSocketDisconnect, Body
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from pydantic import BaseModel
from PyPDF2 import PdfReader, PdfWriter
import fitz


import database

APP_DIR = database.get_app_dir()
TEMP_DIR = os.path.join(APP_DIR, "temp")
os.makedirs(TEMP_DIR, exist_ok=True)

class OpenFolderRequest(BaseModel):
    path: str

# --- WebSocket Manager for Real-time Progress ---
class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def broadcast(self, message: dict):
        dead = []
        for connection in list(self.active_connections):
            try:
                await connection.send_json(message)
            except Exception:
                dead.append(connection)
        for conn in dead:
            self.disconnect(conn)

manager = ConnectionManager()
main_loop = None
settings_updated_event: Optional[asyncio.Event] = None

def signal_settings_update():
    """Wakes up background tasks (like the backup loop) when settings change."""
    if main_loop and settings_updated_event and not main_loop.is_closed():
        try:
            main_loop.call_soon_threadsafe(settings_updated_event.set)
        except RuntimeError:
            pass

async def interval_backup_loop():
    """Background task to periodically back up the database based on settings."""
    last_backup_time = datetime.now()
    while True:
        try:
            settings = await asyncio.to_thread(database.get_settings)
            # Default to 60 minutes if not set or invalid
            interval_minutes = settings.get("backup_interval_minutes", 60) if settings else 60
            
            # If interval is <= 0 or None, we skip backing up
            if interval_minutes and isinstance(interval_minutes, (int, float)) and interval_minutes > 0:
                elapsed_minutes = (datetime.now() - last_backup_time).total_seconds() / 60.0
                
                if elapsed_minutes >= interval_minutes:
                    await asyncio.to_thread(database.trigger_interval_backup)
                    print(f"[Backup] Interval auto-backup completed. Next in {interval_minutes} minutes.")
                    last_backup_time = datetime.now()
            
            # Wait for next interval OR until settings are updated
            settings_updated_event.clear()
            try:
                # Wait for up to 60 seconds or until event is set
                await asyncio.wait_for(settings_updated_event.wait(), timeout=60)
                print("[Backup] Settings change detected. Resetting loop timer.")
            except asyncio.TimeoutError:
                pass
                
        except asyncio.CancelledError:
            break
        except Exception as e:
            print(f"[Backup] Error in interval backup loop: {e}")
            await asyncio.sleep(60) # Wait a bit before retrying on error

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: Capture the main event loop and initialize database
    global main_loop, settings_updated_event
    main_loop = asyncio.get_running_loop()
    settings_updated_event = asyncio.Event()
    await asyncio.to_thread(database.init_db)
    
    # Spawn background backup task
    backup_task = asyncio.create_task(interval_backup_loop())
    
    print(f"Task Engine Active. Broadcast Channel: {id(main_loop)}")
    yield
    # Shutdown: Cancel background tasks, close SMTP pool, checkpoint WAL
    backup_task.cancel()
    try:
        await backup_task
    except asyncio.CancelledError:
        pass
    await asyncio.to_thread(smtp_pool.close_all)
    await asyncio.to_thread(database.checkpoint_wal)

app = FastAPI(lifespan=lifespan)

# Enable CORS for local Vite dev server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# --- Helper Logic ---

def hex_to_rgb_float(hex_color: str):
    """Convert hex color string (e.g. '#FFFF99') to float tuple (0-1 range)."""
    hex_color = hex_color.lstrip('#')
    if len(hex_color) != 6:
        return (1.0, 1.0, 0.6)  # fallback to light yellow
    r = int(hex_color[0:2], 16) / 255.0
    g = int(hex_color[2:4], 16) / 255.0
    b = int(hex_color[4:6], 16) / 255.0
    return (r, g, b)

def highlight_remarks_in_pdf(pdf_path: str, color_hex: str = "#FFFF99"):
    """
    Highlights the remarks block (between 'Remarks:' and 'Company's PAN') with a given color.
    Operates in-place on the PDF.
    """
    try:
        highlight_color = hex_to_rgb_float(color_hex)
        doc = fitz.open(pdf_path)
        
        for page in doc:
            remarks_instances = page.search_for("Remarks:")
            pan_instances = page.search_for("Company's PAN")

            if remarks_instances and pan_instances:
                remarks_rect = remarks_instances[0]
                pan_rect = pan_instances[0]
                
                start_y = remarks_rect.y1
                end_y = pan_rect.y0

                words = page.get_text("words")
                
                # Remarks are always on the left column, bank details on the right.
                # Find the actual column boundary by locating "Company's Bank" text,
                # which always starts the right column. Fall back to the "Remarks:" 
                # label's right edge + a generous margin if not found.
                bank_instances = page.search_for("Company's Bank")
                if bank_instances:
                    x_boundary = bank_instances[0].x0 - 2
                else:
                    x_boundary = remarks_rect.x0 + (page.rect.width - remarks_rect.x0) / 2
                
                # Group words into lines based on their vertical overlap
                lines = {}
                for word in words:
                    x0, y0, x1, y1, text, _, _, _ = word
                    if y0 >= start_y - 2 and y1 <= end_y + 2 and x0 < x_boundary:
                        line_key = round((y0 + y1) / 2 / 5) * 5
                        if line_key not in lines:
                            lines[line_key] = []
                        lines[line_key].append(fitz.Rect(x0, y0, x1, y1))
                
                for line_key, rects in lines.items():
                    if not rects:
                        continue
                    x0 = min([r.x0 for r in rects])
                    y0 = min([r.y0 for r in rects])
                    x1 = max([r.x1 for r in rects])
                    y1 = max([r.y1 for r in rects])
                    
                    line_rect = fitz.Rect(x0, y0, x1, y1)
                    annot = page.add_highlight_annot(line_rect)
                    annot.set_colors(stroke=highlight_color)
                    annot.update()

        temp_out = pdf_path + ".tmp"
        doc.save(temp_out, garbage=4, deflate=True)
        doc.close()
        shutil.move(temp_out, pdf_path)
    except Exception as e:
        print(f"[Highlight Error] Failed to highlight remarks: {e}")

def extract_name_from_pdf(pdf_file_obj):
    """
    Attempts to find the recipient's name from a Tally-exported PDF.
    Logic: Search for "Buyer" and take the next valid line.
    """
    try:
        reader = PdfReader(pdf_file_obj)
        if not reader.pages:
            return None
        
        # Scan first page for header
        text = reader.pages[0].extract_text()
        if not text:
            return None
            
        lines = text.split('\n')
        for i, line in enumerate(lines):
            # Search for 'Buyer' anchor
            if "Buyer" in line:
                # Look at immediate following lines
                for offset in range(1, 4):
                    if i + offset < len(lines):
                        candidate = lines[i + offset].strip()
                        # Simple heuristics to avoid address lines or metadata lines
                        if candidate and "Invoice No" not in candidate and "GSTIN" not in candidate and "Consignee" not in candidate:
                            return candidate
        return None
    except:
        return None

def get_smtp_host(email):
    domain = email.split('@')[-1].lower()
    return SMTP_SERVERS.get(domain, "smtp.gmail.com")

def _smtp_authenticate(conn, email: str, password: str):
    """Authenticates once using the best supported mechanism without looping into a
    second AUTH attempt on the same socket (which causes Gmail to disconnect and mask 535 errors)."""
    import base64
    auth_features = conn.esmtp_features.get("auth", "").upper().split()
    if "PLAIN" in auth_features:
        token = base64.b64encode(f"\0{email}\0{password}".encode("utf-8")).decode("ascii")
        code, resp = conn.docmd("AUTH", f"PLAIN {token}")
        if code in (235, 503):
            return
        raise smtplib.SMTPAuthenticationError(code, resp)
    if "LOGIN" in auth_features:
        code, resp = conn.docmd("AUTH", "LOGIN")
        if code != 334:
            raise smtplib.SMTPAuthenticationError(code, resp)
        code, resp = conn.docmd(base64.b64encode(email.encode("utf-8")).decode("ascii"))
        if code != 334:
            raise smtplib.SMTPAuthenticationError(code, resp)
        code, resp = conn.docmd(base64.b64encode(password.encode("utf-8")).decode("ascii"))
        if code in (235, 503):
            return
        raise smtplib.SMTPAuthenticationError(code, resp)
    conn.login(email, password)

def open_smtp_connection(sender_email: str, app_password: str, timeout: int = 30):
    """Opens and authenticates an SMTP connection with automatic STARTTLS (587) / SSL (465) fallback.
    Yahoo prefers implicit SSL (465); other providers try STARTTLS (587) first then fall back to SSL (465)."""
    clean_email = (sender_email or "").strip()
    host = get_smtp_host(clean_email)
    clean_password = "".join((app_password or "").split())
    # Yahoo frequently drops port 587 STARTTLS on some networks; prefer SSL 465 first
    attempts = [("ssl", 465), ("starttls", 587)] if "yahoo" in host else [("starttls", 587), ("ssl", 465)]
    last_err = None

    for mode, port in attempts:
        conn = None
        try:
            if mode == "ssl":
                conn = smtplib.SMTP_SSL(host, port, timeout=timeout)
                conn.ehlo()
            else:
                conn = smtplib.SMTP(host, port, timeout=timeout)
                conn.ehlo()
                conn.starttls()
                conn.ehlo()
            _smtp_authenticate(conn, clean_email, clean_password)
            return conn, host, port
        except smtplib.SMTPAuthenticationError:
            if conn:
                try:
                    conn.quit()
                except Exception:
                    pass
            raise
        except Exception as e:
            last_err = e
            if conn:
                try:
                    conn.close()
                except Exception:
                    pass

    raise last_err if last_err else RuntimeError(f"Failed to connect to {host}")

def show_error_notification(title, message):
    """Sends a native Windows notification for critical errors without flashing a console."""
    try:
        safe_msg = str(message).replace("'", "''").replace('"', '`"')
        safe_title = str(title).replace("'", "''").replace('"', '`"')
        ps_script = (
            f"$t='{safe_title}';$m='{safe_msg}';"
            "[reflection.assembly]::loadwithpartialname('System.Windows.Forms') | Out-Null;"
            "$i=[System.Windows.Forms.ToolTipIcon]::Error;"
            "$g=New-Object System.Windows.Forms.NotifyIcon;"
            "$g.Icon=[System.Drawing.Icon]::ExtractAssociatedIcon((Get-Process -id $pid).Path);"
            "$g.Visible=$true;$g.ShowBalloonTip(5000,$t,$m,$i)"
        )
        subprocess.Popen(
            ["powershell", "-NoProfile", "-WindowStyle", "Hidden", "-Command", ps_script],
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except Exception:
        pass

def emit_status(task_id: str, progress: int, status: str):
    """Safely multicasts progress to all connected frontend clients."""
    if main_loop and manager.active_connections:
        message = {"task_id": task_id, "progress": progress, "status": status}
        asyncio.run_coroutine_threadsafe(manager.broadcast(message), main_loop)
    else:
        print(f"[Log: {task_id}] {progress}% - {status}")

@app.websocket("/ws/tasks")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text() # KEEP-ALIVE
    except (WebSocketDisconnect, Exception):
        pass
    finally:
        manager.disconnect(websocket)

# SMTP Server mapping
SMTP_SERVERS = {
    "gmail.com": "smtp.gmail.com",
    "yahoo.com": "smtp.mail.yahoo.com",
    "yahoo.in": "smtp.mail.yahoo.com",
    "outlook.com": "smtp-mail.outlook.com",
    "hotmail.com": "smtp-mail.outlook.com",
    "live.com": "smtp-mail.outlook.com",
    "office365.com": "smtp.office365.com"
}


# ============================================================
#  SMTP CONNECTION POOL MANAGER
# ============================================================

class SMTPPoolManager:
    """Thread-safe manager for persistent SMTP connections with health checks and auto-recycling."""

    def __init__(self, max_emails_per_conn=50, idle_timeout=300):
        self.pools = {}           # key: sender_email, value: {conn, msg_count, last_used}
        self._lock = threading.Lock()
        self._sender_locks = {}
        self.max_emails = max_emails_per_conn
        self.idle_timeout = idle_timeout  # 5 minutes

    def get_sender_lock(self, sender_email: str) -> threading.Lock:
        with self._lock:
            lock = self._sender_locks.get(sender_email)
            if lock is None:
                lock = threading.Lock()
                self._sender_locks[sender_email] = lock
            return lock

    def get_connection(self, sender_email: str, app_password: str):
        """Returns a healthy, authenticated SMTP connection (caller should hold sender lock)."""
        entry = self.pools.get(sender_email)

        if entry:
            conn = entry["conn"]
            # Check idle timeout
            if (time.time() - entry["last_used"]) > self.idle_timeout:
                print(f"[SMTP Pool] Recycling stale connection for {sender_email} (idle timeout)")
                self._close_entry(sender_email)
                entry = None
            # Check message count
            elif entry["msg_count"] >= self.max_emails:
                print(f"[SMTP Pool] Recycling connection for {sender_email} (max messages reached)")
                self._close_entry(sender_email)
                entry = None
            else:
                # Health check with NOOP
                try:
                    status = conn.noop()[0]
                    if status != 250:
                        raise Exception("NOOP failed")
                except Exception:
                    print(f"[SMTP Pool] Connection unhealthy for {sender_email}, creating fresh one")
                    self._close_entry(sender_email)
                    entry = None

        if not entry:
            # Create a new connection (with automatic 587 STARTTLS / 465 SSL fallback)
            conn, host, port = open_smtp_connection(sender_email, app_password, timeout=30)
            self.pools[sender_email] = {
                "conn": conn,
                "msg_count": 0,
                "last_used": time.time()
            }
            print(f"[SMTP Pool] Authenticated successfully for {sender_email} via {host}:{port}")

        return self.pools[sender_email]["conn"]

    def release(self, sender_email: str):
        """Marks a connection as idle after sending. Resets session state with RSET."""
        entry = self.pools.get(sender_email)
        if entry:
            try:
                entry["conn"].rset()  # Clear session state for next use
            except Exception:
                pass
            entry["msg_count"] += 1
            entry["last_used"] = time.time()

    def _close_entry(self, sender_email: str):
        """Safely closes and removes a single pooled connection."""
        entry = self.pools.pop(sender_email, None)
        if entry:
            try:
                entry["conn"].quit()
            except Exception:
                pass

    def close_all(self):
        """Gracefully closes all pooled connections. Called on app shutdown."""
        with self._lock:
            for email in list(self.pools.keys()):
                self._close_entry(email)
        print("[SMTP Pool] All connections closed.")


smtp_pool = SMTPPoolManager()


# --- Core Functions ---

def _write_bytes_to_file(dest_path: str, content: bytes):
    with open(dest_path, "wb") as f:
        f.write(content)

async def save_upload_file(file: UploadFile, directory: str) -> str:
    safe_filename = os.path.basename((file.filename or "upload.pdf").replace('\\', '/'))
    dest_path = os.path.join(directory, safe_filename)
    content = await file.read()
    await asyncio.to_thread(_write_bytes_to_file, dest_path, content)
    return dest_path

# --- API Endpoints ---

@app.get("/api/health")
def health_check():
    return {"status": "ok", "version": "4.0"}

@app.get("/api/settings")
def get_settings():
    settings = database.get_settings()
    return settings if settings else database.DEFAULT_SETTINGS

@app.post("/api/settings")
def update_settings(settings_data: dict):
    database.save_settings(settings_data)
    signal_settings_update()
    return {"status": "success", "message": "Settings updated."}

@app.patch("/api/settings")
def patch_settings_endpoint(partial_data: dict):
    merged = database.patch_settings(partial_data)
    signal_settings_update()
    return {"status": "success", "settings": merged}

# --- Registry CRUD ---

@app.get("/api/registry")
def get_registry():
    return database.get_all_clients()

@app.post("/api/registry")
def add_client(data = Body(...)):
    """Accepts a single client dict or an array of dicts for batch seeding."""
    entries = data if isinstance(data, list) else [data]
    added = database.add_clients_batch(entries)
    return {"status": "success", "added": len(added), "data": added}

@app.put("/api/registry/{client_id}")
def update_client(client_id: str, data: dict):
    updated = database.update_client(client_id, data)
    if not updated:
        raise HTTPException(status_code=404, detail="Client not found.")
    return {"status": "success", "data": updated}

@app.delete("/api/registry/{client_id}")
def delete_client(client_id: str):
    if not database.delete_client(client_id):
        raise HTTPException(status_code=404, detail="Client not found.")
    return {"status": "success"}

class BatchDeleteRequest(BaseModel):
    ids: List[str]

@app.post("/api/registry/batch-delete")
def delete_clients_batch(request: BatchDeleteRequest):
    count = database.delete_clients_batch(request.ids)
    return {"status": "success", "deleted_count": count}

def _analyze_csv_sync(content: bytes):
    text = content.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise ValueError("CSV file appears to be empty or has no headers.")

    alias_map = {
        "name": ["name", "client name", "customer name", "party name", "contact", "company"],
        "email": ["email", "email address", "e-mail", "mail", "primary email"],
        "cc": ["cc", "cc email", "secondary email", "cc address"],
        "phone": ["phone", "phone number", "mobile", "cell", "contact number"],
        "group_of": ["group", "group of", "group name", "category", "client group"]
    }

    def find_best_key(row_keys, expected_field):
        for key in row_keys:
            if not key:
                continue
            normalized_key = key.strip().lower()
            if normalized_key in alias_map[expected_field]:
                return key
        return None

    row_keys = reader.fieldnames
    key_mapping = {
        "name": find_best_key(row_keys, "name"),
        "email": find_best_key(row_keys, "email"),
        "cc": find_best_key(row_keys, "cc"),
        "phone": find_best_key(row_keys, "phone"),
        "group_of": find_best_key(row_keys, "group_of"),
    }

    existing_clients = database.get_all_clients()
    email_to_id = {c["email"].lower(): c["id"] for c in existing_clients if c.get("email")}
    name_to_id = {c["name"].lower(): c["id"] for c in existing_clients if c.get("name")}

    records = []
    for row in reader:
        name_val = (row.get(key_mapping["name"], "") or "").strip() if key_mapping["name"] else ""
        email_val = (row.get(key_mapping["email"], "") or "").strip() if key_mapping["email"] else ""
        cc_val = (row.get(key_mapping["cc"], "") or "").strip() if key_mapping["cc"] else ""
        phone_val = (row.get(key_mapping["phone"], "") or "").strip() if key_mapping["phone"] else ""
        group_val = (row.get(key_mapping["group_of"], "") or "").strip() if key_mapping["group_of"] else ""

        status = "valid"
        suggested_name = name_val
        existing_id = None

        if not name_val and not email_val:
            status = "invalid"
        elif not name_val and email_val:
            status = "missing_name"
            suggested_name = email_val.split('@')[0]
        else:
            if email_val and email_val.lower() in email_to_id:
                status = "duplicate"
                existing_id = email_to_id[email_val.lower()]
            elif name_val and name_val.lower() in name_to_id:
                status = "duplicate"
                existing_id = name_to_id[name_val.lower()]

        records.append({
            "original_name": name_val,
            "original_email": email_val,
            "cc": cc_val,
            "phone": phone_val,
            "group_of": group_val,
            "status": status,
            "suggested_name": suggested_name,
            "existing_id": existing_id
        })
    return records

@app.post("/api/registry/import-csv/analyze")
async def import_csv_analyze(file: UploadFile = File(...)):
    if not (file.filename or "").lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only .csv files are accepted.")

    try:
        content = await file.read()
        records = await asyncio.to_thread(_analyze_csv_sync, content)
        return {"status": "success", "records": records}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to analyze CSV: {str(e)}")

class ClientImportPayload(BaseModel):
    create: List[dict] = []
    update: List[dict] = []

@app.post("/api/registry/import-csv/execute")
def import_csv_execute(payload: ClientImportPayload):
    try:
        added = []
        if payload.create:
            added = database.add_clients_batch(payload.create)
            
        updated = []
        if payload.update:
            updated = database.update_clients_batch(payload.update)
            
        return {
            "status": "success",
            "added": len(added),
            "updated": len(updated),
            "message": f"Successfully imported: {len(added)} added, {len(updated)} updated."
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Database execution failed: {str(e)}")

# --- Database Management ---

@app.get("/api/database/backups")
def list_backups():
    """Returns metadata about available backup files."""
    return database.get_available_backups()

@app.post("/api/database/export")
def export_database(data: dict = Body(...)):
    """Exports selected tables and saves them to the designated local path."""
    tables = data.get("tables", "settings,clients,dispatch_history")
    table_list = [t.strip() for t in tables.split(",") if t.strip()]
    if not table_list:
        raise HTTPException(status_code=400, detail="No tables specified for export.")
    
    # Resolve save path from settings
    settings = database.get_settings() or {}
    save_path = settings.get("save_path", "").strip()
    if not save_path or not os.path.isdir(save_path):
        save_path = os.path.join(os.path.expanduser('~'), 'Downloads')
    
    # Generate backup content
    export_data = database.export_tables(table_list)
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    filename = f"EzBill_Backup_{timestamp}.json"
    full_path = os.path.join(save_path, filename)
    
    try:
        with open(full_path, "w", encoding="utf-8") as f:
            json.dump(export_data, f, indent=2, ensure_ascii=False)
        return {"status": "success", "saved_path": full_path, "message": f"Exported to {filename}"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to save export: {str(e)}")

@app.post("/api/database/import")
async def import_database(
    file: UploadFile = File(...),
    strategy: str = Form("overwrite"),
):
    """Imports data from a JSON backup file into the database."""
    if not (file.filename or "").lower().endswith(".json"):
        raise HTTPException(status_code=400, detail="Only .json backup files are accepted.")

    try:
        content = await file.read()
        data = await asyncio.to_thread(lambda: json.loads(content.decode("utf-8")))
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="File contains invalid JSON.")
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to read file: {str(e)}")

    valid, error, _ = await asyncio.to_thread(database.validate_import_data, data)
    if not valid:
        raise HTTPException(status_code=400, detail=error)

    success, message, details = await asyncio.to_thread(database.import_tables, data, strategy)
    if not success:
        raise HTTPException(status_code=500, detail=message)

    if "settings" in details.get("tables_processed", []):
        signal_settings_update()

    return {
        "status": "success",
        "message": message,
        "details": details,
    }

@app.post("/api/database/revert")
def revert_database(data: dict = Body(...)):
    """Reverts the database to a previous backup."""
    backup_type = data.get("backup_type", "pre_import")
    if backup_type not in ("pre_import", "continuous", "interval"):
        raise HTTPException(status_code=400, detail="Invalid backup type. Use 'pre_import', 'continuous', or 'interval'.")
    
    success, message = database.restore_backup(backup_type)
    if not success:
        raise HTTPException(status_code=404, detail=message)
    
    signal_settings_update()
    return {"status": "success", "message": message}

# --- History ---

@app.get("/api/history")
def get_dispatch_history(limit: int = 100, offset: int = 0):
    return database.get_history(limit, offset)

@app.get("/api/recipient-suggestions")
def get_recipient_suggestions(email: str = "", name: str = "", group: str = "", limit: int = 12):
    return database.get_recipient_suggestions(email=email, name=name, group=group, limit=limit)

@app.post("/api/analyze-pdf")
async def analyze_pdf(file: UploadFile = File(...)):
    """Extracts suggested recipient name from a PDF invoice."""
    try:
        content = await file.read()
        name = await asyncio.to_thread(extract_name_from_pdf, io.BytesIO(content))
        return {"suggested_name": name}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

def _run_process_pdf_sync(saved_files: List[str], process_dir: str, rename: bool, highlight: bool, highlight_color: str, output_path: str):
    used_names = {}
    file_count = 0

    for file_path in saved_files:
        # Apply highlight to the source file first (before splitting)
        if highlight:
            highlight_remarks_in_pdf(file_path, highlight_color)

        reader = PdfReader(file_path)
        base_filename = os.path.splitext(os.path.basename(file_path))[0]
        is_single_page = len(reader.pages) == 1

        for i, page in enumerate(reader.pages):
            writer = PdfWriter()
            writer.add_page(page)

            # --- Smart Naming Logic ---
            page_text = page.extract_text()
            extracted_name = None
            extracted_invoice = None

            if page_text and rename:
                page_lines = page_text.split('\n')
                for idx, line in enumerate(page_lines):
                    # Extract buyer name (match "Buyer" but not "Buyer's Order No.")
                    if "Buyer" in line and "Buyer's Order" not in line and idx + 1 < len(page_lines) and not extracted_name:
                        extracted_name = page_lines[idx+1].strip()
                        extracted_name = "".join([c for c in extracted_name if c.isalnum() or c in (' ', '-', '_')]).strip()
                        if not extracted_name or "Invoice" in extracted_name or "GSTIN" in extracted_name:
                            extracted_name = None

                    # Extract invoice number
                    if "Invoice No." in line and not extracted_invoice:
                        parts = line.split("Invoice No.")
                        if len(parts) > 1:
                            inv_num = parts[1].strip().split()[0] if parts[1].strip() else None
                            if inv_num:
                                extracted_invoice = "".join([c for c in inv_num if c.isalnum() or c in ('-', '/')]).strip()
                        if not extracted_invoice and idx + 1 < len(page_lines):
                            inv_num = page_lines[idx+1].strip().split()[0] if page_lines[idx+1].strip() else None
                            if inv_num:
                                extracted_invoice = "".join([c for c in inv_num if c.isalnum() or c in ('-', '/')]).strip()

                if extracted_invoice:
                    extracted_invoice = extracted_invoice.replace('/', '-')

            # --- Build filename ---
            name_parts = []

            if extracted_name:
                name_parts.append(extracted_name)
                if extracted_invoice:
                    filename_base = f"{' '.join(name_parts)} - {extracted_invoice}"
                else:
                    filename_base = ' '.join(name_parts)
            elif is_single_page:
                filename_base = base_filename
            else:
                filename_base = f"{base_filename}_page_{i+1:03d}"

            filename_base = "".join([c for c in filename_base if c.isalnum() or c in (' ', '-', '_', '.')]).strip()

            # Handle duplicates
            if filename_base in used_names:
                used_names[filename_base] += 1
                output_filename = f"{filename_base}_{used_names[filename_base]}.pdf"
            else:
                used_names[filename_base] = 1
                output_filename = f"{filename_base}.pdf"

            out_path = os.path.join(process_dir, output_filename)
            with open(out_path, "wb") as f:
                writer.write(f)
            file_count += 1

    # Determine save location
    settings = database.get_settings() or {}
    save_path = output_path.strip() if output_path.strip() else settings.get("studio_output_path", "").strip()
    if not save_path or not os.path.isdir(save_path):
        save_path = settings.get("save_path", "").strip()
    if not save_path or not os.path.isdir(save_path):
        save_path = os.path.join(os.path.expanduser('~'), 'Downloads')
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    archive_base = os.path.join(save_path, f"processed_bills_{timestamp}")
    shutil.make_archive(base_name=archive_base, format="zip", root_dir=process_dir)
    return {"status": "success", "saved_path": archive_base + ".zip", "file_count": file_count}

@app.post("/api/process-pdf")
async def process_pdf(
    files: List[UploadFile] = File(...),
    enable_rename: str = Form("true"),
    enable_highlight: str = Form("false"),
    highlight_color: str = Form("#FFFF99"),
    output_path: str = Form("")
):
    if not files:
        raise HTTPException(status_code=400, detail="No files uploaded.")

    rename = enable_rename.lower() == "true"
    highlight = enable_highlight.lower() == "true"

    job_dir = os.path.join(TEMP_DIR, f"studio_{uuid.uuid4().hex[:10]}")
    input_dir = os.path.join(job_dir, "inputs")
    process_dir = os.path.join(job_dir, "output")
    os.makedirs(input_dir, exist_ok=True)
    os.makedirs(process_dir, exist_ok=True)

    try:
        saved_files = []
        for idx, file in enumerate(files):
            safe_name = os.path.basename((file.filename or f"doc_{idx}.pdf").replace('\\', '/'))
            dest_path = os.path.join(input_dir, safe_name)
            if os.path.exists(dest_path):
                stem, ext = os.path.splitext(safe_name)
                dest_path = os.path.join(input_dir, f"{stem}_{idx}{ext}")
            content = await file.read()
            await asyncio.to_thread(_write_bytes_to_file, dest_path, content)
            saved_files.append(dest_path)

        return await asyncio.to_thread(
            _run_process_pdf_sync,
            saved_files,
            process_dir,
            rename,
            highlight,
            highlight_color,
            output_path,
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to process PDF: {str(e)}")
    finally:
        await asyncio.to_thread(shutil.rmtree, job_dir, True)

@app.post("/api/open-folder")
def open_folder(req: OpenFolderRequest):
    if not os.path.exists(req.path):
        raise HTTPException(status_code=404, detail="File not found")
    # /select, highlights the file in the folder
    subprocess.Popen(f'explorer /select,"{os.path.normpath(req.path)}"')
    return {"status": "success"}

@app.post("/api/test-connection")
def test_connection(data: dict):
    sender_id = data.get("sender_id")
    settings = database.get_settings() or {}
    sender = next((s for s in settings.get("senders", []) if s["id"] == sender_id), None)
    if not sender:
        raise HTTPException(status_code=404, detail="Sender not found.")
    conn = None
    try:
        conn, host, port = open_smtp_connection(sender["email"], sender["app_password"], timeout=15)
        return {"status": "success", "message": f"Verified: {host}:{port}"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
    finally:
        if conn:
            try:
                conn.quit()
            except Exception:
                pass

def send_bill_task(task_id, sender, receiver_email, receiver_name, cc_email, bill_type, company_name, temp_files, custom_subject=None, custom_body=None):
    file_names = ", ".join(os.path.basename(f) for f in temp_files)
    try:
        # Stage 1: Prep
        emit_status(task_id, 10, "Preparing attachments...")
        msg = MIMEMultipart()
        msg["From"] = f"{company_name} <{sender['email']}>"
        msg["To"] = receiver_email
        if cc_email: msg["Cc"] = cc_email
        
        # Priority: Override > Template
        final_subject = custom_subject or bill_type["subject"].format(company=company_name, name=receiver_name)
        final_body = custom_body or bill_type["body"].format(company=company_name, name=receiver_name)
        
        msg["Subject"] = final_subject
        msg.attach(MIMEText(final_body, "plain"))
        
        for file_path in temp_files:
            filename = os.path.basename(file_path)
            with open(file_path, "rb") as f:
                part = MIMEApplication(f.read(), Name=filename)
                part['Content-Disposition'] = f'attachment; filename="{filename}"'
                msg.attach(part)
        
        # Stage 2 & 3: Thread-safe SMTP acquisition and delivery
        emit_status(task_id, 30, "Acquiring SMTP connection...")
        recipients = [receiver_email]
        if cc_email:
            recipients.extend([c.strip() for c in cc_email.split(",") if c.strip()])

        sender_lock = smtp_pool.get_sender_lock(sender["email"])
        with sender_lock:
            used_pool = True
            fallback_conn = None
            try:
                conn = smtp_pool.get_connection(sender["email"], sender["app_password"])
            except Exception:
                used_pool = False
                emit_status(task_id, 40, "Pool failed, creating fresh connection...")
                fallback_conn, _, _ = open_smtp_connection(sender["email"], sender["app_password"], timeout=30)
                conn = fallback_conn

            try:
                emit_status(task_id, 70, "Delivering message...")
                conn.sendmail(sender["email"], recipients, msg.as_string())
                if used_pool:
                    smtp_pool.release(sender["email"])
            except Exception:
                if used_pool:
                    smtp_pool._close_entry(sender["email"])
                raise
            finally:
                if fallback_conn is not None:
                    try:
                        fallback_conn.quit()
                    except Exception:
                        pass
            
        # Stage 4: Success
        emit_status(task_id, 100, "Success!")
        
        # Log to dispatch history
        database.log_dispatch(
            task_id=task_id, sender_email=sender["email"],
            recipient_name=receiver_name, recipient_email=receiver_email,
            cc_email=cc_email, template_name=bill_type.get("name", "Unknown"),
            file_names=file_names, status="success"
        )
        
    except Exception as e:
        error_msg = str(e)
        emit_status(task_id, -1, f"Error: {error_msg}")
        
        # Native System Notification (Error Only)
        show_error_notification("Dispatch Failed", f"To: {receiver_name}\nError: {error_msg}")
        
        # Log failure to dispatch history
        database.log_dispatch(
            task_id=task_id, sender_email=sender.get("email", ""),
            recipient_name=receiver_name, recipient_email=receiver_email,
            cc_email=cc_email, template_name=bill_type.get("name", "Unknown"),
            file_names=file_names, status="failed", error_message=str(e)
        )
    finally:
        # Clean isolation folder
        for f in temp_files:
            try: os.remove(f)
            except: pass
        if temp_files:
            try: os.rmdir(os.path.dirname(temp_files[0]))
            except: pass

@app.post("/api/send-bill")
async def send_bill(
    background_tasks: BackgroundTasks,
    sender_id: str = Form(...),
    receiver_email: str = Form(...),
    receiver_name: str = Form(...),
    cc_email: str = Form(""),
    bill_type_id: str = Form(...),
    phone: str = Form(""),
    subject: Optional[str] = Form(None),
    body: Optional[str] = Form(None),

    files: List[UploadFile] = File(...)
):
    settings = await asyncio.to_thread(database.get_settings) or {}
    sender = next((s for s in settings.get("senders", []) if s["id"] == sender_id), None)
    if not sender:
        raise HTTPException(status_code=400, detail="Sender not found.")
    all_templates = settings.get("master_bill_types", settings.get("bill_types", []))
    bill_type = next((b for b in all_templates if b["id"] == bill_type_id), None)
    if not bill_type:
        raise HTTPException(status_code=400, detail="Template not found.")
    
    company_name = sender.get("company_name", settings.get("company_name", "EzBill"))
    task_id = str(uuid.uuid4())
    
    # Isolate files for the background task
    temp_files = []
    task_temp_dir = os.path.join(TEMP_DIR, task_id)
    os.makedirs(task_temp_dir, exist_ok=True)
    
    for idx, f in enumerate(files):
        safe_name = os.path.basename((f.filename or f"attachment_{idx}.pdf").replace('\\', '/'))
        temp_path = os.path.join(task_temp_dir, safe_name)
        if os.path.exists(temp_path):
            stem, ext = os.path.splitext(safe_name)
            temp_path = os.path.join(task_temp_dir, f"{stem}_{idx}{ext}")
        content = await f.read()
        await asyncio.to_thread(_write_bytes_to_file, temp_path, content)
        temp_files.append(temp_path)
    
    background_tasks.add_task(send_bill_task, task_id, sender, receiver_email, receiver_name, cc_email, bill_type, company_name, temp_files, subject, body)
    
    return {"status": "enqueued", "task_id": task_id}

# --- Path Resolution (works for both dev and PyInstaller bundle) ---
def get_resource_path(relative_path):
    """Get absolute path to resource, works for dev and for PyInstaller."""
    try:
        base_path = sys._MEIPASS
    except AttributeError:
        base_path = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base_path, relative_path)

# --- Frontend Serving ---
frontend_dist = get_resource_path(os.path.join("frontend", "dist"))
if os.path.exists(frontend_dist):
    app.mount("/", StaticFiles(directory=frontend_dist, html=True), name="frontend")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
