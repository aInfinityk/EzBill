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
    category: str = "invoice",
):
    """Logs a dispatch event to the history table."""
    safe_category = category if category in {"invoice", "wish", "milestone"} else "invoice"
    db.trigger_continuous_backup()
    conn = db.get_conn()
    try:
        conn.execute(
            """INSERT INTO dispatch_history
               (id, task_id, sender_email, recipient_name, recipient_email, cc_email,
                template_name, file_names, category, status, error_message, dispatched_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                str(uuid.uuid4())[:12],
                task_id,
                sender_email,
                recipient_name,
                recipient_email,
                cc_email,
                template_name,
                file_names,
                safe_category,
                status,
                error_message,
                datetime.now().isoformat(),
            ),
        )
        conn.commit()
    finally:
        conn.close()


def get_history(limit: int = 100, offset: int = 0, category: str | None = None):
    """Returns dispatch history records, most recent first, optionally filtered by category."""
    conn = db.get_conn()
    try:
        if category and category.lower() not in {"all", ""}:
            rows = conn.execute(
                "SELECT * FROM dispatch_history WHERE COALESCE(category, 'invoice') = ? "
                "ORDER BY dispatched_at DESC LIMIT ? OFFSET ?",
                (category.lower(), limit, offset),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM dispatch_history ORDER BY dispatched_at DESC LIMIT ? OFFSET ?",
                (limit, offset),
            ).fetchall()
        return [dict(row) for row in rows]
    finally:
        conn.close()


def get_history_counts() -> dict:
    """Returns counts grouped by history category plus total."""
    conn = db.get_conn()
    try:
        rows = conn.execute(
            "SELECT COALESCE(category, 'invoice') AS cat, COUNT(*) AS cnt "
            "FROM dispatch_history GROUP BY cat"
        ).fetchall()
        counts = {"all": 0, "invoice": 0, "wish": 0, "milestone": 0}
        for row in rows:
            cat = row["cat"]
            cnt = int(row["cnt"] or 0)
            counts["all"] += cnt
            if cat in counts:
                counts[cat] += cnt
            else:
                counts[cat] = cnt
        return counts
    finally:
        conn.close()
