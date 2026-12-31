# Privacy Policy

**Effective Date:** December 31, 2026  
**Application:** Industrial Hub (Desktop Application, Website & Discord Bot)  
**Maintainer:** Dmytro Kondratenko (@kozhaki-vik)  
**Hosted Version:** [https://kozhaki-vik.github.io/industrial-hub/privacy.html](https://kozhaki-vik.github.io/industrial-hub/privacy.html)  
**Terms of Service:** [TERMS.md](TERMS.md)

---

## 1. Principles of Operation

Industrial Hub is a Windows desktop utility (open-source client under MIT), website, and private Discord bot/API backend designed to operate transparently and with minimal data collection:

- **No Personal File Inspection:** The application does not scan, read, or upload personal documents, browser history, desktop files, or unrelated user directories.
- **No Keystroke Logging:** The application does not record, log, or transmit keystrokes or input text. Global shortcuts use standard Windows `RegisterHotKey` API exclusively for display contrast toggling.
- **No Process Injection:** The application does not attach debuggers, read foreign process memory, hook DirectX/Vulkan APIs, or inject DLLs into third-party games or applications.
- **No Commercial Tracking or Profiling:** There are no advertising SDKs, behavioral analytics, or third-party marketing trackers included in the codebase.

---

## 2. Information Collected and Processed

### 2.1 Installation Identifier (`deviceId`) & Connection Heartbeat
- **Installation Identifier (`deviceId`):** To calculate active online installations, maintain WebSocket connection state, issue DPAPI-encrypted device tokens, and coordinate multi-admin Clan Manager sessions, the client stores a persistent `deviceId` in `C:\ProgramData\IndustrialHub\device-id` (protected with restricted NTFS ACL permissions for SYSTEM, Administrators, and the current user, with a fallback in per-user AppData storage).
  - For legacy compatibility on existing installations where no `device-id` file exists yet, Windows `HKLM\SOFTWARE\Microsoft\Cryptography\MachineGuid` is read once and converted into a one-way **SHA-256 hash** (the raw `MachineGuid` value is never transmitted). If unavailable, a random UUID v4 is generated.
  - Raw hardware serial numbers (CPU/motherboard/disk serials) are never read or transmitted.
- **Connection Heartbeat:** Periodic lightweight ping/pong messages are exchanged with `industrial-hub.duckdns.org` solely to detect disconnections and keep WebSocket state alive.

### 2.2 Optional Diagnostic Telemetry (Strictly Opt-In — Off by Default)
Diagnostic telemetry is **disabled by default**. Data is transmitted **only** if you explicitly turn on **Anonymous Diagnostic Telemetry** during Initial Setup or under **Settings → System & Diagnostics**:
- **Operating System Name & Architecture** (e.g., `Windows 11 x64`)
- **Processor Model & Core Count** (e.g., `AMD Ryzen 7 7800X3D`)
- **Total Physical RAM** (rounded GB)
- **Graphics Card Name (GPU):** queried on Windows via `Win32_VideoController` (`Name` property only)
- **Computer Hostname (`os.hostname()`):** sent only inside the optional hardware diagnostics payload when telemetry is explicitly opted in
- **Anonymous Section Navigation:** high-level route navigation events (such as `/conveyors` or `/gamma`) without form contents or keystrokes

When `hub_telemetry_enabled` is unset or `"false"`, none of the diagnostic hardware or navigation payloads above are sent.

### 2.3 Optional Conveyor Template Sharing (Strictly Opt-In — Off by Default)
Conveyor template sharing to the community moderation queue is **disabled by default**. Only when you explicitly enable **Share Anonymized Conveyor Templates** in **Settings** (`hub_conveyor_sharing_enabled = "true"`):
- The client sends **only** game filter settings: template name, optional category name/ID, item shortnames, categories, and `Min / Max / Buffer` limits.
- It **never** sends `deviceId`, `user_id`, email, IP metadata inside the payload, or personal file paths.

### 2.4 Critical Application Crash Reporting & Support Tickets
- If a critical uncaught error occurs, an error stack trace, client version, and `deviceId` may be sent to `/api/crash` to diagnose regressions.
- When you submit a support ticket or emoji suggestion, the message you enter, optional attached image, client version, and sanitized route information are transmitted to our support queue. Windows user profile paths (`C:\Users\<user>\`) are masked before sending.

### 2.5 User-Initiated Discord Integration & Bot Data
If you voluntarily link a Discord server or use the Discord bot:
- **Local Secret Storage:** Your `clan_secret` and device authentication tokens are encrypted on Windows via Electron `safeStorage` (**DPAPI**) and never stored in plaintext `localStorage`. On the server, only the **SHA-256 hash** (`clan_secret_hash`) is stored in SQLite.
- **Guild & Moderation Data:** Server IDs, channel IDs, role IDs, Discord user IDs/usernames/avatars, voice session durations (non-AFK), recruitment ticket applications, and optional ticket transcripts are processed strictly to operate clan features.
- **Steam Linking (`/link_steam`):** Optional public Steam ID and *Rust* hours played (only when voluntarily submitted).
- The bot does **not** record private Direct Messages (DMs) or arbitrary chat content outside configured commands, economy counters, and tickets.

### 2.6 Optional Website Account & Cloud Sync
If you optionally sign in on `industrial-hub.duckdns.org` (local login/password or Google/Discord OAuth), your email/username, OAuth provider ID, display name, avatar URL, and synced conveyor templates are stored solely to synchronize your personal library across devices. Session tokens are stored as SHA-256 hashes server-side and encrypted via DPAPI on desktop.

---

## 3. User Controls & Opt-In Management

1. **Initial Setup Wizard:** Anonymous diagnostic telemetry starts **unchecked (Off)** and is sent only if you explicitly enable it.
2. **Settings Menu:** You can toggle **Anonymous Diagnostic Telemetry** (`hub_telemetry_enabled`) and **Share Anonymized Conveyor Templates** (`hub_conveyor_sharing_enabled`) independently at any time under **Settings**.
3. **Device Data & Bot Removal:** Kicking or banning the Discord bot stops all processing for your guild. You may unlink your clan server at any time via **Clan Manager → Unlink** or `/hub_unlink`.

---

## 4. Data Retention and Security

- **Local Storage:** Personal binds, themes, and templates are stored locally in your user application data directory. Secrets (`dev_encrypted_key`, `device_token_encrypted`, `clan_secret_encrypted`, website session) use Windows DPAPI encryption.
- **Transport Security:** All communications with remote servers use TLS / WSS encryption.
- **No Third-Party Selling:** Collected data is never sold, leased, or shared with advertising or brokerage entities.

---

## 5. Contact and Deletion Requests

For questions regarding this Privacy Policy or to request deletion of stored guild, account, or telemetry data, open an issue in the official GitHub repository:  
[https://github.com/kozhaki-vik/industrial-hub/issues](https://github.com/kozhaki-vik/industrial-hub/issues)
