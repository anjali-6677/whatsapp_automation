# WhatsApp Automation Modern

An Electron-based desktop app for automating WhatsApp messaging with a clean UI, safe throttling, message personalization, and data-cleaning tools.  
Built by **Flutebyte Technologies**.

---

## ✨ Features

- **Excel/CSV Import**
  - Upload contact lists with a required `Phone` column and optional `companyName` / `company`.
  - Phone numbers auto-normalize using your country code.

- **Dynamic Placeholders**
  - Use `{companyName}` / `{company}` (and variants like `{ company_name }`, `{company-name}`, `{ companyName }`).
  - Placeholders resolve per-row; message still sends if a placeholder is empty.

- **File Attachments**
  - Attach a **PDF** or an **Image** with each message.

- **Delay & Send Limit**
  - Pick a min–max delay (seconds) to reduce ban risk.
  - Cap the number of **successful** sends per run.

- **🧹 Data Cleaner**
  - Whitelist/Blacklist keywords to quickly filter scraped leads.
  - Generates a cleaned file and summary; load it back into the sender.

- **Results Tracking**
  - `result_<timestamp>.xlsx` – per-run report (success/failure per contact).
  - `results.json` – persistent cache including `whatsappAvailable` to skip non-WhatsApp numbers later.
  - Resume next batch: remembers which numbers were successfully sent (per source file) and automatically skips them in future runs. Combine with Send Limit (e.g., 250/day) to continue seamlessly next day.

- **Inline Contact Editing (New)**
  - Edit contacts in a table before sending (add/delete/modify rows).
  - Undo last edit.

- **Template Manager (New)**
  - Create, save, update, delete multiple message templates (supports placeholders).
  - Quick insert into message box.

- **Preview Mode (New)**
  - Send to **yourself** first to verify content & attachments.

- **Availability Check Only (New)**
  - Scan numbers for WhatsApp availability without sending any message.

- **Compliance & Safety (Planned)**
  - Smarter rate limiting and account health indicators.

- **UX Enhancements (Planned)**
  - Drag & drop for files, live progress + ETA, Dark/Light theme toggle.

---

## 🚀 Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) v16+
- `npm` (bundled with Node)

### Install
```bash
npm install
```

### Run (Development)

```bash
npm start
```

### Tests

```bash
npm test
```

---

## 🛠 Usage

1. **Country Code**
   Enter e.g. `91` (supports `+91XXXXXXXXXX`, `91XXXXXXXXXX`, `XXXXXXXXXX`).

2. **Load Contacts**
   Click the drop zone or drag a file to choose `.xlsx` or `.csv` with `Phone`. Add `companyName` for personalization.

3. **(Optional) Attachments**
   **Select PDF** or **Select Image**.

4. **Write Message**
   Use placeholders like `{companyName}`. Variants with spaces/underscores/hyphens are supported.
   You can also insert `{director_name}` (aliases: `{directorName}`, `{director}`, `{director-name}`, `{director name}`). The placeholder works with spaces inside the braces, and matching is case-insensitive. Add a `director_name` column to your CSV/XLSX to personalize.
   The app also tracks sent progress per selected Excel/CSV, so when you pick the same file again, it continues with the next set of unsent contacts.

5. **Delays & Limits**
   Set min–max delay (seconds) and a safe send limit for the run.

6. **(Optional) Data Cleaning**
   Open **🧹 Data Cleaner**, configure whitelist/blacklist, **Clean Data**, then **Load Cleaned Data**.

7. **Start**
   Click **Start Automation** ➝ scan WhatsApp QR ➝ monitor logs/progress.

8. **Outputs**
   Check `result_<timestamp>.xlsx` for run summary and `results.json` for persistent availability cache.

---

## 📂 Outputs & Caches

* `result_<timestamp>.xlsx` – per-run delivery report.
* `results.json` – persistent store with original fields plus `whatsappAvailable`.
* `*_cleaned_*.xlsx` – Data Cleaner output.

> To re-check all numbers, delete `results.json`.

---

## 🧭 Project Structure (high-level)

```
root/
├─ main.js                 # Electron main process; creates BrowserWindow; IPC handlers
├─ preload.js              # Secure bridge (contextIsolation) exposing IPC-safe APIs
├─ renderer.js             # UI logic: events, form state, progress, template usage
├─ index.html              # App UI (buttons, inputs, tables)
├─ TemplateManager.js      # CRUD for message templates (persist/read templates)
├─ AvailabilityCache.js    # Helpers for results.json & availability flags
├─ cleanData.js            # Keyword filtering; writes cleaned sheets
├─ sanitizeId.js           # Utility for DOM/IDs/file-safe names
├─ personalizeMessage.js   # Placeholder parsing & replacement
├─ delayRandom.js          # Randomized delay in [min, max] sec
├─ getCompanyName.js       # Extracts company name from row/aliases
├─ cacheRegistration.js    # Registers/updates cache entries (per run)
├─ package.json            # Scripts/deps; Electron, whatsapp-web.js, xlsx, jest
└─ README.md               # You are here
```

