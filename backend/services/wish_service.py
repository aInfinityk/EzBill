# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
services/wish_service.py — Template rendering, dry-run preview, due-item evaluation,
rate-limited batch dispatch, cooperative cancellation, and scheduler tick logic.
"""

import os
import random
import threading
import time
import uuid
from collections.abc import Callable
from datetime import date, datetime

from repositories import clients as clients_repo
from repositories import history as history_repo
from repositories import settings as settings_repo
from repositories import wishes as wishes_repo
from services import smtp_service

_cancel_lock = threading.Lock()
_cancelled_tasks: set[str] = set()
_active_tasks: set[str] = set()
_active_sources: set[tuple[str, str]] = set()
_notified_keys: set[str] = set()


class _SafeFormatDict(dict):
    def __missing__(self, key):
        return "{" + key + "}"


def render_wish_text(template_str: str, context: dict) -> str:
    """Safely substitutes {name}, {company}, {group}, {occasion}, {year} without raising KeyError."""
    if not template_str:
        return ""
    return template_str.format_map(_SafeFormatDict(context))


def request_cancel(task_id: str) -> bool:
    """Signals a running wish batch to stop gracefully after the current email."""
    with _cancel_lock:
        if task_id in _active_tasks:
            _cancelled_tasks.add(task_id)
            return True
        return False


def _is_cancelled(task_id: str) -> bool:
    with _cancel_lock:
        return task_id in _cancelled_tasks


def try_acquire_source(source_type: str, source_id: str) -> bool:
    """Atomically reserves a campaign or milestone source to prevent concurrent dispatch."""
    stype = (source_type or "").strip().lower()
    sid = (source_id or "").strip()
    if stype in {"campaign", "milestone"} and sid:
        with _cancel_lock:
            key = (stype, sid)
            if key in _active_sources:
                return False
            _active_sources.add(key)
            return True
    return True


def release_source(source_type: str, source_id: str) -> None:
    """Releases a previously acquired campaign or milestone source."""
    stype = (source_type or "").strip().lower()
    sid = (source_id or "").strip()
    if stype in {"campaign", "milestone"} and sid:
        with _cancel_lock:
            _active_sources.discard((stype, sid))


def _safe_year_date(month: int, day: int, year: int) -> date:
    """Returns date(year, month, day), mapping Feb 29 to Feb 28 in non-leap years."""
    try:
        return date(year, month, day)
    except ValueError:
        if month == 2 and day == 29:
            return date(year, 2, 28)
        raise


def _resolve_sender(sender_id: str, settings_data: dict) -> dict | None:
    senders = settings_data.get("senders", []) if settings_data else []
    if sender_id:
        match = next((s for s in senders if s.get("id") == sender_id), None)
        if match:
            return match
    return None


def _resolve_message_parts(payload: dict, template: dict | None = None) -> tuple[str, str, str, str]:
    """Returns (subject, body, attachment_path, attachment_name)."""
    subject = (payload.get("custom_subject") or "").strip() or (
        (template.get("subject") if template else "") or ""
    ).strip()
    body = payload.get("custom_body") or ((template.get("body") if template else "") or "")
    attachment_path = (payload.get("attachment_path") or "").strip() or (
        (template.get("attachment_path") if template else "") or ""
    ).strip()
    attachment_name = (payload.get("attachment_name") or "").strip() or (
        (template.get("attachment_name") if template else "") or ""
    ).strip()
    if attachment_path and not attachment_name:
        attachment_name = os.path.basename(attachment_path)
    return subject, body, attachment_path, attachment_name


def _get_milestone_recipients(
    occasion_type: str,
    target_day: date,
    include_cc: bool,
    already_sent_ids: set[str],
) -> tuple[list[dict], list[dict]]:
    """Resolves eligible and skipped clients matching a birthday or anniversary on target_day."""
    all_clients = clients_repo.get_all_clients()
    field = "birthday" if occasion_type == "birthday" else "anniversary"
    matched_ids = [
        c["id"]
        for c in all_clients
        if wishes_repo.date_matches_day(c.get(field) or "", target_day)
    ]
    if not matched_ids:
        return [], []
    return wishes_repo.resolve_recipients(
        target_mode="clients",
        target_client_ids=matched_ids,
        include_cc=include_cc,
        already_sent_ids=already_sent_ids,
    )


def preview_wish(payload: dict, settings_data: dict) -> dict:
    """Computes a dry-run preview without sending any emails."""
    now = datetime.now()
    today = now.date()
    source_type = (payload.get("source_type") or "quick").strip().lower()
    source_id = (payload.get("source_id") or "").strip()
    occasion = (payload.get("occasion") or payload.get("title") or "Greetings").strip()
    template = wishes_repo.get_template(payload.get("template_id") or "")
    sender = _resolve_sender(payload.get("sender_id") or "", settings_data)
    include_cc = bool(payload.get("include_cc", settings_data.get("wishes_include_cc_default", False)))
    subject_tpl, body_tpl, attachment_path, attachment_name = _resolve_message_parts(payload, template)

    if source_type == "milestone":
        occasion_type = (payload.get("occasion_type") or "birthday").strip().lower()
        sent_ids = wishes_repo.get_sent_client_ids("milestone", source_id, today.year) if source_id else set()
        eligible, skipped = _get_milestone_recipients(occasion_type, today, include_cc, sent_ids)
    else:
        target_mode = (payload.get("target_mode") or "all").strip().lower()
        target_groups = payload.get("target_groups") or []
        target_client_ids = payload.get("target_client_ids") or []
        sent_ids = (
            wishes_repo.get_sent_client_ids(source_type, source_id, today.year)
            if source_id and source_type == "campaign"
            else set()
        )
        eligible, skipped = wishes_repo.resolve_recipients(
            target_mode=target_mode,
            target_groups=target_groups,
            target_client_ids=target_client_ids,
            include_cc=include_cc,
            already_sent_ids=sent_ids,
        )

    skip_counts: dict[str, int] = {}
    for item in skipped:
        reason = item.get("reason", "other")
        skip_counts[reason] = skip_counts.get(reason, 0) + 1

    company_name = (
        sender.get("company_name") if sender else None
    ) or settings_data.get("company_name", "EzBill")
    sample_client = eligible[0] if eligible else {"name": "Valued Client", "group_of": "Client Group"}
    sample_ctx = {
        "name": sample_client.get("name") or "Valued Client",
        "company": company_name,
        "group": sample_client.get("group_of") or "",
        "occasion": occasion,
        "year": str(today.year),
    }

    daily_cap = max(1, int(settings_data.get("wishes_daily_cap", 150) or 150))
    sent_today = (
        wishes_repo.get_daily_sent_count(sender["email"], today.isoformat()) if sender else 0
    )
    remaining_cap = max(0, daily_cap - sent_today)

    return {
        "eligible_count": len(eligible),
        "eligible": eligible[:200],
        "skipped_count": len(skipped),
        "skip_counts": skip_counts,
        "skipped": skipped[:100],
        "daily_cap": daily_cap,
        "sent_today": sent_today,
        "remaining_cap": remaining_cap,
        "sender_valid": bool(sender),
        "sender_email": sender.get("email", "") if sender else "",
        "company_name": company_name,
        "sample_subject": render_wish_text(subject_tpl, sample_ctx),
        "sample_body": render_wish_text(body_tpl, sample_ctx),
        "attachment_name": attachment_name if (attachment_path and os.path.exists(attachment_path)) else "",
        "attachment_missing": bool(attachment_path and not os.path.exists(attachment_path)),
    }


def get_due_items(settings_data: dict, now: datetime | None = None) -> list[dict]:
    """Evaluates all scheduled campaigns and milestone rules due today or within grace window."""
    if not settings_data.get("wishes_enabled", True):
        return []
    now = now or datetime.now()
    today = now.date()
    today_iso = today.isoformat()
    always_prompt = bool(settings_data.get("wishes_always_prompt_scheduled", True))
    send_hour = int(settings_data.get("wishes_send_hour", 10) or 0)
    grace_days = max(0, int(settings_data.get("wishes_grace_days", 1) or 0))
    due: list[dict] = []

    # 1. Scheduled campaigns
    for cmp in wishes_repo.get_campaigns():
        if cmp.get("status") != "scheduled":
            continue
        if cmp.get("snoozed_until") and cmp["snoozed_until"] > today_iso:
            continue
        raw_date = cmp.get("scheduled_date") or ""
        if not raw_date:
            continue
        if cmp.get("recurrence") == "yearly":
            parsed = wishes_repo.parse_scheduled_date(raw_date, today.year, leap_fallback=True)
            sched_date = _safe_year_date(parsed.month, parsed.day, today.year) if parsed else None
        else:
            sched_date = wishes_repo.parse_scheduled_date(raw_date, today.year)
        if not sched_date:
            continue

        days_overdue = (today - sched_date).days
        if days_overdue < 0:
            continue

        sent_ids = wishes_repo.get_sent_client_ids("campaign", cmp["id"], today.year)
        eligible, _ = wishes_repo.resolve_recipients(
            target_mode=cmp.get("target_mode", "all"),
            target_groups=cmp.get("target_groups", []),
            target_client_ids=cmp.get("target_client_ids", []),
            include_cc=bool(cmp.get("include_cc", False)),
            already_sent_ids=sent_ids,
        )
        if not eligible:
            continue

        sender = _resolve_sender(cmp.get("sender_id", ""), settings_data)
        within_grace = days_overdue <= grace_days
        will_auto = (
            not always_prompt
            and cmp.get("delivery_mode") == "auto"
            and within_grace
            and now.hour >= send_hour
            and bool(sender)
        )
        due.append(
            {
                "key": f"campaign:{cmp['id']}:{today_iso}",
                "source_type": "campaign",
                "source_id": cmp["id"],
                "title": cmp["title"],
                "occasion": cmp.get("occasion") or cmp["title"],
                "occasion_type": "campaign",
                "scheduled_date": sched_date.isoformat(),
                "days_overdue": days_overdue,
                "within_grace": within_grace,
                "delivery_mode": cmp.get("delivery_mode", "prompt"),
                "will_auto_send": will_auto,
                "sender_id": cmp.get("sender_id", ""),
                "sender_email": sender.get("email", "") if sender else "",
                "template_id": cmp.get("template_id", ""),
                "include_cc": bool(cmp.get("include_cc", False)),
                "eligible_count": len(eligible),
                "target_mode": cmp.get("target_mode", "all"),
                "target_groups": cmp.get("target_groups", []),
                "target_client_ids": cmp.get("target_client_ids", []),
                "custom_subject": cmp.get("custom_subject", ""),
                "custom_body": cmp.get("custom_body", ""),
                "attachment_path": cmp.get("attachment_path", ""),
                "attachment_name": cmp.get("attachment_name", ""),
            }
        )

    # 2. Personal Milestone rules (Birthdays / Anniversaries)
    for rule in wishes_repo.get_milestone_rules():
        if not rule.get("enabled"):
            continue
        if rule.get("snoozed_until") and rule["snoozed_until"] > today_iso:
            continue
        sent_ids = wishes_repo.get_sent_client_ids("milestone", rule["id"], today.year)
        eligible, _ = _get_milestone_recipients(
            rule["occasion_type"],
            today,
            bool(rule.get("include_cc", False)),
            sent_ids,
        )
        if not eligible:
            continue
        sender = _resolve_sender(rule.get("sender_id", ""), settings_data)
        will_auto = (
            not always_prompt
            and rule.get("delivery_mode") == "auto"
            and now.hour >= send_hour
            and bool(sender)
        )
        due.append(
            {
                "key": f"milestone:{rule['id']}:{today_iso}",
                "source_type": "milestone",
                "source_id": rule["id"],
                "title": rule["label"],
                "occasion": "Happy Birthday" if rule["occasion_type"] == "birthday" else "Happy Anniversary",
                "occasion_type": rule["occasion_type"],
                "scheduled_date": today_iso,
                "days_overdue": 0,
                "within_grace": True,
                "delivery_mode": rule.get("delivery_mode", "prompt"),
                "will_auto_send": will_auto,
                "sender_id": rule.get("sender_id", ""),
                "sender_email": sender.get("email", "") if sender else "",
                "template_id": rule.get("template_id", ""),
                "include_cc": bool(rule.get("include_cc", False)),
                "eligible_count": len(eligible),
                "target_mode": "clients",
                "target_groups": [],
                "target_client_ids": [c["id"] for c in eligible],
                "custom_subject": "",
                "custom_body": "",
                "attachment_path": "",
                "attachment_name": "",
            }
        )

    return due


def execute_wish_batch(
    task_id: str,
    payload: dict,
    settings_data: dict,
    emit_status: Callable[[str, int, str], None] | None = None,
    _source_preacquired: bool = False,
) -> None:
    """Sends a batch of wishes sequentially with pacing, daily caps, idempotency, and cancellation."""
    emit = emit_status or (lambda tid, p, m: print(f"[Wish:{tid}] {p}% - {m}"))

    now = datetime.now()
    today = now.date()
    today_iso = today.isoformat()
    source_type = (payload.get("source_type") or "quick").strip().lower()
    raw_source_id = (payload.get("source_id") or "").strip()
    source_id = raw_source_id or f"quick_{task_id[:8]}"
    occasion = (payload.get("occasion") or payload.get("title") or "Greetings").strip()
    history_category = "milestone" if source_type == "milestone" else "wish"
    label = (payload.get("title") or occasion).strip()

    acquired = _source_preacquired
    if not acquired:
        acquired = try_acquire_source(source_type, raw_source_id)
        if not acquired:
            emit(task_id, -1, "This campaign or milestone is already dispatching.")
            return

    with _cancel_lock:
        _active_tasks.add(task_id)

    try:
        sender = _resolve_sender(payload.get("sender_id") or "", settings_data)
        if not sender:
            emit(task_id, -1, "Error: Sender profile not found.")
            return

        company_name = sender.get("company_name") or settings_data.get("company_name", "EzBill")
        template = wishes_repo.get_template(payload.get("template_id") or "")
        subject_tpl, body_tpl, attachment_path, attachment_name = _resolve_message_parts(payload, template)
        if not subject_tpl:
            subject_tpl = f"{occasion} — {company_name}"
        if not body_tpl:
            emit(task_id, -1, "Error: Wish message body is empty.")
            return

        attachments = [attachment_path] if (attachment_path and os.path.exists(attachment_path)) else []
        logged_attachment_name = attachment_name if attachments else ""
        include_cc = bool(payload.get("include_cc", settings_data.get("wishes_include_cc_default", False)))

        if source_type == "milestone":
            occasion_type = (payload.get("occasion_type") or "birthday").strip().lower()
            sent_ids = wishes_repo.get_sent_client_ids("milestone", source_id, today.year)
            eligible, _ = _get_milestone_recipients(occasion_type, today, include_cc, sent_ids)
        elif source_type == "campaign":
            sent_ids = wishes_repo.get_sent_client_ids("campaign", source_id, today.year)
            eligible, _ = wishes_repo.resolve_recipients(
                target_mode=(payload.get("target_mode") or "all").strip().lower(),
                target_groups=payload.get("target_groups") or [],
                target_client_ids=payload.get("target_client_ids") or [],
                include_cc=include_cc,
                already_sent_ids=sent_ids,
            )
        else:
            eligible, _ = wishes_repo.resolve_recipients(
                target_mode=(payload.get("target_mode") or "all").strip().lower(),
                target_groups=payload.get("target_groups") or [],
                target_client_ids=payload.get("target_client_ids") or [],
                include_cc=include_cc,
                already_sent_ids=None,
            )

        total = len(eligible)
        if total == 0:
            emit(task_id, 100, "No eligible recipients remaining.")
            return

        delay_sec = max(0.0, float(settings_data.get("wishes_batch_delay_seconds", 3) or 0))
        daily_cap = max(1, int(settings_data.get("wishes_daily_cap", 150) or 150))
        sent_today = wishes_repo.get_daily_sent_count(sender["email"], today_iso)
        remaining_cap = max(0, daily_cap - sent_today)

        sent_ok = 0
        failed = 0
        skipped_cap = 0
        cancelled = False

        for idx, client in enumerate(eligible):
            if _is_cancelled(task_id):
                cancelled = True
                emit(task_id, -1, f"Cancelled ({sent_ok} sent).")
                break

            if remaining_cap <= 0:
                skipped_cap = total - idx
                emit(
                    task_id,
                    100,
                    f"Daily cap ({daily_cap}) reached — sent {sent_ok}, {skipped_cap} deferred.",
                )
                break

            pct = max(5, min(95, int(((idx + 0.2) / total) * 100)))
            emit(task_id, pct, f"Sending wish {idx + 1}/{total}: {client['name']}...")

            ctx = {
                "name": client.get("name") or "Valued Client",
                "company": company_name,
                "group": client.get("group_of") or "",
                "occasion": occasion,
                "year": str(today.year),
            }
            subj = render_wish_text(subject_tpl, ctx)
            body = render_wish_text(body_tpl, ctx)

            try:
                smtp_service.send_pooled_email(
                    sender=sender,
                    company_name=company_name,
                    receiver_email=client["email"],
                    cc_email=client.get("cc", ""),
                    subject=subj,
                    body=body,
                    attachments=attachments,
                )
                sent_ok += 1
                remaining_cap -= 1
                wishes_repo.record_wish_log(
                    source_type=source_type,
                    source_id=source_id,
                    client_id=client["id"],
                    client_name=client["name"],
                    recipient_email=client["email"],
                    cc_email=client.get("cc", ""),
                    sender_email=sender["email"],
                    occasion=label,
                    send_year=today.year,
                    status="sent",
                )
                history_repo.log_dispatch(
                    task_id=task_id,
                    sender_email=sender["email"],
                    recipient_name=client["name"],
                    recipient_email=client["email"],
                    cc_email=client.get("cc", ""),
                    template_name=f"[{occasion}] {template['name']}" if template else label,
                    file_names=logged_attachment_name,
                    status="success",
                    category=history_category,
                )
            except Exception as err:
                failed += 1
                err_msg = str(err)
                wishes_repo.record_wish_log(
                    source_type=source_type,
                    source_id=source_id,
                    client_id=client["id"],
                    client_name=client["name"],
                    recipient_email=client["email"],
                    cc_email=client.get("cc", ""),
                    sender_email=sender["email"],
                    occasion=label,
                    send_year=today.year,
                    status="failed",
                    error_message=err_msg,
                )
                history_repo.log_dispatch(
                    task_id=task_id,
                    sender_email=sender["email"],
                    recipient_name=client["name"],
                    recipient_email=client["email"],
                    cc_email=client.get("cc", ""),
                    template_name=f"[{occasion}] {template['name']}" if template else label,
                    file_names=logged_attachment_name,
                    status="failed",
                    error_message=err_msg,
                    category=history_category,
                )

            if idx < total - 1 and delay_sec > 0 and not _is_cancelled(task_id):
                sleep_dur = delay_sec + random.uniform(0.0, min(0.8, delay_sec * 0.25))
                time.sleep(sleep_dur)

        # Update campaign / milestone timestamps
        run_iso = datetime.now().isoformat()
        if source_type == "campaign":
            cmp = wishes_repo.get_campaign(source_id)
            if cmp:
                updates = {"last_run_at": run_iso, "snoozed_until": ""}
                if (
                    cmp.get("recurrence") == "none"
                    and not cancelled
                    and skipped_cap == 0
                    and failed == 0
                ):
                    updates["status"] = "completed"
                wishes_repo.update_campaign(source_id, updates)
        elif source_type == "milestone":
            wishes_repo.update_milestone_rule(source_id, {"last_run_at": run_iso, "snoozed_until": ""})

        if not cancelled and skipped_cap == 0:
            if failed == 0:
                emit(task_id, 100, f"Sent {sent_ok}/{total} wishes!")
            else:
                emit(task_id, 100 if sent_ok > 0 else -1, f"Done: {sent_ok} sent, {failed} failed.")
    except Exception as exc:
        emit(task_id, -1, f"Error: {exc}")
    finally:
        if acquired:
            release_source(source_type, raw_source_id)
        with _cancel_lock:
            _active_tasks.discard(task_id)
            _cancelled_tasks.discard(task_id)


def run_scheduler_tick(emit_status: Callable[[str, int, str], None] | None = None) -> None:
    """Checks due wishes and either notifies the user or auto-sends eligible auto rules."""
    settings_data = settings_repo.get_settings() or {}
    due_items = get_due_items(settings_data)
    for item in due_items:
        key = item["key"]
        if item["will_auto_send"]:
            auto_key = f"auto:{key}"
            if auto_key in _notified_keys:
                continue
            if not try_acquire_source(item["source_type"], item["source_id"]):
                continue
            _notified_keys.add(auto_key)
            task_id = str(uuid.uuid4())
            try:
                smtp_service.show_info_notification(
                    "EzBill — Sending Scheduled Wishes",
                    f"{item['title']}: sending to {item['eligible_count']} client(s).",
                )
                execute_wish_batch(
                    task_id,
                    item,
                    settings_data,
                    emit_status=emit_status,
                    _source_preacquired=True,
                )
            except Exception:
                release_source(item["source_type"], item["source_id"])
                raise
        else:
            prompt_key = f"prompt:{key}"
            if prompt_key not in _notified_keys:
                _notified_keys.add(prompt_key)
                smtp_service.show_info_notification(
                    "EzBill — Wishes Due",
                    f"{item['title']}: ready for {item['eligible_count']} client(s). Open Wishes to review & send.",
                )
