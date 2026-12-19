# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
db.py — SQLite connection management, schema initialization, 3-tier backups,
and JSON export/import for EzBill.
"""

import json
import os
import shutil
import sqlite3
import sys
import threading
import uuid
from datetime import datetime

import config

_db_lock = threading.RLock()
_db_initialized = False


def get_conn() -> sqlite3.Connection:
    """Returns a new connection to the SQLite database with 30s lock timeout."""
    db_dir = os.path.dirname(config.DB_PATH)
    if db_dir:
        os.makedirs(db_dir, exist_ok=True)
    conn = sqlite3.connect(config.DB_PATH, timeout=30.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=30000")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def init_db(force: bool = False):
    """Creates all tables and indexes if they don't exist. Idempotent across calls."""
    global _db_initialized
    with _db_lock:
        if _db_initialized and not force and os.path.exists(config.DB_PATH):
            return

        if getattr(sys, "frozen", False):
            meipass = getattr(sys, "_MEIPASS", None)
            if meipass:
                bundled_db = os.path.join(meipass, "app_data.db")
                if not os.path.exists(config.DB_PATH) and os.path.exists(bundled_db):
                    shutil.copy2(bundled_db, config.DB_PATH)

        conn = get_conn()
        try:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA synchronous=NORMAL")
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS clients (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    email TEXT DEFAULT '',
                    cc TEXT DEFAULT '',
                    phone TEXT DEFAULT '',
                    group_of TEXT DEFAULT '',
                    birthday TEXT DEFAULT '',
                    anniversary TEXT DEFAULT '',
                    wishes_opt_out INTEGER DEFAULT 0,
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
                    category TEXT DEFAULT 'invoice',
                    status TEXT DEFAULT 'pending',
                    error_message TEXT DEFAULT '',
                    dispatched_at TEXT DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS wish_templates (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    occasion_type TEXT DEFAULT 'festival',
                    subject TEXT DEFAULT '',
                    body TEXT DEFAULT '',
                    attachment_path TEXT DEFAULT '',
                    attachment_name TEXT DEFAULT '',
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS wish_campaigns (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    occasion TEXT DEFAULT '',
                    template_id TEXT DEFAULT '',
                    sender_id TEXT DEFAULT '',
                    target_mode TEXT DEFAULT 'all',
                    target_groups TEXT DEFAULT '[]',
                    target_client_ids TEXT DEFAULT '[]',
                    include_cc INTEGER DEFAULT 0,
                    scheduled_date TEXT DEFAULT '',
                    recurrence TEXT DEFAULT 'none',
                    delivery_mode TEXT DEFAULT 'prompt',
                    attachment_path TEXT DEFAULT '',
                    attachment_name TEXT DEFAULT '',
                    custom_subject TEXT DEFAULT '',
                    custom_body TEXT DEFAULT '',
                    status TEXT DEFAULT 'scheduled',
                    snoozed_until TEXT DEFAULT '',
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                    last_run_at TEXT DEFAULT ''
                );

                CREATE TABLE IF NOT EXISTS wish_milestone_rules (
                    id TEXT PRIMARY KEY,
                    occasion_type TEXT NOT NULL,
                    label TEXT NOT NULL,
                    enabled INTEGER DEFAULT 0,
                    template_id TEXT DEFAULT '',
                    sender_id TEXT DEFAULT '',
                    include_cc INTEGER DEFAULT 0,
                    delivery_mode TEXT DEFAULT 'prompt',
                    snoozed_until TEXT DEFAULT '',
                    last_run_at TEXT DEFAULT ''
                );

                CREATE TABLE IF NOT EXISTS wish_logs (
                    id TEXT PRIMARY KEY,
                    source_type TEXT NOT NULL,
                    source_id TEXT NOT NULL,
                    client_id TEXT NOT NULL,
                    client_name TEXT DEFAULT '',
                    recipient_email TEXT DEFAULT '',
                    cc_email TEXT DEFAULT '',
                    sender_email TEXT DEFAULT '',
                    occasion TEXT DEFAULT '',
                    send_year INTEGER NOT NULL,
                    status TEXT DEFAULT 'sent',
                    error_message TEXT DEFAULT '',
                    sent_at TEXT DEFAULT CURRENT_TIMESTAMP
                );

                CREATE INDEX IF NOT EXISTS idx_clients_added_at ON clients(added_at DESC);
                CREATE INDEX IF NOT EXISTS idx_history_dispatched_at ON dispatch_history(dispatched_at DESC);
                CREATE UNIQUE INDEX IF NOT EXISTS idx_wish_logs_unique
                    ON wish_logs(source_type, source_id, client_id, send_year);
                CREATE INDEX IF NOT EXISTS idx_wish_logs_sent_at ON wish_logs(sent_at DESC);
                """
            )
            conn.commit()
            print(f"[Database] Initialized at {config.DB_PATH}")

            # Auto-migrations for existing databases
            migrations = [
                ("clients", "group_of", "TEXT DEFAULT ''"),
                ("clients", "birthday", "TEXT DEFAULT ''"),
                ("clients", "anniversary", "TEXT DEFAULT ''"),
                ("clients", "wishes_opt_out", "INTEGER DEFAULT 0"),
                ("dispatch_history", "category", "TEXT DEFAULT 'invoice'"),
            ]
            for table, column, col_def in migrations:
                try:
                    conn.execute(f"SELECT {column} FROM {table} LIMIT 1")
                except sqlite3.OperationalError:
                    conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {col_def}")
                    conn.commit()
                    print(f"[Database] Migrated: added '{column}' column to {table}.")

            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_history_category ON dispatch_history(category)"
            )
            conn.commit()
        finally:
            conn.close()

        # Auto-migrate from JSON if legacy JSON files exist
        migrate_from_json()

        # Seed default settings and wish starters if missing
        conn = get_conn()
        try:
            row = conn.execute("SELECT value FROM settings WHERE key = 'app_config'").fetchone()
            if not row:
                conn.execute(
                    "INSERT OR REPLACE INTO settings (key, value) VALUES ('app_config', ?)",
                    (json.dumps(config.DEFAULT_SETTINGS, indent=2),),
                )
                conn.commit()
                print("[Database] Seeded default settings.")

            tpl_count = conn.execute("SELECT COUNT(*) FROM wish_templates").fetchone()[0]
            if tpl_count == 0:
                now_iso = datetime.now().isoformat()
                for tpl in config.DEFAULT_WISH_TEMPLATES:
                    conn.execute(
                        "INSERT OR IGNORE INTO wish_templates "
                        "(id, name, occasion_type, subject, body, attachment_path, attachment_name, created_at) "
                        "VALUES (?, ?, ?, ?, ?, '', '', ?)",
                        (
                            tpl["id"],
                            tpl["name"],
                            tpl["occasion_type"],
                            tpl["subject"],
                            tpl["body"],
                            now_iso,
                        ),
                    )
                conn.commit()

            rule_count = conn.execute("SELECT COUNT(*) FROM wish_milestone_rules").fetchone()[0]
            if rule_count == 0:
                for rule in config.DEFAULT_MILESTONE_RULES:
                    conn.execute(
                        "INSERT OR IGNORE INTO wish_milestone_rules "
                        "(id, occasion_type, label, enabled, template_id, sender_id, include_cc, "
                        "delivery_mode, snoozed_until, last_run_at) "
                        "VALUES (?, ?, ?, 0, ?, '', 0, 'prompt', '', '')",
                        (rule["id"], rule["occasion_type"], rule["label"], rule["template_id"]),
                    )
                conn.commit()
        finally:
            conn.close()

        _db_initialized = True


def migrate_from_json():
    """
    One-time migration: reads existing registry.json and settings.json,
    inserts everything into SQLite, then renames old files to .json.bak.
    """
    data_dir = os.path.dirname(os.path.abspath(config.DB_PATH))
    registry_file = os.path.join(data_dir, "registry.json")
    settings_file = os.path.join(data_dir, "settings.json")
    migrated = False

    if os.path.exists(registry_file):
        try:
            with open(registry_file, encoding="utf-8") as f:
                clients = json.load(f)
            if isinstance(clients, list) and len(clients) > 0:
                conn = get_conn()
                try:
                    for client in clients:
                        conn.execute(
                            "INSERT OR IGNORE INTO clients (id, name, email, cc, phone, added_at) "
                            "VALUES (?, ?, ?, ?, ?, ?)",
                            (
                                client.get("id", str(uuid.uuid4())[:8]),
                                client.get("name", ""),
                                client.get("email", ""),
                                client.get("cc", ""),
                                client.get("phone", ""),
                                client.get("added_at", datetime.now().isoformat()),
                            ),
                        )
                    conn.commit()
                    print(f"[Migration] Imported {len(clients)} clients from registry.json")
                finally:
                    conn.close()
            os.rename(registry_file, registry_file + ".bak")
            print("[Migration] Renamed registry.json -> registry.json.bak")
            migrated = True
        except Exception as e:
            print(f"[Migration] Warning: Could not migrate registry.json: {e}")

    if os.path.exists(settings_file):
        try:
            with open(settings_file, encoding="utf-8") as f:
                settings_data = json.load(f)
            conn = get_conn()
            try:
                conn.execute(
                    "INSERT OR REPLACE INTO settings (key, value) VALUES ('app_config', ?)",
                    (json.dumps(settings_data, indent=2),),
                )
                conn.commit()
            finally:
                conn.close()
            os.rename(settings_file, settings_file + ".bak")
            print("[Migration] Migrated settings.json -> SQLite (backed up as settings.json.bak)")
            migrated = True
        except Exception as e:
            print(f"[Migration] Warning: Could not migrate settings.json: {e}")

    if migrated:
        print("[Migration] JSON -> SQLite migration complete.")


# ============================================================
#  BACKUP & RESTORE SYSTEM
# ============================================================


def sqlite_backup(src_path: str, dst_path: str):
    """Creates a WAL-consistent, atomic SQLite snapshot using the built-in backup API."""
    src_conn = sqlite3.connect(src_path, timeout=30.0)
    dst_conn = sqlite3.connect(dst_path, timeout=30.0)
    try:
        src_conn.backup(dst_conn)
    finally:
        dst_conn.close()
        src_conn.close()


def checkpoint_wal():
    """Flushes the WAL file back into the main database on graceful shutdown (non-blocking)."""
    with _db_lock:
        if not os.path.exists(config.DB_PATH):
            return
        conn = None
        try:
            conn = sqlite3.connect(config.DB_PATH, timeout=2.0)
            conn.execute("PRAGMA busy_timeout=2000")
            conn.execute("PRAGMA wal_checkpoint(PASSIVE)")
        except Exception as e:
            print(f"[Database] WAL checkpoint warning: {e}")
        finally:
            if conn:
                conn.close()


def trigger_continuous_backup():
    """Creates a rolling WAL-consistent snapshot of the current database.
    Called before every state-changing operation."""
    with _db_lock:
        try:
            if os.path.exists(config.DB_PATH):
                sqlite_backup(config.DB_PATH, config.CONTINUOUS_BACKUP_PATH)
        except Exception as e:
            print(f"[Backup] Warning: Continuous backup failed: {e}")


def create_pre_import_backup():
    """Creates a hard WAL-consistent checkpoint before an import operation."""
    with _db_lock:
        try:
            if os.path.exists(config.DB_PATH):
                sqlite_backup(config.DB_PATH, config.PRE_IMPORT_BACKUP_PATH)
                print("[Backup] Pre-import backup created.")
                return True
        except Exception as e:
            print(f"[Backup] Error creating pre-import backup: {e}")
        return False


def trigger_interval_backup():
    """Creates a WAL-consistent snapshot of the database based on the interval timer."""
    with _db_lock:
        try:
            if os.path.exists(config.DB_PATH):
                sqlite_backup(config.DB_PATH, config.INTERVAL_BACKUP_PATH)
        except Exception as e:
            print(f"[Backup] Warning: Interval backup failed: {e}")


def get_available_backups():
    """Returns metadata about all available backup files."""
    backups = []

    label_map = {
        "pre_import": "Pre-Import Checkpoint",
        "continuous": "Latest Auto-Backup",
        "interval": "Interval Auto-Backup",
    }

    for path, backup_type in [
        (config.PRE_IMPORT_BACKUP_PATH, "pre_import"),
        (config.CONTINUOUS_BACKUP_PATH, "continuous"),
        (config.INTERVAL_BACKUP_PATH, "interval"),
    ]:
        if os.path.exists(path):
            stat = os.stat(path)
            backups.append(
                {
                    "type": backup_type,
                    "label": label_map.get(backup_type, backup_type),
                    "timestamp": datetime.fromtimestamp(stat.st_mtime).isoformat(),
                    "size_bytes": stat.st_size,
                    "size_display": f"{stat.st_size / 1024:.1f} KB",
                    "exists": True,
                }
            )
        else:
            backups.append(
                {
                    "type": backup_type,
                    "label": label_map.get(backup_type, backup_type),
                    "timestamp": "",
                    "size_bytes": 0,
                    "size_display": "Not created yet",
                    "exists": False,
                }
            )

    backups.sort(key=lambda x: x["timestamp"], reverse=True)
    return backups


def restore_backup(backup_type: str):
    """Restores from a specified backup type using SQLite's online backup API.
    Safe on Windows even while connections are open."""
    source_path = ""
    if backup_type == "pre_import":
        source_path = config.PRE_IMPORT_BACKUP_PATH
    elif backup_type == "continuous":
        source_path = config.CONTINUOUS_BACKUP_PATH
    elif backup_type == "interval":
        source_path = config.INTERVAL_BACKUP_PATH

    if not source_path or not os.path.exists(source_path):
        return False, f"Backup file not found: {backup_type}"
    with _db_lock:
        try:
            sqlite_backup(source_path, config.DB_PATH)
            init_db(force=True)
            print(f"[Backup] Restored from {backup_type} backup.")
            return True, "Database restored successfully."
        except Exception as e:
            return False, f"Restore failed: {e}"


# ============================================================
#  DATA EXPORT / IMPORT (JSON)
# ============================================================


def export_tables(table_names: list) -> dict:
    """Exports selected tables as a JSON-serializable dict."""
    conn = get_conn()
    try:
        result = {
            "_meta": {
                "app": "EzBill",
                "version": config.APP_VERSION,
                "exported_at": datetime.now().isoformat(),
                "tables": table_names,
            }
        }
        for table in table_names:
            if table not in config.EXPORTABLE_TABLES:
                continue
            rows = conn.execute(f"SELECT * FROM {table}").fetchall()
            result[table] = [dict(row) for row in rows]
        return result
    finally:
        conn.close()


def validate_import_data(data: dict) -> tuple:
    """Validates the structure of an import JSON file.
    Returns (is_valid: bool, error_message: str, detected_tables: list)."""
    if not isinstance(data, dict):
        return False, "Invalid format: expected a JSON object.", []

    if "_meta" not in data:
        return False, "Missing '_meta' header. This does not appear to be an EzBill backup.", []

    meta = data.get("_meta", {})
    if not isinstance(meta, dict) or meta.get("app") != "EzBill":
        app_name = meta.get("app", "unknown") if isinstance(meta, dict) else "unknown"
        return False, f"Unrecognized backup source: '{app_name}'.", []

    detected_tables = [
        key for key in data.keys() if key != "_meta" and key in config.EXPORTABLE_TABLES
    ]
    if not detected_tables:
        return False, "No recognized data tables found in this backup file.", []

    for table in detected_tables:
        table_spec = config.EXPORTABLE_TABLES[table]
        required_cols = set(table_spec.get("required_columns", table_spec["columns"]))
        rows = data.get(table, [])
        if not isinstance(rows, list):
            return False, f"Table '{table}' has an invalid format (expected a list of records).", []
        for idx, row in enumerate(rows):
            if not isinstance(row, dict):
                return False, f"Table '{table}' row {idx} contains invalid entry (expected an object).", []
            actual_cols = set(row.keys())
            missing = required_cols - actual_cols
            if missing:
                return (
                    False,
                    f"Table '{table}' row {idx} is missing required columns: {', '.join(sorted(missing))}.",
                    [],
                )

    return True, "Validation passed.", detected_tables


def import_tables(data: dict, strategy: str = "overwrite") -> tuple:
    """Imports data from a validated JSON backup into the database.

    Strategies:
      - overwrite: Clears tables first, then inserts.
      - append_skip: INSERT OR IGNORE (skip duplicate primary keys).
      - append_update: INSERT OR REPLACE (update existing, add new).

    Returns (success: bool, message: str, details: dict).
    """
    if strategy not in {"overwrite", "append_skip", "append_update"}:
        return False, f"Unknown import strategy: {strategy}", {}

    valid, error, tables = validate_import_data(data)
    if not valid:
        return False, error, {}

    if not create_pre_import_backup():
        return False, "Failed to create safety backup. Import aborted.", {}

    conn = get_conn()
    details = {"tables_processed": [], "rows_imported": {}, "errors": []}
    try:
        for table in tables:
            rows = data.get(table, [])
            cols = config.EXPORTABLE_TABLES[table]["columns"]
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
                col_defaults = config.EXPORTABLE_TABLES[table].get("defaults", {})
                for row in rows:
                    values = tuple(row.get(col, col_defaults.get(col, "")) for col in cols)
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
