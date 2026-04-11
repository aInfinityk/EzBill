import os
import json
import smtplib
import shutil
import glob
import uuid
import subprocess
from datetime import datetime
from urllib.parse import quote
from typing import List, Optional
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.application import MIMEApplication

from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
from PyPDF2 import PdfReader, PdfWriter

app = FastAPI()

# Enable CORS for local Vite dev server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Constants & Paths
SETTINGS_FILE = "settings.json"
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
        {"id": "sender1", "email": "your.email@gmail.com", "app_password": "xxxx xxxx xxxx xxxx"},
        {"id": "sender2", "email": "another.email@gmail.com", "app_password": "xxxx xxxx xxxx xxxx"}
    ],
    "bill_types": [
        {
            "id": "Standard",
            "name": "Standard Invoice",
            "subject": "Invoice - {company}",
            "body": "Dear {name},\n\nPlease find attached your invoice from {company}.\n\nKindly review and process the payment at your earliest convenience.\n\nThank you for your business.\n\nWarm regards,\n{company}"
        }
    ],
    "company_name": "RAJANI & CO.",
    "save_path": ""
}

# --- Helper Functions ---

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
    """Helper to safely save an uploaded file to a directory and return the path."""
    safe_filename = os.path.basename(file.filename.replace('\\', '/'))
    dest_path = os.path.join(directory, safe_filename)
    content = await file.read()
    with open(dest_path, "wb") as f:
        f.write(content)
    return dest_path

# --- API Endpoints ---

@app.get("/api/settings")
def get_settings():
    return load_settings()

@app.post("/api/settings")
def update_settings(settings_data: dict):
    save_settings(settings_data)
    return {"status": "success", "message": "Settings updated."}

@app.post("/api/split-pdf")
async def split_pdf(files: List[UploadFile] = File(...)):
    """Splits multiple PDFs into separate page PDFs and saves them to the configured directory."""
    split_dir = os.path.join(TEMP_DIR, "split_output")
    os.makedirs(split_dir, exist_ok=True)
    
    # Clean previous splits
    for f in glob.glob(os.path.join(split_dir, "*.pdf")):
        try:
            os.remove(f)
        except:
            pass
            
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
            
    # Prepare Output Path
    settings = load_settings()
    save_path = settings.get("save_path", "").strip()
    
    if not save_path or not os.path.isdir(save_path):
        save_path = os.path.join(os.path.expanduser('~'), 'Downloads')
        
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    archive_base = os.path.join(save_path, f"split_bills_{timestamp}")
    
    shutil.make_archive(base_name=archive_base, format="zip", root_dir=split_dir)
    zip_path = archive_base + ".zip"
    
    if not os.path.exists(zip_path) or os.path.getsize(zip_path) < 100:
        raise HTTPException(status_code=500, detail="Generated ZIP file is empty or corrupted.")
    
    return {"status": "success", "saved_path": zip_path}

class OpenFolderRequest(BaseModel):
    path: str

@app.post("/api/open-folder")
def open_folder(req: OpenFolderRequest):
    if not os.path.exists(req.path):
        raise HTTPException(status_code=404, detail="File not found")
    subprocess.Popen(f'explorer /select,"{req.path}"')
    return {"status": "success"}

@app.get("/api/download/{filename}")
def download_file(filename: str):
    file_path = os.path.join(TEMP_DIR, filename)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(path=file_path, filename=filename, media_type="application/zip")

@app.post("/api/send-bill")
async def send_bill(
    sender_id: str = Form(...),
    receiver_email: str = Form(...),
    receiver_name: str = Form(...),
    cc_email: str = Form(""),
    bill_type_id: str = Form(...),
    phone: str = Form(""),
    files: List[UploadFile] = File(...)
):
    settings = load_settings()
    sender = next((s for s in settings["senders"] if s["id"] == sender_id), None)
    if not sender:
        raise HTTPException(status_code=400, detail="Sender account not found.")
        
    bill_type = next((b for b in settings["bill_types"] if b["id"] == bill_type_id), None)
    if not bill_type:
        raise HTTPException(status_code=400, detail="Bill template not found.")
        
    company_name = settings.get("company_name", "RAJANI & CO.")
        
    # Prepare Email
    msg = MIMEMultipart()
    msg["From"] = f"{company_name} <{sender['email']}>"
    msg["To"] = receiver_email
    if cc_email:
        msg["Cc"] = cc_email
    msg["Subject"] = bill_type["subject"].format(company=company_name, name=receiver_name)
    
    body = bill_type["body"].format(company=company_name, name=receiver_name)
    msg.attach(MIMEText(body, "plain"))
    
    for file in files:
        file_path = await save_upload_file(file, TEMP_DIR)
        with open(file_path, "rb") as f:
            attachment = MIMEApplication(f.read(), _subtype="pdf")
            attachment.add_header("Content-Disposition", "attachment", filename=os.path.basename(file_path))
            msg.attach(attachment)
        
    # Send Email
    email_domain = sender["email"].split('@')[-1].lower()
    smtp_host = SMTP_SERVERS.get(email_domain, "smtp.gmail.com")
        
    try:
        with smtplib.SMTP(smtp_host, 587) as server:
            server.starttls()
            server.login(sender["email"], sender["app_password"].replace(" ", ""))
            
            recipients = [receiver_email]
            if cc_email:
                recipients.extend([c.strip() for c in cc_email.split(',')])
                
            server.send_message(msg, to_addrs=recipients)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Email sending failed: {str(e)}")

    # Prepare return data for whatsapp
    whatsapp_url = ""
    if phone:
        whatsapp_msg = f"Dear {receiver_name}, your invoice from {company_name} has been sent to your email."
        phone_clean = phone.replace(" ", "").replace("-", "").replace("+", "")
        whatsapp_url = f"https://wa.me/{phone_clean}?text={quote(whatsapp_msg)}"

    return {
        "status": "success", 
        "message": "Bill processed successfully.",
        "whatsapp_url": whatsapp_url
    }

# --- Frontend Serving ---
frontend_dist = os.path.join(os.path.dirname(os.path.dirname(__file__)), "frontend", "dist")
if os.path.exists(frontend_dist):
    app.mount("/", StaticFiles(directory=frontend_dist, html=True), name="frontend")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
