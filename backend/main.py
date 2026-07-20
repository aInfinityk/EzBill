import os
import sys
import json
import smtplib
import shutil
import glob
import uuid
import time
import asyncio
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
from PIL import Image
from reportlab.pdfgen import canvas

import database

APP_DIR = database.get_app_dir()
TEMP_DIR = os.path.join(APP_DIR, "temp")
STAMPS_DIR = os.path.join(APP_DIR, "stamps")
os.makedirs(TEMP_DIR, exist_ok=True)
os.makedirs(STAMPS_DIR, exist_ok=True)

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
        for connection in self.active_connections:
            try:
                await connection.send_json(message)
            except:
                pass 

manager = ConnectionManager()
main_loop = None
settings_updated_event = asyncio.Event()

def signal_settings_update():
    """Wakes up background tasks (like the backup loop) when settings change."""
    if main_loop:
        main_loop.call_soon_threadsafe(settings_updated_event.set)

async def interval_backup_loop():
    """Background task to periodically back up the database based on settings."""
    last_backup_time = datetime.now()
    while True:
        try:
            settings = database.get_settings()
            # Default to 60 minutes if not set or invalid
            interval_minutes = settings.get("backup_interval_minutes", 60) if settings else 60
            
            # If interval is <= 0 or None, we skip backing up
            if interval_minutes and isinstance(interval_minutes, (int, float)) and interval_minutes > 0:
                elapsed_minutes = (datetime.now() - last_backup_time).total_seconds() / 60.0
                
                if elapsed_minutes >= interval_minutes:
                    database.trigger_interval_backup()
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
    global main_loop
    main_loop = asyncio.get_running_loop()
    database.init_db()
    
    # Spawn background backup task
    backup_task = asyncio.create_task(interval_backup_loop())
    
    print(f"Task Engine Active. Broadcast Channel: {id(main_loop)}")
    yield
    # Shutdown: Close SMTP connection pool and cancel background tasks
    backup_task.cancel()
    try:
        await backup_task
    except asyncio.CancelledError:
        pass
    # Shutdown: Close SMTP connection pool
    smtp_pool.close_all()

app = FastAPI(lifespan=lifespan)

# Enable CORS for local Vite dev server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- Stamp & Signature Engine ---
app.mount("/api/stamp/files", StaticFiles(directory=STAMPS_DIR), name="stamp_files")

def apply_stamp_to_pdf(input_pdf_path: str, output_pdf_path: str, stamp_image_path: str, position: str = "bottom-right", scale: float = 0.25, apply_pages: str = "all") -> bool:
    """Overlays a signature/stamp image onto a PDF using reportlab + PyPDF2."""
    if not stamp_image_path or not os.path.exists(stamp_image_path):
        return False
    try:
        reader = PdfReader(input_pdf_path)
        writer = PdfWriter()
        total_pages = len(reader.pages)
        
        with Image.open(stamp_image_path) as img:
            orig_w, orig_h = img.size
        
        for i, page in enumerate(reader.pages):
            should_stamp = (
                apply_pages == "all" or
                (apply_pages == "first" and i == 0) or
                (apply_pages == "last" and i == total_pages - 1)
            )
            
            if should_stamp:
                page_w = float(page.mediabox.width)
                page_h = float(page.mediabox.height)
                
                stamp_w = page_w * float(scale)
                aspect_ratio = orig_h / orig_w if orig_w > 0 else 1.0
                stamp_h = stamp_w * aspect_ratio
                margin = 20.0
                
                pos = (position or "bottom-right").lower()
                if pos == "bottom-right":
                    stamp_x = page_w - stamp_w - margin
                    stamp_y = margin
                elif pos == "bottom-left":
                    stamp_x = margin
                    stamp_y = margin
                elif pos == "top-right":
                    stamp_x = page_w - stamp_w - margin
                    stamp_y = page_h - stamp_h - margin
                elif pos == "top-left":
                    stamp_x = margin
                    stamp_y = page_h - stamp_h - margin
                elif pos == "center":
                    stamp_x = (page_w - stamp_w) / 2
                    stamp_y = (page_h - stamp_h) / 2
                else:
                    stamp_x = page_w - stamp_w - margin
                    stamp_y = margin
                
                packet = io.BytesIO()
                can = canvas.Canvas(packet, pagesize=(page_w, page_h))
                can.drawImage(stamp_image_path, stamp_x, stamp_y, width=stamp_w, height=stamp_h, mask='auto', preserveAspectRatio=True)
                can.save()
                packet.seek(0)
                
                overlay_reader = PdfReader(packet)
                overlay_page = overlay_reader.pages[0]
                page.merge_page(overlay_page)
            
            writer.add_page(page)
            
        with open(output_pdf_path, "wb") as f:
            writer.write(f)
        return True
    except Exception as e:
        print(f"[Stamp Error] Failed to apply stamp to PDF: {e}")
        return False

