# Deployment, Configuration & Recovery Runbook (Moment Lab Classroom V2.0)

> **Authorization Policy (Updated 2026-12-14 per explicit owner instruction):** This repository does **not** deploy unattended on commit or alter Google Drive sharing / live student records silently. However, when **explicitly instructed by the database owner (`satitsiriwach@gmail.com`)**, authorized tooling or assistants may push verified commits to `origin/main`, update the code tail of the owner's single-file Apps Script `Code.gs` (preserving the top secrets/config block and legacy `MC_*` tabs), and publish a new Web App deployment version while recording the previous version number for rollback.

## 1. Account & Environment Separation

| Environment | Spreadsheet / Drive Storage | Access Policy | Allowed Data |
|---|---|---|---|
| **Local Dev / Automated QA** | In-memory mock (`scripts/mock_gas_v2.mjs`) | Localhost `127.0.0.1` only | Synthetic fixtures only (no real student PII) |
| **Staging Sandbox** | Dedicated sandbox Sheet + sandbox Drive folder (explicitly approved) | Sandbox account / teacher test group | Synthetic test roster & synthetic worksheet photos only |
| **Production (Teacher Database)** | Owner-approved Google Sheet + private Drive folder (`satitsiriwach@gmail.com`) configured in Script Properties / `.private/v2-config.json` | Restricted Drive folder (never Anyone with Link); keep Room PIN available for classroom rounds | Approved real roster & classroom rounds |

- Launcher metadata (`deployment-account.json`, `OPEN_CLASSROOM.url`, `.private/linked-webapp.json`) points to the owner-specified `satitsiriwach@gmail.com` Web App URL; storage IDs remain strictly inside gitignored `.private/v2-config.json` and Apps Script **Script Properties**.
- Never commit `.private/`, `apps-script/Secrets.gs`, `apps-script/Content.gs`, `*.xlsx`, or root `Code.gs`.

## 2. Script Properties Setup (Required Before First Run)

In the target Apps Script project (**Project Settings → Script Properties**), configure:

| Property Key | Required | Description |
|---|---|---|
| `ML_SPREADSHEET_ID` | Yes | Target Google Spreadsheet ID (sandbox for staging; school sheet for production) |
| `ML_DRIVE_FOLDER_ID` | Yes | Private Drive root folder ID for per-round worksheet uploads & private exports (**must remain restricted — never Anyone with Link**) |
| `ML_MAX_SESSIONS` | Optional | Maximum V2 rounds retained across rooms (default `10`; system never auto-deletes old rounds) |
| `ML_PIN_REQUIRED` | Optional | `'true'` (recommended for production) or `'false'` to require a per-round classroom PIN alongside 5-digit student ID |

Runtime lookup order in `apps-script/V2Storage.gs`:
1. `PropertiesService.getScriptProperties()` (primary)
2. Private bundle `ML_PRIVATE_CONFIG` (optional local bundle fallback only, never in tracked source)
3. Fail closed with `NOT_CONFIGURED` if neither supplies valid IDs.

## 3. Private Bundle Build (Fail-Closed)

Required local private files (all gitignored):
- `apps-script/Secrets.gs` (defines `MC_SECRET_SALT` and `MC_SECRET_HASH`)
- `.private/teacher-access.txt` (first line: teacher login secret matching `Secrets.gs`)
- `apps-script/Content.gs` (legacy V1 3-question read-only content)
- `.private/v2-config.json` (optional JSON with `spreadsheetId`, `driveFolderId`, `maxSessions`, `pinRequired` — or set via Script Properties)

Build and audit locally:
```powershell
python scripts/bundle_apps_script.py
node scripts/review_bundle.mjs
```
If any private file is missing, `bundle_apps_script.py` fails closed with a non-zero exit code. For CI or fixture-only verification without private files, run `python scripts/bundle_apps_script.py --fixture` and `node scripts/review_bundle.mjs --fixture`.

## 4. Backup, Schema Initialization & Staging Rehearsal