> Note: Some filenames may be internal utilities. If you rename/move them, update imports accordingly.

---

## 🧩 Architecture & Data Flow

1. **Renderer (UI)** gathers inputs (country code, files, message, delays, mode flags)
2. **Preload** exposes minimal, typed IPC APIs to the renderer (contextIsolation on)
3. **Main** receives IPC calls:

   * Parses Excel/CSV ➝ normalizes phone numbers
   * Manages WhatsApp client session (whatsapp-web.js)
   * Applies send throttling, availability checks
   * Writes reports to `result_<timestamp>.xlsx` and `results.json`
4. **Utilities** handle placeholders, delays, cache, and cleaning

---

## 🔌 IPC Overview (typical channels)

> Your app may already use equivalents; align names with your current code.

* `contacts:parse` → main
  **Args:** file path, country code
  **Returns:** parsed contacts array

* `contacts:set` → main
  **Args:** updated contacts array (after inline edits)
  **Returns:** OK

* `templates:list|create|update|delete` → main
  Manage message templates.

* `run:start` → main
  **Args:** { message, filePaths, delays, sendLimit, mode }
  **Returns (stream/logs):** progress, per-row results

* `cleaner:run` → main
  **Args:** file path, whitelist[], blacklist[]
  **Returns:** summary + cleaned file path

> Keep payloads minimal and validate on the **main** side.

---

## 🧪 Testing

* **Unit**: Utilities like `personalizeMessage`, `delayRandom`, `cleanData`, `normalizePhoneNumber`
* **How**:

  ```bash
  npm test
  ```
* **Guidelines**:

  * Cover edge-cases (missing `companyName`, empty placeholders, non-digit phone chars).
  * Assert `delayRandom` bounds and distribution.
  * Test cleaner with tricky whitelist/blacklist overlaps.

---

## 📦 Packaging (.exe & .dmg) — electron-builder

### Prerequisites
- macOS: Xcode Command Line Tools; Apple ID & app-specific password if notarizing
- Windows: none on Windows; on macOS install `wine` (e.g., `brew install --cask wineskin`) to cross-build

### OS constraints
- macOS `.dmg` must be built on macOS for signing/notarization
- Windows `.exe` can be built on Windows or macOS with `wine`; signing requires a Windows code-signing certificate or service

### How to build
```bash
# macOS -> DMG
npm run build:mac

# Windows -> portable EXE (recommended)
npm run build:win:portable

# Optional Windows installer
npm run build:win:nsis

# Build both Windows artifacts
npm run build:win

# Build both platforms (on respective OS)
npm run build:all
```

Portable builds keep their settings in a `userdata/` folder next to the executable.

Update the app version via the `version` field in `package.json`.

### Windows builds
- Portable (no installer): `npm run build:win:portable` → output in `dist/`
- Installer (NSIS): `npm run build:win:nsis`
Tip: portable build stores data in `<app-folder>/userdata` when run on Windows.

### Build & Verify (macOS)
```bash
rm -rf dist
npm run build:mac
npm run verify:pack
```

If `verify:pack` fails, it will print which files were missing from `app.asar`.
The compatibility shim `cleanNumbers.js` prevents runtime crashes if any code still requires `./cleanNumbers`.

### macOS Permissions
The app needs several privacy permissions on macOS to control other apps reliably:

- **Accessibility** – required for simulated input.
- **Input Monitoring** – needed if the app reads keystrokes.
- **Automation** – allows sending AppleEvents to other apps.

On first launch the app will prompt for these. If prompts do not appear, open **System Settings → Privacy & Security** and grant the permissions manually.

---

## 🔐 Notes & Safety

* Automating WhatsApp can violate WhatsApp ToS; proceed responsibly and at your own risk.
* Use conservative delays, preview to self, and send limits to minimize account risk.
* Store sensitive files outside of your repo; avoid committing `results.json`.

---

## ❓FAQ

**Q:** My placeholder `{companyName}` didn’t render.
**A:** Ensure your sheet has `companyName` or `company`. Variants like `{ company_name }` also work.

**Q:** Some numbers were skipped.
**A:** They were probably cached as `whatsappAvailable = false` in `results.json`. Delete that file to force re-check.

**Q:** Old session keeps logging me out.
**A:** Clear the `.wwebjs_auth` session folder when moving runs between machines/profiles; keep one stable session per machine.

---

## 👥 Contributing

* Prefer small PRs per feature (Templates, Cleaner, Availability checker, etc.).
* Include tests for utilities.
* Update this README when adding/removing user-facing features.
