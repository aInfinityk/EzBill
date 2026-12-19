# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
database.py — SQLite Database Manager for EzBill v4.0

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
import threading
import uuid
import sys
from datetime import datetime

import shutil

_db_lock = threading.RLock()
_db_initialized = False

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
        elif (
            os.path.exists(app_data)
            and os.path.exists(old_app_data)
            and not os.path.exists(os.path.join(app_data, "app_data.db"))
            and os.path.exists(os.path.join(old_app_data, "app_data.db"))
        ):
            # Recover legacy CommandCenter DB if an empty EzBill folder already exists
            try:
                for fname in os.listdir(old_app_data):
                    src = os.path.join(old_app_data, fname)
                    dst = os.path.join(app_data, fname)
                    if not os.path.exists(dst):
                        shutil.move(src, dst)
            except Exception as e:
                print(f"Failed to merge legacy CommandCenter directory: {e}")
        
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
    "backup_interval_minutes": 60,
    "studio_output_path": "",
    "studio_enable_rename": True,
    "studio_enable_highlight": False,
    "studio_highlight_color": "#FFFF99"
}


def _get_conn():
    """Returns a new connection to the SQLite database with 30s lock timeout."""
    conn = sqlite3.connect(DB_PATH, timeout=30.0)
    conn.row_factory = sqlite3.Row  # Enable dict-like row access
    conn.execute("PRAGMA busy_timeout=30000")  # 30-second busy timeout for locks
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


# ============================================================
#  INITIALIZATION & MIGRATION
# ============================================================

def init_db(force: bool = False):
    """Creates all tables and indexes if they don't exist. Idempotent across calls."""
    global _db_initialized
    with _db_lock:
        if _db_initialized and not force and os.path.exists(DB_PATH):
            return

        conn = _get_conn()
        try:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA synchronous=NORMAL")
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

                CREATE INDEX IF NOT EXISTS idx_clients_added_at ON clients(added_at DESC);
                CREATE INDEX IF NOT EXISTS idx_history_dispatched_at ON dispatch_history(dispatched_at DESC);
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
        if not get_settings(include_defaults=False):
            save_settings(DEFAULT_SETTINGS)
            print("[Database] Seeded default settings.")

        _db_initialized = True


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

def get_settings(include_defaults: bool = True):
    """Returns the full settings dict (merged with DEFAULT_SETTINGS), or None if not found."""
    conn = _get_conn()
    try:
        row = conn.execute("SELECT value FROM settings WHERE key = 'app_config'").fetchone()
        if row:
            stored = json.loads(row["value"])
            if include_defaults and isinstance(stored, dict):
                return {**DEFAULT_SETTINGS, **stored}
            return stored
        return None
    finally:
        conn.close()


def save_settings(settings_data: dict):
    """Stores the entire settings dict as a JSON blob."""
    with _db_lock:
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


def patch_settings(partial_updates: dict) -> dict:
    """Atomically merges partial key updates into app_config without clobbering other keys."""
    with _db_lock:
        current = get_settings(include_defaults=True) or dict(DEFAULT_SETTINGS)
        merged = {**current, **partial_updates}
        save_settings(merged)
        return merged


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
                "name": (data.get("name") if data.get("name") is not None else (existing["name"] or "")).strip(),
                "email": (data.get("email") if data.get("email") is not None else (existing["email"] or "")).strip(),
                "cc": (data.get("cc") if data.get("cc") is not None else (existing["cc"] or "")).strip(),
                "phone": (data.get("phone") if data.get("phone") is not None else (existing["phone"] or "")).strip(),
                "group_of": (data.get("group_of") if data.get("group_of") is not None else (existing["group_of"] or "")).strip(),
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
            "name": (data.get("name") if data.get("name") is not None else (existing["name"] or "")).strip(),
            "email": (data.get("email") if data.get("email") is not None else (existing["email"] or "")).strip(),
            "cc": (data.get("cc") if data.get("cc") is not None else (existing["cc"] or "")).strip(),
            "phone": (data.get("phone") if data.get("phone") is not None else (existing["phone"] or "")).strip(),
            "group_of": (data.get("group_of") if data.get("group_of") is not None else (existing["group_of"] or "")).strip(),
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
#  RECIPIENT & CO-RECIPIENT SUGGESTIONS
# ============================================================

