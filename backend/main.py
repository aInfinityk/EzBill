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
from datetime import date, datetime, timedelta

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
from repositories import wishes as wishes_repo
from services import pdf_service, smtp_service, wish_service


class OpenFolderRequest(BaseModel):
    path: str


class BatchDeleteRequest(BaseModel):
    ids: list[str]


class ClientImportPayload(BaseModel):
    create: list[dict] = []
    update: list[dict] = []


class WishTemplateCreate(BaseModel):
    name: str
    occasion_type: str = "festival"
    subject: str = ""
    body: str = ""
    attachment_path: str = ""
    attachment_name: str = ""


class WishTemplateUpdate(BaseModel):
    name: str | None = None
    occasion_type: str | None = None
    subject: str | None = None
    body: str | None = None
    attachment_path: str | None = None
    attachment_name: str | None = None


class WishCampaignCreate(BaseModel):
    title: str
    occasion: str = ""
    template_id: str = ""
    sender_id: str = ""
    target_mode: str = "all"
    target_groups: list[str] = []
    target_client_ids: list[str] = []
    include_cc: bool = False
    scheduled_date: str = ""
    recurrence: str = "none"
    delivery_mode: str = "prompt"
    attachment_path: str = ""
    attachment_name: str = ""
    custom_subject: str = ""
    custom_body: str = ""
    status: str = "scheduled"


class WishCampaignUpdate(BaseModel):
    title: str | None = None
    occasion: str | None = None
    template_id: str | None = None
    sender_id: str | None = None
    target_mode: str | None = None
    target_groups: list[str] | None = None
    target_client_ids: list[str] | None = None
    include_cc: bool | None = None
    scheduled_date: str | None = None
    recurrence: str | None = None
    delivery_mode: str | None = None
    attachment_path: str | None = None
    attachment_name: str | None = None
    custom_subject: str | None = None
    custom_body: str | None = None
    status: str | None = None
    snoozed_until: str | None = None


class WishMilestoneUpdate(BaseModel):
    label: str | None = None
    enabled: bool | None = None
    template_id: str | None = None
    sender_id: str | None = None
    include_cc: bool | None = None
    delivery_mode: str | None = None
    snoozed_until: str | None = None


class WishSnoozeRequest(BaseModel):
    source_type: str
    source_id: str
    days: int = 1


class WishBatchRequest(BaseModel):
    source_type: str = "quick"
    source_id: str = ""
    occasion_type: str | None = None
    title: str | None = None
    occasion: str | None = None
    template_id: str | None = None
    sender_id: str | None = None
    target_mode: str | None = None
    target_groups: list[str] | None = None
    target_client_ids: list[str] | None = None
    include_cc: bool | None = None
    custom_subject: str | None = None
    custom_body: str | None = None
    attachment_path: str | None = None
    attachment_name: str | None = None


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
wishes_updated_event: asyncio.Event | None = None


def signal_settings_update():
    """Wakes up background tasks (like the backup loop) when settings change."""
    if main_loop and settings_updated_event and not main_loop.is_closed():
        try:
            main_loop.call_soon_threadsafe(settings_updated_event.set)
        except RuntimeError:
            pass


def signal_wishes_update():
    """Wakes up the wish scheduler loop when wish config, campaigns, or milestones change."""
    if main_loop and wishes_updated_event and not main_loop.is_closed():
        try:
            main_loop.call_soon_threadsafe(wishes_updated_event.set)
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


async def wish_scheduler_loop():
    """Background task to evaluate due wishes/milestones and auto-send or notify."""
    await asyncio.sleep(3)
    while True:
        try:
            await asyncio.to_thread(wish_service.run_scheduler_tick, emit_status)
            if wishes_updated_event is not None:
                wishes_updated_event.clear()
                try:
                    await asyncio.wait_for(wishes_updated_event.wait(), timeout=900)
                except TimeoutError:
                    pass
            else:
                await asyncio.sleep(900)
        except asyncio.CancelledError:
            break
        except Exception as e:
            print(f"[Wishes] Error in scheduler loop: {e}")
            await asyncio.sleep(60)


