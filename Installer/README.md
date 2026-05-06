# Command Center Installer System

This directory contains the tools necessary to build and package Command Center into a standalone executable and a professional Windows installer.

## Directory Structure

- `build.py` — The main orchestrator script. Run this to build the project.
- `setup.iss` — The Inno Setup script used to generate the final `CommandCenter_Setup.exe` installer.
- `assets/` — Contains the application icon in both `.png` and `.ico` formats.
- `output/` — The destination folder for the built binaries (`.exe` files).

## How to Build

1. Open a terminal/command prompt in the **project root directory**.
2. Run the build script:
   ```bash
   python Installer/build.py
   ```

The script performs the following steps:
1. **Frontend Build**: Runs `npm run build` to compile the React frontend (if not already built).
2. **PyInstaller Bundle**: Bundles the Python backend, React frontend, and all dependencies into a single, standalone executable (`CommandCenter.exe`).
3. **Windows Installer**: If Inno Setup is installed, it compiles a professional `Setup.exe` installer.

## Setting up Inno Setup (For the `.exe` Installer)

To generate a true Windows Installer (`CommandCenter_Setup.exe`) that handles start menu shortcuts, desktop icons, and uninstallation, you need to install Inno Setup:

1. Download **Inno Setup 6** from: https://jrsoftware.org/isdl.php
2. Install it using the default settings.
3. Run `python Installer/build.py` again.

If Inno Setup is not installed, the build script will still successfully generate the standalone `CommandCenter.exe` application in the `output/` folder, which can be run directly.
