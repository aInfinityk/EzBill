# Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
"""
build.py — EzBill Build System

Orchestrates the entire build pipeline:
  1. Builds the React frontend (unless --skip-frontend is passed)
  2. Bundles everything into a standalone .exe via PyInstaller
  3. Compiles a Windows Installer via Inno Setup (if available)

Usage:
    cd <project_root>
    python Installer/build.py [--skip-frontend]

Output:
    Installer/output/EzBill.exe          — Standalone app
    Installer/output/EzBill_Setup.exe    — Windows Installer (if Inno Setup is installed)
"""

import argparse
import os
import shutil
import subprocess
import sys

# --- Configuration ---
PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INSTALLER_DIR = os.path.join(PROJECT_ROOT, "Installer")
ASSETS_DIR = os.path.join(INSTALLER_DIR, "assets")
OUTPUT_DIR = os.path.join(INSTALLER_DIR, "output")
FRONTEND_DIR = os.path.join(PROJECT_ROOT, "frontend")
BACKEND_DIR = os.path.join(PROJECT_ROOT, "backend")

APP_NAME = "EzBill"
ENTRY_SCRIPT = os.path.join(BACKEND_DIR, "launcher.py")
ICON_ICO = os.path.join(ASSETS_DIR, "icon.ico")
ICON_PNG = os.path.join(ASSETS_DIR, "icon.png")
FRONTEND_DIST = os.path.join(FRONTEND_DIR, "dist")
ISS_SCRIPT = os.path.join(INSTALLER_DIR, "setup.iss")


def run(cmd, cwd=None, label=""):
    """Run a shell command and exit on failure."""
    print(f"  -> {label or cmd}")
    result = subprocess.run(cmd, shell=True, cwd=cwd)
    if result.returncode != 0:
        print(f"\n  [FAIL] FAILED: {label or cmd}")
        sys.exit(1)


def step_frontend(skip_frontend: bool = False):
    """Step 1: Build the React frontend."""
    print("\n==============================================")
    print("  Step 1/3 - Building Frontend")
    print("==============================================")

    if skip_frontend:
        if not os.path.isdir(FRONTEND_DIST) or not os.path.isfile(os.path.join(FRONTEND_DIST, "index.html")):
            print(f"  [FAIL] --skip-frontend was specified, but '{FRONTEND_DIST}' does not exist or is incomplete.")
            print("  [INFO] Run 'cd frontend && npm run build' or omit --skip-frontend.")
            sys.exit(1)
        print("  [OK] --skip-frontend specified; reusing existing frontend/dist.")
        return

    if not os.path.exists(os.path.join(FRONTEND_DIR, "node_modules")):
        run("npm install", cwd=FRONTEND_DIR, label="npm install")
    run("npm run build", cwd=FRONTEND_DIR, label="npm run build")


