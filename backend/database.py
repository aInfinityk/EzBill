"""
database.py — SQLite Database Manager for Command Center V3.0 "Forge"

Replaces JSON flat-file storage (registry.json, settings.json) with 
Python's built-in sqlite3 module. Zero new dependencies.

Tables:
  - clients: Replaces registry.json
  - settings: Replaces settings.json (stored as a single JSON blob)
  - dispatch_history: NEW — prepares for Phase 5 Audit/Dashboard
"""

import os
import json
import sqlite3
import uuid
import sys
from datetime import datetime

import shutil

def get_app_dir():
    """Returns the writable directory for app data (settings, DB, logs)."""
    if getattr(sys, 'frozen', False):
        # Running as EXE: Use %APPDATA%/CommandCenter
        app_data = os.path.join(os.environ.get("APPDATA", os.path.expanduser("~")), "CommandCenter")
        os.makedirs(app_data, exist_ok=True)
        return app_data
    else:
        # Running as Script: Use backend/
        return os.path.dirname(os.path.abspath(__file__))

BASE_DIR = get_app_dir()
DB_PATH = os.path.join(BASE_DIR, "app_data.db")

# If running as an EXE, check if we need to copy the bundled default database
if getattr(sys, 'frozen', False):
    bundled_db = os.path.join(sys._MEIPASS, "app_data.db")
    if not os.path.exists(DB_PATH) and os.path.exists(bundled_db):
        shutil.copy2(bundled_db, DB_PATH)

# --- Default Configuration (used when no settings exist) ---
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


