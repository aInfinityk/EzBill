# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
launcher.py — Desktop Application Wrapper for EzBill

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
from main import app, smtp_pool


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


class NativeAPI:
    """Methods exposed to the frontend via window.pywebview.api."""
    def __init__(self, window):
        self.window = window

    def pick_folder(self):
        """Opens a native Windows folder selection dialog."""
        folder_dialog = getattr(getattr(webview, "FileDialog", None), "FOLDER", getattr(webview, "FOLDER_DIALOG", 20))
        dirs = self.window.create_file_dialog(folder_dialog)
        return dirs[0] if dirs else None

    def set_auto_start(self, enabled: bool):
        """Adds or removes the application from Windows Startup registry."""
        import winreg
        key_path = r"Software\Microsoft\Windows\CurrentVersion\Run"
        app_name = "EzBill"
        # Only works for the compiled EXE
        exe_path = sys.executable if getattr(sys, 'frozen', False) else None
        if not exe_path:
            return False
            
        try:
            key = winreg.OpenKey(winreg.HKEY_CURRENT_USER, key_path, 0, winreg.KEY_SET_VALUE)
            if enabled:
                winreg.SetValueEx(key, app_name, 0, winreg.REG_SZ, f'"{exe_path}"')
            else:
                try: winreg.DeleteValue(key, app_name)
                except: pass
            winreg.CloseKey(key)
            return True
        except Exception as e:
            print(f"Auto-start Error: {e}")
            return False

class EzBillApp:
    """Orchestrates the full desktop application lifecycle."""

    HOST = "127.0.0.1"
    LOCK_PORT = 42069  # Shared port for instance lock

    def __init__(self):
        self.PORT = find_free_port()
        self.server_thread = None
        self.tray_icon = None
        self.window = None
        self._lock_socket = None
        self._window_state = {"width": 1280, "height": 860, "x": None, "y": None}
        self._save_timer = None
        self._geometry_dirty = False

    def _on_resized(self, width, height):
        if self._window_state.get("width") == width and self._window_state.get("height") == height:
            return
        self._window_state["width"] = width
        self._window_state["height"] = height
        self._geometry_dirty = True
        self._schedule_save()

    def _on_moved(self, x, y):
        if self._window_state.get("x") == x and self._window_state.get("y") == y:
            return
        self._window_state["x"] = x
        self._window_state["y"] = y
        self._geometry_dirty = True
        self._schedule_save()

    def _schedule_save(self):
        if self._save_timer:
            self._save_timer.cancel()
        self._save_timer = threading.Timer(1.0, self._save_state)
        self._save_timer.daemon = True
        self._save_timer.start()

    def _save_state(self):
        try:
            self._geometry_dirty = False
            database.save_setting("window_state", self._window_state)
        except Exception as e:
            print(f"Save state error: {e}")

    def _single_instance_listener(self):
        while True:
            try:
                conn, addr = self._lock_socket.accept()
                data = conn.recv(1024).decode()
                if data == "WAKE_UP":
                    self._on_open()
                conn.close()
            except:
                break

    def _check_single_instance(self):
        """Ensure only one instance of the app is running."""
        try:
            self._lock_socket = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            self._lock_socket.bind((self.HOST, self.LOCK_PORT))
            self._lock_socket.listen(5)
            
            # Start background thread to listen for wake up calls
            t = threading.Thread(target=self._single_instance_listener, daemon=True)
            t.start()
            
            return True
        except:
            # Port is already bound, meaning another instance is running.
            # Connect to it and tell it to wake up.
            try:
                s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
                s.settimeout(2.0)
                s.connect((self.HOST, self.LOCK_PORT))
                s.sendall(b"WAKE_UP")
                s.close()
            except:
                pass
            return False

    # --- Server ---
    def _start_server(self):
        import uvicorn
        uvicorn.run(app, host=self.HOST, port=self.PORT, log_level="warning")

    # --- Tray Icon ---
    def _tray_worker(self):
        icon_path = get_resource_path("icon.png")
        if not os.path.exists(icon_path):
            return

        try:
            img = Image.open(icon_path)
            self.tray_icon = Icon(
                "EzBill",
                img,
                "EzBill",
                menu=Menu(
                    MenuItem("Open Dashboard", self._on_open, default=True),
                    MenuItem("Exit", self._on_exit),
                ),
            )
            self.tray_icon.run()
        except Exception as e:
            print(f"[Tray Warning] Could not start tray icon: {e}")

    def _create_tray(self):
        tray_thread = threading.Thread(target=self._tray_worker, daemon=True)
        tray_thread.start()

    def _on_open(self, icon=None, item=None):
        if self.window:
            try:
                self.window.show()
                self.window.restore()
            except Exception as e:
                print(f"[Window Error] Restore failed: {e}")

    def _on_closing(self):
        """Intercepts window close to hide to tray instead."""
        try:
            self.window.hide()
        except Exception as e:
            print(f"Window Hide Error: {e}")
        return False # Prevents window destruction

    def _on_exit(self, icon=None, item=None):
        """Gracefully flush state, close resources, and terminate the application."""
        if self._save_timer:
            self._save_timer.cancel()
            self._save_timer = None
        if self._geometry_dirty:
            self._save_state()
        try:
            smtp_pool.close_all()
        except Exception:
            pass
        try:
            database.checkpoint_wal()
        except Exception:
            pass
        try:
            if self.tray_icon:
                self.tray_icon.stop()
        except Exception:
            pass
        try:
            if self.window:
                self.window.destroy()
        except Exception:
            pass
        if self._lock_socket:
            try:
                self._lock_socket.close()
            except Exception:
                pass
        os._exit(0)

    def _on_webview_started(self):
        """Callback run once pywebview GUI thread is fully initialized."""
        # Initialize system tray only AFTER webview has initialized COM & UI engine
        self._create_tray()

    # --- Main Loop ---
    def run(self):
        # 1. Single Instance Check (Ensures only one EzBill is open)
        if not self._check_single_instance():
            print("[INFO] Another instance is already running. Exiting.")
            os._exit(0)

        # 2. Initialize database
        database.init_db()

        # 3. Start FastAPI in a daemon thread
        self.server_thread = threading.Thread(target=self._start_server, daemon=True)
        self.server_thread.start()

        # 4. Wait for server
        if not wait_for_server(self.HOST, self.PORT):
            print("[FATAL] Server failed to start.")
            os._exit(1)

        # 5. Open native window
        api = NativeAPI(None)
        
        # Load last window state and populate _window_state so partial move/resize never resets other axes
        saved_state = database.get_setting("window_state") or {}
        self._window_state = {
            "width": saved_state.get("width") or 1280,
            "height": saved_state.get("height") or 860,
            "x": saved_state.get("x"),
            "y": saved_state.get("y"),
        }
        
        self.window = webview.create_window(
            "EzBill",
            f"http://{self.HOST}:{self.PORT}",
            width=self._window_state["width"],
            height=self._window_state["height"],
            x=self._window_state["x"],
            y=self._window_state["y"],
            min_size=(900, 600),
            background_color="#09050d",
            js_api=api
        )
        api.window = self.window
        
        # Register the closing event handler
        self.window.events.closing += self._on_closing
        self.window.events.resized += self._on_resized
        self.window.events.moved += self._on_moved
        
        # Start webview and launch tray icon once GUI engine is ready
        webview.start(func=self._on_webview_started)

        # Shutdown
        self._on_exit()


if __name__ == "__main__":
    EzBillApp().run()
