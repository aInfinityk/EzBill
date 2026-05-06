"""
launcher.py — Desktop Application Wrapper for Command Center

This is the entry point for the standalone .exe build.
It starts the FastAPI server in a background thread, opens a native
desktop window via pywebview, and provides a system tray icon for control.

This file is ONLY used by PyInstaller. For development, use main.py directly.
"""

import os
import sys
import time
import threading
import socket

import webview
from pystray import Icon, Menu, MenuItem
from PIL import Image

# Ensure the backend directory is on the import path
backend_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

import database
from main import app


# --- Path Resolution ---
def get_resource_path(relative_path):
    """Get absolute path to resource — works for both dev and PyInstaller bundle."""
    try:
        base_path = sys._MEIPASS
    except AttributeError:
        base_path = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base_path, relative_path)


def find_free_port(start_port=8000, max_port=8050):
    """Find a free port starting from start_port."""
    for port in range(start_port, max_port + 1):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(('127.0.0.1', port))
                return port
            except OSError:
                continue
    return start_port # Fallback

def wait_for_server(host="127.0.0.1", port=8000, timeout=15):
    """Block until the FastAPI server is accepting connections."""
    start = time.time()
    while time.time() - start < timeout:
        try:
            with socket.create_connection((host, port), timeout=1):
                return True
        except OSError:
            time.sleep(0.2)
    return False


class CommandCenterApp:
    """Orchestrates the full desktop application lifecycle."""

    HOST = "127.0.0.1"

    def __init__(self):
        self.PORT = find_free_port()
        self.server_thread = None
        self.tray_icon = None
        self.window = None

    # --- Server ---
    def _start_server(self):
        import uvicorn
        uvicorn.run(app, host=self.HOST, port=self.PORT, log_level="warning")

    # --- Tray Icon ---
    def _create_tray(self):
        icon_path = get_resource_path("command_center_icon.png")
        if not os.path.exists(icon_path):
            return  # Skip tray if icon is missing

        img = Image.open(icon_path)
        self.tray_icon = Icon(
            "Command Center",
            img,
            "Command Center",
            menu=Menu(
                MenuItem("Open Dashboard", self._on_open),
                MenuItem("Exit", self._on_exit),
            ),
        )
        tray_thread = threading.Thread(target=self.tray_icon.run, daemon=True)
        tray_thread.start()

    def _on_open(self, icon=None, item=None):
        if self.window:
            self.window.restore()
            self.window.show()

    def _on_exit(self, icon=None, item=None):
        if self.tray_icon:
            self.tray_icon.stop()
        if self.window:
            self.window.destroy()
        os._exit(0)

    # --- Main Loop ---
    def run(self):
        # 1. Initialize database
        database.init_db()

        # 2. Start FastAPI in a daemon thread
        self.server_thread = threading.Thread(target=self._start_server, daemon=True)
        self.server_thread.start()

        # 3. Wait for server to be ready before opening the window
        if not wait_for_server(self.HOST, self.PORT):
            print("[FATAL] Server failed to start within timeout.")
            os._exit(1)

        # 4. System tray
        self._create_tray()

        # 5. Open native window (blocks until closed)
        self.window = webview.create_window(
            "Command Center",
            f"http://{self.HOST}:{self.PORT}",
            width=1280,
            height=860,
            min_size=(900, 600),
            background_color="#0f172a",
        )
        webview.start()

        # Window closed — shut down gracefully
        self._on_exit()


if __name__ == "__main__":
    CommandCenterApp().run()
