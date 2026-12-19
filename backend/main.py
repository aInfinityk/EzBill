# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
main.py — Thin FastAPI application, WebSocket task broadcaster, and API route handlers for EzBill.
"""

import asyncio
import io
import json
import os
import shutil
import subprocess
import uuid
from contextlib import asynccontextmanager
from datetime import datetime

from fastapi import (
    BackgroundTasks,
    Body,
    FastAPI,
    File,
    Form,
    HTTPException,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import config
import db
from repositories import clients as clients_repo
from repositories import history as history_repo
from repositories import settings as settings_repo
from repositories import suggestions as suggestions_repo
from services import pdf_service, smtp_service


class OpenFolderRequest(BaseModel):
    path: str


class BatchDeleteRequest(BaseModel):
    ids: list[str]


class ClientImportPayload(BaseModel):
    create: list[dict] = []
    update: list[dict] = []


class ConnectionManager:
    def __init__(self):
        self.active_connections: list[WebSocket] = []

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
main_loop: asyncio.AbstractEventLoop | None = None
settings_updated_event: asyncio.Event | None = None


def signal_settings_update():
    """Wakes up background tasks (like the backup loop) when settings change."""
    if main_loop and settings_updated_event and not main_loop.is_closed():
        try:
            main_loop.call_soon_threadsafe(settings_updated_event.set)
        except RuntimeError:
            pass


def emit_status(task_id: str, progress: int, status: str):
    """Safely multicasts progress to all connected frontend clients."""
    if main_loop and manager.active_connections:
        message = {"task_id": task_id, "progress": progress, "status": status}
        asyncio.run_coroutine_threadsafe(manager.broadcast(message), main_loop)
    else:
        print(f"[Log: {task_id}] {progress}% - {status}")


async def interval_backup_loop():
    """Background task to periodically back up the database based on settings."""
    last_backup_time = datetime.now()
    while True:
        try:
            current_settings = await asyncio.to_thread(settings_repo.get_settings)
            interval_minutes = (
                current_settings.get("backup_interval_minutes", 60) if current_settings else 60
            )

            if (
                interval_minutes
                and isinstance(interval_minutes, (int, float))
                and interval_minutes > 0
            ):
                elapsed_minutes = (datetime.now() - last_backup_time).total_seconds() / 60.0
                if elapsed_minutes >= interval_minutes:
                    await asyncio.to_thread(db.trigger_interval_backup)
                    print(
                        f"[Backup] Interval auto-backup completed. Next in {interval_minutes} minutes."
                    )
                    last_backup_time = datetime.now()

            if settings_updated_event is not None:
                settings_updated_event.clear()
                try:
                    await asyncio.wait_for(settings_updated_event.wait(), timeout=60)
                    print("[Backup] Settings change detected. Resetting loop timer.")
                except TimeoutError:
                    pass
            else:
                await asyncio.sleep(60)

        except asyncio.CancelledError:
            break
        except Exception as e:
            print(f"[Backup] Error in interval backup loop: {e}")
            await asyncio.sleep(60)


@asynccontextmanager
async def lifespan(app: FastAPI):
    global main_loop, settings_updated_event
    main_loop = asyncio.get_running_loop()
    settings_updated_event = asyncio.Event()
    os.makedirs(config.TEMP_DIR, exist_ok=True)
    await asyncio.to_thread(db.init_db)

    backup_task = asyncio.create_task(interval_backup_loop())
    print(f"Task Engine Active. Broadcast Channel: {id(main_loop)}")
    yield
    backup_task.cancel()
    try:
        await backup_task
    except asyncio.CancelledError:
        pass
    await asyncio.to_thread(smtp_service.smtp_pool.close_all)
    await asyncio.to_thread(db.checkpoint_wal)


app = FastAPI(lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _write_bytes_to_file(dest_path: str, content: bytes):
    with open(dest_path, "wb") as f:
        f.write(content)


async def save_upload_file(file: UploadFile, directory: str) -> str:
    safe_filename = os.path.basename((file.filename or "upload.pdf").replace("\\", "/"))
    dest_path = os.path.join(directory, safe_filename)
    content = await file.read()
    await asyncio.to_thread(_write_bytes_to_file, dest_path, content)
    return dest_path


@app.websocket("/ws/tasks")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except (WebSocketDisconnect, Exception):
        pass
    finally:
        manager.disconnect(websocket)


@app.get("/api/health")
def health_check():
    return {"status": "ok", "version": "4.0"}


# --- Settings ---


@app.get("/api/settings")
def get_settings():
    current = settings_repo.get_settings()
    return current if current else config.DEFAULT_SETTINGS


@app.post("/api/settings")
def update_settings(settings_data: dict):
    settings_repo.save_settings(settings_data)
    signal_settings_update()
    return {"status": "success", "message": "Settings updated."}


@app.patch("/api/settings")
def patch_settings_endpoint(partial_data: dict):
    merged = settings_repo.patch_settings(partial_data)
    signal_settings_update()
    return {"status": "success", "settings": merged}


# --- Registry CRUD ---


@app.get("/api/registry")
def get_registry():
    return clients_repo.get_all_clients()


@app.post("/api/registry")
def add_client(data=Body(...)):
    """Accepts a single client dict or an array of dicts for batch seeding."""
    entries = data if isinstance(data, list) else [data]
    added = clients_repo.add_clients_batch(entries)
    return {"status": "success", "added": len(added), "data": added}


@app.put("/api/registry/{client_id}")
def update_client(client_id: str, data: dict):
    updated = clients_repo.update_client(client_id, data)
    if not updated:
        raise HTTPException(status_code=404, detail="Client not found.")
    return {"status": "success", "data": updated}


@app.delete("/api/registry/{client_id}")
def delete_client(client_id: str):
    if not clients_repo.delete_client(client_id):
        raise HTTPException(status_code=404, detail="Client not found.")
    return {"status": "success"}


@app.post("/api/registry/batch-delete")
def delete_clients_batch(request: BatchDeleteRequest):
    count = clients_repo.delete_clients_batch(request.ids)
    return {"status": "success", "deleted_count": count}


@app.post("/api/registry/import-csv/analyze")
async def import_csv_analyze(file: UploadFile = File(...)):
    if not (file.filename or "").lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only .csv files are accepted.")

    try:
        content = await file.read()
        records = await asyncio.to_thread(clients_repo.analyze_csv, content)
        return {"status": "success", "records": records}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to analyze CSV: {str(e)}") from e


@app.post("/api/registry/import-csv/execute")
def import_csv_execute(payload: ClientImportPayload):
    try:
        added = clients_repo.add_clients_batch(payload.create) if payload.create else []
        updated = clients_repo.update_clients_batch(payload.update) if payload.update else []

        return {
            "status": "success",
            "added": len(added),
            "updated": len(updated),
            "message": f"Successfully imported: {len(added)} added, {len(updated)} updated.",
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Database execution failed: {str(e)}") from e


# --- Database Management ---


@app.get("/api/database/backups")
def list_backups():
    """Returns metadata about available backup files."""
    return db.get_available_backups()


@app.post("/api/database/export")
def export_database(data: dict = Body(...)):
    """Exports selected tables and saves them to the designated local path."""
    tables = data.get("tables", "settings,clients,dispatch_history")
    table_list = [t.strip() for t in tables.split(",") if t.strip()]
    if not table_list:
        raise HTTPException(status_code=400, detail="No tables specified for export.")

    current_settings = settings_repo.get_settings() or {}
    save_path = current_settings.get("save_path", "").strip()
    if not save_path or not os.path.isdir(save_path):
        save_path = os.path.join(os.path.expanduser("~"), "Downloads")

    export_data = db.export_tables(table_list)
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    filename = f"EzBill_Backup_{timestamp}.json"
    full_path = os.path.join(save_path, filename)

    try:
        with open(full_path, "w", encoding="utf-8") as f:
            json.dump(export_data, f, indent=2, ensure_ascii=False)
        return {"status": "success", "saved_path": full_path, "message": f"Exported to {filename}"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to save export: {str(e)}") from e


@app.post("/api/database/import")
async def import_database(
    file: UploadFile = File(...),
    strategy: str = Form("overwrite"),
):
    """Imports data from a JSON backup file into the database."""
    if strategy not in {"overwrite", "append_skip", "append_update"}:
        raise HTTPException(status_code=400, detail=f"Unknown import strategy: {strategy}")

    if not (file.filename or "").lower().endswith(".json"):
        raise HTTPException(status_code=400, detail="Only .json backup files are accepted.")

    try:
        content = await file.read()
        data = await asyncio.to_thread(lambda: json.loads(content.decode("utf-8")))
    except json.JSONDecodeError as e:
        raise HTTPException(status_code=400, detail="File contains invalid JSON.") from e
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to read file: {str(e)}") from e

    valid, error, _ = await asyncio.to_thread(db.validate_import_data, data)
    if not valid:
        raise HTTPException(status_code=400, detail=error)

    success, message, details = await asyncio.to_thread(db.import_tables, data, strategy)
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
        raise HTTPException(
            status_code=400,
            detail="Invalid backup type. Use 'pre_import', 'continuous', or 'interval'.",
        )

    success, message = db.restore_backup(backup_type)
    if not success:
        raise HTTPException(status_code=404, detail=message)

    signal_settings_update()
    return {"status": "success", "message": message}


# --- History & Suggestions ---


@app.get("/api/history")
def get_dispatch_history(limit: int = 100, offset: int = 0):
    return history_repo.get_history(limit, offset)


@app.get("/api/recipient-suggestions")
def get_recipient_suggestions(email: str = "", name: str = "", group: str = "", limit: int = 12):
    return suggestions_repo.get_recipient_suggestions(
        email=email, name=name, group=group, limit=limit
    )


# --- Document Studio & PDF Analysis ---


@app.post("/api/analyze-pdf")
async def analyze_pdf(file: UploadFile = File(...)):
    """Extracts suggested recipient name from a PDF invoice."""
    try:
        content = await file.read()
        name = await asyncio.to_thread(pdf_service.extract_name_from_pdf, io.BytesIO(content))
        return {"suggested_name": name}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e)) from e


@app.post("/api/process-pdf")
async def process_pdf(
    files: list[UploadFile] = File(...),
    enable_rename: str = Form("true"),
    enable_highlight: str = Form("false"),
    highlight_color: str = Form("#FFFF99"),
    output_path: str = Form(""),
):
    if not files:
        raise HTTPException(status_code=400, detail="No files uploaded.")

    rename = enable_rename.lower() == "true"
    highlight = enable_highlight.lower() == "true"

    os.makedirs(config.TEMP_DIR, exist_ok=True)
    job_dir = os.path.join(config.TEMP_DIR, f"studio_{uuid.uuid4().hex[:10]}")
    input_dir = os.path.join(job_dir, "inputs")
    process_dir = os.path.join(job_dir, "output")
    os.makedirs(input_dir, exist_ok=True)
    os.makedirs(process_dir, exist_ok=True)

    try:
        saved_files = []
        for idx, file in enumerate(files):
            safe_name = os.path.basename((file.filename or f"doc_{idx}.pdf").replace("\\", "/"))
            dest_path = os.path.join(input_dir, safe_name)
            if os.path.exists(dest_path):
                stem, ext = os.path.splitext(safe_name)
                dest_path = os.path.join(input_dir, f"{stem}_{idx}{ext}")
            content = await file.read()
            await asyncio.to_thread(_write_bytes_to_file, dest_path, content)
            saved_files.append(dest_path)

        return await asyncio.to_thread(
            pdf_service.process_pdfs,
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
        raise HTTPException(status_code=400, detail=f"Failed to process PDF: {str(e)}") from e
    finally:
        await asyncio.to_thread(shutil.rmtree, job_dir, True)


@app.post("/api/open-folder")
def open_folder(req: OpenFolderRequest):
    if not os.path.exists(req.path):
        raise HTTPException(status_code=404, detail="File not found")
    subprocess.Popen(f'explorer /select,"{os.path.normpath(req.path)}"')
    return {"status": "success"}


# --- Email Dispatch ---


@app.post("/api/test-connection")
def test_connection(data: dict):
    sender_id = data.get("sender_id")
    current_settings = settings_repo.get_settings() or {}
    sender = next((s for s in current_settings.get("senders", []) if s["id"] == sender_id), None)
    if not sender:
        raise HTTPException(status_code=404, detail="Sender not found.")
    conn = None
    try:
        conn, host, port = smtp_service.open_smtp_connection(
            sender["email"], sender["app_password"], timeout=15
        )
        return {"status": "success", "message": f"Verified: {host}:{port}"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    finally:
        if conn:
            try:
                conn.quit()
            except Exception:
                pass


@app.post("/api/send-bill")
async def send_bill(
    background_tasks: BackgroundTasks,
    sender_id: str = Form(...),
    receiver_email: str = Form(...),
    receiver_name: str = Form(...),
    cc_email: str = Form(""),
    bill_type_id: str = Form(...),
    phone: str = Form(""),
    subject: str | None = Form(None),
    body: str | None = Form(None),
    files: list[UploadFile] = File(...),
):
    current_settings = await asyncio.to_thread(settings_repo.get_settings) or {}
    sender = next((s for s in current_settings.get("senders", []) if s["id"] == sender_id), None)
    if not sender:
        raise HTTPException(status_code=400, detail="Sender not found.")
    all_templates = current_settings.get(
        "master_bill_types", current_settings.get("bill_types", [])
    )
    bill_type = next((b for b in all_templates if b["id"] == bill_type_id), None)
    if not bill_type:
        raise HTTPException(status_code=400, detail="Template not found.")

    company_name = sender.get("company_name", current_settings.get("company_name", "EzBill"))
    task_id = str(uuid.uuid4())

    os.makedirs(config.TEMP_DIR, exist_ok=True)
    temp_files = []
    task_temp_dir = os.path.join(config.TEMP_DIR, task_id)
    os.makedirs(task_temp_dir, exist_ok=True)

    for idx, f in enumerate(files):
        safe_name = os.path.basename((f.filename or f"attachment_{idx}.pdf").replace("\\", "/"))
        temp_path = os.path.join(task_temp_dir, safe_name)
        if os.path.exists(temp_path):
            stem, ext = os.path.splitext(safe_name)
            temp_path = os.path.join(task_temp_dir, f"{stem}_{idx}{ext}")
        content = await f.read()
        await asyncio.to_thread(_write_bytes_to_file, temp_path, content)
        temp_files.append(temp_path)

    background_tasks.add_task(
        smtp_service.send_bill_task,
        task_id,
        sender,
        receiver_email,
        receiver_name,
        cc_email,
        bill_type,
        company_name,
        temp_files,
        subject,
        body,
        emit_status,
    )

    return {"status": "enqueued", "task_id": task_id}


# --- Frontend Serving ---
frontend_dist = config.get_resource_path(os.path.join("frontend", "dist"))
if os.path.exists(frontend_dist):
    app.mount("/", StaticFiles(directory=frontend_dist, html=True), name="frontend")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
