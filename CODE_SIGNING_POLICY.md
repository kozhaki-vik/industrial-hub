# Code Signing Policy

## 1. Current Signing Status

Free open-source code signing provided by [SignPath.io](https://signpath.io/) with a certificate from the [SignPath Foundation](https://signpath.org/) is the **target code signing policy** for Industrial Hub. Our application to the SignPath Foundation program is currently **pending review and has not yet been approved**.

Until SignPath approval is granted, current Windows builds are signed with a **local self-signed Authenticode certificate** (with RFC 3161 SHA-256 timestamping via `http://timestamp.digicert.com`) so that every installer and portable binary carries a verifiable integrity signature checked by the application updater. Because this certificate is self-signed and not rooted in the default Windows Trusted Root Certification Authorities store, **Windows Defender SmartScreen may display an "Unknown publisher" warning** until either the build builds reputation or SignPath signing is enabled.

### Public Certificate Fingerprints (No Private Keys)

The following **public** certificate metadata is published for transparent verification (private keys are never committed or distributed):

- **Active release certificate:**
  - **Subject:** `CN=Industrial Studio, O=Kozak`
  - **Validity:** `2026-09-13` to `2036-09-13`
  - **SHA-1 Thumbprint:** `F275C9D48A3325871DB04B0FDFB5701BE34802B7`
  - **SHA-256 Fingerprint:** `56946C8DD4AA4E3711C924227D269E46EC36854FA944766D93C80862A9A35B46`
- **Legacy transition thumbprints recognized by the self-updater (older builds):**
  - `CF5FD177247FC2EEB561B69BE223EF0757218C08` (`2026–2027`)
  - `4061B8CF1678362998377C36C8F16A505ED8CE34` (`2026–2036`)

You can verify any downloaded `.exe` locally in PowerShell:

```powershell
Get-FileHash ".\Industrial Hub Setup <VERSION>.exe" -Algorithm SHA256
Get-AuthenticodeSignature ".\Industrial Hub Setup <VERSION>.exe" | Select-Object Status, SignerCertificate
```

## 2. Project Overview & Architecture Transparency
The Industrial Hub Windows desktop client (`industrial-hub`) and Rust icon assets (`industrial-hub-assets`) are open-source under the MIT License and publicly auditable at:  
[https://github.com/kozhaki-vik/industrial-hub](https://github.com/kozhaki-vik/industrial-hub)

The hosted cloud API server (`Industrial Hub Server`) and Discord bot (`Discord_Hub`) are **private services** to protect bot tokens, infrastructure secrets, community databases, and anti-abuse controls.

## 3. Roles and Responsibilities
- **Author:** Dmytro Kondratenko (@kozhaki-vik)
- **Committer:** Dmytro Kondratenko (@kozhaki-vik)
- **Release Approver:** Dmytro Kondratenko (@kozhaki-vik)

All commits and release tags originate from verified repository maintainers. Contributions and pull requests are reviewed and checked by automated CI validation prior to merging.

## 4. Build & Release Pipeline
- **CI Verification:** Automated GitHub Actions workflows build and verify the desktop client on clean Windows runners.
- **Reproducible Packaging:** Build configuration, dependencies (`package-lock.json`), and compilation scripts (`scripts/compile-native.js`, `scripts/sign-windows.cjs`) are version-controlled in this repository.
- **Transition to SignPath:** Once SignPath Foundation approval is completed, release signing will move exclusively to SignPath.io automated CI triggers with signed release approvals, keeping signing keys strictly inside SignPath infrastructure.

## 5. Privacy and Security Commitments
- Diagnostic telemetry and anonymized conveyor template sharing are **strictly Opt-In** (disabled by default) and can be toggled at any time in **Settings**.
- No personal documents, browser histories, or keystrokes are collected.
- For complete details on data handling and privacy protections, see [PRIVACY.md](PRIVACY.md).
