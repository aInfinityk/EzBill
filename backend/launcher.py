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
import ctypes
import threading
import traceback
import socket
import urllib.request
from datetime import datetime

import webview
from pystray import Icon, Menu, MenuItem
from PIL import Image

# Ensure the backend directory is on the import path
backend_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

import database
from main import app, smtp_pool


# --- Lightweight Startup & Crash Logging (essential under --noconsole) ---
_LOG_LOCK = threading.Lock()
_LOG_MAX_BYTES = 256 * 1024


def _get_log_path():
    return os.path.join(database.get_app_dir(), "ezbill.log")


def _log(msg: str):
    """Appends a timestamped line to %APPDATA%/EzBill/ezbill.log (capped at 256 KB)."""
    try:
        log_path = _get_log_path()
        ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S.%f")[:-3]
        line = f"[{ts}] {msg}\n"
        with _LOG_LOCK:
            try:
                if os.path.exists(log_path) and os.path.getsize(log_path) > _LOG_MAX_BYTES:
                    with open(log_path, "w", encoding="utf-8") as f:
                        f.write(f"[{ts}] --- log rotated ---\n")
            except OSError:
                pass
            with open(log_path, "a", encoding="utf-8") as f:
                f.write(line)
    except Exception:
        pass


def _install_excepthooks():
    """Captures uncaught exceptions from main and background threads in --noconsole mode."""
    def _sys_hook(exc_type, exc_value, exc_tb):
        _log("UNCAUGHT: " + "".join(traceback.format_exception(exc_type, exc_value, exc_tb)).strip())

    def _thread_hook(args):
        if args.exc_type is SystemExit:
            return
        name = getattr(args.thread, "name", "unknown")
        _log(f"THREAD[{name}] UNCAUGHT: " + "".join(traceback.format_exception(args.exc_type, args.exc_value, args.exc_traceback)).strip())

    sys.excepthook = _sys_hook
    if hasattr(threading, "excepthook"):
        threading.excepthook = _thread_hook


# --- Path Resolution ---
def get_resource_path(relative_path):
    """Get absolute path to resource — works for both dev and PyInstaller bundle."""
    try:
        base_path = sys._MEIPASS
    except AttributeError:
        base_path = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base_path, relative_path)


def find_free_port(start_port=8000, max_port=8050):
    """Find a free loopback port starting from start_port (with exclusive bind check on Windows)."""
    exclusive = getattr(socket, "SO_EXCLUSIVEADDRUSE", None)
    for port in range(start_port, max_port + 1):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                if exclusive is not None:
                    s.setsockopt(socket.SOL_SOCKET, exclusive, 1)
                s.bind(('127.0.0.1', port))
                return port
            except OSError:
                continue
    # Last resort: ask OS for an ephemeral port
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


def wait_for_server(host="127.0.0.1", port=8000, timeout=15, server_thread=None):
    """Block until FastAPI /api/health returns HTTP 200 (or server thread dies)."""
    health_url = f"http://{host}:{port}/api/health"
    start = time.time()
    while time.time() - start < timeout:
        if server_thread is not None and not server_thread.is_alive():
            _log("Server thread exited prematurely during startup.")
            return False
        try:
            with urllib.request.urlopen(health_url, timeout=1.0) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.15)
    return False


class NativeAPI:
    """Methods exposed to the frontend via window.pywebview.api.
    NOTE: Keep `window` prefixed with `_` so pywebview's JS bridge serializer
    does not recursively walk the entire WinForms/WebView2 .NET object graph."""
    def __init__(self, window=None):
        self._window = window

    def pick_folder(self):
        """Opens a native Windows folder selection dialog."""
        if not self._window:
            return None
        folder_dialog = getattr(getattr(webview, "FileDialog", None), "FOLDER", getattr(webview, "FOLDER_DIALOG", 20))
        dirs = self._window.create_file_dialog(folder_dialog)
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
            _log(f"Auto-start Error: {e}")
            return False


def _get_virtual_screen_bounds():
    """Returns (left, top, right, bottom, primary_w, primary_h) of the Windows desktop."""
    try:
        user32 = ctypes.windll.user32
        vx = user32.GetSystemMetrics(76)   # SM_XVIRTUALSCREEN
        vy = user32.GetSystemMetrics(77)   # SM_YVIRTUALSCREEN
        vw = user32.GetSystemMetrics(78)   # SM_CXVIRTUALSCREEN
        vh = user32.GetSystemMetrics(79)   # SM_CYVIRTUALSCREEN
        pw = user32.GetSystemMetrics(0)    # SM_CXSCREEN
        ph = user32.GetSystemMetrics(1)    # SM_CYSCREEN
        if vw > 0 and vh > 0:
            return vx, vy, vx + vw, vy + vh, (pw or 1920), (ph or 1080)
    except Exception:
        pass
    return 0, 0, 1920, 1080, 1920, 1080