@app.post("/api/stamp/upload")
async def upload_stamp(file: UploadFile = File(...)):
    allowed_exts = [".png", ".jpg", ".jpeg", ".webp"]
    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in allowed_exts:
        raise HTTPException(status_code=400, detail="Invalid image format. PNG, JPG, or WEBP required.")
    
    filename = f"stamp_{uuid.uuid4().hex[:8]}{ext}"
    dest_path = os.path.join(STAMPS_DIR, filename)
    
    with open(dest_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
        
    return {
        "status": "success",
        "filename": filename,
        "path": dest_path,
        "url": f"/api/stamp/files/{filename}"
    }

# --- Helper Logic ---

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

def show_error_notification(title, message):
    """Sends a native Windows notification for critical errors."""
    try:
        # Escaping single quotes for PowerShell
        safe_msg = message.replace("'", "''")
        safe_title = title.replace("'", "''")
        ps_cmd = f"powershell -Command \"$t='{safe_title}';$m='{safe_msg}';[reflection.assembly]::loadwithpartialname('System.Windows.Forms');$i=[System.Windows.Forms.ToolTipIcon]::Error;$g=New-Object System.Windows.Forms.NotifyIcon;$g.Icon=[System.Drawing.Icon]::ExtractAssociatedIcon((Get-Process -id $pid).Path);$g.Visible=$true;$g.ShowBalloonTip(5000,$t,$m,$i)\""
        subprocess.Popen(ps_cmd, shell=True)
    except:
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
    except WebSocketDisconnect:
        manager.disconnect(websocket)

# Constants & Paths
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
TEMP_DIR = os.path.join(BASE_DIR, "temp")

os.makedirs(TEMP_DIR, exist_ok=True)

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
    """Manages persistent SMTP connections with health checks and auto-recycling."""

    def __init__(self, max_emails_per_conn=50, idle_timeout=300):
        self.pools = {}           # key: sender_email, value: {conn, msg_count, last_used}
        self.max_emails = max_emails_per_conn
        self.idle_timeout = idle_timeout  # 5 minutes

    def get_connection(self, sender_email: str, app_password: str):
        """Returns a healthy, authenticated SMTP connection."""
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
            # Create a new connection
            host = get_smtp_host(sender_email)
            print(f"[SMTP Pool] Opening new connection to {host} for {sender_email}")
            conn = smtplib.SMTP(host, 587, timeout=30)
            conn.starttls()
            conn.login(sender_email, app_password.replace(" ", ""))
            self.pools[sender_email] = {
                "conn": conn,
                "msg_count": 0,
                "last_used": time.time()
            }
            print(f"[SMTP Pool] Authenticated successfully for {sender_email}")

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
        for email in list(self.pools.keys()):
            self._close_entry(email)
        print("[SMTP Pool] All connections closed.")


smtp_pool = SMTPPoolManager()


# --- Core Functions ---

async def save_upload_file(file: UploadFile, directory: str) -> str:
    safe_filename = os.path.basename(file.filename.replace('\\', '/'))
    dest_path = os.path.join(directory, safe_filename)
    content = await file.read()
    with open(dest_path, "wb") as f:
        f.write(content)
    return dest_path

# --- API Endpoints ---

@app.get("/api/settings")
def get_settings():
    settings = database.get_settings()
    return settings if settings else database.DEFAULT_SETTINGS

@app.post("/api/settings")
def update_settings(settings_data: dict):
    database.save_settings(settings_data)
    signal_settings_update()
    return {"status": "success", "message": "Settings updated."}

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

@app.post("/api/registry/import-csv/analyze")
async def import_csv_analyze(file: UploadFile = File(...)):
    if not file.filename.endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only .csv files are accepted.")
    
    try:
        content = await file.read()
        text = content.decode("utf-8-sig", errors="replace")
        reader = csv.DictReader(io.StringIO(text))
        
        if not reader.fieldnames:
            raise HTTPException(status_code=400, detail="CSV file appears to be empty or has no headers.")
            
        alias_map = {
            "name": ["name", "client name", "customer name", "party name", "contact", "company"],
            "email": ["email", "email address", "e-mail", "mail", "primary email"],
            "cc": ["cc", "cc email", "secondary email", "cc address"],
            "phone": ["phone", "phone number", "mobile", "cell", "contact number"],
            "group_of": ["group", "group of", "group name", "category", "client group"]
        }
        
        def find_best_key(row_keys, expected_field):
            for key in row_keys:
                if not key: continue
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
        
        # Get existing clients to find duplicates
        existing_clients = database.get_all_clients()
        email_to_id = {c["email"].lower(): c["id"] for c in existing_clients if c["email"]}
        name_to_id = {c["name"].lower(): c["id"] for c in existing_clients if c["name"]}

        records = []
        for row in reader:
            name_val = row.get(key_mapping["name"], "").strip() if key_mapping["name"] else ""
            email_val = row.get(key_mapping["email"], "").strip() if key_mapping["email"] else ""
            cc_val = row.get(key_mapping["cc"], "").strip() if key_mapping["cc"] else ""
            phone_val = row.get(key_mapping["phone"], "").strip() if key_mapping["phone"] else ""
            group_val = row.get(key_mapping["group_of"], "").strip() if key_mapping["group_of"] else ""
            
            # Identify status
            status = "valid"
            suggested_name = name_val
            existing_id = None
            
            if not name_val and not email_val:
                status = "invalid" # Totally useless row
            elif not name_val and email_val:
                status = "missing_name"
                suggested_name = email_val.split('@')[0]
            else:
                # Check duplicates by email or name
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
            
        return {"status": "success", "records": records}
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
    filename = f"CommandCenter_Backup_{timestamp}.json"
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
    # Validate file type
    if not file.filename.endswith(".json"):
        raise HTTPException(status_code=400, detail="Only .json backup files are accepted.")
    
    # Read and parse the file
    try:
        content = await file.read()
        data = json.loads(content.decode("utf-8"))
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="File contains invalid JSON.")
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to read file: {str(e)}")
    
    # Validate structure before importing
    valid, error, detected_tables = database.validate_import_data(data)
    if not valid:
        raise HTTPException(status_code=400, detail=error)
    
    # Execute import
    success, message, details = database.import_tables(data, strategy)
    if not success:
        raise HTTPException(status_code=500, detail=message)
    
    return {
        "status": "success",
        "message": message,
        "details": details,
    }

