# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
repositories/clients.py — Client registry CRUD and CSV import analysis.
"""

import csv
import io
import uuid
from datetime import datetime

import db


def get_all_clients():
    """Returns all clients as a list of dicts."""
    conn = db.get_conn()
    try:
        rows = conn.execute("SELECT * FROM clients ORDER BY added_at DESC").fetchall()
        return [dict(row) for row in rows]
    finally:
        conn.close()


def add_client(data: dict) -> dict | None:
    """Adds a single client and returns the created record."""
    client = {
        "id": str(uuid.uuid4())[:8],
        "name": (data.get("name") or "").strip(),
        "email": (data.get("email") or "").strip(),
        "cc": (data.get("cc") or "").strip(),
        "phone": (data.get("phone") or "").strip(),
        "group_of": (data.get("group_of") or "").strip(),
        "added_at": datetime.now().isoformat(),
    }
    if not client["name"]:
        return None

    db.trigger_continuous_backup()
    conn = db.get_conn()
    try:
        conn.execute(
            "INSERT INTO clients (id, name, email, cc, phone, group_of, added_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (
                client["id"],
                client["name"],
                client["email"],
                client["cc"],
                client["phone"],
                client["group_of"],
                client["added_at"],
            ),
        )
        conn.commit()
        return client
    finally:
        conn.close()


def add_clients_batch(entries: list) -> list:
    """Adds multiple clients in a single transaction. Returns list of created records."""
    added = []
    db.trigger_continuous_backup()
    conn = db.get_conn()
    try:
        for data in entries:
            client = {
                "id": str(uuid.uuid4())[:8],
                "name": (data.get("name") or "").strip(),
                "email": (data.get("email") or "").strip(),
                "cc": (data.get("cc") or "").strip(),
                "phone": (data.get("phone") or "").strip(),
                "group_of": (data.get("group_of") or "").strip(),
                "added_at": datetime.now().isoformat(),
            }
            if not client["name"]:
                continue
            conn.execute(
                "INSERT INTO clients (id, name, email, cc, phone, group_of, added_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    client["id"],
                    client["name"],
                    client["email"],
                    client["cc"],
                    client["phone"],
                    client["group_of"],
                    client["added_at"],
                ),
            )
            added.append(client)
        conn.commit()
        return added
    finally:
        conn.close()


def update_clients_batch(updates: list) -> list:
    """Updates multiple clients in a single transaction. Returns list of updated records."""
    updated_records = []
    db.trigger_continuous_backup()
    conn = db.get_conn()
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
                "group_of": (
                    data.get("group_of") if data.get("group_of") is not None else (existing["group_of"] or "")
                ).strip(),
            }
            conn.execute(
                "UPDATE clients SET name=?, email=?, cc=?, phone=?, group_of=? WHERE id=?",
                (
                    updated["name"],
                    updated["email"],
                    updated["cc"],
                    updated["phone"],
                    updated["group_of"],
                    client_id,
                ),
            )
            updated_records.append({**updated, "id": client_id, "added_at": existing["added_at"]})
        conn.commit()
        return updated_records
    finally:
        conn.close()


def update_client(client_id: str, data: dict) -> dict | None:
    """Updates an existing client. Returns updated record or None if not found."""
    db.trigger_continuous_backup()
    conn = db.get_conn()
    try:
        existing = conn.execute("SELECT * FROM clients WHERE id = ?", (client_id,)).fetchone()
        if not existing:
            return None

        updated = {
            "name": (data.get("name") if data.get("name") is not None else (existing["name"] or "")).strip(),
            "email": (data.get("email") if data.get("email") is not None else (existing["email"] or "")).strip(),
            "cc": (data.get("cc") if data.get("cc") is not None else (existing["cc"] or "")).strip(),
            "phone": (data.get("phone") if data.get("phone") is not None else (existing["phone"] or "")).strip(),
            "group_of": (
                data.get("group_of") if data.get("group_of") is not None else (existing["group_of"] or "")
            ).strip(),
        }
        conn.execute(
            "UPDATE clients SET name=?, email=?, cc=?, phone=?, group_of=? WHERE id=?",
            (
                updated["name"],
                updated["email"],
                updated["cc"],
                updated["phone"],
                updated["group_of"],
                client_id,
            ),
        )
        conn.commit()

        row = conn.execute("SELECT * FROM clients WHERE id = ?", (client_id,)).fetchone()
        return dict(row)
    finally:
        conn.close()


def delete_client(client_id: str) -> bool:
    """Deletes a client by ID. Returns True if deleted, False if not found."""
    db.trigger_continuous_backup()
    conn = db.get_conn()
    try:
        cursor = conn.execute("DELETE FROM clients WHERE id = ?", (client_id,))
        conn.commit()
        return cursor.rowcount > 0
    finally:
        conn.close()


def delete_clients_batch(client_ids: list) -> int:
    """Deletes multiple clients in a single transaction. Returns count of deleted records."""
    if not client_ids:
        return 0
    db.trigger_continuous_backup()
    conn = db.get_conn()
    try:
        placeholders = ",".join(["?"] * len(client_ids))
        cursor = conn.execute(f"DELETE FROM clients WHERE id IN ({placeholders})", client_ids)
        count = cursor.rowcount
        conn.commit()
        return count
    finally:
        conn.close()


def search_clients(query: str):
    """Searches clients by name or email (case-insensitive)."""
    conn = db.get_conn()
    try:
        rows = conn.execute(
            "SELECT * FROM clients WHERE name LIKE ? OR email LIKE ? ORDER BY name",
            (f"%{query}%", f"%{query}%"),
        ).fetchall()
        return [dict(row) for row in rows]
    finally:
        conn.close()


def analyze_csv(content: bytes) -> list[dict]:
    """Parses CSV bytes, resolves header aliases, and classifies rows against existing clients."""
    text = content.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise ValueError("CSV file appears to be empty or has no headers.")

    alias_map = {
        "name": ["name", "client name", "customer name", "party name", "contact", "company"],
        "email": ["email", "email address", "e-mail", "mail", "primary email"],
        "cc": ["cc", "cc email", "secondary email", "cc address"],
        "phone": ["phone", "phone number", "mobile", "cell", "contact number"],
        "group_of": ["group", "group of", "group name", "category", "client group"],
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

    existing_clients = get_all_clients()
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
            suggested_name = email_val.split("@")[0]
        else:
            if email_val and email_val.lower() in email_to_id:
                status = "duplicate"
                existing_id = email_to_id[email_val.lower()]
            elif name_val and name_val.lower() in name_to_id:
                status = "duplicate"
                existing_id = name_to_id[name_val.lower()]

        records.append(
            {
                "original_name": name_val,
                "original_email": email_val,
                "cc": cc_val,
                "phone": phone_val,
                "group_of": group_val,
                "status": status,
                "suggested_name": suggested_name,
                "existing_id": existing_id,
            }
        )
    return records