@asynccontextmanager
async def lifespan(app: FastAPI):
    global main_loop, settings_updated_event, wishes_updated_event
    main_loop = asyncio.get_running_loop()
    settings_updated_event = asyncio.Event()
    wishes_updated_event = asyncio.Event()
    os.makedirs(config.TEMP_DIR, exist_ok=True)
    os.makedirs(config.WISH_ASSETS_DIR, exist_ok=True)
    await asyncio.to_thread(db.init_db)

    backup_task = asyncio.create_task(interval_backup_loop())
    wish_task = asyncio.create_task(wish_scheduler_loop())
    print(f"Task Engine Active. Broadcast Channel: {id(main_loop)}")
    yield
    backup_task.cancel()
    wish_task.cancel()
    for task in (backup_task, wish_task):
        try:
            await task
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
    return {"status": "ok", "version": config.APP_VERSION}


# --- Settings ---


@app.get("/api/settings")
def get_settings():
    current = settings_repo.get_settings()
    return current if current else config.DEFAULT_SETTINGS


@app.post("/api/settings")
def update_settings(settings_data: dict):
    settings_repo.save_settings(settings_data)
    signal_settings_update()
    signal_wishes_update()
    return {"status": "success", "message": "Settings updated."}


@app.patch("/api/settings")
def patch_settings_endpoint(partial_data: dict):
    merged = settings_repo.patch_settings(partial_data)
    signal_settings_update()
    signal_wishes_update()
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

    processed_tables = set(details.get("tables_processed", []))
    if "settings" in processed_tables:
        signal_settings_update()
    if processed_tables & {
        "settings",
        "clients",
        "wish_templates",
        "wish_campaigns",
        "wish_milestone_rules",
        "wish_logs",
    }:
        signal_wishes_update()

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
    signal_wishes_update()
    return {"status": "success", "message": message}


# --- History & Suggestions ---


@app.get("/api/history")
def get_dispatch_history(limit: int = 100, offset: int = 0, category: str | None = None):
    return history_repo.get_history(limit, offset, category=category)


@app.get("/api/history/counts")
def get_dispatch_history_counts():
    return history_repo.get_history_counts()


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


# --- Client Wishes & Occasion Automation ---


_ALLOWED_WISH_ATTACHMENT_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".pdf"}
_MAX_WISH_ATTACHMENT_BYTES = 15 * 1024 * 1024


def _enrich_wish_payload(raw_payload: dict) -> dict:
    payload = dict(raw_payload)
    source_type = (payload.get("source_type") or "quick").strip().lower()
    source_id = (payload.get("source_id") or "").strip()
    payload["source_type"] = source_type
    payload["source_id"] = source_id

    if source_type == "campaign" and source_id:
        cmp = wishes_repo.get_campaign(source_id)
        if not cmp:
            raise HTTPException(status_code=404, detail="Wish campaign not found.")
        for key in (
            "template_id",
            "target_mode",
            "target_groups",
            "target_client_ids",
            "include_cc",
            "custom_subject",
            "custom_body",
            "attachment_path",
            "attachment_name",
        ):
            if payload.get(key) is None:
                payload[key] = cmp.get(key)
        for key in ("title", "occasion", "sender_id"):
            val = payload.get(key)
            if val is None or (isinstance(val, str) and not val.strip()):
                payload[key] = cmp.get(key, "")
    elif source_type == "milestone" and source_id:
        rule = wishes_repo.get_milestone_rule(source_id)
        if not rule:
            raise HTTPException(status_code=404, detail="Milestone rule not found.")
        if payload.get("occasion_type") is None or not str(payload.get("occasion_type") or "").strip():
            payload["occasion_type"] = rule.get("occasion_type", "birthday")
        if payload.get("title") is None or not str(payload.get("title") or "").strip():
            payload["title"] = rule.get("label", "")
        if payload.get("occasion") is None or not str(payload.get("occasion") or "").strip():
            occ_type = (payload.get("occasion_type") or rule.get("occasion_type") or "birthday").strip().lower()
            payload["occasion"] = "Happy Birthday" if occ_type == "birthday" else "Happy Anniversary"
        if payload.get("template_id") is None:
            payload["template_id"] = rule.get("template_id", "")
        val = payload.get("sender_id")
        if val is None or (isinstance(val, str) and not val.strip()):
            payload["sender_id"] = rule.get("sender_id", "")
        if payload.get("include_cc") is None:
            payload["include_cc"] = rule.get("include_cc", False)

    if not payload.get("target_mode"):
        payload["target_mode"] = "all"
    if payload.get("target_groups") is None:
        payload["target_groups"] = []
    if payload.get("target_client_ids") is None:
        payload["target_client_ids"] = []
    for str_key in (
        "occasion_type",
        "title",
        "occasion",
        "template_id",
        "sender_id",
        "custom_subject",
        "custom_body",
        "attachment_path",
        "attachment_name",
    ):
        if payload.get(str_key) is None:
            payload[str_key] = ""
    if payload.get("include_cc") is None:
        payload.pop("include_cc", None)
    return payload


