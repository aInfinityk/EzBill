# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
repositories/wishes.py — Persistence for wish templates, scheduled campaigns,
milestone rules, recipient resolution, and idempotent send logs.
"""

import calendar
import json
import uuid
from datetime import date, datetime

import db
from repositories import clients as clients_repo


def _parse_json_list(raw) -> list[str]:
    if isinstance(raw, list):
        return [str(x).strip() for x in raw if str(x).strip()]
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return [str(x).strip() for x in parsed if str(x).strip()]
    except Exception:
        pass
    return []


def _deserialize_campaign(row) -> dict:
    item = dict(row)
    item["target_groups"] = _parse_json_list(item.get("target_groups"))
    item["target_client_ids"] = _parse_json_list(item.get("target_client_ids"))
    item["include_cc"] = bool(item.get("include_cc", 0))
    return item


def _deserialize_rule(row) -> dict:
    item = dict(row)
    item["enabled"] = bool(item.get("enabled", 0))
    item["include_cc"] = bool(item.get("include_cc", 0))
    return item


# --- Wish Templates ---


def get_templates() -> list[dict]:
    conn = db.get_conn()
    try:
        rows = conn.execute("SELECT * FROM wish_templates ORDER BY created_at DESC, name ASC").fetchall()
        return [dict(row) for row in rows]
    finally:
        conn.close()


def get_template(template_id: str) -> dict | None:
    if not template_id:
        return None
    conn = db.get_conn()
    try:
        row = conn.execute("SELECT * FROM wish_templates WHERE id = ?", (template_id,)).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


def create_template(data: dict) -> dict:
    item = {
        "id": data.get("id") or f"tpl_{uuid.uuid4().hex[:8]}",
        "name": (data.get("name") or "").strip(),
        "occasion_type": (data.get("occasion_type") or "festival").strip().lower(),
        "subject": (data.get("subject") or "").strip(),
        "body": data.get("body") or "",
        "attachment_path": (data.get("attachment_path") or "").strip(),
        "attachment_name": (data.get("attachment_name") or "").strip(),
        "created_at": datetime.now().isoformat(),
    }
    if not item["name"]:
        raise ValueError("Template name is required.")

    db.trigger_continuous_backup()
    conn = db.get_conn()
    try:
        conn.execute(
            "INSERT INTO wish_templates "
            "(id, name, occasion_type, subject, body, attachment_path, attachment_name, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (
                item["id"],
                item["name"],
                item["occasion_type"],
                item["subject"],
                item["body"],
                item["attachment_path"],
                item["attachment_name"],
                item["created_at"],
            ),
        )
        conn.commit()
        return item
    finally:
        conn.close()


def update_template(template_id: str, data: dict) -> dict | None:
    db.trigger_continuous_backup()
    conn = db.get_conn()
    try:
        existing = conn.execute("SELECT * FROM wish_templates WHERE id = ?", (template_id,)).fetchone()
        if not existing:
            return None
        updated = {
            "name": (data.get("name") if data.get("name") is not None else existing["name"]).strip(),
            "occasion_type": (
                data.get("occasion_type")
                if data.get("occasion_type") is not None
                else existing["occasion_type"]
            )
            .strip()
            .lower(),
            "subject": (data.get("subject") if data.get("subject") is not None else existing["subject"]).strip(),
            "body": data.get("body") if data.get("body") is not None else existing["body"],
            "attachment_path": (
                data.get("attachment_path")
                if data.get("attachment_path") is not None
                else existing["attachment_path"]
            ).strip(),
            "attachment_name": (
                data.get("attachment_name")
                if data.get("attachment_name") is not None
                else existing["attachment_name"]
            ).strip(),
        }
        if not updated["name"]:
            raise ValueError("Template name is required.")
        conn.execute(
            "UPDATE wish_templates SET name=?, occasion_type=?, subject=?, body=?, "
            "attachment_path=?, attachment_name=? WHERE id=?",
            (
                updated["name"],
                updated["occasion_type"],
                updated["subject"],
                updated["body"],
                updated["attachment_path"],
                updated["attachment_name"],
                template_id,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM wish_templates WHERE id = ?", (template_id,)).fetchone()
        return dict(row)
    finally:
        conn.close()


def delete_template(template_id: str) -> bool:
    db.trigger_continuous_backup()
    conn = db.get_conn()
    try:
        cursor = conn.execute("DELETE FROM wish_templates WHERE id = ?", (template_id,))
        conn.commit()
        return cursor.rowcount > 0
    finally:
        conn.close()


# --- Scheduled Wish Campaigns ---


def get_campaigns() -> list[dict]:
    conn = db.get_conn()
    try:
        rows = conn.execute("SELECT * FROM wish_campaigns ORDER BY scheduled_date ASC, created_at DESC").fetchall()
        return [_deserialize_campaign(row) for row in rows]
    finally:
        conn.close()


def get_campaign(campaign_id: str) -> dict | None:
    if not campaign_id:
        return None
    conn = db.get_conn()
    try:
        row = conn.execute("SELECT * FROM wish_campaigns WHERE id = ?", (campaign_id,)).fetchone()
        return _deserialize_campaign(row) if row else None
    finally:
        conn.close()


def create_campaign(data: dict) -> dict:
    title = (data.get("title") or "").strip()
    if not title:
        raise ValueError("Campaign title is required.")
    target_mode = (data.get("target_mode") or "all").strip().lower()
    if target_mode not in {"all", "groups", "clients"}:
        target_mode = "all"
    recurrence = (data.get("recurrence") or "none").strip().lower()
    if recurrence not in {"none", "yearly"}:
        recurrence = "none"
    delivery_mode = (data.get("delivery_mode") or "prompt").strip().lower()
    if delivery_mode not in {"prompt", "auto"}:
        delivery_mode = "prompt"
    status = (data.get("status") or "scheduled").strip().lower()
    if status not in {"draft", "scheduled", "paused", "completed"}:
        status = "scheduled"

    item = {
        "id": data.get("id") or f"cmp_{uuid.uuid4().hex[:8]}",
        "title": title,
        "occasion": (data.get("occasion") or title).strip(),
        "template_id": (data.get("template_id") or "").strip(),
        "sender_id": (data.get("sender_id") or "").strip(),
        "target_mode": target_mode,
        "target_groups": _parse_json_list(data.get("target_groups")),
        "target_client_ids": _parse_json_list(data.get("target_client_ids")),
        "include_cc": 1 if data.get("include_cc") else 0,
        "scheduled_date": (data.get("scheduled_date") or "").strip(),
        "recurrence": recurrence,
        "delivery_mode": delivery_mode,
        "attachment_path": (data.get("attachment_path") or "").strip(),
        "attachment_name": (data.get("attachment_name") or "").strip(),
        "custom_subject": (data.get("custom_subject") or "").strip(),
        "custom_body": data.get("custom_body") or "",
        "status": status,
        "snoozed_until": (data.get("snoozed_until") or "").strip(),
        "created_at": datetime.now().isoformat(),
        "last_run_at": "",
    }

    db.trigger_continuous_backup()
    conn = db.get_conn()
    try:
        conn.execute(
            "INSERT INTO wish_campaigns "
            "(id, title, occasion, template_id, sender_id, target_mode, target_groups, "
            "target_client_ids, include_cc, scheduled_date, recurrence, delivery_mode, "
            "attachment_path, attachment_name, custom_subject, custom_body, status, "
            "snoozed_until, created_at, last_run_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                item["id"],
                item["title"],
                item["occasion"],
                item["template_id"],
                item["sender_id"],
                item["target_mode"],
                json.dumps(item["target_groups"]),
                json.dumps(item["target_client_ids"]),
                item["include_cc"],
                item["scheduled_date"],
                item["recurrence"],
                item["delivery_mode"],
                item["attachment_path"],
                item["attachment_name"],
                item["custom_subject"],
                item["custom_body"],
                item["status"],
                item["snoozed_until"],
                item["created_at"],
                item["last_run_at"],
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM wish_campaigns WHERE id = ?", (item["id"],)).fetchone()
        return _deserialize_campaign(row)
    finally:
        conn.close()


def update_campaign(campaign_id: str, data: dict) -> dict | None:
    db.trigger_continuous_backup()
    conn = db.get_conn()
    try:
        existing = conn.execute("SELECT * FROM wish_campaigns WHERE id = ?", (campaign_id,)).fetchone()
        if not existing:
            return None
        cur = _deserialize_campaign(existing)

        title = (data.get("title") if data.get("title") is not None else cur["title"]).strip()
        if not title:
            raise ValueError("Campaign title is required.")
        target_mode = (
            data.get("target_mode") if data.get("target_mode") is not None else cur["target_mode"]
        ).strip().lower()
        if target_mode not in {"all", "groups", "clients"}:
            target_mode = cur["target_mode"]
        recurrence = (
            data.get("recurrence") if data.get("recurrence") is not None else cur["recurrence"]
        ).strip().lower()
        if recurrence not in {"none", "yearly"}:
            recurrence = cur["recurrence"]
        delivery_mode = (
            data.get("delivery_mode") if data.get("delivery_mode") is not None else cur["delivery_mode"]
        ).strip().lower()
        if delivery_mode not in {"prompt", "auto"}:
            delivery_mode = cur["delivery_mode"]
        status = (data.get("status") if data.get("status") is not None else cur["status"]).strip().lower()
        if status not in {"draft", "scheduled", "paused", "completed"}:
            status = cur["status"]

        target_groups = (
            _parse_json_list(data.get("target_groups"))
            if data.get("target_groups") is not None
            else cur["target_groups"]
        )
        target_client_ids = (
            _parse_json_list(data.get("target_client_ids"))
            if data.get("target_client_ids") is not None
            else cur["target_client_ids"]
        )
        include_cc = 1 if (data.get("include_cc") if data.get("include_cc") is not None else cur["include_cc"]) else 0

        conn.execute(
            "UPDATE wish_campaigns SET title=?, occasion=?, template_id=?, sender_id=?, target_mode=?, "
            "target_groups=?, target_client_ids=?, include_cc=?, scheduled_date=?, recurrence=?, "
            "delivery_mode=?, attachment_path=?, attachment_name=?, custom_subject=?, custom_body=?, "
            "status=?, snoozed_until=?, last_run_at=? WHERE id=?",
            (
                title,
                (data.get("occasion") if data.get("occasion") is not None else cur["occasion"]).strip(),
                (data.get("template_id") if data.get("template_id") is not None else cur["template_id"]).strip(),
                (data.get("sender_id") if data.get("sender_id") is not None else cur["sender_id"]).strip(),
                target_mode,
                json.dumps(target_groups),
                json.dumps(target_client_ids),
                include_cc,
                (
                    data.get("scheduled_date")
                    if data.get("scheduled_date") is not None
                    else cur["scheduled_date"]
                ).strip(),
                recurrence,
                delivery_mode,
                (
                    data.get("attachment_path")
                    if data.get("attachment_path") is not None
                    else cur["attachment_path"]
                ).strip(),
                (
                    data.get("attachment_name")
                    if data.get("attachment_name") is not None
                    else cur["attachment_name"]
                ).strip(),
                (
                    data.get("custom_subject")
                    if data.get("custom_subject") is not None
                    else cur["custom_subject"]
                ).strip(),
                data.get("custom_body") if data.get("custom_body") is not None else cur["custom_body"],
                status,
                (
                    data.get("snoozed_until")
                    if data.get("snoozed_until") is not None
                    else cur["snoozed_until"]
                ).strip(),
                (data.get("last_run_at") if data.get("last_run_at") is not None else cur["last_run_at"]).strip(),
                campaign_id,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM wish_campaigns WHERE id = ?", (campaign_id,)).fetchone()
        return _deserialize_campaign(row)
    finally:
        conn.close()


def delete_campaign(campaign_id: str) -> bool:
    db.trigger_continuous_backup()
    conn = db.get_conn()
    try:
        cursor = conn.execute("DELETE FROM wish_campaigns WHERE id = ?", (campaign_id,))
        conn.commit()
        return cursor.rowcount > 0
    finally:
        conn.close()


# --- Milestone Rules (Birthdays / Anniversaries) ---


def get_milestone_rules() -> list[dict]:
    conn = db.get_conn()
    try:
        rows = conn.execute("SELECT * FROM wish_milestone_rules ORDER BY label ASC").fetchall()
        return [_deserialize_rule(row) for row in rows]
    finally:
        conn.close()


def get_milestone_rule(rule_id: str) -> dict | None:
    conn = db.get_conn()
    try:
        row = conn.execute("SELECT * FROM wish_milestone_rules WHERE id = ?", (rule_id,)).fetchone()
        return _deserialize_rule(row) if row else None
    finally:
        conn.close()


def update_milestone_rule(rule_id: str, data: dict) -> dict | None:
    db.trigger_continuous_backup()
    conn = db.get_conn()
    try:
        existing = conn.execute("SELECT * FROM wish_milestone_rules WHERE id = ?", (rule_id,)).fetchone()
        if not existing:
            return None
        cur = _deserialize_rule(existing)
        delivery_mode = (
            data.get("delivery_mode") if data.get("delivery_mode") is not None else cur["delivery_mode"]
        ).strip().lower()
        if delivery_mode not in {"prompt", "auto"}:
            delivery_mode = cur["delivery_mode"]

        conn.execute(
            "UPDATE wish_milestone_rules SET label=?, enabled=?, template_id=?, sender_id=?, "
            "include_cc=?, delivery_mode=?, snoozed_until=?, last_run_at=? WHERE id=?",
            (
                (data.get("label") if data.get("label") is not None else cur["label"]).strip(),
                1 if (data.get("enabled") if data.get("enabled") is not None else cur["enabled"]) else 0,
                (data.get("template_id") if data.get("template_id") is not None else cur["template_id"]).strip(),
                (data.get("sender_id") if data.get("sender_id") is not None else cur["sender_id"]).strip(),
                1 if (data.get("include_cc") if data.get("include_cc") is not None else cur["include_cc"]) else 0,
                delivery_mode,
                (
                    data.get("snoozed_until")
                    if data.get("snoozed_until") is not None
                    else cur["snoozed_until"]
                ).strip(),
                (data.get("last_run_at") if data.get("last_run_at") is not None else cur["last_run_at"]).strip(),
                rule_id,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM wish_milestone_rules WHERE id = ?", (rule_id,)).fetchone()
        return _deserialize_rule(row)
    finally:
        conn.close()


# --- Wish Logs (Idempotency & Daily Cap) ---


def get_sent_client_ids(source_type: str, source_id: str, send_year: int) -> set[str]:
    conn = db.get_conn()
    try:
        rows = conn.execute(
            "SELECT client_id FROM wish_logs "
            "WHERE source_type = ? AND source_id = ? AND send_year = ? AND status = 'sent'",
            (source_type, source_id, int(send_year)),
        ).fetchall()
        return {row["client_id"] for row in rows}
    finally:
        conn.close()


def record_wish_log(
    source_type: str,
    source_id: str,
    client_id: str,
    client_name: str,
    recipient_email: str,
    cc_email: str,
    sender_email: str,
    occasion: str,
    send_year: int,
    status: str,
    error_message: str = "",
):
    conn = db.get_conn()
    try:
        conn.execute(
            """INSERT INTO wish_logs
               (id, source_type, source_id, client_id, client_name, recipient_email, cc_email,
                sender_email, occasion, send_year, status, error_message, sent_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(source_type, source_id, client_id, send_year) DO UPDATE SET
                   client_name=excluded.client_name,
                   recipient_email=excluded.recipient_email,
                   cc_email=excluded.cc_email,
                   sender_email=excluded.sender_email,
                   occasion=excluded.occasion,
                   status=excluded.status,
                   error_message=excluded.error_message,
                   sent_at=excluded.sent_at""",
            (
                str(uuid.uuid4())[:12],
                source_type,
                source_id,
                client_id,
                client_name,
                recipient_email,
                cc_email,
                sender_email,
                occasion,
                int(send_year),
                status,
                error_message,
                datetime.now().isoformat(),
            ),
        )
        conn.commit()
    finally:
        conn.close()


def get_wish_logs(limit: int = 200, source_type: str | None = None) -> list[dict]:
    conn = db.get_conn()
    try:
        if source_type and source_type != "all":
            rows = conn.execute(
                "SELECT * FROM wish_logs WHERE source_type = ? ORDER BY sent_at DESC LIMIT ?",
                (source_type, limit),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM wish_logs ORDER BY sent_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [dict(row) for row in rows]
    finally:
        conn.close()


def get_daily_sent_count(sender_email: str, day_str: str) -> int:
    conn = db.get_conn()
    try:
        row = conn.execute(
            "SELECT COUNT(*) FROM wish_logs "
            "WHERE LOWER(sender_email) = LOWER(?) AND status = 'sent' AND sent_at LIKE ?",
            (sender_email.strip(), f"{day_str}%"),
        ).fetchone()
        return int(row[0] or 0) if row else 0
    finally:
        conn.close()


# --- Recipient Resolution & Date Matching ---


def date_matches_day(raw_date: str, target_day: date) -> bool:
    """Returns True if a stored YYYY-MM-DD or MM-DD matches target_day's month/day.
    Also matches Feb 29 dates on Feb 28 in non-leap years."""
    val = (raw_date or "").strip()
    if not val:
        return False
    parts = val.replace("/", "-").split("-")
    month, day = None, None
    if len(parts) == 3 and all(p.isdigit() for p in parts):
        if len(parts[0]) == 4:
            month, day = int(parts[1]), int(parts[2])
        elif len(parts[2]) == 4:
            day, month = int(parts[0]), int(parts[1])
    elif len(parts) == 2 and all(p.isdigit() for p in parts):
        month, day = int(parts[0]), int(parts[1])
    if month is None or day is None:
        return False
    if month == target_day.month and day == target_day.day:
        return True
    if (
        month == 2
        and day == 29
        and not calendar.isleap(target_day.year)
        and target_day.month == 2
        and target_day.day == 28
    ):
        return True
    return False


def parse_scheduled_date(raw_date: str, ref_year: int, leap_fallback: bool = False) -> date | None:
    val = (raw_date or "").strip()
    if not val:
        return None
    parts = val.replace("/", "-").split("-")
    try:
        if len(parts) == 3 and all(p.isdigit() for p in parts):
            return date(int(parts[0]), int(parts[1]), int(parts[2]))
        if len(parts) == 2 and all(p.isdigit() for p in parts):
            month, day = int(parts[0]), int(parts[1])
            if leap_fallback and month == 2 and day == 29 and not calendar.isleap(ref_year):
                return date(ref_year, 2, 28)
            return date(ref_year, month, day)
    except ValueError:
        return None
    return None


def resolve_recipients(
    target_mode: str = "all",
    target_groups: list[str] | None = None,
    target_client_ids: list[str] | None = None,
    include_cc: bool = False,
    already_sent_ids: set[str] | None = None,
) -> tuple[list[dict], list[dict]]:
    """Resolves eligible clients and skipped reasons for a wish send."""
    all_clients = clients_repo.get_all_clients()
    groups_norm = {g.strip().lower() for g in (target_groups or []) if g and g.strip()}
    ids_set = {i.strip() for i in (target_client_ids or []) if i and i.strip()}
    sent_set = already_sent_ids or set()

    if target_mode == "groups":
        pool = [c for c in all_clients if (c.get("group_of") or "").strip().lower() in groups_norm]
    elif target_mode == "clients":
        pool = [c for c in all_clients if c.get("id") in ids_set]
    else:
        pool = all_clients

    eligible = []
    skipped = []
    seen_emails = set()

    for c in pool:
        cid = c.get("id", "")
        cname = c.get("name", "")
        email = (c.get("email") or "").strip()
        email_l = email.lower()

        if cid in sent_set:
            skipped.append({"id": cid, "name": cname, "email": email, "reason": "already_sent"})
            continue
        if int(c.get("wishes_opt_out") or 0) == 1:
            skipped.append({"id": cid, "name": cname, "email": email, "reason": "opted_out"})
            continue
        if not email or "@" not in email:
            skipped.append({"id": cid, "name": cname, "email": email, "reason": "missing_email"})
            continue
        if email_l in seen_emails:
            skipped.append({"id": cid, "name": cname, "email": email, "reason": "duplicate_email"})
            continue

        seen_emails.add(email_l)
        cc_val = (c.get("cc") or "").strip() if include_cc else ""
        eligible.append(
            {
                "id": cid,
                "name": cname,
                "email": email,
                "cc": cc_val,
                "group_of": (c.get("group_of") or "").strip(),
                "birthday": (c.get("birthday") or "").strip(),
                "anniversary": (c.get("anniversary") or "").strip(),
            }
        )

    return eligible, skipped