def step_pyinstaller():
    """Step 2: Bundle into a standalone .exe."""
    print("\n==============================================")
    print("  Step 2/3 - Bundling with PyInstaller")
    print("==============================================")

    # Clean previous build artifacts from project root (not from Installer/output)
    for d in ["build", "dist"]:
        p = os.path.join(PROJECT_ROOT, d)
        if os.path.exists(p):
            shutil.rmtree(p)
    spec = os.path.join(PROJECT_ROOT, f"{APP_NAME}.spec")
    if os.path.exists(spec):
        os.remove(spec)

    # PyInstaller --add-data uses ; as separator on Windows
    sep = ";"
    add_data = [
        f'--add-data="{FRONTEND_DIST}{sep}frontend/dist"',
        f'--add-data="{ICON_PNG}{sep}."',
    ]

    # Use backend venv python if available to ensure all installed packages are bundled
    venv_python = os.path.join(BACKEND_DIR, "venv", "Scripts", "python.exe")
    python_cmd = f'"{venv_python}"' if os.path.exists(venv_python) else "python"

    hidden_imports = [
        '--hidden-import="pymupdf"',
    ]

    cmd = " ".join([
        f"{python_cmd} -m PyInstaller",
        "--noconsole",
        "--onefile",
        "--clean",
        *hidden_imports,
        f'--name="{APP_NAME}"',
        f'--icon="{ICON_ICO}"',
        *add_data,
        f'"{ENTRY_SCRIPT}"',
    ])

    run(cmd, cwd=PROJECT_ROOT, label=f"PyInstaller -> {APP_NAME}.exe")

    # Move the built exe to Installer/output
    built_exe = os.path.join(PROJECT_ROOT, "dist", f"{APP_NAME}.exe")
    target_exe = os.path.join(OUTPUT_DIR, f"{APP_NAME}.exe")
    os.makedirs(OUTPUT_DIR, exist_ok=True)

    if os.path.exists(built_exe):
        if os.path.exists(target_exe):
            os.remove(target_exe)
        shutil.move(built_exe, target_exe)
        print(f"  [OK] Moved to: Installer/output/{APP_NAME}.exe")
    else:
        print(f"  [FAIL] Expected output not found at: {built_exe}")
        sys.exit(1)

    # Clean up temporary PyInstaller artifacts from root
    for d in ["build", "dist"]:
        p = os.path.join(PROJECT_ROOT, d)
        if os.path.exists(p):
            shutil.rmtree(p)
    spec = os.path.join(PROJECT_ROOT, f"{APP_NAME}.spec")
    if os.path.exists(spec):
        os.remove(spec)


def step_inno_setup():
    """Step 3: Compile the Windows Installer using Inno Setup."""
    print("\n==============================================")
    print("  Step 3/3 - Creating Windows Installer")
    print("==============================================")

    # Locate Inno Setup compiler
    iscc_paths = [
        r"C:\Program Files (x86)\Inno Setup 6\ISCC.exe",
        r"C:\Program Files\Inno Setup 6\ISCC.exe",
        os.path.join(os.environ.get("LOCALAPPDATA", ""), r"Programs\Inno Setup 6\ISCC.exe"),
        shutil.which("ISCC") or "",
    ]
    iscc = next((p for p in iscc_paths if p and os.path.exists(p)), None)

    if not iscc:
        print("  [WARN] Inno Setup not found. Skipping installer compilation.")
        print("  [INFO] To create a proper Setup.exe installer:")
        print("    1. Download Inno Setup 6 from: https://jrsoftware.org/isdl.php")
        print("    2. Install it (default path is fine)")
        print("    3. Re-run this build script")
        print("\n  Your standalone app is still available at:")
        print(f"    Installer/output/{APP_NAME}.exe")
        return

    run(f'"{iscc}" "{ISS_SCRIPT}"', label="Inno Setup -> EzBill_Setup.exe")
    print(f"  [OK] Installer created at: Installer/output/{APP_NAME}_Setup.exe")


def parse_args():
    parser = argparse.ArgumentParser(description="EzBill Windows desktop build pipeline.")
    parser.add_argument(
        "--skip-frontend",
        action="store_true",
        help="Reuse an existing frontend/dist bundle instead of running npm run build.",
    )
    return parser.parse_args()


def main():
    args = parse_args()

    print("=" * 46)
    print("   EzBill - Build System")
    print("=" * 46)

    # Verify prerequisites
    if not os.path.exists(ENTRY_SCRIPT):
        print(f"[FAIL] Entry script not found: {ENTRY_SCRIPT}")
        sys.exit(1)
    if not os.path.exists(ICON_ICO):
        print(f"[FAIL] Icon not found: {ICON_ICO}")
        sys.exit(1)

    step_frontend(skip_frontend=args.skip_frontend)
    step_pyinstaller()
    step_inno_setup()

    print("\n" + "=" * 46)
    print("   Build Complete!")
    print("=" * 46)
    setup_path = os.path.join(OUTPUT_DIR, f"{APP_NAME}_Setup.exe")
    print(f"\n  Standalone App : Installer/output/{APP_NAME}.exe")
    if os.path.exists(setup_path):
        print(f"  Installer      : Installer/output/{APP_NAME}_Setup.exe")
    print()


if __name__ == "__main__":
    main()
