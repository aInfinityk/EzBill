import os
import json
import smtplib
import shutil
import glob
import uuid
import asyncio
import subprocess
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

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: Capture the main event loop for background thread communication
    global main_loop
    main_loop = asyncio.get_running_loop()
    print(f"Task Engine Active. Broadcast Channel: {id(main_loop)}")
    yield
    # Shutdown logic if needed
    pass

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

def get_smtp_host(email):
    domain = email.split('@')[-1].lower()
    return SMTP_SERVERS.get(domain, "smtp.gmail.com")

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
SETTINGS_FILE = "settings.json"
REGISTRY_FILE = "registry.json"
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

# Default Configuration
DEFAULT_SETTINGS = {
    "senders": [
        {"id": "sender1", "email": "your.email@gmail.com", "app_password": "xxxx xxxx xxxx xxxx", "company_name": "RAJANI & CO."}
    ],
    "master_bill_types": [
        {
            "id": "Standard",
            "name": "Standard Invoice",
            "subject": "Invoice - {company}",
            "body": "Dear {name},\n\nPlease find attached your invoice from {company}."
        }
    ],
    "company_name": "RAJANI & CO.",
    "save_path": "",
    "prompt_save_unknown_clients": True
}

# --- Core Functions ---

def load_settings():
    if not os.path.exists(SETTINGS_FILE):
        with open(SETTINGS_FILE, "w") as f:
            json.dump(DEFAULT_SETTINGS, f, indent=4)
        return DEFAULT_SETTINGS
    with open(SETTINGS_FILE, "r") as f:
        return json.load(f)

def save_settings(settings_data):
    with open(SETTINGS_FILE, "w") as f:
        json.dump(settings_data, f, indent=4)

async def save_upload_file(file: UploadFile, directory: str) -> str:
    safe_filename = os.path.basename(file.filename.replace('\\', '/'))
    dest_path = os.path.join(directory, safe_filename)
    content = await file.read()
    with open(dest_path, "wb") as f:
        f.write(content)
    return dest_path

def load_registry():
    if not os.path.exists(REGISTRY_FILE):
        with open(REGISTRY_FILE, "w") as f:
            json.dump([], f)
        return []
    with open(REGISTRY_FILE, "r") as f:
        return json.load(f)

def save_registry(data):
    with open(REGISTRY_FILE, "w") as f:
        json.dump(data, f, indent=4)

# --- API Endpoints ---

@app.get("/api/settings")
def get_settings():
    return load_settings()

@app.post("/api/settings")
def update_settings(settings_data: dict):
    save_settings(settings_data)
    return {"status": "success", "message": "Settings updated."}

# --- Registry CRUD ---

@app.get("/api/registry")
def get_registry():
    return load_registry()

@app.post("/api/registry")
def add_client(data = Body(...)):
    """Accepts a single client dict or an array of dicts for batch seeding."""
    registry = load_registry()
    entries = data if isinstance(data, list) else [data]
    added = []
    for entry in entries:
        client = {
            "id": str(uuid.uuid4())[:8],
            "name": entry.get("name", "").strip(),
            "email": entry.get("email", "").strip(),
            "cc": entry.get("cc", "").strip(),
            "phone": entry.get("phone", "").strip(),
            "added_at": datetime.now().isoformat()
        }
        if not client["name"]:
            continue
        registry.append(client)
        added.append(client)
    save_registry(registry)
    return {"status": "success", "added": len(added), "data": added}

@app.put("/api/registry/{client_id}")
def update_client(client_id: str, data: dict):
    registry = load_registry()
    for client in registry:
        if client["id"] == client_id:
            client["name"] = data.get("name", client["name"]).strip()
            client["email"] = data.get("email", client["email"]).strip()
            client["cc"] = data.get("cc", client.get("cc", "")).strip()
            client["phone"] = data.get("phone", client["phone"]).strip()
            save_registry(registry)
            return {"status": "success", "data": client}
    raise HTTPException(status_code=404, detail="Client not found.")

@app.delete("/api/registry/{client_id}")
def delete_client(client_id: str):
    registry = load_registry()
    new_registry = [c for c in registry if c["id"] != client_id]
    if len(new_registry) == len(registry):
        raise HTTPException(status_code=404, detail="Client not found.")
    save_registry(new_registry)
    return {"status": "success"}

@app.post("/api/split-pdf")
async def split_pdf(files: List[UploadFile] = File(...)):
    split_dir = os.path.join(TEMP_DIR, "split_output")
    os.makedirs(split_dir, exist_ok=True)
    for f in glob.glob(os.path.join(split_dir, "*.pdf")):
        try: os.remove(f)
        except: pass
            
    if not files:
        raise HTTPException(status_code=400, detail="No files uploaded.")
            
    for file in files:
        file_path = await save_upload_file(file, TEMP_DIR)
        reader = PdfReader(file_path)
        base_filename = os.path.splitext(os.path.basename(file_path))[0]
        for i, page in enumerate(reader.pages):
            writer = PdfWriter()
            writer.add_page(page)
            out_path = os.path.join(split_dir, f"{base_filename}_page_{i+1:03d}.pdf")
            with open(out_path, "wb") as f:
                writer.write(f)
            
    settings = load_settings()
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
    settings = load_settings()
    sender = next((s for s in settings["senders"] if s["id"] == sender_id), None)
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
        
        # Stage 2: Connect
        emit_status(task_id, 30, "Contacting SMTP server...")
        host = get_smtp_host(sender["email"])
        
        with smtplib.SMTP(host, 587, timeout=30) as server:
            server.starttls()
            
            # Stage 3: Auth
            emit_status(task_id, 60, "Authenticating...")
            server.login(sender["email"], sender["app_password"].replace(" ", ""))
            
            # Stage 4: Deliver
            emit_status(task_id, 80, "Delivering message...")
            recipients = [receiver_email]
            if cc_email: recipients.extend([c.strip() for c in cc_email.split(",")])
            server.sendmail(sender["email"], recipients, msg.as_string())
            
        # Stage 5: Success
        emit_status(task_id, 100, "Success!")
        
    except Exception as e:
        emit_status(task_id, -1, f"Error: {str(e)}")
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
    settings = load_settings()
    sender = next((s for s in settings["senders"] if s["id"] == sender_id), None)
    if not sender: raise HTTPException(status_code=400, detail="Sender not found.")
    all_templates = settings.get("master_bill_types", settings.get("bill_types", []))
    bill_type = next((b for b in all_templates if b["id"] == bill_type_id), None)
    if not bill_type: raise HTTPException(status_code=400, detail="Template not found.")
    
    company_name = sender.get("company_name", settings.get("company_name", "RAJANI & CO."))
    task_id = str(uuid.uuid4())
    
    # Isolate files for the background task
    temp_files = []
    task_temp_dir = os.path.join(TEMP_DIR, task_id)
    os.makedirs(task_temp_dir, exist_ok=True)
    
    for f in files:
        temp_path = os.path.join(task_temp_dir, f.filename)
        with open(temp_path, "wb") as buffer:
            shutil.copyfileobj(f.file, buffer)
        temp_files.append(temp_path)
    
    background_tasks.add_task(send_bill_task, task_id, sender, receiver_email, receiver_name, cc_email, bill_type, company_name, temp_files, subject, body)
    
    return {"status": "enqueued", "task_id": task_id}

# --- Frontend Serving ---
frontend_dist = os.path.join(os.path.dirname(os.path.dirname(__file__)), "frontend", "dist")
if os.path.exists(frontend_dist):
    app.mount("/", StaticFiles(directory=frontend_dist, html=True), name="frontend")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
