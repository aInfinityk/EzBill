# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
config.py — Centralized paths, constants, and default configuration for EzBill.
"""

import os
import sys

APP_VERSION = "4.1.1.0"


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
WISH_ASSETS_DIR = os.path.join(BASE_DIR, "wish_assets")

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
    "auto_start": False,
    "auto_start_minimized": True,
    "studio_output_path": "",
    "studio_enable_rename": True,
    "studio_enable_highlight": False,
    "studio_highlight_color": "#FFFF99",
    "wishes_enabled": True,
    "wishes_always_prompt_scheduled": True,
    "wishes_send_hour": 10,
    "wishes_grace_days": 1,
    "wishes_batch_delay_seconds": 3,
    "wishes_daily_cap": 150,
    "wishes_include_cc_default": False,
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
        "columns": [
            "id",
            "name",
            "email",
            "cc",
            "phone",
            "group_of",
            "birthday",
            "anniversary",
            "wishes_opt_out",
            "added_at",
        ],
        "required_columns": ["id", "name"],
        "defaults": {"birthday": "", "anniversary": "", "wishes_opt_out": 0},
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
            "category",
            "status",
            "error_message",
            "dispatched_at",
        ],
        "required_columns": ["id", "recipient_email"],
        "defaults": {"category": "invoice"},
    },
    "wish_templates": {
        "label": "Wish Templates",
        "columns": [
            "id",
            "name",
            "occasion_type",
            "subject",
            "body",
            "attachment_path",
            "attachment_name",
            "created_at",
        ],
        "required_columns": ["id", "name"],
        "defaults": {"occasion_type": "festival", "attachment_path": "", "attachment_name": ""},
    },
    "wish_campaigns": {
        "label": "Wish Campaigns",
        "columns": [
            "id",
            "title",
            "occasion",
            "template_id",
            "sender_id",
            "target_mode",
            "target_groups",
            "target_client_ids",
            "include_cc",
            "scheduled_date",
            "recurrence",
            "delivery_mode",
            "attachment_path",
            "attachment_name",
            "custom_subject",
            "custom_body",
            "status",
            "snoozed_until",
            "created_at",
            "last_run_at",
        ],
        "required_columns": ["id", "title"],
        "defaults": {
            "target_mode": "all",
            "target_groups": "[]",
            "target_client_ids": "[]",
            "include_cc": 0,
            "recurrence": "none",
            "delivery_mode": "prompt",
            "status": "scheduled",
            "snoozed_until": "",
            "last_run_at": "",
        },
    },
    "wish_milestone_rules": {
        "label": "Milestone Rules",
        "columns": [
            "id",
            "occasion_type",
            "label",
            "enabled",
            "template_id",
            "sender_id",
            "include_cc",
            "delivery_mode",
            "snoozed_until",
            "last_run_at",
        ],
        "required_columns": ["id", "occasion_type"],
        "defaults": {
            "enabled": 0,
            "include_cc": 0,
            "delivery_mode": "prompt",
            "snoozed_until": "",
            "last_run_at": "",
        },
    },
    "wish_logs": {
        "label": "Wish Logs",
        "columns": [
            "id",
            "source_type",
            "source_id",
            "client_id",
            "client_name",
            "recipient_email",
            "cc_email",
            "sender_email",
            "occasion",
            "send_year",
            "status",
            "error_message",
            "sent_at",
        ],
        "required_columns": ["id", "source_type", "source_id", "client_id", "send_year"],
        "defaults": {"cc_email": "", "error_message": ""},
    },
}

DEFAULT_WISH_TEMPLATES = [
    {
        "id": "tpl_diwali",
        "name": "Diwali Greetings",
        "occasion_type": "festival",
        "subject": "Warm Diwali Wishes from {company} ✨",
        "body": (
            "Dear {name},\n\n"
            "Wishing you, your family, and your entire team a very Happy and Prosperous Diwali!\n"
            "May this festival of lights bring abundant joy, good health, and continued success in the year ahead.\n\n"
            "Warm regards,\n{company}"
        ),
    },
    {
        "id": "tpl_new_year",
        "name": "Happy New Year",
        "occasion_type": "festival",
        "subject": "Wishing You a Prosperous New Year {year} — {company}",
        "body": (
            "Dear {name},\n\n"
            "As we step into {year}, we thank you for your continued trust and partnership.\n"
            "Wishing you and your team a wonderful year filled with growth, happiness, and success.\n\n"
            "Warm regards,\n{company}"
        ),
    },
    {
        "id": "tpl_holi",
        "name": "Holi Wishes",
        "occasion_type": "festival",
        "subject": "Happy Holi from {company}!",
        "body": (
            "Dear {name},\n\n"
            "Wishing you and your loved ones a joyful, vibrant, and colorful Holi!\n"
            "May this festive season bring positivity and prosperity to your business and home.\n\n"
            "Warm regards,\n{company}"
        ),
    },
    {
        "id": "tpl_fy_opening",
        "name": "Financial Year Greetings",
        "occasion_type": "occasion",
        "subject": "Best Wishes for the New Financial Year — {company}",
        "body": (
            "Dear {name},\n\n"
            "Warm greetings on the start of the new financial year!\n"
            "We look forward to supporting your accounting and compliance goals throughout the year ahead.\n\n"
            "Best regards,\n{company}"
        ),
    },
    {
        "id": "tpl_birthday",
        "name": "Birthday Wishes",
        "occasion_type": "birthday",
        "subject": "Happy Birthday, {name}! — {company}",
        "body": (
            "Dear {name},\n\n"
            "Wishing you a very Happy Birthday!\n"
            "May the year ahead bring you wonderful health, happiness, and success in all your endeavors.\n\n"
            "Warm wishes,\n{company}"
        ),
    },
    {
        "id": "tpl_anniversary",
        "name": "Anniversary Wishes",
        "occasion_type": "anniversary",
        "subject": "Warm Anniversary Wishes — {company}",
        "body": (
            "Dear {name},\n\n"
            "Congratulations on another milestone year!\n"
            "We value our association with you and wish you continued growth, harmony, and prosperity.\n\n"
            "Warm regards,\n{company}"
        ),
    },
]

DEFAULT_MILESTONE_RULES = [
    {
        "id": "rule_birthday",
        "occasion_type": "birthday",
        "label": "Client Birthdays",
        "template_id": "tpl_birthday",
    },
    {
        "id": "rule_anniversary",
        "occasion_type": "anniversary",
        "label": "Client Anniversaries",
        "template_id": "tpl_anniversary",
    },
]