PUBLIC_EMAIL_DOMAINS = {
    "gmail.com", "googlemail.com",
    "yahoo.com", "yahoo.in", "yahoo.co.in", "yahoo.co.uk", "ymail.com",
    "outlook.com", "hotmail.com", "hotmail.co.uk", "live.com", "msn.com",
    "icloud.com", "me.com", "mac.com",
    "aol.com", "protonmail.com", "proton.me",
    "zoho.com", "zohomail.com", "zohomail.in",
    "rediffmail.com", "gmx.com", "mail.com", "fastmail.com", "yandex.com",
}


def _split_emails(raw: str) -> list:
    """Splits a comma/semicolon-separated email string into clean, valid-looking emails."""
    if not raw:
        return []
    result = []
    for chunk in raw.replace(";", ",").split(","):
        addr = chunk.strip()
        if addr and "@" in addr and not addr.startswith("@") and not addr.endswith("@"):
            result.append(addr)
    return result


def get_recipient_suggestions(email: str = "", name: str = "", group: str = "", limit: int = 12) -> dict:
    """Returns deduplicated, ranked associated co-recipient suggestions and recent history recipients.

    Ranking order for `associated`:
      1. Usual co-recipients from `dispatch_history` (CCs sent alongside this To email or name,
         plus co-recipients from dispatches where this email appeared in CC).
      2. Saved `cc` from matching Registry client records.
      3. Same `group_of` peers from Registry (primary emails ranked ahead of peer CCs).
      4. Same non-public corporate email domain peers from Registry.
    """
    email_norm = (email or "").strip().lower()
    name_norm = (name or "").strip().lower()
    group_norm = (group or "").strip().lower()
    safe_limit = max(1, min(int(limit or 12), 50))

    conn = _get_conn()
    try:
        client_rows = conn.execute(
            "SELECT id, name, email, cc, group_of FROM clients"
        ).fetchall()
        history_rows = conn.execute(
            """SELECT recipient_name, recipient_email, cc_email, dispatched_at
               FROM dispatch_history
               WHERE COALESCE(status, '') != 'failed'
               ORDER BY dispatched_at DESC
               LIMIT 500"""
        ).fetchall()
    finally:
        conn.close()

    clients = [dict(r) for r in client_rows]
    history = [dict(r) for r in history_rows]

    # Build quick lookup from email -> client metadata for enrichment
    email_meta = {}
    for c in clients:
        c_email = (c.get("email") or "").strip()
        if c_email:
            email_meta.setdefault(
                c_email.lower(),
                {"name": (c.get("name") or "").strip(), "group_of": (c.get("group_of") or "").strip()},
            )

    # Identify matching Registry clients for the active To email / Receiver Name
    matching_clients = []
    for c in clients:
        c_email_l = (c.get("email") or "").strip().lower()
        c_name_l = (c.get("name") or "").strip().lower()
        if (email_norm and c_email_l == email_norm) or (name_norm and c_name_l == name_norm):
            matching_clients.append(c)

    # Active groups: explicit group filter + groups of matching clients
    active_groups = set()
    if group_norm:
        active_groups.add(group_norm)
    for c in matching_clients:
        g = (c.get("group_of") or "").strip().lower()
        if g:
            active_groups.add(g)

    # Active non-public corporate domain
    active_domain = ""
    domain_candidates = []
    if email_norm and "@" in email_norm:
        domain_candidates.append(email_norm.rsplit("@", 1)[-1].strip().lower())
    for c in matching_clients:
        ce = (c.get("email") or "").strip().lower()
        if ce and "@" in ce:
            domain_candidates.append(ce.rsplit("@", 1)[-1].strip().lower())
    for dom in domain_candidates:
        if dom and "." in dom and dom not in PUBLIC_EMAIL_DOMAINS:
            active_domain = dom
            break

    # Collect ranked associated suggestions (keyed by lowercase email)
    ranked = {}

    def _upsert(addr: str, source: str, source_label: str, score: int,
                freq_delta: int = 0, meta_name: str = "", meta_group: str = ""):
        addr_clean = addr.strip()
        addr_l = addr_clean.lower()
        if not addr_l or addr_l == email_norm:
            return
        known = email_meta.get(addr_l, {})
        resolved_name = meta_name or known.get("name", "")
        resolved_group = meta_group or known.get("group_of", "")

        existing = ranked.get(addr_l)
        if not existing:
            ranked[addr_l] = {
                "email": addr_clean,
                "name": resolved_name,
                "group_of": resolved_group,
                "source": source,
                "source_label": source_label,
                "frequency": freq_delta,
                "_score": score,
            }
        else:
            if freq_delta:
                existing["frequency"] += freq_delta
            if score > existing["_score"]:
                existing["source"] = source
                existing["source_label"] = source_label
                existing["_score"] = score
            if not existing["name"] and resolved_name:
                existing["name"] = resolved_name
            if not existing["group_of"] and resolved_group:
                existing["group_of"] = resolved_group

    # 1. Usual co-recipients from dispatch_history
    if email_norm or name_norm:
        co_counts = {}  # addr_l -> {"email": str, "count": int, "direct": bool, "name": str}
        for row in history:
            r_email = (row.get("recipient_email") or "").strip()
            r_email_l = r_email.lower()
            r_name = (row.get("recipient_name") or "").strip()
            r_name_l = r_name.lower()
            cc_list = _split_emails(row.get("cc_email") or "")
            cc_lower_set = {a.lower() for a in cc_list}

            direct_match = (
                (email_norm and r_email_l == email_norm)
                or (name_norm and r_name_l == name_norm)
            )
            if direct_match:
                if r_email and "@" in r_email and r_email_l != email_norm:
                    entry = co_counts.setdefault(r_email_l, {"email": r_email, "count": 0, "direct": True, "name": r_name})
                    entry["count"] += 1
                    entry["direct"] = True
                    if not entry["name"] and r_name:
                        entry["name"] = r_name
                for cc_addr in cc_list:
                    key = cc_addr.lower()
                    if key == email_norm:
                        continue
                    entry = co_counts.setdefault(key, {"email": cc_addr, "count": 0, "direct": True, "name": ""})
                    entry["count"] += 1
                    entry["direct"] = True
            elif email_norm and email_norm in cc_lower_set:
                # Reverse co-recipient: active email was CC'd alongside r_email & other CCs
                if r_email and r_email_l != email_norm:
                    entry = co_counts.setdefault(r_email_l, {"email": r_email, "count": 0, "direct": False, "name": r_name})
                    entry["count"] += 1
                    if not entry["name"] and r_name:
                        entry["name"] = r_name
                for cc_addr in cc_list:
                    key = cc_addr.lower()
                    if key == email_norm:
                        continue
                    entry = co_counts.setdefault(key, {"email": cc_addr, "count": 0, "direct": False, "name": ""})
                    entry["count"] += 1

        for info in co_counts.values():
            base = 400 if info["direct"] else 350
            label = "Usual CC" if info["direct"] else "Usual Co-Recipient"
            _upsert(
                info["email"],
                source="history_cc",
                source_label=label,
                score=base + min(info["count"] * 10, 90),
                freq_delta=info["count"],
                meta_name=info["name"],
            )

    # 2. Saved Email & CC from matching Registry client records
    for c in matching_clients:
        c_name = (c.get("name") or "").strip()
        c_group = (c.get("group_of") or "").strip()
        c_email = (c.get("email") or "").strip()
        if c_email and "@" in c_email and c_email.lower() != email_norm:
            _upsert(
                c_email,
                source="client_email",
                source_label="Saved Email",
                score=320,
                meta_name=c_name,
                meta_group=c_group,
            )
        for cc_addr in _split_emails(c.get("cc") or ""):
            _upsert(
                cc_addr,
                source="client_cc",
                source_label="Saved CC",
                score=300,
                meta_group=c_group,
            )

    # 3. Same group_of peers from Registry
    if active_groups:
        for c in clients:
            c_group = (c.get("group_of") or "").strip()
            if c_group and c_group.lower() in active_groups:
                c_name = (c.get("name") or "").strip()
                c_email = (c.get("email") or "").strip()
                if c_email and "@" in c_email:
                    _upsert(
                        c_email,
                        source="group_peer",
                        source_label="Same Group",
                        score=200,
                        meta_name=c_name,
                        meta_group=c_group,
                    )
                for cc_addr in _split_emails(c.get("cc") or ""):
                    _upsert(
                        cc_addr,
                        source="group_peer",
                        source_label="Same Group",
                        score=190,
                        meta_group=c_group,
                    )

    # 4. Same non-public corporate domain peers from Registry
    if active_domain:
        domain_suffix = f"@{active_domain}"
        for c in clients:
            c_name = (c.get("name") or "").strip()
            c_group = (c.get("group_of") or "").strip()
            c_email = (c.get("email") or "").strip()
            if c_email and c_email.lower().endswith(domain_suffix):
                _upsert(
                    c_email,
                    source="domain_peer",
                    source_label="Same Domain",
                    score=100,
                    meta_name=c_name,
                    meta_group=c_group,
                )
            for cc_addr in _split_emails(c.get("cc") or ""):
                if cc_addr.lower().endswith(domain_suffix):
                    _upsert(
                        cc_addr,
                        source="domain_peer",
                        source_label="Same Domain",
                        score=90,
                        meta_group=c_group,
                    )

    associated = sorted(
        ranked.values(),
        key=lambda item: (-item["_score"], -item["frequency"], item["email"].lower()),
    )[:safe_limit]
    for item in associated:
        item.pop("_score", None)

    # Recent recipients from dispatch_history (for To / CC lookup)
    recent_map = {}
    for row in history:
        ts = row.get("dispatched_at") or ""
        r_email = (row.get("recipient_email") or "").strip()
        r_name = (row.get("recipient_name") or "").strip()
        if r_email and "@" in r_email:
            key = r_email.lower()
            known = email_meta.get(key, {})
            if key not in recent_map:
                recent_map[key] = {
                    "email": r_email,
                    "name": r_name or known.get("name", ""),
                    "group_of": known.get("group_of", ""),
                    "count": 1,
                    "last_dispatched_at": ts,
                }
            else:
                recent_map[key]["count"] += 1
        for cc_addr in _split_emails(row.get("cc_email") or ""):
            key = cc_addr.lower()
            known = email_meta.get(key, {})
            if key not in recent_map:
                recent_map[key] = {
                    "email": cc_addr,
                    "name": known.get("name", ""),
                    "group_of": known.get("group_of", ""),
                    "count": 1,
                    "last_dispatched_at": ts,
                }
            else:
                recent_map[key]["count"] += 1

    recent_recipients = list(recent_map.values())[:25]

    return {
        "associated": associated,
        "recent_recipients": recent_recipients,
    }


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
        "required_columns": ["key", "value"],
    },
    "clients": {
        "label": "Client Registry",
        "columns": ["id", "name", "email", "cc", "phone", "group_of", "added_at"],
        "required_columns": ["id", "name"],
    },
    "dispatch_history": {
        "label": "Dispatch History",
        "columns": ["id", "task_id", "sender_email", "recipient_name", "recipient_email",
                     "cc_email", "template_name", "file_names", "status", "error_message", "dispatched_at"],
        "required_columns": ["id", "recipient_email"],
    },
}


