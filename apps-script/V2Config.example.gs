/**
 * Example private configuration template (NO real IDs or secrets).
 * Production setup: set these values in Apps Script -> Project Settings -> Script Properties:
 *   ML_SPREADSHEET_ID   = "<your-school-spreadsheet-id>"
 *   ML_DRIVE_FOLDER_ID  = "<your-school-drive-folder-id>"
 *   ML_MAX_SESSIONS     = "10"
 *   ML_PIN_REQUIRED     = "false"
 *
 * Alternatively, place a private gitignored JSON file at `.private/v2-config.json`
 * when building the single-file private `Code.gs` via `python scripts/bundle_apps_script.py`.
 */
var ML_PRIVATE_CONFIG_EXAMPLE = {
  spreadsheetId: 'REPLACE_VIA_SCRIPT_PROPERTIES',
  driveFolderId: 'REPLACE_VIA_SCRIPT_PROPERTIES',
  maxSessions: 10,
  pinRequired: false
};
