# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
conftest.py — Shared pytest fixtures ensuring complete DB & temp-dir isolation.
"""

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = str(Path(__file__).resolve().parent.parent / "backend")
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

import config  # noqa: E402
import db  # noqa: E402
import main  # noqa: E402


@pytest.fixture(autouse=True)
def isolated_env(tmp_path, monkeypatch):
    """Isolates SQLite DB, backups, and TEMP_DIR per test using tmp_path."""
    monkeypatch.setattr(config, "BASE_DIR", str(tmp_path))
    monkeypatch.setattr(config, "DB_PATH", str(tmp_path / "app_data.db"))
    monkeypatch.setattr(config, "CONTINUOUS_BACKUP_PATH", str(tmp_path / "app_data_continuous.db"))
    monkeypatch.setattr(config, "PRE_IMPORT_BACKUP_PATH", str(tmp_path / "app_data_pre_import.db"))
    monkeypatch.setattr(config, "INTERVAL_BACKUP_PATH", str(tmp_path / "app_data_interval.db"))
    monkeypatch.setattr(config, "TEMP_DIR", str(tmp_path / "temp"))
    monkeypatch.setattr(config, "WISH_ASSETS_DIR", str(tmp_path / "wish_assets"))

    db._db_initialized = False
    db.init_db(force=True)
    yield tmp_path


@pytest.fixture()
def client():
    """FastAPI TestClient with lifespan active against the isolated test environment."""
    with TestClient(main.app) as test_client:
        yield test_client