def _sqlite_backup(src_path: str, dst_path: str):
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
        if not os.path.exists(DB_PATH):
            return
        conn = None
        try:
            conn = sqlite3.connect(DB_PATH, timeout=2.0)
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
            if os.path.exists(DB_PATH):
                _sqlite_backup(DB_PATH, CONTINUOUS_BACKUP_PATH)
        except Exception as e:
            print(f"[Backup] Warning: Continuous backup failed: {e}")


def create_pre_import_backup():
    """Creates a hard WAL-consistent checkpoint before an import operation."""
    with _db_lock:
        try:
            if os.path.exists(DB_PATH):
                _sqlite_backup(DB_PATH, PRE_IMPORT_BACKUP_PATH)
                print("[Backup] Pre-import backup created.")
                return True
        except Exception as e:
            print(f"[Backup] Error creating pre-import backup: {e}")
        return False


def trigger_interval_backup():
    """Creates a WAL-consistent snapshot of the database based on the interval timer."""
    with _db_lock:
        try:
            if os.path.exists(DB_PATH):
                _sqlite_backup(DB_PATH, INTERVAL_BACKUP_PATH)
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
    """Restores from a specified backup type using SQLite's online backup API.
    Safe on Windows even while connections are open."""
    source_path = ""
    if backup_type == "pre_import":
        source_path = PRE_IMPORT_BACKUP_PATH
    elif backup_type == "continuous":
        source_path = CONTINUOUS_BACKUP_PATH
    elif backup_type == "interval":
        source_path = INTERVAL_BACKUP_PATH
        
    if not source_path or not os.path.exists(source_path):
        return False, f"Backup file not found: {backup_type}"
    with _db_lock:
        try:
            _sqlite_backup(source_path, DB_PATH)
            init_db(force=True)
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

    # Validate column structure for each table (allow optional/newer columns like group_of to be absent in legacy backups)
    for table in detected_tables:
        required_cols = set(EXPORTABLE_TABLES[table].get("required_columns", EXPORTABLE_TABLES[table]["columns"]))
        rows = data.get(table, [])
        if not isinstance(rows, list):
            return False, f"Table '{table}' has an invalid format (expected a list of records).", []
        if rows:
            actual_cols = set(rows[0].keys())
            missing = required_cols - actual_cols
            if missing:
                return False, f"Table '{table}' is missing required columns: {', '.join(sorted(missing))}.", []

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
