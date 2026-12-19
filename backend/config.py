# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
config.py — Centralized paths, constants, and default configuration for EzBill.
"""

import os
import sys


def get_app_dir() -> str:
    """Returns the writable directory for app data (settings, DB, logs)."""
    if getattr(sys, "frozen", False):
        app_data = os.path.join(os.environ.get("APPDATA", os.path.expanduser("~")), "EzBill")
        os.makedirs(app_data, exist_ok=True)
        return app_data
    return os.path.dirname(os.path.abspath(__file__))


def get_resource_path(relative_path: str) -> str:
    """Get absolute path to a bundled resource — works for dev and PyInstaller bundle."""
    base_path = getattr(sys, "_MEIPASS", None)
    if not base_path:
        base_path = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base_path, relative_path)


BASE_DIR = get_app_dir()
DB_PATH = os.path.join(BASE_DIR, "app_data.db")
TEMP_DIR = os.path.join(BASE_DIR, "temp")

CONTINUOUS_BACKUP_PATH = os.path.join(BASE_DIR, "app_data_continuous.db")
PRE_IMPORT_BACKUP_PATH = os.path.join(BASE_DIR, "app_data_pre_import.db")
INTERVAL_BACKUP_PATH = os.path.join(BASE_DIR, "app_data_interval.db")

DEFAULT_SETTINGS = {
    "senders": [
        {
            "id": "sender1",
            "email": "your.email@gmail.com",
            "app_password": "xxxx xxxx xxxx xxxx",
            "company_name": "RAJANI & CO.",
        }
    ],
    "master_bill_types": [
        {
            "id": "Standard",
            "name": "Standard Invoice",
            "subject": "Invoice - {company}",
            "body": "Dear {name},\n\nPlease find attached your invoice from {company}.",
        }
    ],
    "company_name": "RAJANI & CO.",
    "save_path": "",
    "prompt_save_unknown_clients": True,
    "backup_interval_minutes": 60,
    "studio_output_path": "",
    "studio_enable_rename": True,
    "studio_enable_highlight": False,
    "studio_highlight_color": "#FFFF99",
}

SMTP_SERVERS = {
    "gmail.com": "smtp.gmail.com",
    "yahoo.com": "smtp.mail.yahoo.com",
    "yahoo.in": "smtp.mail.yahoo.com",
    "outlook.com": "smtp-mail.outlook.com",
    "hotmail.com": "smtp-mail.outlook.com",
    "live.com": "smtp-mail.outlook.com",
    "office365.com": "smtp.office365.com",
}

PUBLIC_EMAIL_DOMAINS = {
    "gmail.com",
    "googlemail.com",
    "yahoo.com",
    "yahoo.in",
    "yahoo.co.in",
    "yahoo.co.uk",
    "ymail.com",
    "outlook.com",
    "hotmail.com",
    "hotmail.co.uk",
    "live.com",
    "msn.com",
    "icloud.com",
    "me.com",
    "mac.com",
    "aol.com",
    "protonmail.com",
    "proton.me",
    "zoho.com",
    "zohomail.com",
    "zohomail.in",
    "rediffmail.com",
    "gmx.com",
    "mail.com",
    "fastmail.com",
    "yandex.com",
}

EXPORTABLE_TABLES = {
    "settings": {
        "label": "Settings",
        "columns": ["key", "value"],
        "required_columns": ["key", "value"],
    },
    "clients": {
        "label": "Client Registry",
        "columns": ["id", "name", "email", "cc", "phone", "group_of", "added_at"],
        "required_columns": ["id", "name"],
    },
    "dispatch_history": {
        "label": "Dispatch History",
        "columns": [
            "id",
            "task_id",
            "sender_email",
            "recipient_name",
            "recipient_email",
            "cc_email",
            "template_name",
            "file_names",
            "status",
            "error_message",
            "dispatched_at",
        ],
        "required_columns": ["id", "recipient_email"],
    },
}
