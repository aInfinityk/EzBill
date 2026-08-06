# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
database.py — SQLite Database Manager for EzBill V3.0 "Forge"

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
        # Running as EXE: Use %APPDATA%/EzBill
        app_data = os.path.join(os.environ.get("APPDATA", os.path.expanduser("~")), "EzBill")
        old_app_data = os.path.join(os.environ.get("APPDATA", os.path.expanduser("~")), "CommandCenter")
        
        # Migration from CommandCenter -> EzBill
        if not os.path.exists(app_data) and os.path.exists(old_app_data):
            try:
                os.rename(old_app_data, app_data)
            except Exception as e:
                print(f"Failed to migrate database directory: {e}")
                # Fallback to old dir if rename fails (e.g., file in use)
                app_data = old_app_data
        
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
    "prompt_save_unknown_clients": True,
    "backup_interval_minutes": 60
}


def _get_conn():
    """Returns a new connection to the SQLite database with 30s lock timeout."""
    conn = sqlite3.connect(DB_PATH, timeout=30.0)
    conn.row_factory = sqlite3.Row  # Enable dict-like row access
    conn.execute("PRAGMA journal_mode=WAL")  # Write-Ahead Logging for concurrency
    conn.execute("PRAGMA busy_timeout=30000")  # 30-second busy timeout for locks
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
                group_of TEXT DEFAULT '',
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

        # --- Auto-migration: add group_of column if missing ---
        try:
            conn.execute("SELECT group_of FROM clients LIMIT 1")
        except sqlite3.OperationalError:
            conn.execute("ALTER TABLE clients ADD COLUMN group_of TEXT DEFAULT ''")
            conn.commit()
            print("[Database] Migrated: added 'group_of' column to clients.")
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
    trigger_continuous_backup()
    conn = _get_conn()
    try:
        conn.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES ('app_config', ?)",
            (json.dumps(settings_data, indent=2),)
        )
        conn.commit()
    finally:
        conn.close()


def get_setting(key: str):
    """Returns a specific setting value (auto-parsed if JSON)."""
    conn = _get_conn()
    try:
        row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
        if not row:
            return None
        val = row["value"]
        try:
            return json.loads(val)
        except:
            return val
    finally:
        conn.close()

def save_setting(key: str, value):
    """Saves a specific key-value pair to the settings table."""
    conn = _get_conn()
    try:
        if not isinstance(value, str):
            value = json.dumps(value)
        conn.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
            (key, value)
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
        "group_of": data.get("group_of", "").strip(),
        "added_at": datetime.now().isoformat()
    }
    if not client["name"]:
        return None

    trigger_continuous_backup()
    conn = _get_conn()
    try:
        conn.execute(
            "INSERT INTO clients (id, name, email, cc, phone, group_of, added_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (client["id"], client["name"], client["email"], client["cc"], client["phone"], client["group_of"], client["added_at"])
        )
        conn.commit()
        return client
    finally:
        conn.close()


def add_clients_batch(entries: list) -> list:
    """Adds multiple clients in a single transaction. Returns list of created records."""
    added = []
    trigger_continuous_backup()
    conn = _get_conn()
    try:
        for data in entries:
            client = {
                "id": str(uuid.uuid4())[:8],
                "name": data.get("name", "").strip(),
                "email": data.get("email", "").strip(),
                "cc": data.get("cc", "").strip(),
                "phone": data.get("phone", "").strip(),
                "group_of": data.get("group_of", "").strip(),
                "added_at": datetime.now().isoformat()
            }
            if not client["name"]:
                continue
            conn.execute(
                "INSERT INTO clients (id, name, email, cc, phone, group_of, added_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (client["id"], client["name"], client["email"], client["cc"], client["phone"], client["group_of"], client["added_at"])
            )
            added.append(client)
        conn.commit()
        return added
    finally:
        conn.close()


def update_clients_batch(updates: list) -> list:
    """Updates multiple clients in a single transaction. Returns list of updated records."""
    updated_records = []
    trigger_continuous_backup()
    conn = _get_conn()
    try:
        for data in updates:
            client_id = data.get("id")
            if not client_id:
                continue
            
            existing = conn.execute("SELECT * FROM clients WHERE id = ?", (client_id,)).fetchone()
            if not existing:
                continue
                
            updated = {
                "name": data.get("name", existing["name"]).strip(),
                "email": data.get("email", existing["email"]).strip(),
                "cc": data.get("cc", existing["cc"]).strip(),
                "phone": data.get("phone", existing["phone"]).strip(),
                "group_of": data.get("group_of", existing["group_of"]).strip(),
            }
            conn.execute(
                "UPDATE clients SET name=?, email=?, cc=?, phone=?, group_of=? WHERE id=?",
                (updated["name"], updated["email"], updated["cc"], updated["phone"], updated["group_of"], client_id)
            )
            updated_records.append({**updated, "id": client_id, "added_at": existing["added_at"]})
        conn.commit()
        return updated_records
    finally:
        conn.close()