@app.post("/api/database/revert")
def revert_database(data: dict = Body(...)):
    """Reverts the database to a previous backup."""
    backup_type = data.get("backup_type", "pre_import")
    if backup_type not in ("pre_import", "continuous"):
        raise HTTPException(status_code=400, detail="Invalid backup type. Use 'pre_import' or 'continuous'.")
    
    success, message = database.restore_backup(backup_type)
    if not success:
        raise HTTPException(status_code=404, detail=message)
    
    return {"status": "success", "message": message}

# --- History ---

@app.get("/api/history")
def get_dispatch_history(limit: int = 100, offset: int = 0):
    return database.get_history(limit, offset)

@app.post("/api/analyze-pdf")
async def analyze_pdf(file: UploadFile = File(...)):
    """Extracts suggested recipient name from a PDF invoice."""
    try:
        content = await file.read()
        pdf_io = io.BytesIO(content)
        name = extract_name_from_pdf(pdf_io)
        return {"suggested_name": name}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/split-pdf")
async def split_pdf(files: List[UploadFile] = File(...)):
    split_dir = os.path.join(TEMP_DIR, "split_output")
    os.makedirs(split_dir, exist_ok=True)
    for f in glob.glob(os.path.join(split_dir, "*.pdf")):
        try: os.remove(f)
        except: pass
            
    if not files:
        raise HTTPException(status_code=400, detail="No files uploaded.")
    
    # Load registry to look up group names by buyer name
    all_clients = database.get_all_clients()
    client_group_map = {}
    for c in all_clients:
        client_group_map[c["name"].strip().lower()] = (c.get("group_of") or "").strip()
            
    used_names = {} # Track duplicates for multi-page scenarios

    for file in files:
        file_path = await save_upload_file(file, TEMP_DIR)
        reader = PdfReader(file_path)
        base_filename = os.path.splitext(os.path.basename(file_path))[0]
        
        for i, page in enumerate(reader.pages):
            writer = PdfWriter()
            writer.add_page(page)
            
            # --- Smart Naming Logic ---
            page_text = page.extract_text()
            extracted_name = None
            extracted_invoice = None
            
            if page_text:
                page_lines = page_text.split('\n')
                for idx, line in enumerate(page_lines):
                    # Extract buyer name (match "Buyer" but not "Buyer's Order No.")
                    if "Buyer" in line and "Buyer's Order" not in line and idx + 1 < len(page_lines) and not extracted_name:
                        extracted_name = page_lines[idx+1].strip()
                        # Clean name (alphanumeric + safe chars)
                        extracted_name = "".join([c for c in extracted_name if c.isalnum() or c in (' ', '-', '_')]).strip()
                        if not extracted_name or "Invoice" in extracted_name or "GSTIN" in extracted_name:
                            extracted_name = None
                    
                    # Extract invoice number (e.g. "Invoice No.  26-27/001")
                    if "Invoice No." in line and not extracted_invoice:
                        # Try to get number from the same line after "Invoice No."
                        parts = line.split("Invoice No.")
                        if len(parts) > 1:
                            inv_num = parts[1].strip().split()[0] if parts[1].strip() else None
                            if inv_num:
                                extracted_invoice = "".join([c for c in inv_num if c.isalnum() or c in ('-', '/')]).strip()
                        # If not found on same line, check next line
                        if not extracted_invoice and idx + 1 < len(page_lines):
                            inv_num = page_lines[idx+1].strip().split()[0] if page_lines[idx+1].strip() else None
                            if inv_num:
                                extracted_invoice = "".join([c for c in inv_num if c.isalnum() or c in ('-', '/')]).strip()
                
                # Sanitize invoice number for Windows filenames (/ is illegal)
                if extracted_invoice:
                    extracted_invoice = extracted_invoice.replace('/', '-')
            
            # --- Build filename: Group_BuyerName - InvoiceNo.pdf ---
            name_parts = []
            
            if extracted_name:
                # Look up group from registry
                group = client_group_map.get(extracted_name.lower(), "")
                if group:
                    name_parts.append(f"{group}_{extracted_name}")
                else:
                    name_parts.append(extracted_name)
                
                if extracted_invoice:
                    filename_base = f"{' '.join(name_parts)} - {extracted_invoice}"
                else:
                    filename_base = ' '.join(name_parts)
            else:
                filename_base = f"{base_filename}_page_{i+1:03d}"
            
            # Sanitize filename for Windows (remove any remaining illegal chars)
            filename_base = "".join([c for c in filename_base if c.isalnum() or c in (' ', '-', '_', '.')]).strip()
            
            # Handle duplicates
            if filename_base in used_names:
                used_names[filename_base] += 1
                output_filename = f"{filename_base}_{used_names[filename_base]}.pdf"
            else:
                used_names[filename_base] = 1
                output_filename = f"{filename_base}.pdf"
            
            out_path = os.path.join(split_dir, output_filename)
            with open(out_path, "wb") as f:
                writer.write(f)
            
    settings = database.get_settings() or {}
    save_path = settings.get("save_path", "").strip()
    if not save_path or not os.path.isdir(save_path):
        save_path = os.path.join(os.path.expanduser('~'), 'Downloads')
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    archive_base = os.path.join(save_path, f"split_bills_{timestamp}")
    shutil.make_archive(base_name=archive_base, format="zip", root_dir=split_dir)
    return {"status": "success", "saved_path": archive_base + ".zip"}

