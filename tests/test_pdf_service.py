# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
test_pdf_service.py — Unit and integration tests for pure-PyMuPDF PDF splitting,
smart naming, and Remarks Highlighter.
"""

import io
import shutil
import zipfile
from pathlib import Path

import pymupdf
import pytest

from services import pdf_service

REPO_TEMP_DIR = Path(__file__).resolve().parent.parent / "backend" / "temp"
SAMPLE_PDFS = [
    REPO_TEMP_DIR / "bill.pdf",
    REPO_TEMP_DIR / "bills.pdf",
    REPO_TEMP_DIR / "gst bills.pdf",
    REPO_TEMP_DIR / "gstbills.pdf",
    REPO_TEMP_DIR / "test bills.pdf",
]
SAMPLES_PRESENT = all(p.exists() for p in SAMPLE_PDFS)


def _create_synthetic_tally_pdf(path: Path, pages: list[dict]) -> Path:
    """Creates a synthetic Tally-format multi-page PDF with left Remarks and right Bank columns."""
    doc = pymupdf.open()
    try:
        for spec in pages:
            page = doc.new_page(width=595, height=842)
            page.insert_text((40, 50), "Tax Invoice", fontsize=12)
            page.insert_text((40, 80), "Buyer", fontsize=10)
            page.insert_text((40, 96), spec["buyer"], fontsize=10)
            page.insert_text((40, 120), "Buyer's Order No.  ORD-999", fontsize=9)
            if spec.get("inline_invoice"):
                page.insert_text((320, 80), f"Invoice No. {spec['invoice']}", fontsize=10)
            else:
                page.insert_text((320, 80), "Invoice No.", fontsize=10)
                page.insert_text((320, 96), spec["invoice"], fontsize=10)

            # Left column: Remarks block bounded by Remarks: and Company's PAN
            page.insert_text((40, 600), "Remarks:", fontsize=10)
            page.insert_text((40, 620), spec.get("remarks", "Payment due within 15 days"), fontsize=10)
            page.insert_text((40, 650), "Company's PAN : AAAAA0000A", fontsize=10)

            # Right column: Company's Bank (must never be highlighted!)
            page.insert_text((330, 600), "Company's Bank Details", fontsize=10)
            page.insert_text((330, 620), "Bank Name : HDFC Bank Ltd", fontsize=10)
            page.insert_text((330, 640), "A/c No : 1234567890", fontsize=10)
        doc.save(str(path))
    finally:
        doc.close()
    return path


def test_extract_name_from_pdf_variants(tmp_path):
    pdf_path = _create_synthetic_tally_pdf(
        tmp_path / "sample.pdf",
        [{"buyer": "ACME LOGISTICS PVT LTD", "invoice": "26-27/001", "inline_invoice": True}],
    )
    raw_bytes = pdf_path.read_bytes()

    assert pdf_service.extract_name_from_pdf(str(pdf_path)) == "ACME LOGISTICS PVT LTD"
    assert pdf_service.extract_name_from_pdf(raw_bytes) == "ACME LOGISTICS PVT LTD"

    buf = io.BytesIO(raw_bytes)
    buf.seek(10)  # Verify seek(0) resets non-zero stream cursor
    assert pdf_service.extract_name_from_pdf(buf) == "ACME LOGISTICS PVT LTD"


def test_highlight_remarks_bounds_and_no_tmp_leak(tmp_path):
    pdf_path = _create_synthetic_tally_pdf(
        tmp_path / "highlight.pdf",
        [{"buyer": "ALPHA TRADERS", "invoice": "26-27/010"}],
    )

    pdf_service.highlight_remarks_in_pdf(str(pdf_path), "#FFFF99")
    assert not (tmp_path / "highlight.pdf.tmp").exists()

    doc = pymupdf.open(str(pdf_path))
    try:
        page = doc[0]
        annots = list(page.annots() or [])
        assert len(annots) >= 1
        remarks_rect = page.search_for("Remarks:")[0]
        pan_rect = page.search_for("Company's PAN")[0]
        bank_rect = page.search_for("Company's Bank")[0]

        for annot in annots:
            rect = annot.rect
            assert rect.y0 >= remarks_rect.y1 - 3
            assert rect.y1 <= pan_rect.y0 + 3
            assert rect.x1 <= bank_rect.x0 + 2
    finally:
        doc.close()


def test_process_pdfs_split_smart_naming_and_dedup(tmp_path):
    pdf_path = _create_synthetic_tally_pdf(
        tmp_path / "batch.pdf",
        [
            {"buyer": "ALPHA TRADERS", "invoice": "26-27/001", "inline_invoice": True},
            {"buyer": "ALPHA TRADERS", "invoice": "26-27/001", "inline_invoice": False},
            {"buyer": "BETA CORP", "invoice": "26-27/002", "inline_invoice": False},
        ],
    )
    out_dir = tmp_path / "out"
    save_dir = tmp_path / "zips"
    out_dir.mkdir()
    save_dir.mkdir()

    result = pdf_service.process_pdfs(
        saved_files=[str(pdf_path)],
        process_dir=str(out_dir),
        rename=True,
        highlight=True,
        highlight_color="#FFFF99",
        output_path=str(save_dir),
        settings={},
    )

    assert result["status"] == "success"
    assert result["file_count"] == 3
    zip_path = Path(result["saved_path"])
    assert zip_path.exists()

    with zipfile.ZipFile(zip_path, "r") as zf:
        names = sorted(zf.namelist())
    assert names == [
        "ALPHA TRADERS - 26-27-001.pdf",
        "ALPHA TRADERS - 26-27-001_2.pdf",
        "BETA CORP - 26-27-002.pdf",
    ]


def test_process_pdfs_case_insensitive_dedup(tmp_path):
    pdf_path = _create_synthetic_tally_pdf(
        tmp_path / "case_collision.pdf",
        [
            {"buyer": "Dileep Kumar Tiwari", "invoice": "26-27/376", "inline_invoice": True},
            {"buyer": "DILEEP KUMAR TIWARI", "invoice": "26-27/376", "inline_invoice": True},
        ],
    )
    out_dir = tmp_path / "case_out"
    save_dir = tmp_path / "case_zips"
    out_dir.mkdir()
    save_dir.mkdir()

    result = pdf_service.process_pdfs(
        saved_files=[str(pdf_path)],
        process_dir=str(out_dir),
        rename=True,
        highlight=False,
        highlight_color="#FFFF99",
        output_path=str(save_dir),
        settings={},
    )

    assert result["file_count"] == 2
    with zipfile.ZipFile(result["saved_path"], "r") as zf:
        names = sorted(zf.namelist())
    assert names == [
        "DILEEP KUMAR TIWARI - 26-27-376_2.pdf",
        "Dileep Kumar Tiwari - 26-27-376.pdf",
    ]


def test_corrupt_pdf_no_file_handle_leak(tmp_path):
    inputs_dir = tmp_path / "corrupt_inputs"
    out_dir = tmp_path / "corrupt_out"
    save_dir = tmp_path / "corrupt_zips"
    inputs_dir.mkdir()
    out_dir.mkdir()
    save_dir.mkdir()

    corrupt_path = inputs_dir / "broken.pdf"
    corrupt_path.write_bytes(b"NOT_A_VALID_PDF_STREAM")

    assert pdf_service.extract_name_from_pdf(str(corrupt_path)) is None
    pdf_service.highlight_remarks_in_pdf(str(corrupt_path), "#FFFF99")
    assert not (inputs_dir / "broken.pdf.tmp").exists()

    with pytest.raises(pymupdf.FileDataError):
        pdf_service.process_pdfs(
            saved_files=[str(corrupt_path)],
            process_dir=str(out_dir),
            rename=True,
            highlight=False,
            highlight_color="#FFFF99",
            output_path=str(save_dir),
            settings={},
        )

    shutil.rmtree(inputs_dir, ignore_errors=False)
    assert not inputs_dir.exists()


@pytest.mark.skipif(not SAMPLES_PRESENT, reason="Local sample PDFs not present in backend/temp/")
def test_local_sample_pdfs_integration(tmp_path):
    bill_copy = tmp_path / "bill.pdf"
    shutil.copy2(REPO_TEMP_DIR / "bill.pdf", bill_copy)
    assert pdf_service.extract_name_from_pdf(str(bill_copy)) == "ICM LOGISTICS PVT LTD"

    multi_copy = tmp_path / "test_bills.pdf"
    shutil.copy2(REPO_TEMP_DIR / "test bills.pdf", multi_copy)

    out_dir = tmp_path / "sample_out"
    zip_dir = tmp_path / "sample_zips"
    out_dir.mkdir()
    zip_dir.mkdir()

    result = pdf_service.process_pdfs(
        saved_files=[str(bill_copy), str(multi_copy)],
        process_dir=str(out_dir),
        rename=True,
        highlight=True,
        highlight_color="#FFFF99",
        output_path=str(zip_dir),
        settings={},
    )
    assert result["status"] == "success"
    assert result["file_count"] == 21
    assert Path(result["saved_path"]).exists()
