# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
test_settings_and_backup.py — Unit tests for settings repository, JSON export/import validation,
and 3-tier SQLite backup/restore.
"""

import config
import db
from repositories import clients, settings


def test_settings_crud_and_patch():
    initial = settings.get_settings()
    assert initial["company_name"] == config.DEFAULT_SETTINGS["company_name"]

    patched = settings.patch_settings({"company_name": "Updated Co", "studio_enable_highlight": True})
    assert patched["company_name"] == "Updated Co"
    assert patched["studio_enable_highlight"] is True
    assert "senders" in patched

    settings.save_setting("window_state", {"width": 1200, "height": 800, "x": 10, "y": 20})
    assert settings.get_setting("window_state")["width"] == 1200


def test_export_and_validate_import_data():
    clients.add_client({"name": "Exported Client", "email": "exp@example.com", "group_of": "G1"})
    exported = db.export_tables(["settings", "clients"])

    assert exported["_meta"]["app"] == "EzBill"
    assert len(exported["clients"]) == 1

    valid, msg, tables = db.validate_import_data(exported)
    assert valid is True
    assert set(tables) == {"settings", "clients"}

    # Reject non-EzBill / legacy app identifiers
    bad_app = {**exported, "_meta": {"app": "LegacyOtherApp"}}
    valid, msg, _ = db.validate_import_data(bad_app)
    assert valid is False
    assert "Unrecognized backup source" in msg

    # Reject missing _meta
    valid, _, _ = db.validate_import_data({"clients": []})
    assert valid is False

    # Reject missing required columns
    bad_cols = {
        "_meta": {"app": "EzBill"},
        "clients": [{"email": "only@email.com"}],
    }
    valid, msg, _ = db.validate_import_data(bad_cols)
    assert valid is False
    assert "missing required columns" in msg


def test_validate_import_data_checks_all_rows():
    # rows[0] valid, rows[1] missing required 'name'
    mixed_rows = {
        "_meta": {"app": "EzBill"},
        "clients": [
            {"id": "c1", "name": "Valid Client"},
            {"id": "c2", "email": "missing_name@example.com"},
        ],
    }
    valid, msg, tables = db.validate_import_data(mixed_rows)
    assert valid is False
    assert tables == []
    assert "row 1" in msg
    assert "name" in msg

    # rows[0] valid, rows[1] wrong type
    non_dict_row = {
        "_meta": {"app": "EzBill"},
        "settings": [
            {"key": "app_config", "value": "{}"},
            "not-a-dict",
        ],
    }
    valid, msg, _ = db.validate_import_data(non_dict_row)
    assert valid is False
    assert "row 1" in msg


def test_import_strategies_and_three_tier_backups():
    c1 = clients.add_client({"name": "Original One", "email": "one@example.com"})
    exported = db.export_tables(["clients"])

    # Trigger interval backup and verify backups metadata
    db.trigger_interval_backup()
    backups = db.get_available_backups()
    by_type = {b["type"]: b for b in backups}
    assert by_type["continuous"]["exists"] is True
    assert by_type["interval"]["exists"] is True

    # Mutate DB, then import with append_skip and append_update and overwrite
    clients.add_client({"name": "Extra Two", "email": "two@example.com"})
    assert len(clients.get_all_clients()) == 2

    # append_skip keeps both
    exported_modified = {
        "_meta": {"app": "EzBill"},
        "clients": [{"id": c1["id"], "name": "Renamed One", "email": "one@example.com"}],
    }
    ok, _, _ = db.import_tables(exported_modified, strategy="append_skip")
    assert ok is True
    all_c = {c["id"]: c for c in clients.get_all_clients()}
    assert all_c[c1["id"]]["name"] == "Original One"
    assert len(all_c) == 2

    # append_update updates existing
    ok, _, _ = db.import_tables(exported_modified, strategy="append_update")
    assert ok is True
    all_c = {c["id"]: c for c in clients.get_all_clients()}
    assert all_c[c1["id"]]["name"] == "Renamed One"
    assert len(all_c) == 2

    # overwrite replaces table
    ok, _, _ = db.import_tables(exported, strategy="overwrite")
    assert ok is True
    all_c = clients.get_all_clients()
    assert len(all_c) == 1
    assert all_c[0]["name"] == "Original One"

    # pre_import backup was created and can be restored
    ok, msg = db.restore_backup("pre_import")
    assert ok is True
    assert len(clients.get_all_clients()) == 2

    # restore continuous / interval
    ok, _ = db.restore_backup("interval")
    assert ok is True
    assert len(clients.get_all_clients()) == 1
