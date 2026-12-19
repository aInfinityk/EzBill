# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
repositories/settings.py — Settings repository (stored in SQLite settings table).
"""

import json

import config
import db


def get_settings(include_defaults: bool = True):
    """Returns the full settings dict (merged with DEFAULT_SETTINGS), or None if not found."""
    conn = db.get_conn()
    try:
        row = conn.execute("SELECT value FROM settings WHERE key = 'app_config'").fetchone()
        if row:
            stored = json.loads(row["value"])
            if include_defaults and isinstance(stored, dict):
                return {**config.DEFAULT_SETTINGS, **stored}
            return stored
        return None
    finally:
        conn.close()


def save_settings(settings_data: dict):
    """Stores the entire settings dict as a JSON blob."""
    with db._db_lock:
        db.trigger_continuous_backup()
        conn = db.get_conn()
        try:
            conn.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES ('app_config', ?)",
                (json.dumps(settings_data, indent=2),),
            )
            conn.commit()
        finally:
            conn.close()


def patch_settings(partial_updates: dict) -> dict:
    """Atomically merges partial key updates into app_config without clobbering other keys."""
    with db._db_lock:
        current = get_settings(include_defaults=True) or dict(config.DEFAULT_SETTINGS)
        merged = {**current, **partial_updates}
        save_settings(merged)
        return merged


def get_setting(key: str):
    """Returns a specific setting value (auto-parsed if JSON)."""
    conn = db.get_conn()
    try:
        row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
        if not row:
            return None
        val = row["value"]
        try:
            return json.loads(val)
        except Exception:
            return val
    finally:
        conn.close()


def save_setting(key: str, value):
    """Saves a specific key-value pair to the settings table."""
    conn = db.get_conn()
    try:
        if not isinstance(value, str):
            value = json.dumps(value)
        conn.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
            (key, value),
        )
        conn.commit()
    finally:
        conn.close()