def _get_conn():
    """Returns a new connection to the SQLite database."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row  # Enable dict-like row access
    conn.execute("PRAGMA journal_mode=WAL")  # Write-Ahead Logging for safety
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


# ============================================================
#  INITIALIZATION & MIGRATION
# ============================================================

def init_db():
    """Creates all tables if they don't exist. Called once on app startup."""
    conn = _get_conn()
    try:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS clients (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT DEFAULT '',
                cc TEXT DEFAULT '',
                phone TEXT DEFAULT '',
                added_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS dispatch_history (
                id TEXT PRIMARY KEY,
                task_id TEXT,
                sender_email TEXT,
                recipient_name TEXT,
                recipient_email TEXT,
                cc_email TEXT DEFAULT '',
                template_name TEXT,
                file_names TEXT,
                status TEXT DEFAULT 'pending',
                error_message TEXT DEFAULT '',
                dispatched_at TEXT DEFAULT CURRENT_TIMESTAMP
            );
        """)
        conn.commit()
        print(f"[Database] Initialized at {DB_PATH}")
    finally:
        conn.close()

    # Auto-migrate from JSON if old files exist
    migrate_from_json()

    # Seed default settings if the table is empty
    if not get_settings():
        save_settings(DEFAULT_SETTINGS)
        print("[Database] Seeded default settings.")


def migrate_from_json():
    """
    One-time migration: reads existing registry.json and settings.json,
    inserts everything into SQLite, then renames old files to .json.bak.
    """
    registry_file = os.path.join(BASE_DIR, "registry.json")
    settings_file = os.path.join(BASE_DIR, "settings.json")
    migrated = False

    # --- Migrate Registry ---
    if os.path.exists(registry_file):
        try:
            with open(registry_file, "r") as f:
                clients = json.load(f)
            if isinstance(clients, list) and len(clients) > 0:
                conn = _get_conn()
                try:
                    for client in clients:
                        conn.execute(
                            "INSERT OR IGNORE INTO clients (id, name, email, cc, phone, added_at) VALUES (?, ?, ?, ?, ?, ?)",
                            (
                                client.get("id", str(uuid.uuid4())[:8]),
                                client.get("name", ""),
                                client.get("email", ""),
                                client.get("cc", ""),
                                client.get("phone", ""),
                                client.get("added_at", datetime.now().isoformat())
                            )
                        )
                    conn.commit()
                    print(f"[Migration] Imported {len(clients)} clients from registry.json")
                finally:
                    conn.close()
            # Backup old file
            os.rename(registry_file, registry_file + ".bak")
            print(f"[Migration] Renamed registry.json -> registry.json.bak")
            migrated = True
        except Exception as e:
            print(f"[Migration] Warning: Could not migrate registry.json: {e}")

    # --- Migrate Settings ---
    if os.path.exists(settings_file):
        try:
            with open(settings_file, "r") as f:
                settings_data = json.load(f)
            save_settings(settings_data)
            # Backup old file
            os.rename(settings_file, settings_file + ".bak")
            print(f"[Migration] Migrated settings.json -> SQLite (backed up as settings.json.bak)")
            migrated = True
        except Exception as e:
            print(f"[Migration] Warning: Could not migrate settings.json: {e}")

    if migrated:
        print("[Migration] JSON -> SQLite migration complete.")


# ============================================================
#  SETTINGS (stored as single JSON blob, key="app_config")
# ============================================================

def get_settings():
    """Returns the full settings dict, or None if not found."""
    conn = _get_conn()
    try:
        row = conn.execute("SELECT value FROM settings WHERE key = 'app_config'").fetchone()
        if row:
            return json.loads(row["value"])
        return None
    finally:
        conn.close()


def save_settings(settings_data: dict):
    """Stores the entire settings dict as a JSON blob."""
    conn = _get_conn()
    try:
        conn.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES ('app_config', ?)",
            (json.dumps(settings_data, indent=2),)
        )
        conn.commit()
    finally:
        conn.close()


# ============================================================
#  CLIENT REGISTRY CRUD
# ============================================================

def get_all_clients():
    """Returns all clients as a list of dicts."""
    conn = _get_conn()
    try:
        rows = conn.execute("SELECT * FROM clients ORDER BY added_at DESC").fetchall()
        return [dict(row) for row in rows]
    finally:
        conn.close()


def add_client(data: dict) -> dict:
    """Adds a single client and returns the created record."""
    client = {
        "id": str(uuid.uuid4())[:8],
        "name": data.get("name", "").strip(),
        "email": data.get("email", "").strip(),
        "cc": data.get("cc", "").strip(),
        "phone": data.get("phone", "").strip(),
        "added_at": datetime.now().isoformat()
    }
    if not client["name"]:
        return None

    conn = _get_conn()
    try:
        conn.execute(
            "INSERT INTO clients (id, name, email, cc, phone, added_at) VALUES (?, ?, ?, ?, ?, ?)",
            (client["id"], client["name"], client["email"], client["cc"], client["phone"], client["added_at"])
        )
        conn.commit()
        return client
    finally:
        conn.close()


def add_clients_batch(entries: list) -> list:
    """Adds multiple clients in a single transaction. Returns list of created records."""
    added = []
    conn = _get_conn()
    try:
        for data in entries:
            client = {
                "id": str(uuid.uuid4())[:8],
                "name": data.get("name", "").strip(),
                "email": data.get("email", "").strip(),
                "cc": data.get("cc", "").strip(),
                "phone": data.get("phone", "").strip(),
                "added_at": datetime.now().isoformat()
            }
            if not client["name"]:
                continue
            conn.execute(
                "INSERT INTO clients (id, name, email, cc, phone, added_at) VALUES (?, ?, ?, ?, ?, ?)",
                (client["id"], client["name"], client["email"], client["cc"], client["phone"], client["added_at"])
            )
            added.append(client)
        conn.commit()
        return added
    finally:
        conn.close()


def update_client(client_id: str, data: dict) -> dict:
    """Updates an existing client. Returns updated record or None if not found."""
    conn = _get_conn()
    try:
        existing = conn.execute("SELECT * FROM clients WHERE id = ?", (client_id,)).fetchone()
        if not existing:
            return None

        updated = {
            "name": data.get("name", existing["name"]).strip(),
            "email": data.get("email", existing["email"]).strip(),
            "cc": data.get("cc", existing["cc"]).strip(),
            "phone": data.get("phone", existing["phone"]).strip(),
        }
        conn.execute(
            "UPDATE clients SET name=?, email=?, cc=?, phone=? WHERE id=?",
            (updated["name"], updated["email"], updated["cc"], updated["phone"], client_id)
        )
        conn.commit()

        # Return the full updated record
        row = conn.execute("SELECT * FROM clients WHERE id = ?", (client_id,)).fetchone()
        return dict(row)
    finally:
        conn.close()


def delete_client(client_id: str) -> bool:
    """Deletes a client by ID. Returns True if deleted, False if not found."""
    conn = _get_conn()
    try:
        cursor = conn.execute("DELETE FROM clients WHERE id = ?", (client_id,))
        conn.commit()
        return cursor.rowcount > 0
    finally:
        conn.close()


def search_clients(query: str):
    """Searches clients by name or email (case-insensitive)."""
    conn = _get_conn()
    try:
        rows = conn.execute(
            "SELECT * FROM clients WHERE name LIKE ? OR email LIKE ? ORDER BY name",
            (f"%{query}%", f"%{query}%")
        ).fetchall()
        return [dict(row) for row in rows]
    finally:
        conn.close()


# ============================================================
#  DISPATCH HISTORY (Phase 5 preparation)
# ============================================================

def log_dispatch(task_id: str, sender_email: str, recipient_name: str,
                 recipient_email: str, cc_email: str, template_name: str,
                 file_names: str, status: str, error_message: str = ""):
    """Logs a dispatch event to the history table."""
    conn = _get_conn()
    try:
        conn.execute(
            """INSERT INTO dispatch_history 
               (id, task_id, sender_email, recipient_name, recipient_email, cc_email, template_name, file_names, status, error_message, dispatched_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                str(uuid.uuid4())[:12],
                task_id,
                sender_email,
                recipient_name,
                recipient_email,
                cc_email,
                template_name,
                file_names,
                status,
                error_message,
                datetime.now().isoformat()
            )
        )
        conn.commit()
    finally:
        conn.close()


def get_history(limit: int = 100, offset: int = 0):
    """Returns dispatch history records, most recent first."""
    conn = _get_conn()
    try:
        rows = conn.execute(
            "SELECT * FROM dispatch_history ORDER BY dispatched_at DESC LIMIT ? OFFSET ?",
            (limit, offset)
        ).fetchall()
        return [dict(row) for row in rows]
    finally:
        conn.close()
