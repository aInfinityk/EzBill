# Security Policy

## Supported Versions

| Version | Supported |
| ------- | --------- |
| 4.0.x   | Yes       |
| < 4.0   | No        |

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities, exposed credentials, or exploit reports.

Instead, report vulnerabilities privately to the repository maintainer (**Chirag Kumar** / `aInfinityk`) via GitHub Security Advisories or private contact channels. Please include:
- A clear description of the issue and affected component/endpoint
- Steps to reproduce or a minimal proof-of-concept
- Potential impact and any suggested remediation

We aim to acknowledge reports within 48 hours and coordinate a fix before public disclosure.

## Credential Exposure & Remediation Notice

Earlier commits in the public repository history accidentally tracked `backend/settings.json.bak`, which contained SMTP App Passwords, along with `backend/registry.json.bak` and build artifacts.

If you are maintaining or mirroring this repository:
1. **Rotate all exposed SMTP App Passwords immediately** from your email provider's account security settings (e.g., Google Account App Passwords, Yahoo Account Security, Microsoft App Passwords) and generate fresh credentials before running EzBill.
2. **Purge exposed `.bak` files and large dependency artifacts from Git history** using `git filter-repo` (never rely solely on `git rm --cached`, as historical commits retain the blob contents).
3. **Verify `.gitignore` rules** (`*.bak`, `backend/*.bak`, `*.log`, `backend/*.db*`) before pushing any commits.

## Local Storage & Runtime Security Model

- EzBill runs locally on `127.0.0.1` (auto-selected port `8000–8050` in desktop mode) and stores its SQLite database (`app_data.db`), WebView2 cache, and local backups under `%APPDATA%\EzBill\` when packaged.
- SMTP credentials and customer records remain on the user's local machine; EzBill does not transmit telemetry or credentials to third-party servers other than the user-configured SMTP provider.
- Do not expose the local FastAPI server port to untrusted networks, as local endpoints are designed for single-user desktop access.