def update_client(client_id: str, data: dict) -> dict:
    """Updates an existing client. Returns updated record or None if not found."""
    trigger_continuous_backup()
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
            "group_of": data.get("group_of", existing["group_of"]).strip(),
        }
        conn.execute(
            "UPDATE clients SET name=?, email=?, cc=?, phone=?, group_of=? WHERE id=?",
            (updated["name"], updated["email"], updated["cc"], updated["phone"], updated["group_of"], client_id)
        )
        conn.commit()

        # Return the full updated record
        row = conn.execute("SELECT * FROM clients WHERE id = ?", (client_id,)).fetchone()
        return dict(row)
    finally:
        conn.close()


def delete_client(client_id: str) -> bool:
    """Deletes a client by ID. Returns True if deleted, False if not found."""
    trigger_continuous_backup()
    conn = _get_conn()
    try:
        cursor = conn.execute("DELETE FROM clients WHERE id = ?", (client_id,))
        conn.commit()
        deleted = cursor.rowcount > 0
        return deleted
    finally:
        conn.close()

def delete_clients_batch(client_ids: list) -> int:
    """Deletes multiple clients in a single transaction. Returns count of deleted records."""
    if not client_ids:
        return 0
    trigger_continuous_backup()
    conn = _get_conn()
    try:
        placeholders = ','.join(['?'] * len(client_ids))
        cursor = conn.execute(f"DELETE FROM clients WHERE id IN ({placeholders})", client_ids)
        count = cursor.rowcount
        conn.commit()
        return count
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
    trigger_continuous_backup()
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


# ============================================================
#  BACKUP & RESTORE SYSTEM
# ============================================================

# Paths for the dual-backup strategy
CONTINUOUS_BACKUP_PATH = os.path.join(BASE_DIR, "app_data_continuous.db")
PRE_IMPORT_BACKUP_PATH = os.path.join(BASE_DIR, "app_data_pre_import.db")
INTERVAL_BACKUP_PATH = os.path.join(BASE_DIR, "app_data_interval.db")

# Map of exportable table names to their column definitions
EXPORTABLE_TABLES = {
    "settings": {
        "label": "Settings",
        "columns": ["key", "value"],
    },
    "clients": {
        "label": "Client Registry",
        "columns": ["id", "name", "email", "cc", "phone", "group_of", "added_at"],
    },
    "dispatch_history": {
        "label": "Dispatch History",
        "columns": ["id", "task_id", "sender_email", "recipient_name", "recipient_email",
                     "cc_email", "template_name", "file_names", "status", "error_message", "dispatched_at"],
    },
}


def trigger_continuous_backup():
    """Creates a rolling snapshot of the current database.
    Called after every state-changing operation."""
    try:
        if os.path.exists(DB_PATH):
            shutil.copy2(DB_PATH, CONTINUOUS_BACKUP_PATH)
    except Exception as e:
        print(f"[Backup] Warning: Continuous backup failed: {e}")


def create_pre_import_backup():
    """Creates a hard checkpoint before an import operation."""
    try:
        if os.path.exists(DB_PATH):
            shutil.copy2(DB_PATH, PRE_IMPORT_BACKUP_PATH)
            print("[Backup] Pre-import backup created.")
            return True
    except Exception as e:
        print(f"[Backup] Error creating pre-import backup: {e}")
    return False


def trigger_interval_backup():
    """Creates a snapshot of the database based on the interval timer."""
    try:
        if os.path.exists(DB_PATH):
            shutil.copy2(DB_PATH, INTERVAL_BACKUP_PATH)
    except Exception as e:
        print(f"[Backup] Warning: Interval backup failed: {e}")

def get_available_backups():
    """Returns metadata about all available backup files."""
    backups = []
    
    label_map = {
        "pre_import": "Pre-Import Checkpoint",
        "continuous": "Latest Auto-Backup",
        "interval": "Interval Auto-Backup"
    }

    for path, backup_type in [
        (PRE_IMPORT_BACKUP_PATH, "pre_import"),
        (CONTINUOUS_BACKUP_PATH, "continuous"),
        (INTERVAL_BACKUP_PATH, "interval"),
    ]:
        if os.path.exists(path):
            stat = os.stat(path)
            backups.append({
                "type": backup_type,
                "label": label_map.get(backup_type, backup_type),
                "timestamp": datetime.fromtimestamp(stat.st_mtime).isoformat(),
                "size_bytes": stat.st_size,
                "size_display": f"{stat.st_size / 1024:.1f} KB",
                "exists": True
            })
        else:
            backups.append({
                "type": backup_type,
                "label": label_map.get(backup_type, backup_type),
                "timestamp": "",
                "size_bytes": 0,
                "size_display": "Not created yet",
                "exists": False
            })
    
    # Sort newest first (empty timestamp strings will sort to the bottom)
    backups.sort(key=lambda x: x["timestamp"], reverse=True)
    return backups