Before touching any existing school spreadsheet:
1. **Backup Legacy Data:** Make a complete copy of the target Google Sheet (`File → Make a copy` stored in a private backup folder under `satitsiriwach@gmail.com`) and export existing `MC_*` tabs (if any) to private offline CSV/XLSX archives.
2. **Verify Backup Restore:** Open the backup copy and confirm all legacy `MC_*` row counts match the original before proceeding.
3. **Dry-Run Schema Check:** In the Apps Script editor (logged in as the owner account), run `setupV2(true)` to preview tab creation without writing changes. Confirm `legacyPreserved: true`.
4. **Initialize V2 Tabs:** Run `setupV2(false)` once to create `ML_Settings`, `ML_Students`, `ML_Sessions`, `ML_Audit`. Legacy `MC_*` tabs are never renamed, cleared, or overwritten.
5. **Staging Load & Rehearsal Checklist (Before Production):**
   - Import synthetic 30/39-student roster via Teacher Control Center (`Dry-Run Preview → Commit`).
   - Run 30-learner and 39-learner concurrent Precheck + Postcheck rehearsal on staging; record actual GAS p50/p95/max latencies, retry counts, and lock waits.
   - Run 8 groups × 2 photos (16 uploads) + 8 peer reviews on staging; verify Drive file permissions remain restricted (no public link), image legibility, and total upload timing within the 2-minute classroom window.
   - Verify physical meter-stick COM, feasible Predict Q4 / Worksheet A positions, and printed fallback sheets (`CLASS-01`, `CLASS-02`).

## 5. Production Deploy & Rollback Runbook

### Deploy (Single-File `Code.gs` Workflow — Manual or Owner-Authorized)
1. Confirm logged-in Google account is `satitsiriwach@gmail.com` and verify the target Drive folder sharing is **Restricted** (not "Anyone with the link").
2. Open the bound Apps Script project; keep ONLY one code file **`Code.gs`** (remove any duplicate old `.gs` / `Index.html` files if present; keep system `appsscript.json`).
3. Verify Script Properties (`ML_SPREADSHEET_ID`, `ML_DRIVE_FOLDER_ID`, `ML_PIN_REQUIRED`) or rely on the private `ML_PRIVATE_CONFIG` embedded at the top of `Code.gs`.
4. Update `Code.gs` using either:
   - **Full bundle:** Paste the entire audited single-file `Code.gs` generated by `python scripts/bundle_apps_script.py` (when local private files are present), **or**
   - **Code-only tail update (preserving existing top secrets/config in Apps Script):** Keep everything above `// --- V2Storage.gs ---` intact in `Code.gs` (`MC_SECRET_SALT`, `MC_SECRET_HASH`, `ML_PRIVATE_CONFIG`, `MC_CONTENT`), replace from `// --- V2Storage.gs ---` to EOF with the freshly generated `.private/MomentLab-V2-update.gs.txt`, and save.
5. Run `setupV2(true)` (dry-run) then `setupV2(false)` once as owner on first-time setup to initialize `ML_Settings`, `ML_Students`, `ML_Sessions`, `ML_Audit`.
6. Record the currently active deployment **version number** (e.g., `vN`), then select **Deploy → Manage deployments → Edit → Version: New version → Deploy**.
7. Import the validated roster via Teacher Control Center → **ทะเบียน & ส่งออก** → เลือกไฟล์ `.private/ML_Students_2_2569_import.csv` → **ตรวจสอบตัวอย่าง (Dry-Run)** → **ยืนยันบันทึก** (or `File → Import` `.private/ML_Students_2_2569_ready.xlsx` directly into the `ML_Students` tab).

### Rollback
1. In the school Apps Script project, select **Deploy → Manage deployments → Edit**.
2. Switch **Version** back to the previously recorded working version (`vN`) and click **Deploy**.
3. **Do NOT delete V2 tabs (`ML_*`, `R###_*`) or Drive round folders** during rollback — legacy V1 continues using `MC_*` cleanly without conflict while V2 evidence remains preserved for inspection.
