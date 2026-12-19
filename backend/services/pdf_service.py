# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
services/pdf_service.py — Pure PyMuPDF PDF analysis, splitting, smart naming,
and Remarks Highlighter for EzBill Document Studio.
"""

import io
import os
import shutil
from datetime import datetime

import pymupdf

from repositories.settings import get_settings


def hex_to_rgb_float(hex_color: str) -> tuple[float, float, float]:
    """Convert hex color string (e.g. '#FFFF99') to float tuple (0-1 range)."""
    hex_color = (hex_color or "").lstrip("#")
    if len(hex_color) != 6:
        return (1.0, 1.0, 0.6)
    try:
        r = int(hex_color[0:2], 16) / 255.0
        g = int(hex_color[2:4], 16) / 255.0
        b = int(hex_color[4:6], 16) / 255.0
        return (r, g, b)
    except ValueError:
        return (1.0, 1.0, 0.6)


def highlight_remarks_in_pdf(pdf_path: str, color_hex: str = "#FFFF99") -> None:
    """
    Highlights the remarks block (between 'Remarks:' and 'Company's PAN',
    constrained to the left-side bill column) with a given color.
    Operates in-place on the PDF with safe temp-file replacement and zero leaked handles.
    """
    temp_out = pdf_path + ".tmp"
    doc = None
    saved = False
    try:
        highlight_color = hex_to_rgb_float(color_hex)
        with open(pdf_path, "rb") as f:
            raw_bytes = f.read()
        doc = pymupdf.open(stream=raw_bytes, filetype="pdf")

        for page in doc:
            remarks_instances = page.search_for("Remarks:")
            pan_instances = page.search_for("Company's PAN")

            if remarks_instances and pan_instances:
                remarks_rect = remarks_instances[0]
                pan_rect = pan_instances[0]

                start_y = remarks_rect.y1
                end_y = pan_rect.y0

                words = page.get_text("words")

                bank_instances = page.search_for("Company's Bank")
                if bank_instances:
                    x_boundary = bank_instances[0].x0 - 2
                else:
                    x_boundary = remarks_rect.x0 + (page.rect.width - remarks_rect.x0) / 2

                lines: dict[int, list[pymupdf.Rect]] = {}
                for word in words:
                    x0, y0, x1, y1, _text, _, _, _ = word
                    if y0 >= start_y - 2 and y1 <= end_y + 2 and x0 < x_boundary:
                        line_key = round((y0 + y1) / 2 / 5) * 5
                        if line_key not in lines:
                            lines[line_key] = []
                        lines[line_key].append(pymupdf.Rect(x0, y0, x1, y1))

                for rects in lines.values():
                    if not rects:
                        continue
                    x0 = min(r.x0 for r in rects)
                    y0 = min(r.y0 for r in rects)
                    x1 = max(r.x1 for r in rects)
                    y1 = max(r.y1 for r in rects)

                    line_rect = pymupdf.Rect(x0, y0, x1, y1)
                    annot = page.add_highlight_annot(line_rect)
                    annot.set_colors(stroke=highlight_color)
                    annot.update()

        doc.save(temp_out, garbage=4, deflate=True)
        saved = True
    except Exception as e:
        print(f"[Highlight Error] Failed to highlight remarks: {e}")
    finally:
        if doc is not None:
            doc.close()

    if saved and os.path.exists(temp_out):
        try:
            shutil.move(temp_out, pdf_path)
        except Exception as e:
            print(f"[Highlight Error] Failed to replace highlighted PDF: {e}")
            if os.path.exists(temp_out):
                try:
                    os.remove(temp_out)
                except OSError:
                    pass
    elif os.path.exists(temp_out):
        try:
            os.remove(temp_out)
        except OSError:
            pass


def extract_name_from_pdf(pdf_source: bytes | io.BytesIO | str | os.PathLike) -> str | None:
    """
    Attempts to find the recipient's name from a Tally-exported PDF.
    Logic: Search for 'Buyer' (ignoring 'Buyer's Order') and take the first valid line
    within the next 1..3 lines excluding 'Invoice No', 'GSTIN', and 'Consignee'.
    """
    doc = None
    try:
        if isinstance(pdf_source, io.BytesIO):
            pdf_source.seek(0)
            doc = pymupdf.open(stream=pdf_source.read(), filetype="pdf")
        elif isinstance(pdf_source, (bytes, bytearray)):
            doc = pymupdf.open(stream=bytes(pdf_source), filetype="pdf")
        else:
            with open(pdf_source, "rb") as f:
                raw_bytes = f.read()
            doc = pymupdf.open(stream=raw_bytes, filetype="pdf")

        if len(doc) == 0:
            return None

        text = doc[0].get_text("text")
        if not text:
            return None

        lines = text.split("\n")
        for i, line in enumerate(lines):
            if "Buyer" in line and "Buyer's Order" not in line:
                for offset in range(1, 4):
                    if i + offset < len(lines):
                        candidate = lines[i + offset].strip()
                        if (
                            candidate
                            and "Invoice No" not in candidate
                            and "GSTIN" not in candidate
                            and "Consignee" not in candidate
                        ):
                            return candidate
        return None
    except Exception:
        return None
    finally:
        if doc is not None:
            doc.close()


def process_pdfs(
    saved_files: list[str],
    process_dir: str,
    rename: bool,
    highlight: bool,
    highlight_color: str,
    output_path: str,
    settings: dict | None = None,
) -> dict:
    """Splits, optionally smart-renames (`BuyerName - InvoiceNo.pdf`), and optionally
    highlights remarks on uploaded PDFs, returning a ZIP archive inside the resolved output path."""
    used_names: set[str] = set()
    used_counts: dict[str, int] = {}
    file_count = 0

    for file_path in saved_files:
        if highlight:
            highlight_remarks_in_pdf(file_path, highlight_color)

        base_filename = os.path.splitext(os.path.basename(file_path))[0]
        with open(file_path, "rb") as f:
            raw_bytes = f.read()
        src_doc = pymupdf.open(stream=raw_bytes, filetype="pdf")
        try:
            page_count = len(src_doc)
            is_single_page = page_count == 1

            for i in range(page_count):
                page = src_doc[i]
                page_text = page.get_text("text")
                extracted_name = None
                extracted_invoice = None

                if page_text and rename:
                    page_lines = page_text.split("\n")
                    for idx, line in enumerate(page_lines):
                        if (
                            "Buyer" in line
                            and "Buyer's Order" not in line
                            and idx + 1 < len(page_lines)
                            and not extracted_name
                        ):
                            candidate = page_lines[idx + 1].strip()
                            candidate = "".join(
                                c for c in candidate if c.isalnum() or c in (" ", "-", "_")
                            ).strip()
                            if candidate and "Invoice" not in candidate and "GSTIN" not in candidate:
                                extracted_name = candidate

                        if "Invoice No." in line and not extracted_invoice:
                            parts = line.split("Invoice No.")
                            if len(parts) > 1:
                                inv_num = parts[1].strip().split()[0] if parts[1].strip() else None
                                if inv_num:
                                    extracted_invoice = "".join(
                                        c for c in inv_num if c.isalnum() or c in ("-", "/")
                                    ).strip()
                            if not extracted_invoice and idx + 1 < len(page_lines):
                                next_line = page_lines[idx + 1].strip()
                                inv_num = next_line.split()[0] if next_line else None
                                if inv_num:
                                    extracted_invoice = "".join(
                                        c for c in inv_num if c.isalnum() or c in ("-", "/")
                                    ).strip()

                    if extracted_invoice:
                        extracted_invoice = extracted_invoice.replace("/", "-")

                if extracted_name:
                    if extracted_invoice:
                        filename_base = f"{extracted_name} - {extracted_invoice}"
                    else:
                        filename_base = extracted_name
                elif is_single_page:
                    filename_base = base_filename
                else:
                    filename_base = f"{base_filename}_page_{i + 1:03d}"

                filename_base = "".join(
                    c for c in filename_base if c.isalnum() or c in (" ", "-", "_", ".")
                ).strip()
                if not filename_base:
                    filename_base = (
                        base_filename if is_single_page else f"{base_filename}_page_{i + 1:03d}"
                    )

                base_key = filename_base.lower()
                if base_key in used_names:
                    counter = used_counts.get(base_key, 1) + 1
                    while f"{filename_base}_{counter}".lower() in used_names:
                        counter += 1
                    candidate = f"{filename_base}_{counter}"
                    used_counts[base_key] = counter
                else:
                    candidate = filename_base
                    used_counts[base_key] = 1
                used_names.add(candidate.lower())
                output_filename = f"{candidate}.pdf"

                out_path = os.path.join(process_dir, output_filename)
                out_doc = pymupdf.open()
                try:
                    out_doc.insert_pdf(src_doc, from_page=i, to_page=i)
                    out_doc.save(out_path)
                finally:
                    out_doc.close()
                file_count += 1
        finally:
            src_doc.close()

    resolved_settings = settings if settings is not None else (get_settings() or {})
    save_path = (
        output_path.strip()
        if (output_path or "").strip()
        else (resolved_settings.get("studio_output_path") or "").strip()
    )
    if not save_path or not os.path.isdir(save_path):
        save_path = (resolved_settings.get("save_path") or "").strip()
    if not save_path or not os.path.isdir(save_path):
        save_path = os.path.join(os.path.expanduser("~"), "Downloads")

    os.makedirs(save_path, exist_ok=True)
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    archive_base = os.path.join(save_path, f"processed_bills_{timestamp}")
    shutil.make_archive(base_name=archive_base, format="zip", root_dir=process_dir)
    return {"status": "success", "saved_path": archive_base + ".zip", "file_count": file_count}
