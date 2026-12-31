# Industrial Hub

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Platform: Windows](https://img.shields.io/badge/Platform-Windows-blue.svg)](https://microsoft.com/windows)

**Industrial Hub** is an open-source Windows desktop utility and community management hub designed for power users, gaming communities, and server administrators. Built on Electron, React, and native Windows APIs, the application operates strictly at the OS desktop level with zero process injection or intrusive hooks.

---

## ✨ Key Features

### 🖥️ Display Contrast & Gamma Calibration
- **System-Wide Hardware Gamma Adjustment:** Calibrate monitor gamma ramps directly through the standard Windows GDI API (`SetDeviceGammaRamp`).
- **Global Pass-Through Shortcut:** Toggle between calibrated and standard display contrast using standard Windows `RegisterHotKey` API (no low-level keyboard hooks or keystroke capture).
- **Fail-Safe Profile Restoration:** Automatically resets monitor gamma tables back to the operating system default when exiting, minimizing, or upon unexpected process termination.

### 👥 Discord Community & Clan Management
- **Administrative Command Center:** Manage Discord community servers, verify role hierarchy permissions, and streamline moderation workflows.
- **Dynamic Voice & Ticket Automation:** Create temporary voice channels on demand and organize player recruitment tickets.
- **Roster & Activity Analytics:** Track attendance, role changes, and member statistics with rich interactive visual charts.

### 📐 Industrial Conveyors & Binds Manager
- **Conveyor Pipeline Designer:** Design, simulate, and export industrial conveyor filter and piping configurations.
- **Binds & Configuration Manager:** Generate, customize, and safely export game binds and auto-detected client configs.
- **Clipboard Integration:** Export generated configuration strings and binds safely using the standard Windows Clipboard API.

---

## 🔒 Privacy, Security & Architecture Transparency

- **Open-Source Client vs Private Backend:** This desktop client (`industrial-hub`) and the Rust icon CDN (`industrial-hub-assets`) are open-source under the **MIT License**. The hosted cloud API (`Industrial Hub Server`) and Discord bot (`Discord_Hub`) are **private services** to protect bot tokens, infrastructure secrets, community databases, and anti-abuse controls.
- **No Keystroke Logging & No Foreign Process Access:** Hotkey detection uses the standard Windows `RegisterHotKey` API exclusively for toggling display contrast. The app never injects DLLs, reads game memory, or installs kernel drivers.
- **Strictly Opt-In Telemetry:** Both anonymous hardware diagnostics and anonymized conveyor template sharing are **disabled by default (Opt-In)** and can be enabled or disabled at any time in **Settings** (or during Initial Setup). See our [Privacy Policy](PRIVACY.md) for exact details.
- **Code Signing Status:** Free code signing via SignPath.io / SignPath Foundation is our **target policy** (application pending approval). Current builds are signed with a local self-signed Authenticode certificate (`CN=Industrial Studio, O=Kozak`, SHA-1 `F275C9D48A3325871DB04B0FDFB5701BE34802B7`, SHA-256 `56946C8DD4AA4E3711C924227D269E46EC36854FA944766D93C80862A9A35B46`). Full details in [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md).

---

## 🛠️ Building from Source

### Prerequisites
- Windows 10 / 11 (x64)
- [Node.js](https://nodejs.org/) v20.x or higher
- [.NET Framework 4.5+](https://dotnet.microsoft.com/) (includes `csc.exe` in `C:\Windows\Microsoft.NET\Framework64\v4.0.30319`)

### Steps

1. **Clone the repository:**
   ```powershell
   git clone https://github.com/kozhaki-vik/industrial-hub.git
   cd industrial-hub
   ```

2. **Install dependencies:**
   ```powershell
   npm ci
   ```

3. **Build the application:**
   This step compiles the native C# helper (`scripts/compile-native.js`) and builds the React frontend with Vite:
   ```powershell
   npm run build
   ```

4. **Package Windows binaries:**
   Generates both the NSIS installer and the standalone portable executable in the `release/` directory:
   ```powershell
   npx electron-builder --win --publish never
   ```

---

## 📜 Policies & Legal

* **Terms of Service:** Read our [Terms of Service](TERMS.md) governing the desktop application and the Discord bot integration (also available on [GitHub Pages](https://kozhaki-vik.github.io/industrial-hub/terms.html)).
* **Privacy Policy:** Detailed data minimization, Opt-In telemetry, `deviceId`, and Discord data processing practices are documented in our [Privacy Policy](PRIVACY.md) (also available on [GitHub Pages](https://kozhaki-vik.github.io/industrial-hub/privacy.html)).
* **Code Signing Policy:** See [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md) (SignPath.io application pending; current builds signed with local self-signed Authenticode certificate).
* **Committers and Reviewers:** [Dmytro Kondratenko (@kozhaki-vik)](https://github.com/kozhaki-vik)

---

## 📄 License

The Desktop client (`industrial-hub`) and icon repository (`industrial-hub-assets`) are licensed under the **MIT License**. See the [LICENSE](LICENSE) file for complete details.
