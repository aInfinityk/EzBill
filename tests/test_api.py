# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
test_api.py — FastAPI TestClient integration tests across all REST endpoints.
"""

import json
from pathlib import Path

import pymupdf

import config
from repositories import history


def _build_pdf_bytes(buyer: str, invoice: str) -> bytes:
    doc = pymupdf.open()
    try:
        page = doc.new_page()
        page.insert_text((40, 60), "Buyer", fontsize=11)
        page.insert_text((40, 80), buyer, fontsize=11)
        page.insert_text((300, 60), f"Invoice No. {invoice}", fontsize=11)
        page.insert_text((40, 500), "Remarks:", fontsize=10)
        page.insert_text((40, 520), "Sample note", fontsize=10)
        page.insert_text((40, 550), "Company's PAN : AAAAA0000A", fontsize=10)
        return doc.tobytes()
    finally:
        doc.close()


def test_health_and_settings_endpoints(client, tmp_path):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok", "version": config.APP_VERSION}

    res = client.get("/api/settings")
    assert res.status_code == 200
    assert "senders" in res.json()

    res = client.patch("/api/settings", json={"save_path": str(tmp_path), "company_name": "TestBiz"})
    assert res.status_code == 200
    assert res.json()["settings"]["company_name"] == "TestBiz"

    updated_payload = res.json()["settings"]
    updated_payload["company_name"] = "PostedBiz"
    res = client.post("/api/settings", json=updated_payload)
    assert res.status_code == 200
    assert client.get("/api/settings").json()["company_name"] == "PostedBiz"


def test_registry_and_csv_import_endpoints(client):
    res = client.post(
        "/api/registry",
        json={"name": "API Client", "email": "api@corp.com", "group_of": "East"},
    )
    assert res.status_code == 200
    cid = res.json()["data"][0]["id"]

    res = client.get("/api/registry")
    assert res.status_code == 200
    assert len(res.json()) == 1

    res = client.put(f"/api/registry/{cid}", json={"phone": "555-0199"})
    assert res.status_code == 200
    assert res.json()["data"]["phone"] == "555-0199"

    csv_data = b"Name,Email,Group\nNew CSV,csv@corp.com,East\n"
    res = client.post(
        "/api/registry/import-csv/analyze",
        files={"file": ("clients.csv", csv_data, "text/csv")},
    )
    assert res.status_code == 200
    assert res.json()["records"][0]["status"] == "valid"

    res = client.post(
        "/api/registry/import-csv/execute",
        json={"create": [{"name": "New CSV", "email": "csv@corp.com", "group_of": "East"}], "update": []},
    )
    assert res.status_code == 200
    assert res.json()["added"] == 1

    res = client.get("/api/recipient-suggestions", params={"email": "api@corp.com"})
    assert res.status_code == 200
    assert any(s["email"] == "csv@corp.com" for s in res.json()["associated"])

    res = client.delete(f"/api/registry/{cid}")
    assert res.status_code == 200
    assert client.delete(f"/api/registry/{cid}").status_code == 404


def test_database_export_import_revert_and_history_endpoints(client, tmp_path):
    client.patch("/api/settings", json={"save_path": str(tmp_path)})
    client.post("/api/registry", json={"name": "DB Client", "email": "db@example.com"})
    history.log_dispatch("t1", "s@x.com", "DB Client", "db@example.com", "", "Standard", "a.pdf", "success")

    res = client.get("/api/history")
    assert res.status_code == 200
    assert len(res.json()) == 1

    res = client.post("/api/database/export", json={"tables": "clients,settings"})
    assert res.status_code == 200
    saved_json = Path(res.json()["saved_path"])
    assert saved_json.exists()

    # Reject invalid app backup
    bad_payload = json.dumps({"_meta": {"app": "UnknownApp"}, "clients": []}).encode("utf-8")
    res = client.post(
        "/api/database/import",
        files={"file": ("bad.json", bad_payload, "application/json")},
        data={"strategy": "overwrite"},
    )
    assert res.status_code == 400

    # Valid import + revert
    res = client.post(
        "/api/database/import",
        files={"file": ("backup.json", saved_json.read_bytes(), "application/json")},
        data={"strategy": "overwrite"},
    )
    assert res.status_code == 200

    res = client.get("/api/database/backups")
    assert res.status_code == 200
    assert any(b["type"] == "pre_import" and b["exists"] for b in res.json())

    res = client.post("/api/database/revert", json={"backup_type": "pre_import"})
    assert res.status_code == 200


def test_pdf_endpoints(client, tmp_path):
    pdf_bytes = _build_pdf_bytes("OMEGA INDUSTRIES", "26-27/777")

    res = client.post(
        "/api/analyze-pdf",
        files={"file": ("inv.pdf", pdf_bytes, "application/pdf")},
    )
    assert res.status_code == 200
    assert res.json()["suggested_name"] == "OMEGA INDUSTRIES"

    out_dir = tmp_path / "studio_out"
    out_dir.mkdir()
    res = client.post(
        "/api/process-pdf",
        files=[("files", ("inv.pdf", pdf_bytes, "application/pdf"))],
        data={
            "enable_rename": "true",
            "enable_highlight": "true",
            "highlight_color": "#FFFF99",
            "output_path": str(out_dir),
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "success"
    assert body["file_count"] == 1
    assert Path(body["saved_path"]).exists()


def test_process_pdf_corrupt_cleans_temp_dir(client, tmp_path):
    res = client.post(
        "/api/process-pdf",
        files=[("files", ("corrupt.pdf", b"NOT_A_PDF", "application/pdf"))],
        data={
            "enable_rename": "true",
            "enable_highlight": "false",
            "output_path": str(tmp_path),
        },
    )
    assert res.status_code == 400
    assert list(Path(config.TEMP_DIR).glob("studio_*")) == []


def test_import_database_rejects_invalid_strategy(client):
    payload = json.dumps(
        {
            "_meta": {"app": "EzBill"},
            "clients": [{"id": "c1", "name": "Test"}],
        }
    ).encode("utf-8")
    res = client.post(
        "/api/database/import",
        files={"file": ("backup.json", payload, "application/json")},
        data={"strategy": "drop_everything"},
    )
    assert res.status_code == 400
    assert "Unknown import strategy" in res.json()["detail"]
    assert not Path(config.PRE_IMPORT_BACKUP_PATH).exists()