@app.get("/api/wishes/templates")
def get_wish_templates():
    return wishes_repo.get_templates()


@app.post("/api/wishes/templates")
def create_wish_template(payload: WishTemplateCreate):
    try:
        created = wishes_repo.create_template(payload.model_dump())
        return {"status": "success", "data": created}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e


@app.put("/api/wishes/templates/{template_id}")
def update_wish_template(template_id: str, payload: WishTemplateUpdate):
    try:
        updated = wishes_repo.update_template(template_id, payload.model_dump())
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    if not updated:
        raise HTTPException(status_code=404, detail="Wish template not found.")
    return {"status": "success", "data": updated}


@app.delete("/api/wishes/templates/{template_id}")
def delete_wish_template(template_id: str):
    if not wishes_repo.delete_template(template_id):
        raise HTTPException(status_code=404, detail="Wish template not found.")
    return {"status": "success"}


@app.get("/api/wishes/campaigns")
def get_wish_campaigns():
    return wishes_repo.get_campaigns()


@app.post("/api/wishes/campaigns")
def create_wish_campaign(payload: WishCampaignCreate):
    if payload.scheduled_date.strip():
        eff_recurrence = (payload.recurrence or "none").strip().lower()
        if (
            wishes_repo.parse_scheduled_date(
                payload.scheduled_date,
                date.today().year,
                leap_fallback=(eff_recurrence == "yearly"),
            )
            is None
        ):
            raise HTTPException(
                status_code=400,
                detail="Invalid scheduled_date. Use YYYY-MM-DD or MM-DD.",
            )
    try:
        created = wishes_repo.create_campaign(payload.model_dump())
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    signal_wishes_update()
    return {"status": "success", "data": created}


@app.put("/api/wishes/campaigns/{campaign_id}")
def update_wish_campaign(campaign_id: str, payload: WishCampaignUpdate):
    if payload.scheduled_date is not None and payload.scheduled_date.strip():
        if payload.recurrence is not None:
            eff_recurrence = payload.recurrence.strip().lower()
        else:
            existing = wishes_repo.get_campaign(campaign_id)
            if not existing:
                raise HTTPException(status_code=404, detail="Wish campaign not found.")
            eff_recurrence = (existing.get("recurrence") or "none").strip().lower()
        if (
            wishes_repo.parse_scheduled_date(
                payload.scheduled_date,
                date.today().year,
                leap_fallback=(eff_recurrence == "yearly"),
            )
            is None
        ):
            raise HTTPException(
                status_code=400,
                detail="Invalid scheduled_date. Use YYYY-MM-DD or MM-DD.",
            )
    try:
        updated = wishes_repo.update_campaign(campaign_id, payload.model_dump())
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    if not updated:
        raise HTTPException(status_code=404, detail="Wish campaign not found.")
    signal_wishes_update()
    return {"status": "success", "data": updated}


@app.delete("/api/wishes/campaigns/{campaign_id}")
def delete_wish_campaign(campaign_id: str):
    if not wishes_repo.delete_campaign(campaign_id):
        raise HTTPException(status_code=404, detail="Wish campaign not found.")
    signal_wishes_update()
    return {"status": "success"}


@app.get("/api/wishes/milestones")
def get_wish_milestones():
    return wishes_repo.get_milestone_rules()


@app.put("/api/wishes/milestones/{rule_id}")
def update_wish_milestone(rule_id: str, payload: WishMilestoneUpdate):
    updated = wishes_repo.update_milestone_rule(rule_id, payload.model_dump())
    if not updated:
        raise HTTPException(status_code=404, detail="Milestone rule not found.")
    signal_wishes_update()
    return {"status": "success", "data": updated}


@app.get("/api/wishes/due")
def get_due_wishes():
    settings_data = settings_repo.get_settings() or {}
    items = wish_service.get_due_items(settings_data)
    return {
        "items": items,
        "count": len(items),
        "wishes_enabled": bool(settings_data.get("wishes_enabled", True)),
        "always_prompt_scheduled": bool(settings_data.get("wishes_always_prompt_scheduled", True)),
    }


