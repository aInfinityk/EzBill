# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
test_wishes.py — Unit and API tests for Client Wishes, Milestone Rules,
categorized History, schema migrations, idempotency, and backup round-trips.
"""

import json
import sqlite3
from datetime import date, datetime, timedelta

import pytest

import config
import db
from repositories import clients as clients_repo
from repositories import history as history_repo
from repositories import settings as settings_repo
from repositories import wishes as wishes_repo
from services import smtp_service, wish_service


@pytest.fixture(autouse=True)
def reset_wish_service_state():
    with wish_service._cancel_lock:
        wish_service._cancelled_tasks.clear()
        wish_service._active_tasks.clear()
        wish_service._active_sources.clear()
    wish_service._notified_keys.clear()
    yield
    with wish_service._cancel_lock:
        wish_service._cancelled_tasks.clear()
        wish_service._active_tasks.clear()
        wish_service._active_sources.clear()
    wish_service._notified_keys.clear()


def _seed_sender(company: str = "Rajani & Co.", email: str = "sender@example.com") -> dict:
    sender = {
        "id": "sender_test",
        "email": email,
        "app_password": "dummy-app-password",
        "company_name": company,
    }
    settings_repo.patch_settings(
        {
            "senders": [sender],
            "company_name": company,
            "wishes_enabled": True,
            "wishes_always_prompt_scheduled": True,
            "wishes_send_hour": 0,
            "wishes_grace_days": 1,
            "wishes_batch_delay_seconds": 0,
            "wishes_daily_cap": 100,
            "wishes_include_cc_default": False,
        }
    )
    return sender


def test_seeded_defaults_and_legacy_db_migration(tmp_path, monkeypatch):
    # Default init seeds 6 templates and 2 milestone rules
    assert len(wishes_repo.get_templates()) == 6
    rules = wishes_repo.get_milestone_rules()
    assert {r["occasion_type"] for r in rules} == {"birthday", "anniversary"}
    assert all(not r["enabled"] for r in rules)

    # Simulate pre-wishes legacy SQLite schema lacking new columns/tables
    legacy_db = tmp_path / "legacy.db"
    conn = sqlite3.connect(str(legacy_db))
    conn.executescript(
        """
        CREATE TABLE clients (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            email TEXT DEFAULT '',
            cc TEXT DEFAULT '',
            phone TEXT DEFAULT '',
            added_at TEXT DEFAULT CURRENT_TIMESTAMP
        );
        INSERT INTO clients (id, name, email) VALUES ('c1', 'Legacy Co', 'legacy@corp.com');
        CREATE TABLE dispatch_history (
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
        INSERT INTO dispatch_history (id, recipient_email, status) VALUES ('h1', 'legacy@corp.com', 'success');
        """
    )
    conn.commit()
    conn.close()

    monkeypatch.setattr(config, "DB_PATH", str(legacy_db))
    db._db_initialized = False
    db.init_db(force=True)

    migrated_client = clients_repo.get_all_clients()[0]
    assert migrated_client["group_of"] == ""
    assert migrated_client["birthday"] == ""
    assert migrated_client["anniversary"] == ""
    assert migrated_client["wishes_opt_out"] == 0

    migrated_hist = history_repo.get_history(category="invoice")
    assert len(migrated_hist) == 1
    assert migrated_hist[0]["id"] == "h1"


def test_client_dates_csv_aliases_and_recipient_resolution():
    clients_repo.add_client(
        {
            "name": "Dup Email",
            "email": "ALPHA@corp.com",
            "group_of": "GroupA",
        }
    )
    c1 = clients_repo.add_client(
        {
            "name": "Alpha Ltd",
            "email": "alpha@corp.com",
            "cc": "cc1@corp.com",
            "group_of": "GroupA",
            "birthday": "15/08/1990",
            "anniversary": "02-29",
        }
    )
    clients_repo.add_client(
        {
            "name": "Opted Out",
            "email": "optout@corp.com",
            "group_of": "GroupA",
            "wishes_opt_out": True,
        }
    )
    clients_repo.add_client({"name": "No Email", "email": "", "group_of": "GroupA"})
    clients_repo.add_client({"name": "Other Group", "email": "other@corp.com", "group_of": "GroupB"})

    assert c1["birthday"] == "1990-08-15"
    assert c1["anniversary"] == "02-29"
    # Feb 29 falls back to Feb 28 in non-leap years
    assert wishes_repo.date_matches_day("02-29", date(2026, 2, 28)) is True
    assert wishes_repo.date_matches_day("02-29", date(2024, 2, 29)) is True
    assert wishes_repo.date_matches_day("1990-08-15", date(2026, 8, 15)) is True

    # CSV import aliases
    csv_bytes = (
        b"Name,Email,Group,DOB,Incorporation Date,No Wishes\n"
        b"Beta Co,beta@corp.com,GroupB,05/12/1988,01-04,yes\n"
    )
    parsed = clients_repo.analyze_csv(csv_bytes)
    assert parsed[0]["birthday"] == "1988-12-05"
    assert parsed[0]["anniversary"] == "01-04"
    assert parsed[0]["wishes_opt_out"] == 1

    eligible, skipped = wishes_repo.resolve_recipients(
        target_mode="groups",
        target_groups=["groupa"],
        include_cc=True,
    )
    assert len(eligible) == 1
    assert eligible[0]["email"].lower() == "alpha@corp.com"
    reasons = {s["reason"] for s in skipped}
    assert reasons == {"duplicate_email", "opted_out", "missing_email"}

    eligible_cc, _ = wishes_repo.resolve_recipients(
        target_mode="clients",
        target_client_ids=[c1["id"]],
        include_cc=True,
    )
    assert eligible_cc[0]["cc"] == "cc1@corp.com"

    eligible_no_cc, _ = wishes_repo.resolve_recipients(
        target_mode="clients",
        target_client_ids=[c1["id"]],
        include_cc=False,
    )
    assert eligible_no_cc[0]["cc"] == ""


def test_render_wish_text_preserves_unknown_placeholders():
    rendered = wish_service.render_wish_text(
        "Hi {name} from {company} ({year}) — {custom_tag}",
        {"name": "Asha", "company": "Rajani & Co.", "year": "2026"},
    )
    assert rendered == "Hi Asha from Rajani & Co. (2026) — {custom_tag}"


def test_due_items_master_prompt_grace_window_and_milestones():
    _seed_sender()
    today = date.today()
    today_mm_dd = f"{today.month:02d}-{today.day:02d}"
    clients_repo.add_client(
        {
            "name": "Birthday Client",
            "email": "bday@corp.com",
            "birthday": f"1992-{today_mm_dd}",
        }
    )

    cmp_auto = wishes_repo.create_campaign(
        {
            "title": "Diwali Auto",
            "occasion": "Diwali",
            "template_id": "tpl_diwali",
            "sender_id": "sender_test",
            "target_mode": "all",
            "scheduled_date": today.isoformat(),
            "delivery_mode": "auto",
            "status": "scheduled",
        }
    )
    wishes_repo.create_campaign(
        {
            "title": "Overdue Auto",
            "occasion": "Old Event",
            "template_id": "tpl_new_year",
            "sender_id": "sender_test",
            "target_mode": "all",
            "scheduled_date": (today - timedelta(days=5)).isoformat(),
            "delivery_mode": "auto",
            "status": "scheduled",
        }
    )
    wishes_repo.update_milestone_rule(
        "rule_birthday",
        {"enabled": True, "sender_id": "sender_test", "delivery_mode": "auto"},
    )

    now = datetime(today.year, today.month, today.day, 12, 0)
    # Master prompt toggle ON forces prompt on ALL auto items
    settings_prompt = settings_repo.get_settings()
    due_prompt = {d["source_id"]: d for d in wish_service.get_due_items(settings_prompt, now=now)}
    assert due_prompt[cmp_auto["id"]]["will_auto_send"] is False
    assert due_prompt["rule_birthday"]["will_auto_send"] is False

    # Master prompt toggle OFF lets due-today auto items fire, but blocks overdue-past-grace
    settings_repo.patch_settings({"wishes_always_prompt_scheduled": False, "wishes_grace_days": 1})
    settings_auto = settings_repo.get_settings()
    due_auto = {d["source_id"]: d for d in wish_service.get_due_items(settings_auto, now=now)}
    assert due_auto[cmp_auto["id"]]["will_auto_send"] is True
    assert due_auto["rule_birthday"]["will_auto_send"] is True
    overdue_item = next(d for d in due_auto.values() if d["title"] == "Overdue Auto")
    assert overdue_item["within_grace"] is False
    assert overdue_item["will_auto_send"] is False

    # Snooze hides campaign until snoozed_until date
    wishes_repo.update_campaign(
        cmp_auto["id"], {"snoozed_until": (today + timedelta(days=2)).isoformat()}
    )
    due_snoozed = wish_service.get_due_items(settings_auto, now=now)
    assert all(d["source_id"] != cmp_auto["id"] for d in due_snoozed)


def test_execute_wish_batch_idempotency_cap_retry_and_history(monkeypatch):
    _seed_sender()
    c1 = clients_repo.add_client({"name": "One", "email": "one@corp.com"})
    c2 = clients_repo.add_client({"name": "Two", "email": "two@corp.com"})
    c3 = clients_repo.add_client({"name": "Three", "email": "three@corp.com"})

    sent_log: list[str] = []
    fail_for: set[str] = {"two@corp.com"}

    def fake_send(**kwargs):
        to_addr = kwargs["receiver_email"]
        if to_addr in fail_for:
            raise RuntimeError("Temp SMTP hiccup")
        sent_log.append(to_addr)

    monkeypatch.setattr(smtp_service, "send_pooled_email", fake_send)

    cmp = wishes_repo.create_campaign(
        {
            "title": "New Year Blast",
            "occasion": "New Year",
            "template_id": "tpl_new_year",
            "sender_id": "sender_test",
            "target_mode": "clients",
            "target_client_ids": [c1["id"], c2["id"], c3["id"]],
            "scheduled_date": date.today().isoformat(),
            "recurrence": "none",
            "status": "scheduled",
        }
    )

    payload = {
        "source_type": "campaign",
        "source_id": cmp["id"],
        "title": cmp["title"],
        "occasion": cmp["occasion"],
        "template_id": cmp["template_id"],
        "sender_id": "sender_test",
        "target_mode": "clients",
        "target_client_ids": [c1["id"], c2["id"], c3["id"]],
    }
    settings_data = settings_repo.get_settings()

    # First pass: c1 & c3 succeed, c2 fails -> campaign stays scheduled for retry
    wish_service.execute_wish_batch("task-1", payload, settings_data)
    assert set(sent_log) == {"one@corp.com", "three@corp.com"}
    assert wishes_repo.get_campaign(cmp["id"])["status"] == "scheduled"

    # Retry: c2 now succeeds; c1 & c3 are skipped idempotently -> campaign completes
    fail_for.clear()
    wish_service.execute_wish_batch("task-2", payload, settings_data)
    assert sent_log.count("one@corp.com") == 1
    assert sent_log.count("three@corp.com") == 1
    assert sent_log.count("two@corp.com") == 1
    assert wishes_repo.get_campaign(cmp["id"])["status"] == "completed"

    # Daily cap stops new batch cleanly
    settings_repo.patch_settings({"wishes_daily_cap": 3})
    c4 = clients_repo.add_client({"name": "Four", "email": "four@corp.com"})
    wish_service.execute_wish_batch(
        "task-3",
        {
            "source_type": "quick",
            "title": "Extra",
            "occasion": "Extra",
            "template_id": "tpl_holi",
            "sender_id": "sender_test",
            "target_mode": "clients",
            "target_client_ids": [c4["id"]],
        },
        settings_repo.get_settings(),
    )
    assert "four@corp.com" not in sent_log

    # Categorized history counts include wishes cleanly alongside invoices
    history_repo.log_dispatch("inv-1", "s@x.com", "Inv", "inv@corp.com", "", "Std", "a.pdf", "success")
    counts = history_repo.get_history_counts()
    assert counts["invoice"] == 1
    assert counts["wish"] == 4  # 3 succeeded + 1 initial failure logged
    assert counts["all"] == 5


def test_wishes_api_lifecycle_and_backup_compatibility(client, tmp_path, monkeypatch):
    _seed_sender()
    c1 = clients_repo.add_client({"name": "API Wish Client", "email": "wish@corp.com"})
    monkeypatch.setattr(smtp_service, "send_pooled_email", lambda **kwargs: None)

    # Templates CRUD
    res = client.post(
        "/api/wishes/templates",
        json={"name": "Pongal", "occasion_type": "festival", "subject": "Hi {name}", "body": "Happy Pongal!"},
    )
    assert res.status_code == 200
    tpl_id = res.json()["data"]["id"]
    assert client.put(f"/api/wishes/templates/{tpl_id}", json={"subject": "Happy Pongal, {name}"}).status_code == 200

    # Campaigns CRUD + invalid date guard
    bad = client.post(
        "/api/wishes/campaigns",
        json={"title": "Bad Date", "scheduled_date": "2026-99-99"},
    )
    assert bad.status_code == 400

    cmp_res = client.post(
        "/api/wishes/campaigns",
        json={
            "title": "API Festival",
            "occasion": "Pongal",
            "template_id": tpl_id,
            "sender_id": "sender_test",
            "target_mode": "clients",
            "target_client_ids": [c1["id"]],
            "scheduled_date": date.today().isoformat(),
        },
    )
    assert cmp_res.status_code == 200
    cmp_id = cmp_res.json()["data"]["id"]

    # Due + snooze
    due_res = client.get("/api/wishes/due")
    assert due_res.status_code == 200
    assert due_res.json()["count"] == 1

    snooze_res = client.post(
        "/api/wishes/due/snooze",
        json={"source_type": "campaign", "source_id": cmp_id, "days": 2},
    )
    assert snooze_res.status_code == 200
    assert client.get("/api/wishes/due").json()["count"] == 0

    # Preview & Send Now
    prev_res = client.post(
        "/api/wishes/preview",
        json={"source_type": "campaign", "source_id": cmp_id},
    )
    assert prev_res.status_code == 200
    assert prev_res.json()["eligible_count"] == 1
    assert "API Wish Client" in prev_res.json()["sample_subject"]

    send_res = client.post(
        "/api/wishes/send-now",
        json={"source_type": "campaign", "source_id": cmp_id},
    )
    assert send_res.status_code == 200
    assert client.get("/api/wishes/logs").json()[0]["status"] == "sent"

    # Categorized History endpoints
    assert client.get("/api/history", params={"category": "wish"}).status_code == 200
    assert client.get("/api/history/counts").json()["wish"] == 1

    # Attachment upload validation
    bad_att = client.post(
        "/api/wishes/attachments",
        files={"file": ("script.exe", b"nope", "application/octet-stream")},
    )
    assert bad_att.status_code == 400
    ok_att = client.post(
        "/api/wishes/attachments",
        files={"file": ("card.png", b"\x89PNG\r\n\x1a\n", "image/png")},
    )
    assert ok_att.status_code == 200
    assert ok_att.json()["attachment_name"] == "card.png"

    # Cleanup template & campaign
    assert client.delete(f"/api/wishes/campaigns/{cmp_id}").status_code == 200
    assert client.delete(f"/api/wishes/templates/{tpl_id}").status_code == 200

    # Backward-compatible JSON backup import missing new columns
    older_backup = {
        "_meta": {"app": "EzBill", "version": "3.0"},
        "clients": [{"id": "old1", "name": "Old Client", "email": "old@corp.com"}],
        "dispatch_history": [{"id": "oldh1", "recipient_email": "old@corp.com", "status": "success"}],
    }
    backup_file = tmp_path / "EzBill_Backup_old.json"
    backup_file.write_text(json.dumps(older_backup), encoding="utf-8")
    imp_res = client.post(
        "/api/database/import",
        files={"file": (backup_file.name, backup_file.read_bytes(), "application/json")},
        data={"strategy": "append_update"},
    )
    assert imp_res.status_code == 200
    old_c = next(c for c in clients_repo.get_all_clients() if c["id"] == "old1")
    assert old_c["wishes_opt_out"] == 0
    assert old_c["birthday"] == ""
    old_h = next(h for h in history_repo.get_history(category="invoice") if h["id"] == "oldh1")
    assert old_h["category"] == "invoice"