@app.post("/api/open-folder")
def open_folder(req: OpenFolderRequest):
    if not os.path.exists(req.path):
        raise HTTPException(status_code=404, detail="File not found")
    # /select, highlights the file in the folder
    subprocess.Popen(f'explorer /select,"{os.path.normpath(req.path)}"')
    return {"status": "success"}

@app.post("/api/test-connection")
async def test_connection(data: dict):
    sender_id = data.get("sender_id")
    settings = database.get_settings() or {}
    sender = next((s for s in settings.get("senders", []) if s["id"] == sender_id), None)
    if not sender: raise HTTPException(status_code=404, detail="Sender not found.")
    try:
        host = get_smtp_host(sender["email"])
        with smtplib.SMTP(host, 587, timeout=10) as server:
            server.starttls()
            server.login(sender["email"], sender["app_password"].replace(" ", ""))
        return {"status": "success", "message": f"Verified: {host}"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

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
        
        # Stage 2: Get pooled connection
        emit_status(task_id, 30, "Acquiring SMTP connection...")
        try:
            conn = smtp_pool.get_connection(sender["email"], sender["app_password"])
        except Exception:
            # Fallback: if pool fails, create a fresh inline connection
            emit_status(task_id, 40, "Pool failed, creating fresh connection...")
            host = get_smtp_host(sender["email"])
            conn = smtplib.SMTP(host, 587, timeout=30)
            conn.starttls()
            conn.login(sender["email"], sender["app_password"].replace(" ", ""))
        
        # Stage 3: Deliver
        emit_status(task_id, 70, "Delivering message...")
        recipients = [receiver_email]
        if cc_email: recipients.extend([c.strip() for c in cc_email.split(",")])
        conn.sendmail(sender["email"], recipients, msg.as_string())
        
        # Release back to pool
        smtp_pool.release(sender["email"])
            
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
    stamp_enabled: Optional[str] = Form(None),
    files: List[UploadFile] = File(...)
):
    settings = database.get_settings() or {}
    sender = next((s for s in settings.get("senders", []) if s["id"] == sender_id), None)
    if not sender: raise HTTPException(status_code=400, detail="Sender not found.")
    all_templates = settings.get("master_bill_types", settings.get("bill_types", []))
    bill_type = next((b for b in all_templates if b["id"] == bill_type_id), None)
    if not bill_type: raise HTTPException(status_code=400, detail="Template not found.")
    
    company_name = sender.get("company_name", settings.get("company_name", "RAJANI & CO."))
    task_id = str(uuid.uuid4())
    
    # Check stamp configuration
    should_stamp = False
    if stamp_enabled == "true":
        should_stamp = True
    elif stamp_enabled == "false":
        should_stamp = False
    else:
        should_stamp = sender.get("stamp_enabled", False)
        
    stamp_file = sender.get("stamp_path", "")
    if stamp_file and not os.path.isabs(stamp_file):
        stamp_file = os.path.join(STAMPS_DIR, stamp_file)
        
    stamp_pos = sender.get("stamp_position", "bottom-right")
    stamp_scale = sender.get("stamp_scale", 0.25)
    stamp_pages = sender.get("stamp_pages", "all")
    
    # Isolate files for the background task
    temp_files = []
    task_temp_dir = os.path.join(TEMP_DIR, task_id)
    os.makedirs(task_temp_dir, exist_ok=True)
    
    for f in files:
        temp_path = os.path.join(task_temp_dir, f.filename)
        with open(temp_path, "wb") as buffer:
            shutil.copyfileobj(f.file, buffer)
            
        if should_stamp and stamp_file and os.path.exists(stamp_file) and temp_path.lower().endswith(".pdf"):
            stamped_path = temp_path + ".stamped.pdf"
            if apply_stamp_to_pdf(temp_path, stamped_path, stamp_file, position=stamp_pos, scale=stamp_scale, apply_pages=stamp_pages):
                os.replace(stamped_path, temp_path)
                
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