def _is_valid_window_pos(x, y, width=1280, height=860):
    """Rejects Windows minimized sentinel coords (-32000) and off-screen positions."""
    if x is None or y is None:
        return False
    try:
        x, y = int(x), int(y)
        width, height = int(width), int(height)
    except (TypeError, ValueError):
        return False
    if x <= -10000 or y <= -10000:
        return False
    vx, vy, vx2, vy2, _, _ = _get_virtual_screen_bounds()
    return (
        (x + width) >= (vx + 120)
        and x <= (vx2 - 120)
        and y >= (vy - 20)
        and y <= (vy2 - 80)
    )


def _sanitize_window_state(saved_state):
    """Validates persisted window geometry against active display bounds.
    Returns (clean_state, was_repaired)."""
    saved = saved_state if isinstance(saved_state, dict) else {}
    _, _, _, _, pw, ph = _get_virtual_screen_bounds()
    default_w = min(1280, max(900, pw - 80))
    default_h = min(860, max(600, ph - 80))

    raw_x = saved.get("x")
    raw_y = saved.get("y")
    raw_w = saved.get("width")
    raw_h = saved.get("height")
    raw_max = bool(saved.get("maximized", False))

    repaired = False
    try:
        width = int(raw_w) if raw_w else default_w
        height = int(raw_h) if raw_h else default_h
    except (TypeError, ValueError):
        width, height = default_w, default_h
        repaired = True

    width = max(900, min(width, pw))
    height = max(600, min(height, ph))

    if raw_x is None and raw_y is None:
        x, y = None, None
    elif _is_valid_window_pos(raw_x, raw_y, width, height):
        x, y = int(raw_x), int(raw_y)
    else:
        # Saved position was off-screen or Windows minimized sentinel (-32000, -32000)
        x, y = None, None
        width, height = default_w, default_h
        repaired = True

    clean = {"width": width, "height": height, "x": x, "y": y, "maximized": raw_max}
    if clean != {
        "width": raw_w,
        "height": raw_h,
        "x": raw_x,
        "y": raw_y,
        "maximized": raw_max,
    } and saved:
        repaired = True
    return clean, repaired


