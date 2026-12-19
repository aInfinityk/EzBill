# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
services/smtp_service.py — SMTP connection pooling, authentication, and invoice email dispatch.
"""

import base64
import os
import smtplib
import subprocess
import threading
import time
from collections.abc import Callable
from email.mime.application import MIMEApplication
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

import config
from repositories import history


def _default_emit_status(task_id: str, progress: int, status: str) -> None:
    print(f"[Log: {task_id}] {progress}% - {status}")


def get_smtp_host(email: str) -> str:
    domain = email.split("@")[-1].lower()
    return config.SMTP_SERVERS.get(domain, "smtp.gmail.com")


def smtp_authenticate(conn, email: str, password: str) -> None:
    """Authenticates once using the best supported mechanism without looping into a
    second AUTH attempt on the same socket (which causes Gmail to disconnect and mask 535 errors)."""
    auth_features = conn.esmtp_features.get("auth", "").upper().split()
    if "PLAIN" in auth_features:
        token = base64.b64encode(f"\0{email}\0{password}".encode()).decode("ascii")
        code, resp = conn.docmd("AUTH", f"PLAIN {token}")
        if code in (235, 503):
            return
        raise smtplib.SMTPAuthenticationError(code, resp)
    if "LOGIN" in auth_features:
        code, resp = conn.docmd("AUTH", "LOGIN")
        if code != 334:
            raise smtplib.SMTPAuthenticationError(code, resp)
        code, resp = conn.docmd(base64.b64encode(email.encode("utf-8")).decode("ascii"))
        if code != 334:
            raise smtplib.SMTPAuthenticationError(code, resp)
        code, resp = conn.docmd(base64.b64encode(password.encode("utf-8")).decode("ascii"))
        if code in (235, 503):
            return
        raise smtplib.SMTPAuthenticationError(code, resp)
    conn.login(email, password)


def open_smtp_connection(sender_email: str, app_password: str, timeout: int = 30):
    """Opens and authenticates an SMTP connection with automatic STARTTLS (587) / SSL (465) fallback.
    Yahoo prefers implicit SSL (465); other providers try STARTTLS (587) first then fall back to SSL (465)."""
    clean_email = (sender_email or "").strip()
    host = get_smtp_host(clean_email)
    clean_password = "".join((app_password or "").split())
    attempts = [("ssl", 465), ("starttls", 587)] if "yahoo" in host else [("starttls", 587), ("ssl", 465)]
    last_err = None

    for mode, port in attempts:
        conn = None
        try:
            if mode == "ssl":
                conn = smtplib.SMTP_SSL(host, port, timeout=timeout)
                conn.ehlo()
            else:
                conn = smtplib.SMTP(host, port, timeout=timeout)
                conn.ehlo()
                conn.starttls()
                conn.ehlo()
            smtp_authenticate(conn, clean_email, clean_password)
            return conn, host, port
        except smtplib.SMTPAuthenticationError:
            if conn:
                try:
                    conn.quit()
                except Exception:
                    pass
            raise
        except Exception as e:
            last_err = e
            if conn:
                try:
                    conn.close()
                except Exception:
                    pass

    raise last_err if last_err else RuntimeError(f"Failed to connect to {host}")


def _show_windows_notification(title: str, message: str, icon_name: str = "Error") -> None:
    """Sends a native Windows balloon notification without flashing a console."""
    try:
        safe_msg = str(message).replace("'", "''").replace('"', '`"')
        safe_title = str(title).replace("'", "''").replace('"', '`"')
        safe_icon = icon_name if icon_name in {"Error", "Info", "Warning"} else "Info"
        ps_script = (
            f"$t='{safe_title}';$m='{safe_msg}';"
            "[reflection.assembly]::loadwithpartialname('System.Windows.Forms') | Out-Null;"
            f"$i=[System.Windows.Forms.ToolTipIcon]::{safe_icon};"
            "$g=New-Object System.Windows.Forms.NotifyIcon;"
            "$g.Icon=[System.Drawing.Icon]::ExtractAssociatedIcon((Get-Process -id $pid).Path);"
            "$g.Visible=$true;$g.ShowBalloonTip(5000,$t,$m,$i)"
        )
        subprocess.Popen(
            ["powershell", "-NoProfile", "-WindowStyle", "Hidden", "-Command", ps_script],
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except Exception:
        pass


def show_error_notification(title: str, message: str) -> None:
    """Sends a native Windows error notification without flashing a console."""
    _show_windows_notification(title, message, icon_name="Error")


def show_info_notification(title: str, message: str) -> None:
    """Sends a native Windows info notification without flashing a console."""
    _show_windows_notification(title, message, icon_name="Info")


class SMTPPoolManager:
    """Thread-safe manager for persistent SMTP connections with health checks and auto-recycling."""

    def __init__(self, max_emails_per_conn: int = 50, idle_timeout: int = 300):
        self.pools = {}  # key: sender_email, value: {conn, msg_count, last_used}
        self._lock = threading.Lock()
        self._sender_locks = {}
        self.max_emails = max_emails_per_conn
        self.idle_timeout = idle_timeout

    def get_sender_lock(self, sender_email: str) -> threading.Lock:
        with self._lock:
            lock = self._sender_locks.get(sender_email)
            if lock is None:
                lock = threading.Lock()
                self._sender_locks[sender_email] = lock
            return lock

    def get_connection(self, sender_email: str, app_password: str):
        """Returns a healthy, authenticated SMTP connection (caller should hold sender lock)."""
        entry = self.pools.get(sender_email)

        if entry:
            conn = entry["conn"]
            if (time.time() - entry["last_used"]) > self.idle_timeout:
                print(f"[SMTP Pool] Recycling stale connection for {sender_email} (idle timeout)")
                self._close_entry(sender_email)
                entry = None
            elif entry["msg_count"] >= self.max_emails:
                print(f"[SMTP Pool] Recycling connection for {sender_email} (max messages reached)")
                self._close_entry(sender_email)
                entry = None
            else:
                try:
                    status = conn.noop()[0]
                    if status != 250:
                        raise Exception("NOOP failed")
                except Exception:
                    print(f"[SMTP Pool] Connection unhealthy for {sender_email}, creating fresh one")
                    self._close_entry(sender_email)
                    entry = None

        if not entry:
            conn, host, port = open_smtp_connection(sender_email, app_password, timeout=30)
            self.pools[sender_email] = {
                "conn": conn,
                "msg_count": 0,
                "last_used": time.time(),
            }
            print(f"[SMTP Pool] Authenticated successfully for {sender_email} via {host}:{port}")

        return self.pools[sender_email]["conn"]

    def release(self, sender_email: str):
        """Marks a connection as idle after sending. Resets session state with RSET."""
        entry = self.pools.get(sender_email)
        if entry:
            try:
                entry["conn"].rset()
            except Exception:
                pass
            entry["msg_count"] += 1
            entry["last_used"] = time.time()

    def _close_entry(self, sender_email: str):
        """Safely closes and removes a single pooled connection."""
        entry = self.pools.pop(sender_email, None)
        if entry:
            try:
                entry["conn"].quit()
            except Exception:
                pass

    def close_all(self):
        """Gracefully closes all pooled connections. Called on app shutdown."""
        with self._lock:
            for email in list(self.pools.keys()):
                self._close_entry(email)
        print("[SMTP Pool] All connections closed.")


smtp_pool = SMTPPoolManager()


def send_pooled_email(
    sender: dict,
    company_name: str,
    receiver_email: str,
    cc_email: str,
    subject: str,
    body: str,
    attachments: list[str] | None = None,
    on_progress: Callable[[int, str], None] | None = None,
) -> None:
    """Builds a MIME message and sends it via the pooled SMTP connection (with fresh fallback)."""
    msg = MIMEMultipart()
    msg["From"] = f"{company_name} <{sender['email']}>"
    msg["To"] = receiver_email
    if cc_email:
        msg["Cc"] = cc_email
    msg["Subject"] = subject
    msg.attach(MIMEText(body, "plain", "utf-8"))

    for file_path in attachments or []:
        if not file_path or not os.path.exists(file_path):
            continue
        filename = os.path.basename(file_path)
        with open(file_path, "rb") as f:
            part = MIMEApplication(f.read(), Name=filename)
            part["Content-Disposition"] = f'attachment; filename="{filename}"'
            msg.attach(part)

    if on_progress:
        on_progress(30, "Acquiring SMTP connection...")

    recipients = [receiver_email]
    if cc_email:
        recipients.extend([c.strip() for c in cc_email.split(",") if c.strip()])

    sender_lock = smtp_pool.get_sender_lock(sender["email"])
    with sender_lock:
        used_pool = True
        fallback_conn = None
        try:
            conn = smtp_pool.get_connection(sender["email"], sender["app_password"])
        except Exception:
            used_pool = False
            if on_progress:
                on_progress(40, "Pool failed, creating fresh connection...")
            fallback_conn, _, _ = open_smtp_connection(
                sender["email"], sender["app_password"], timeout=30
            )
            conn = fallback_conn

        try:
            if on_progress:
                on_progress(70, "Delivering message...")
            conn.sendmail(sender["email"], recipients, msg.as_string())
            if used_pool:
                smtp_pool.release(sender["email"])
        except Exception:
            if used_pool:
                smtp_pool._close_entry(sender["email"])
            raise
        finally:
            if fallback_conn is not None:
                try:
                    fallback_conn.quit()
                except Exception:
                    pass


def send_bill_task(
    task_id: str,
    sender: dict,
    receiver_email: str,
    receiver_name: str,
    cc_email: str,
    bill_type: dict,
    company_name: str,
    temp_files: list[str],
    custom_subject: str | None = None,
    custom_body: str | None = None,
    emit_status: Callable[[str, int, str], None] | None = None,
):
    emit = emit_status or _default_emit_status
    file_names = ", ".join(os.path.basename(f) for f in temp_files)
    try:
        emit(task_id, 10, "Preparing attachments...")
        final_subject = custom_subject or bill_type["subject"].format(
            company=company_name, name=receiver_name
        )
        final_body = custom_body or bill_type["body"].format(
            company=company_name, name=receiver_name
        )

        send_pooled_email(
            sender=sender,
            company_name=company_name,
            receiver_email=receiver_email,
            cc_email=cc_email,
            subject=final_subject,
            body=final_body,
            attachments=temp_files,
            on_progress=lambda pct, msg: emit(task_id, pct, msg),
        )

        emit(task_id, 100, "Success!")

        history.log_dispatch(
            task_id=task_id,
            sender_email=sender["email"],
            recipient_name=receiver_name,
            recipient_email=receiver_email,
            cc_email=cc_email,
            template_name=bill_type.get("name", "Unknown"),
            file_names=file_names,
            status="success",
            category="invoice",
        )

    except Exception as e:
        error_msg = str(e)
        emit(task_id, -1, f"Error: {error_msg}")
        show_error_notification("Dispatch Failed", f"To: {receiver_name}\nError: {error_msg}")

        history.log_dispatch(
            task_id=task_id,
            sender_email=sender.get("email", ""),
            recipient_name=receiver_name,
            recipient_email=receiver_email,
            cc_email=cc_email,
            template_name=bill_type.get("name", "Unknown"),
            file_names=file_names,
            status="failed",
            error_message=str(e),
            category="invoice",
        )
    finally:
        for f in temp_files:
            try:
                os.remove(f)
            except Exception:
                pass
        if temp_files:
            try:
                os.rmdir(os.path.dirname(temp_files[0]))
            except Exception:
                pass