@app.post("/api/wishes/due/snooze")
def snooze_due_wish(payload: WishSnoozeRequest):
    source_type = (payload.source_type or "").strip().lower()
    if source_type not in {"campaign", "milestone"}:
        raise HTTPException(status_code=400, detail="source_type must be 'campaign' or 'milestone'.")
    if payload.days < 1 or payload.days > 365:
        raise HTTPException(status_code=400, detail="days must be between 1 and 365.")
    snoozed_until = (date.today() + timedelta(days=payload.days)).isoformat()
    if source_type == "campaign":
        updated = wishes_repo.update_campaign(payload.source_id, {"snoozed_until": snoozed_until})
    else:
        updated = wishes_repo.update_milestone_rule(payload.source_id, {"snoozed_until": snoozed_until})
    if not updated:
        raise HTTPException(status_code=404, detail="Wish item not found.")
    signal_wishes_update()
    return {"status": "success", "snoozed_until": snoozed_until, "data": updated}


@app.post("/api/wishes/preview")
async def preview_wish(payload: WishBatchRequest):
    enriched = await asyncio.to_thread(_enrich_wish_payload, payload.model_dump())
    settings_data = await asyncio.to_thread(settings_repo.get_settings) or {}
    return await asyncio.to_thread(wish_service.preview_wish, enriched, settings_data)


@app.post("/api/wishes/send-now")
async def send_wishes_now(payload: WishBatchRequest, background_tasks: BackgroundTasks):
    raw = payload.model_dump()
    source_type = (raw.get("source_type") or "quick").strip().lower()
    source_id = (raw.get("source_id") or "").strip()
    if source_type in {"campaign", "milestone"} and not source_id:
        raise HTTPException(
            status_code=400,
            detail="source_id is required for campaign or milestone dispatch.",
        )

    enriched = await asyncio.to_thread(_enrich_wish_payload, raw)
    settings_data = await asyncio.to_thread(settings_repo.get_settings) or {}

    sender_id = (enriched.get("sender_id") or "").strip()
    sender = next((s for s in settings_data.get("senders", []) if s.get("id") == sender_id), None)
    if not sender:
        raise HTTPException(status_code=400, detail="Sender profile not found.")

    template = await asyncio.to_thread(wishes_repo.get_template, enriched.get("template_id") or "")
    resolved_body = enriched.get("custom_body") or ((template.get("body") if template else "") or "")
    if not resolved_body.strip():
        raise HTTPException(status_code=400, detail="Wish message body cannot be empty.")

    if not wish_service.try_acquire_source(source_type, source_id):
        raise HTTPException(
            status_code=409,
            detail="This campaign or milestone is already dispatching.",
        )

    task_id = str(uuid.uuid4())
    try:
        background_tasks.add_task(
            wish_service.execute_wish_batch,
            task_id,
            enriched,
            settings_data,
            emit_status,
            _source_preacquired=True,
        )
    except Exception:
        wish_service.release_source(source_type, source_id)
        raise

    return {"status": "enqueued", "task_id": task_id}


@app.post("/api/wishes/cancel/{task_id}")
def cancel_wish_batch(task_id: str):
    ok = wish_service.request_cancel(task_id)
    return {"status": "cancelling" if ok else "not_active", "cancelled": ok}


@app.get("/api/wishes/logs")
def get_wish_logs(limit: int = 200, source_type: str | None = None):
    return wishes_repo.get_wish_logs(limit=limit, source_type=source_type)


@app.post("/api/wishes/attachments")
async def upload_wish_attachment(file: UploadFile = File(...)):
    safe_name = os.path.basename((file.filename or "banner.png").replace("\\", "/"))
    ext = os.path.splitext(safe_name)[1].lower()
    if ext not in _ALLOWED_WISH_ATTACHMENT_EXTS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file type. Allowed: .png, .jpg, .jpeg, .webp, .gif, .pdf",
        )

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded attachment is empty.")
    if len(content) > _MAX_WISH_ATTACHMENT_BYTES:
        raise HTTPException(status_code=400, detail="Attachment exceeds the 15 MB size limit.")

    os.makedirs(config.WISH_ASSETS_DIR, exist_ok=True)
    dest_path = os.path.join(config.WISH_ASSETS_DIR, f"{uuid.uuid4().hex[:8]}_{safe_name}")
    await asyncio.to_thread(_write_bytes_to_file, dest_path, content)
    return {
        "status": "success",
        "attachment_path": dest_path,
        "attachment_name": safe_name,
    }


# --- Frontend Serving ---
frontend_dist = config.get_resource_path(os.path.join("frontend", "dist"))
if os.path.exists(frontend_dist):
    app.mount("/", StaticFiles(directory=frontend_dist, html=True), name="frontend")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
