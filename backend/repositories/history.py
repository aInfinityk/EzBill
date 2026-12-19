# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
repositories/history.py — Dispatch audit history repository.
"""

import uuid
from datetime import datetime

import db


def log_dispatch(
    task_id: str,
    sender_email: str,
    recipient_name: str,
    recipient_email: str,
    cc_email: str,
    template_name: str,
    file_names: str,
    status: str,
    error_message: str = "",
):
    """Logs a dispatch event to the history table."""
    db.trigger_continuous_backup()
    conn = db.get_conn()
    try:
        conn.execute(
            """INSERT INTO dispatch_history
               (id, task_id, sender_email, recipient_name, recipient_email, cc_email,
                template_name, file_names, status, error_message, dispatched_at)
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
                datetime.now().isoformat(),
            ),
        )
        conn.commit()
    finally:
        conn.close()


def get_history(limit: int = 100, offset: int = 0):
    """Returns dispatch history records, most recent first."""
    conn = db.get_conn()
    try:
        rows = conn.execute(
            "SELECT * FROM dispatch_history ORDER BY dispatched_at DESC LIMIT ? OFFSET ?",
            (limit, offset),
        ).fetchall()
        return [dict(row) for row in rows]
    finally:
        conn.close()