class EzBillApp:
    """Orchestrates the full desktop application lifecycle."""

    HOST = "127.0.0.1"
    LOCK_PORT = 42069  # Shared port for instance lock

    def __init__(self):
        self.PORT = find_free_port()
        self.server_thread = None
        self._uvicorn_server = None
        self.tray_icon = None
        self.window = None
        self._lock_socket = None
        self._state_lock = threading.Lock()
        self._window_state = {"width": 1280, "height": 860, "x": None, "y": None, "maximized": False}
        self._save_timer = None
        self._geometry_dirty = False
        self._is_minimized = False
        self._is_maximized = False
        self._exiting = False
        self._ready_for_geometry = False

    def _on_minimized(self):
        with self._state_lock:
            self._is_minimized = True

    def _on_maximized(self):
        with self._state_lock:
            self._is_minimized = False
            self._is_maximized = True
            if self._ready_for_geometry and not self._window_state.get("maximized"):
                self._window_state["maximized"] = True
                self._geometry_dirty = True
                self._schedule_save_locked()

    def _on_restored(self):
        with self._state_lock:
            self._is_minimized = False
            self._is_maximized = False
            if self._ready_for_geometry and self._window_state.get("maximized"):
                self._window_state["maximized"] = False
                self._geometry_dirty = True
                self._schedule_save_locked()

    def _on_resized(self, width, height):
        # Never call self.window.x/y here: that blocks on events.shown.wait(15)
        # and accesses WinForms properties cross-thread, causing startup deadlocks.
        with self._state_lock:
            if not self._ready_for_geometry or self._is_minimized or self._is_maximized:
                return
            if width < 400 or height < 300:
                return
            if self._window_state.get("width") == width and self._window_state.get("height") == height:
                return
            self._window_state["width"] = width
            self._window_state["height"] = height
            self._geometry_dirty = True
            self._schedule_save_locked()

    def _on_moved(self, x, y):
        with self._state_lock:
            if x is not None and y is not None and (x <= -10000 or y <= -10000):
                self._is_minimized = True
                return
            if not self._ready_for_geometry or self._is_minimized or self._is_maximized:
                return
            if not _is_valid_window_pos(x, y, self._window_state.get("width", 1280), self._window_state.get("height", 860)):
                return
            if self._window_state.get("x") == x and self._window_state.get("y") == y:
                return
            self._window_state["x"] = x
            self._window_state["y"] = y
            self._geometry_dirty = True
            self._schedule_save_locked()

    def _schedule_save_locked(self):
        if self._save_timer:
            self._save_timer.cancel()
        self._save_timer = threading.Timer(1.0, self._save_state)
        self._save_timer.daemon = True
        self._save_timer.start()

    def _save_state(self):
        with self._state_lock:
            if not self._geometry_dirty:
                return
            snapshot = dict(self._window_state)
            self._geometry_dirty = False
        try:
            database.save_setting("window_state", snapshot)
        except Exception as e:
            _log(f"Save state error: {e}")

    def _single_instance_listener(self):
        while not self._exiting:
            try:
                conn, _ = self._lock_socket.accept()
                try:
                    data = conn.recv(1024).decode(errors="ignore").strip()
                    if data == "WAKE_UP":
                        self._on_open()
                finally:
                    conn.close()
            except OSError:
                break
            except Exception as e:
                _log(f"Single-instance listener warning: {e}")

    def _check_single_instance(self):
        """Ensure only one instance of the app is running."""
        try:
            self._lock_socket = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            exclusive = getattr(socket, "SO_EXCLUSIVEADDRUSE", None)
            if exclusive is not None:
                self._lock_socket.setsockopt(socket.SOL_SOCKET, exclusive, 1)
            self._lock_socket.bind((self.HOST, self.LOCK_PORT))
            self._lock_socket.listen(5)

            t = threading.Thread(target=self._single_instance_listener, name="InstanceLock", daemon=True)
            t.start()
            return True
        except OSError:
            # Port is already bound, meaning another instance is running.
            # Connect to it and tell it to wake up.
            try:
                s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
                s.settimeout(2.0)
                s.connect((self.HOST, self.LOCK_PORT))
                s.sendall(b"WAKE_UP")
                s.close()
            except Exception:
                pass
            return False

    # --- Server ---
    def _start_server(self):
        try:
            import uvicorn
            # Avoid uvicorn DefaultFormatter crash when sys.stdout/sys.stderr is None (--noconsole)
            log_cfg = None if (sys.stdout is None or sys.stderr is None) else uvicorn.config.LOGGING_CONFIG
            config = uvicorn.Config(
                app,
                host=self.HOST,
                port=self.PORT,
                log_level="warning",
                log_config=log_cfg,
                access_log=False,
            )
            server = uvicorn.Server(config)
            self._uvicorn_server = server
            _log(f"Starting uvicorn on {self.HOST}:{self.PORT} (log_config={'default' if log_cfg else 'None'})")
            server.run()
            _log("uvicorn exited cleanly.")
        except Exception as e:
            _log(f"FATAL server exception: {type(e).__name__}: {e}\n{traceback.format_exc()}")

    # --- Tray Icon ---
    def _tray_worker(self):
        icon_path = get_resource_path("icon.png")
        if not os.path.exists(icon_path):
            _log(f"Tray icon missing: {icon_path}")
            return

        try:
            with Image.open(icon_path) as raw_img:
                img = raw_img.convert("RGBA")
            self.tray_icon = Icon(
                "EzBill",
                img,
                "EzBill",
                menu=Menu(
                    MenuItem("Open Dashboard", self._on_open, default=True),
                    MenuItem("Exit", self._on_exit),
                ),
            )
            _log("Tray icon starting.")
            self.tray_icon.run()
        except Exception as e:
            _log(f"[Tray Warning] Could not start tray icon: {e}")

    def _create_tray(self):
        tray_thread = threading.Thread(target=self._tray_worker, name="TrayIcon", daemon=True)
        tray_thread.start()

    def _on_open(self, icon=None, item=None):
        if self.window and not self._exiting:
            try:
                with self._state_lock:
                    self._is_minimized = False
                self.window.show()
                self.window.restore()
            except Exception as e:
                _log(f"[Window Error] Restore failed: {e}")

    def _deferred_hide(self):
        if self.window and not self._exiting:
            try:
                self.window.hide()
            except Exception as e:
                _log(f"Window Hide Error: {e}")

    def _on_closing(self):
        """Intercepts window close to hide to tray instead (deferred so FormClosing cancels cleanly)."""
        t = threading.Timer(0.02, self._deferred_hide)
        t.daemon = True
        t.start()
        return False

    def _on_shown(self):
        _log("Window shown.")
        # Wait a tiny beat for initial WinForms placement events to settle before persisting geometry
        def _enable_persistence():
            with self._state_lock:
                self._ready_for_geometry = True
        t = threading.Timer(0.8, _enable_persistence)
        t.daemon = True
        t.start()

    def _on_exit(self, icon=None, item=None):
        """Gracefully flush state, stop server, close resources, and terminate."""
        with self._state_lock:
            if self._exiting:
                return
            self._exiting = True
            if self._save_timer:
                self._save_timer.cancel()
                self._save_timer = None
        _log("Shutting down EzBill.")
        try:
            self._save_state()
        except Exception:
            pass
        try:
            if self._uvicorn_server:
                self._uvicorn_server.should_exit = True
            if self.server_thread and self.server_thread.is_alive():
                self.server_thread.join(timeout=2.0)
        except Exception:
            pass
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
        """Runs on pywebview's startup helper thread once GUI loop starts."""
        # Wait until the window is actually shown before spinning up pystray's Win32 loop
        try:
            if self.window:
                self.window.events.shown.wait(10)
        except Exception:
            pass
        self._create_tray()

    # --- Main Loop ---
    def run(self):
        _install_excepthooks()
        _log(f"Launching EzBill (frozen={getattr(sys, 'frozen', False)}, pid={os.getpid()})")

        # 1. Single Instance Check (Ensures only one EzBill is open)
        if not self._check_single_instance():
            _log("Another instance is already running; sent WAKE_UP and exiting.")
            os._exit(0)

        # 2. Initialize database
        database.init_db()

        # 3. Start FastAPI in a daemon thread
        self.server_thread = threading.Thread(target=self._start_server, name="FastAPIServer", daemon=True)
        self.server_thread.start()

        # 4. Wait for server /api/health readiness
        if not wait_for_server(self.HOST, self.PORT, timeout=15, server_thread=self.server_thread):
            _log("[FATAL] Server failed to start.")
            try:
                ctypes.windll.user32.MessageBoxW(
                    0,
                    f"EzBill failed to start its local backend server.\nCheck log: {_get_log_path()}",
                    "EzBill Startup Error",
                    0x10,
                )
            except Exception:
                pass
            os._exit(1)

        _log("Backend health check passed.")

        # 5. Open native window with persistent WebView2 profile (eliminates cold-profile stalls)
        api = NativeAPI(None)

        saved_state = database.get_setting("window_state")
        self._window_state, was_repaired = _sanitize_window_state(saved_state)
        self._is_maximized = bool(self._window_state.get("maximized", False))
        if was_repaired:
            database.save_setting("window_state", self._window_state)

        self.window = webview.create_window(
            "EzBill",
            f"http://{self.HOST}:{self.PORT}",
            width=self._window_state["width"],
            height=self._window_state["height"],
            x=self._window_state["x"],
            y=self._window_state["y"],
            maximized=self._is_maximized,
            min_size=(900, 600),
            background_color="#09050d",
            js_api=api,
        )
        api._window = self.window

        # Register lifecycle & geometry events (all lock-safe, zero cross-thread Form property reads)
        self.window.events.shown += self._on_shown
        self.window.events.closing += self._on_closing
        self.window.events.minimized += self._on_minimized
        self.window.events.maximized += self._on_maximized
        self.window.events.restored += self._on_restored
        self.window.events.resized += self._on_resized
        self.window.events.moved += self._on_moved

        webview_cache = os.path.join(database.get_app_dir(), "webview_cache")
        os.makedirs(webview_cache, exist_ok=True)
        _log(f"Starting webview (cache={webview_cache}).")

        # Persistent WebView2 profile speeds up launch and preserves localStorage (theme, etc.)
        webview.start(
            func=self._on_webview_started,
            private_mode=False,
            storage_path=webview_cache,
        )

        # Shutdown
        self._on_exit()


if __name__ == "__main__":
    EzBillApp().run()