def restore_backup(backup_type: str):
    """Restores from a specified backup type. Returns True on success."""
    source_path = ""
    if backup_type == "pre_import":
        source_path = PRE_IMPORT_BACKUP_PATH
    elif backup_type == "continuous":
        source_path = CONTINUOUS_BACKUP_PATH
    elif backup_type == "interval":
        source_path = INTERVAL_BACKUP_PATH
        
    if not source_path or not os.path.exists(source_path):
        return False, f"Backup file not found: {backup_type}"
    try:
        # Clean up WAL/SHM files to prevent corruption
        for suffix in ["-wal", "-shm"]:
            wal_path = DB_PATH + suffix
            if os.path.exists(wal_path):
                os.remove(wal_path)
        shutil.copy2(source_path, DB_PATH)
        print(f"[Backup] Restored from {backup_type} backup.")
        return True, "Database restored successfully."
    except Exception as e:
        return False, f"Restore failed: {e}"


# ============================================================
#  DATA EXPORT (JSON)
# ============================================================

def export_tables(table_names: list) -> dict:
    """Exports selected tables as a JSON-serializable dict."""
    conn = _get_conn()
    try:
        result = {
            "_meta": {
                "app": "EzBill",
                "version": "4.0",
                "exported_at": datetime.now().isoformat(),
                "tables": table_names,
            }
        }
        for table in table_names:
            if table not in EXPORTABLE_TABLES:
                continue
            rows = conn.execute(f"SELECT * FROM {table}").fetchall()
            result[table] = [dict(row) for row in rows]
        return result
    finally:
        conn.close()


# ============================================================
#  DATA IMPORT (JSON)
# ============================================================

def validate_import_data(data: dict) -> tuple:
    """Validates the structure of an import JSON file.
    Returns (is_valid: bool, error_message: str, detected_tables: list)."""
    if not isinstance(data, dict):
        return False, "Invalid format: expected a JSON object.", []

    if "_meta" not in data:
        return False, "Missing '_meta' header. This does not appear to be an EzBill backup.", []

    meta = data.get("_meta", {})
    if meta.get("app") not in ("EzBill", "CommandCenter"):
        return False, f"Unrecognized backup source: '{meta.get('app', 'unknown')}'.", []

    detected_tables = [key for key in data.keys() if key != "_meta" and key in EXPORTABLE_TABLES]
    if not detected_tables:
        return False, "No recognized data tables found in this backup file.", []

    # Validate column structure for each table
    for table in detected_tables:
        expected_cols = set(EXPORTABLE_TABLES[table]["columns"])
        rows = data.get(table, [])
        if not isinstance(rows, list):
            return False, f"Table '{table}' has an invalid format (expected a list of records).", []
        if rows:
            actual_cols = set(rows[0].keys())
            missing = expected_cols - actual_cols
            if missing:
                return False, f"Table '{table}' is missing required columns: {', '.join(missing)}.", []

    return True, "Validation passed.", detected_tables


def import_tables(data: dict, strategy: str = "overwrite") -> tuple:
    """Imports data from a validated JSON backup into the database.
    
    Strategies:
      - overwrite: Clears tables first, then inserts.
      - append_skip: INSERT OR IGNORE (skip duplicate primary keys).
      - append_update: INSERT OR REPLACE (update existing, add new).
    
    Returns (success: bool, message: str, details: dict).
    """
    valid, error, tables = validate_import_data(data)
    if not valid:
        return False, error, {}

    # Create pre-import backup before touching anything
    if not create_pre_import_backup():
        return False, "Failed to create safety backup. Import aborted.", {}

    conn = _get_conn()
    details = {"tables_processed": [], "rows_imported": {}, "errors": []}
    try:
        for table in tables:
            rows = data.get(table, [])
            cols = EXPORTABLE_TABLES[table]["columns"]
            placeholders = ", ".join(["?"] * len(cols))
            col_names = ", ".join(cols)

            try:
                if strategy == "overwrite":
                    conn.execute(f"DELETE FROM {table}")
                    sql = f"INSERT INTO {table} ({col_names}) VALUES ({placeholders})"
                elif strategy == "append_skip":
                    sql = f"INSERT OR IGNORE INTO {table} ({col_names}) VALUES ({placeholders})"
                elif strategy == "append_update":
                    sql = f"INSERT OR REPLACE INTO {table} ({col_names}) VALUES ({placeholders})"
                else:
                    details["errors"].append(f"Unknown strategy: {strategy}")
                    continue

                count = 0
                for row in rows:
                    values = tuple(row.get(col, "") for col in cols)
                    conn.execute(sql, values)
                    count += 1

                details["tables_processed"].append(table)
                details["rows_imported"][table] = count
            except Exception as e:
                details["errors"].append(f"Error importing '{table}': {str(e)}")

        conn.commit()

        if details["errors"]:
            return True, "Import completed with warnings.", details
        return True, "Import completed successfully.", details
    except Exception as e:
        conn.rollback()
        return False, f"Import failed: {str(e)}", details
    finally:
        conn.close()
