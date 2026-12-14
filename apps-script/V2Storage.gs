/**
 * Moment Lab Classroom V2.0 — Storage, Schema, Roster, Identity & Round Management.
 * Server-authoritative Google Sheets adapter; preserves legacy MC_* tabs read-only.
 * No hardcoded school Sheet/Drive IDs, secrets, or real student PII.
 */

var ML_SCHEMA_VERSION = 'ML_V2_0';
var ML_CONFIG_VERSION = '2026.12.07-v2.0';
var ML_DEFAULT_MAX_SESSIONS = 10;
var ML_DEFAULT_PRE_MS = 240000;   // 4 minutes (Precheck Q1-3 + Predict Q4)
var ML_DEFAULT_POST_MS = 240000;  // 4 minutes (Postcheck Q1-4 + Exit Ticket 5-6)
var ML_ACTIVITY_TIMER_DEFAULTS_MS = {
  GROUP_REGISTER: 1080000,        // 18 minutes (Worksheet A lab + group registration)
  GROUP_UPLOAD: 120000,           // 2 minutes (Worksheet A 2-page photo upload)
  PEER_REVIEW: 240000,            // 4 minutes (Peer rubric + Web star voting)
  B_PRACTICE: 300000              // 5 minutes (Worksheet B after the wrench discussion)
};
var ML_CLAIM_TTL_MS = 21600000;   // 6 hours

var ML_CLASSROOMS = [
  { classroom: 'ม.4/1', rosterSize: 30, defaultGroups: 8, minGroupSize: 3, maxGroupSize: 4 },
  { classroom: 'ม.4/2', rosterSize: 30, defaultGroups: 8, minGroupSize: 3, maxGroupSize: 4 },
  { classroom: 'ม.4/3', rosterSize: 30, defaultGroups: 8, minGroupSize: 3, maxGroupSize: 4 },
  { classroom: 'ม.4/4', rosterSize: 39, defaultGroups: 10, minGroupSize: 3, maxGroupSize: 5 },
  { classroom: 'ม.4/5', rosterSize: 39, defaultGroups: 10, minGroupSize: 3, maxGroupSize: 5 }
];

var ML_PURPOSES = ['TEST', 'PILOT', 'REAL'];

var ML_PHASES = [
  'PREP',
  'OPEN_ALL',
  'PRE_OPEN',
  'PRE_CLOSED',
  'DEMO',
  'GROUP_REGISTER',
  'GROUP_UPLOAD',
  'PEER_REVIEW',
  'GROUP_DISCUSS',
  'B_PRACTICE',
  'POST_OPEN',
  'POST_CLOSED',
  'ARCHIVED'
];

var ML_LIVE_ACCEPTING_PHASES = ['PRE_OPEN', 'GROUP_UPLOAD', 'PEER_REVIEW', 'POST_OPEN'];

var ML_TABS = {
  settings: 'ML_Settings',
  students: 'ML_Students',
  sessions: 'ML_Sessions',
  audit: 'ML_Audit'
};

var ML_HEADERS = {
  settings: ['key', 'value', 'updated_at'],
  students: ['student_id', 'first_name', 'last_name', 'student_no', 'classroom', 'active', 'updated_at'],
  sessions: [
    'session_id', 'round_no', 'label', 'room', 'purpose', 'phase',
    'roster_count', 'present_count', 'created_at', 'archived_at', 'phase_deadline',
    'content_version', 'seed', 'predict_spec_json', 'roster_snapshot_version',
    'tab_name', 'group_count', 'config_json', 'lifecycle_status', 'request_id',
    'join_pin', 'drive_folder_id', 'pre_duration_ms', 'post_duration_ms', 'updated_at'
  ],
  audit: ['event_id', 'session_id', 'actor_role', 'action', 'entity_key', 'timestamp', 'detail_minimal']
};

var ML_ROUND_HEADERS = {
  responses: [
    'session_id', 'student_id', 'roster_first', 'roster_last', 'roster_no',
    'display_first', 'display_last', 'display_no', 'display_discrepancy',
    'room', 'roster_status', 'attendance_status',
    'claim_hash', 'claim_expires_at', 'claim_reset_count',
    'pre_item_version', 'pre_parameters_json', 'pre_answers_json',
    'pre_correct_q1', 'pre_correct_q2', 'pre_correct_q3', 'pre_raw_score',
    'pre_submitted_at', 'pre_receipt', 'pre_submission_key',
    'predict_position_cm', 'predict_reason', 'predict_spec_id',
    'post_item_version', 'post_parameters_json', 'post_answers_json',
    'post_correct_q1', 'post_correct_q2', 'post_correct_q3', 'post_correct_q4', 'post_raw_score',
    'post_submitted_at', 'post_receipt', 'post_submission_key',
    'self_assess', 'next_step',
    'pre_source', 'post_source', 'attempt_status', 'intervention_json', 'updated_at'
  ],
  groups: [
    'session_id', 'group_id', 'group_no', 'representative_student_id',
    'member_ids_json', 'member_display_snapshot_json', 'target_group_id',
    'registration_status', 'pre_revision_file_ids_json', 'pre_revision_meta_json',
    'uploaded_at', 'receipt', 'upload_status', 'revision_file_ids_json',
    'teacher_note', 'source', 'updated_at'
  ],
  reviews: [
    'review_id', 'session_id', 'from_group_id', 'to_group_id',
    'stars', 'comment', 'representative_id',
    'submitted_at', 'receipt', 'submission_key', 'source', 'status', 'updated_at'
  ]
};

/** Safe storage configuration from Script Properties first, then optional private bundle config. */
function mlGetConfig_() {
  var props = (typeof PropertiesService !== 'undefined' && PropertiesService.getScriptProperties)
    ? PropertiesService.getScriptProperties()
    : null;
  var priv = (typeof ML_PRIVATE_CONFIG !== 'undefined' && ML_PRIVATE_CONFIG) ? ML_PRIVATE_CONFIG : {};
  var spreadsheetId = (props && props.getProperty('ML_SPREADSHEET_ID')) || priv.spreadsheetId || '';
  var driveFolderId = (props && props.getProperty('ML_DRIVE_FOLDER_ID')) || priv.driveFolderId || '';
  var maxSessionsRaw = (props && props.getProperty('ML_MAX_SESSIONS')) || priv.maxSessions || ML_DEFAULT_MAX_SESSIONS;
  var maxSessions = Number(maxSessionsRaw);
  if (!Number.isInteger(maxSessions) || maxSessions < 1 || maxSessions > 100) maxSessions = ML_DEFAULT_MAX_SESSIONS;
  var pinRequiredRaw = (props && props.getProperty('ML_PIN_REQUIRED'));
  var pinRequired = pinRequiredRaw != null ? (String(pinRequiredRaw).toLowerCase() === 'true') : Boolean(priv.pinRequired);
  return {
    spreadsheetId: String(spreadsheetId || '').trim(),
    driveFolderId: String(driveFolderId || '').trim(),
    maxSessions: maxSessions,
    pinRequired: pinRequired
  };
}

function mlBook_() {
  // Student requests only need the sheet ID, not Drive, PIN or session limits.
  var props = typeof PropertiesService !== 'undefined' && PropertiesService.getScriptProperties();
  var id = String((props && props.getProperty('ML_SPREADSHEET_ID')) ||
    (typeof ML_PRIVATE_CONFIG !== 'undefined' && ML_PRIVATE_CONFIG && ML_PRIVATE_CONFIG.spreadsheetId) || '').trim();
  if (!id) fail_('NOT_CONFIGURED');
  return SpreadsheetApp.openById(id);
}

function mlDriveRoot_() {
  var cfg = mlGetConfig_();
  if (!cfg.driveFolderId) fail_('NOT_CONFIGURED');
  return DriveApp.getFolderById(cfg.driveFolderId);
}

function mlNow_() {
  return Date.now();
}

function mlIso_(ms) {
  return new Date(ms == null ? mlNow_() : ms).toISOString();
}

function mlBangkokDateStr_(ms) {
  var d = new Date((ms == null ? mlNow_() : ms) + 7 * 3600000);
  var y = d.getUTCFullYear();
  var m = String(d.getUTCMonth() + 1).padStart(2, '0');
  var day = String(d.getUTCDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
}

function mlBangkokDateTimeStamp_(ms) {
  var d = new Date((ms == null ? mlNow_() : ms) + 7 * 3600000);
  var y = d.getUTCFullYear();
  var m = String(d.getUTCMonth() + 1).padStart(2, '0');
  var day = String(d.getUTCDate()).padStart(2, '0');
  var hh = String(d.getUTCHours()).padStart(2, '0');
  var mm = String(d.getUTCMinutes()).padStart(2, '0');
  return y + '-' + m + '-' + day + '_' + hh + '-' + mm;
}

function mlNormalizeRoom_(value) {
  if (value == null || value === '') return null;
  var s = String(value).trim();
  if (/^4\/[12345]$/.test(s)) s = 'ม.' + s;
  for (var i = 0; i < ML_CLASSROOMS.length; i++) {
    if (ML_CLASSROOMS[i].classroom === s) return ML_CLASSROOMS[i];
  }
  return null;
}

function mlRequireRoom_(value) {
  var room = mlNormalizeRoom_(value);
  if (!room) fail_('INVALID_ROOM');
  return room;
}

function mlRoomSafe_(roomName) {
  return String(roomName || '').replace(/[^0-9A-Za-z_-]+/g, '_').replace(/^_+|_+$/g, '') || 'room';
}

function mlValidateStudentId_(value) {
  var id = String(value == null ? '' : value).trim();
  if (!/^\d{5}$/.test(id)) fail_('INVALID_STUDENT');
  return id;
}

function mlCleanText_(value, maxLen) {
  var s = String(value == null ? '' : value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
  if (maxLen && s.length > maxLen) s = s.slice(0, maxLen);
  return s;
}

/** Prevent Google Sheets / Excel formula injection when serializing text cells. */
function mlCellForSheet_(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean' || typeof value === 'number') return value;
  var s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) return "'" + s;
  return s;
}

function mlCsvCell_(value) {
  if (value === null || value === undefined) return '';
  var s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function mlParseNullableNum_(v) {
  if (v === '' || v === null || v === undefined) return null;
  var n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function mlParseNullableBool_(v) {
  if (v === '' || v === null || v === undefined) return null;
  if (typeof v === 'boolean') return v;
  var s = String(v).trim().toLowerCase();
  if (s === 'true' || s === '1') return true;
  if (s === 'false' || s === '0') return false;
  return null;
}

function mlParseJsonSafe_(v, fallback) {
  if (v === '' || v === null || v === undefined) return fallback;
  if (typeof v === 'object') return v;
  try { return JSON.parse(String(v)); } catch (e) { return fallback; }
}

/** Cache helpers — strictly non-authoritative metadata only, never deadlines/receipts/PII. */
function mlCache_() {
  return CacheService.getScriptCache();
}

function mlInvalidateMetaCache_(sessionId) {
  var cache = mlCache_();
  var keys = ['ml:v2:settings', 'ml:v2:activeSession', 'ml:v2:roomsStatus', 'ml:v2:rosterCounts'];
  if (sessionId) keys.push('ml:v2:session:' + String(sessionId));
  try {
    var prevActive = mlParseJsonSafe_(cache.get('ml:v2:activeSession'), null);
    if (prevActive && prevActive.session && prevActive.session.session_id) {
      var prevKey = 'ml:v2:session:' + String(prevActive.session.session_id);
      if (keys.indexOf(prevKey) < 0) keys.push(prevKey);
    }
  } catch (e) {}
  try {
    cache.removeAll(keys);
  } catch (e) {
    keys.forEach(function (k) { try { cache.remove(k); } catch (e2) {} });
  }
}

function mlHeaderCacheKey_(name) {
  return 'ml:v2:hdr:' + String(name || '');
}

function mlCachedHeaders_(sheet, name, expectedHeaders) {
  if (!sheet || sheet.getLastRow() < 1) return [];
  var key = mlHeaderCacheKey_(name);
  var cached = mlParseJsonSafe_(mlCache_().get(key), null);
  if (Array.isArray(cached) && cached.length &&
      (!expectedHeaders || expectedHeaders.every(function (h) { return cached.indexOf(h) >= 0; }))) {
    return cached;
  }
  var headers = mlSheetHeaders_(sheet);
  if (headers.length) {
    try { mlCache_().put(key, JSON.stringify(headers), 300); } catch (e) {}
  }
  return headers;
}

function mlRowHash_(sessionId, studentId) {
  return digest_(String(sessionId) + ':' + String(studentId)).slice(0, 16);
}

function mlGetRowHint_(sessionId, studentId) {
  var map = mlParseJsonSafe_(mlCache_().get('ml:v2:rowidx:' + String(sessionId)), null);
  if (!map || typeof map !== 'object') return null;
  var rowNum = Number(map[mlRowHash_(sessionId, studentId)]);
  return rowNum >= 2 ? rowNum : null;
}

function mlSaveRowIndex_(sessionId, rows) {
  if (!sessionId || !Array.isArray(rows) || !rows.length) return;
  var map = {};
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (r && r.student_id && r._row >= 2) {
      map[mlRowHash_(sessionId, r.student_id)] = r._row;
    }
  }
  try { mlCache_().put('ml:v2:rowidx:' + String(sessionId), JSON.stringify(map), 300); } catch (e) {}
}

function mlClaimMetaKey_(sessionId, studentId) {
  return 'ml:v2:cm:' + String(sessionId) + ':' + digest_(String(studentId)).slice(0, 16);
}

function mlGetClaimMeta_(sessionId, studentId) {
  return mlParseJsonSafe_(mlCache_().get(mlClaimMetaKey_(sessionId, studentId)), null);
}

function mlCacheClaimMeta_(sessionId, row) {
  if (!sessionId || !row || !row.student_id) return;
  try {
    mlCache_().put(mlClaimMetaKey_(sessionId, row.student_id), JSON.stringify({
      resetCount: Number(row.claim_reset_count || 0),
      active: String(row.roster_status || 'ACTIVE') === 'ACTIVE',
      rowNum: Number(row._row || 0)
    }), 60);
  } catch (e) {}
}

function mlInvalidateClaimMeta_(sessionId, studentId) {
  try { mlCache_().remove(mlClaimMetaKey_(sessionId, studentId)); } catch (e) {}
}

/** Server-side rate limiting using ScriptCache. */
function mlRateLimit_(bucket, keyPart, maxCount, windowSec) {
  var cache = mlCache_();
  var now = mlNow_();
  var key = 'ml:rl:' + bucket + ':' + digest_(String(keyPart || 'anon'));
  var state = mlParseJsonSafe_(cache.get(key), { count: 0, until: 0 });
  if (!state || state.until < now) state = { count: 0, until: now + windowSec * 1000 };
  if (state.count >= maxCount) fail_('TOO_MANY_ATTEMPTS');
  state.count++;
  cache.put(key, JSON.stringify(state), windowSec);
}

/** Ensure a sheet exists with all required headers (auto-heals missing trailing headers). */
function mlEnsureSheet_(book, name, headers, textCols) {
  var sheet = book.getSheetByName(name);
  var isNew = !sheet;
  if (isNew) {
    sheet = book.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    try {
      sheet.getRange(1, 1, 1, headers.length)
        .setBackground('#164d42')
        .setFontColor('#ffffff')
        .setFontWeight('bold');
    } catch (e) {}
  } else {
    var lastCol = Math.max(sheet.getLastColumn(), 1);
    var existing = sheet.getLastRow() >= 1
      ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h || '').trim(); })
      : [];
    var missing = headers.filter(function (h) { return existing.indexOf(h) < 0; });
    if (!existing.length || !existing[0]) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
      isNew = true;
    } else if (missing.length) {
      var startCol = existing.length + 1;
      if (startCol + missing.length - 1 > sheet.getMaxColumns()) {
        sheet.insertColumnsAfter(sheet.getMaxColumns(), startCol + missing.length - 1 - sheet.getMaxColumns());
      }
      sheet.getRange(1, startCol, 1, missing.length).setValues([missing]);
      isNew = true;
    }
  }
  if (isNew) {
    var actualHeaders = mlSheetHeaders_(sheet);
    if (actualHeaders.length) {
      try { mlCache_().put(mlHeaderCacheKey_(name), JSON.stringify(actualHeaders), 300); } catch (e) {}
    }
    if (textCols && textCols.length && sheet.getMaxRows() > 1) {
      textCols.forEach(function (colName) {
        var idx = actualHeaders.indexOf(colName);
        if (idx >= 0) {
          try {
            sheet.getRange(2, idx + 1, Math.max(sheet.getMaxRows() - 1, 1), 1).setNumberFormat('@');
          } catch (e) {}
        }
      });
    }
  }
  return sheet;
}

function mlSheetHeaders_(sheet) {
  var width = sheet && sheet.getLastColumn();
  if (!width) return [];
  return sheet.getRange(1, 1, 1, width).getValues()[0].map(function (h) {
    return String(h || '').trim();
  });
}

function mlRowFromValues_(headers, values, rowNumber) {
  var obj = { _row: rowNumber };
  for (var c = 0; c < headers.length; c++) {
    if (headers[c]) obj[headers[c]] = (values[c] === '' || values[c] === undefined) ? null : values[c];
  }
  return obj;
}

/** Read ONLY one specific tab into array of objects, preserving row numbers for targeted updates. */
function mlReadTab_(book, name, meta) {
  var sheet = book.getSheetByName(name);
  if (!sheet) return [];
  var all = sheet.getDataRange().getValues();
  var headers = all[0].map(function (h) { return String(h || '').trim(); });
  if (meta) {
    meta.sheet = sheet;
    meta.headers = headers;
  }
  var rows = [];
  for (var r = 1; r < all.length; r++) {
    var raw = all[r];
    if (raw.some(function (v, i) { return headers[i] && v !== '' && v != null; })) {
      rows.push(mlRowFromValues_(headers, raw, r + 1));
    }
  }
  return rows;
}

function mlFormatTextCols_(sheet, headers, textCols, startRow, numRows) {
  if (!textCols || !textCols.length || numRows < 1) return;
  textCols.forEach(function (colName) {
    var idx = headers.indexOf(colName);
    if (idx >= 0) {
      try {
        sheet.getRange(startRow, idx + 1, numRows, 1).setNumberFormat('@');
      } catch (e) {}
    }
  });
}

/** Write batch rows to a tab (replaces body rows cleanly in one batch setValues). */
function mlWriteTabRows_(book, name, expectedHeaders, objects, textCols) {
  var sheet = book.getSheetByName(name);
  var headers;
  if (!sheet || sheet.getLastRow() < 1) {
    sheet = mlEnsureSheet_(book, name, expectedHeaders, textCols);
    headers = mlCachedHeaders_(sheet, name, expectedHeaders);
  } else {
    headers = mlCachedHeaders_(sheet, name, expectedHeaders);
    var missing = expectedHeaders.filter(function (h) { return headers.indexOf(h) < 0; });
    if (missing.length) {
      sheet = mlEnsureSheet_(book, name, expectedHeaders, textCols);
      headers = mlCachedHeaders_(sheet, name, expectedHeaders);
    }
  }
  var neededRows = objects.length + 1;
  var prevMax = sheet.getMaxRows();
  if (neededRows > prevMax) {
    var added = neededRows - prevMax + 50;
    sheet.insertRowsAfter(prevMax, added);
    mlFormatTextCols_(sheet, headers, textCols, prevMax + 1, added);
  }
  if (objects.length > 0) {
    var matrix = objects.map(function (obj) {
      return headers.map(function (h) {
        return mlCellForSheet_(Object.prototype.hasOwnProperty.call(obj, h) ? obj[h] : null);
      });
    });
    sheet.getRange(2, 1, matrix.length, headers.length).setValues(matrix);
  }
  var prevLast = sheet.getLastRow();
  if (prevLast > neededRows) {
    sheet.getRange(neededRows + 1, 1, prevLast - neededRows, headers.length).clearContent();
  }
}

/** Update a single existing row by _row index or append a new row. */
function mlUpsertTabRow_(book, name, expectedHeaders, matchFn, obj, textCols) {
  var sheet = book.getSheetByName(name);
  var headers;
  if (!sheet || sheet.getLastRow() < 1) {
    sheet = mlEnsureSheet_(book, name, expectedHeaders, textCols);
    headers = mlCachedHeaders_(sheet, name, expectedHeaders);
  } else {
    headers = mlCachedHeaders_(sheet, name, expectedHeaders);
    var missing = expectedHeaders.filter(function (h) { return headers.indexOf(h) < 0; });
    if (missing.length) {
      sheet = mlEnsureSheet_(book, name, expectedHeaders, textCols);
      headers = mlCachedHeaders_(sheet, name, expectedHeaders);
    }
  }
  var targetRow = obj._row || 0;
  if (!targetRow && matchFn) {
    var existing = mlReadTab_(book, name);
    for (var i = 0; i < existing.length; i++) {
      if (matchFn(existing[i])) {
        targetRow = existing[i]._row;
        break;
      }
    }
  }
  if (!targetRow) targetRow = Math.max(sheet.getLastRow() + 1, 2);
  var prevMax = sheet.getMaxRows();
  if (targetRow > prevMax) {
    var addRows = Math.max(100, targetRow - prevMax + 20);
    sheet.insertRowsAfter(prevMax, addRows);
    mlFormatTextCols_(sheet, headers, textCols, prevMax + 1, addRows);
  }
  var rowValues = headers.map(function (h) {
    return mlCellForSheet_(Object.prototype.hasOwnProperty.call(obj, h) ? obj[h] : null);
  });
  sheet.getRange(targetRow, 1, 1, headers.length).setValues([rowValues]);
  obj._row = targetRow;
  if (name === ML_TABS.sessions || name === ML_TABS.settings) {
    mlInvalidateMetaCache_(obj && obj.session_id);
  }
  return targetRow;
}

function mlAppendTabRow_(book, name, expectedHeaders, obj, textCols) {
  var sheet = book.getSheetByName(name);
  var headers;
  if (!sheet || sheet.getLastRow() < 1) {
    sheet = mlEnsureSheet_(book, name, expectedHeaders, textCols);
    headers = mlCachedHeaders_(sheet, name, expectedHeaders);
  } else {
    headers = mlCachedHeaders_(sheet, name, expectedHeaders);
    var missing = expectedHeaders.filter(function (h) { return headers.indexOf(h) < 0; });
    if (missing.length) {
      sheet = mlEnsureSheet_(book, name, expectedHeaders, textCols);
      headers = mlCachedHeaders_(sheet, name, expectedHeaders);
    }
  }
  var targetRow = Math.max(sheet.getLastRow() + 1, 2);
  var prevMax = sheet.getMaxRows();
  if (targetRow > prevMax) {
    var addRows = Math.max(200, targetRow - prevMax + 50);
    sheet.insertRowsAfter(prevMax, addRows);
    mlFormatTextCols_(sheet, headers, textCols, prevMax + 1, addRows);
  }
  var rowValues = headers.map(function (h) {
    return mlCellForSheet_(Object.prototype.hasOwnProperty.call(obj, h) ? obj[h] : null);
  });
  sheet.getRange(targetRow, 1, 1, headers.length).setValues([rowValues]);
  if (name === ML_TABS.sessions || name === ML_TABS.settings) {
    mlInvalidateMetaCache_(obj && obj.session_id);
  }
  return targetRow;
}

/** Schema initialization with dry-run support; never modifies legacy MC_* tabs. */
function mlInitSchema_(book, dryRun) {
  var plan = [];
  var specs = [
    { key: 'settings', name: ML_TABS.settings, headers: ML_HEADERS.settings, textCols: ['key', 'value'] },
    { key: 'students', name: ML_TABS.students, headers: ML_HEADERS.students, textCols: ['student_id', 'first_name', 'last_name', 'classroom'] },
    { key: 'sessions', name: ML_TABS.sessions, headers: ML_HEADERS.sessions, textCols: ['session_id', 'label', 'room', 'tab_name', 'join_pin'] },
    { key: 'audit', name: ML_TABS.audit, headers: ML_HEADERS.audit, textCols: ['event_id', 'session_id', 'entity_key'] }
  ];
  specs.forEach(function (spec) {
    var exists = Boolean(book.getSheetByName(spec.name));
    var missingHeaders = [];
    if (exists) {
      var cur = mlSheetHeaders_(book.getSheetByName(spec.name));
      missingHeaders = spec.headers.filter(function (h) { return cur.indexOf(h) < 0; });
    }
    plan.push({
      tab: spec.name,
      exists: exists,
      action: !exists ? 'CREATE' : (missingHeaders.length ? 'ADD_HEADERS' : 'OK'),
      missingHeaders: missingHeaders
    });
    if (!dryRun) {
      mlEnsureSheet_(book, spec.name, spec.headers, spec.textCols);
    }
  });
  if (!dryRun) {
    var cfg = mlGetConfig_();
    var settings = mlGetSettingsMap_(book, true);
    if (!settings.schema_version) mlSetSetting_(book, 'schema_version', ML_SCHEMA_VERSION);
    if (!settings.config_version) mlSetSetting_(book, 'config_version', ML_CONFIG_VERSION);
    if (!settings.max_sessions) mlSetSetting_(book, 'max_sessions', String(cfg.maxSessions));
    if (!settings.next_round_no) mlSetSetting_(book, 'next_round_no', '1');
    if (settings.active_session_id === undefined) mlSetSetting_(book, 'active_session_id', '');
    SpreadsheetApp.flush();
    mlInvalidateMetaCache_();
  }
  return {
    schemaVersion: ML_SCHEMA_VERSION,
    dryRun: Boolean(dryRun),
    legacyPreserved: true,
    tabs: plan
  };
}

function mlEnsureCore_(book) {
  if (!book.getSheetByName(ML_TABS.settings) ||
      !book.getSheetByName(ML_TABS.students) ||
      !book.getSheetByName(ML_TABS.sessions) ||
      !book.getSheetByName(ML_TABS.audit)) {
    mlInitSchema_(book, false);
  }
}

function mlGetSettingsMap_(book, skipCache) {
  if (!skipCache) {
    var cached = mlParseJsonSafe_(mlCache_().get('ml:v2:settings'), null);
    if (cached && typeof cached === 'object') return cached;
  }
  var rows = mlReadTab_(book, ML_TABS.settings);
  var map = {};
  rows.forEach(function (r) {
    if (r.key) map[String(r.key)] = r.value == null ? '' : String(r.value);
  });
  try { mlCache_().put('ml:v2:settings', JSON.stringify(map), 20); } catch (e) {}
  return map;
}

function mlSetSetting_(book, key, value) {
  mlUpsertTabRow_(book, ML_TABS.settings, ML_HEADERS.settings, function (r) {
    return String(r.key) === String(key);
  }, {
    key: String(key),
    value: value == null ? '' : String(value),
    updated_at: mlIso_()
  }, ['key', 'value']);
}

/** Audit log — minimal non-secret, non-PII record. */
function mlAudit_(book, sessionId, actorRole, action, entityKey, detail) {
  var cleanDetail = '';
  if (detail != null) {
    var str = typeof detail === 'string' ? detail : JSON.stringify(detail);
    cleanDetail = str.slice(0, 300);
  }
  var entry = {
    event_id: Utilities.getUuid(),
    session_id: sessionId || '',
    actor_role: actorRole || 'system',
    action: String(action || ''),
    entity_key: String(entityKey || '').slice(0, 120),
    timestamp: mlIso_(),
    detail_minimal: cleanDetail
  };
  // Check-ins can run concurrently. Let Sheets allocate the append position so
  // two writers never race on the same getLastRow() + 1.
  var sheet = book.getSheetByName(ML_TABS.audit);
  var headers = sheet ? mlCachedHeaders_(sheet, ML_TABS.audit, ML_HEADERS.audit) : [];
  if (!sheet || ML_HEADERS.audit.some(function (h) { return headers.indexOf(h) < 0; })) {
    sheet = mlEnsureSheet_(book, ML_TABS.audit, ML_HEADERS.audit, ['event_id', 'session_id', 'entity_key']);
    headers = mlCachedHeaders_(sheet, ML_TABS.audit, ML_HEADERS.audit);
  }
  sheet.appendRow(headers.map(function (h) {
    return mlCellForSheet_(Object.prototype.hasOwnProperty.call(entry, h) ? entry[h] : null);
  }));
}

/**
 * Effective server-authoritative phase.
 * Timers act purely as classroom pacing cues and NEVER auto-close or auto-advance;
 * only the teacher explicitly closing or advancing a phase ends an activity.
 */
function mlEffectivePhase_(session) {
  if (!session) return null;
  return String(session.phase || 'PREP');
}

function mlHydrateSession_(row) {
  if (!row) return null;
  var cfg = mlParseJsonSafe_(row.config_json, {});
  var predictSpec = mlParseJsonSafe_(row.predict_spec_json, null);
  return {
    _row: row._row,
    session_id: String(row.session_id || ''),
    round_no: mlParseNullableNum_(row.round_no) || 0,
    label: String(row.label || ''),
    room: String(row.room || ''),
    purpose: String(row.purpose || 'TEST'),
    phase: String(row.phase || 'PREP'),
    roster_count: mlParseNullableNum_(row.roster_count) || 0,
    present_count: mlParseNullableNum_(row.present_count),
    created_at: mlParseNullableNum_(row.created_at) || 0,
    archived_at: mlParseNullableNum_(row.archived_at),
    phase_deadline: mlParseNullableNum_(row.phase_deadline),
    content_version: String(row.content_version || ''),
    seed: String(row.seed || ''),
    predict_spec: predictSpec,
    predict_spec_json: row.predict_spec_json || '',
    roster_snapshot_version: String(row.roster_snapshot_version || ''),
    tab_name: String(row.tab_name || ''),
    group_count: mlParseNullableNum_(row.group_count) || 8,
    config: cfg,
    config_json: row.config_json || '{}',
    lifecycle_status: String(row.lifecycle_status || 'READY'),
    request_id: String(row.request_id || ''),
    join_pin: row.join_pin == null ? '' : String(row.join_pin),
    drive_folder_id: row.drive_folder_id == null ? '' : String(row.drive_folder_id),
    pre_duration_ms: mlParseNullableNum_(row.pre_duration_ms) || ML_DEFAULT_PRE_MS,
    post_duration_ms: mlParseNullableNum_(row.post_duration_ms) || ML_DEFAULT_POST_MS,
    updated_at: row.updated_at || ''
  };
}

function mlSessionToRow_(s) {
  return {
    _row: s._row,
    session_id: s.session_id,
    round_no: s.round_no,
    label: s.label,
    room: s.room,
    purpose: s.purpose,
    phase: s.phase,
    roster_count: s.roster_count,
    present_count: s.present_count,
    created_at: s.created_at,
    archived_at: s.archived_at,
    phase_deadline: s.phase_deadline,
    content_version: s.content_version,
    seed: s.seed,
    predict_spec_json: JSON.stringify(s.predict_spec || null),
    roster_snapshot_version: s.roster_snapshot_version,
    tab_name: s.tab_name,
    group_count: s.group_count,
    config_json: JSON.stringify(s.config || {}),
    lifecycle_status: s.lifecycle_status || 'READY',
    request_id: s.request_id || '',
    join_pin: s.join_pin || '',
    drive_folder_id: s.drive_folder_id || '',
    pre_duration_ms: s.pre_duration_ms || ML_DEFAULT_PRE_MS,
    post_duration_ms: s.post_duration_ms || ML_DEFAULT_POST_MS,
    updated_at: mlIso_()
  };
}

function mlPublicSessionView_(s, isTeacher) {
  if (!s) return null;
  var now = mlNow_();
  var eff = mlEffectivePhase_(s, now);
  var cfg = s.config || {};
  var out = {
    sessionId: s.session_id,
    roundNo: s.round_no,
    label: s.label,
    room: s.room,
    purpose: s.purpose,
    phase: eff,
    storedPhase: s.phase,
    rosterCount: s.roster_count,
    presentCount: s.present_count,
    createdAt: s.created_at,
    archivedAt: s.archived_at,
    phaseDeadline: s.phase_deadline,
    timerPausedRemainingMs: cfg.timerPausedRemainingMs != null ? Number(cfg.timerPausedRemainingMs) : null,
    timerDurationMs: cfg.timerDurationMs != null ? Number(cfg.timerDurationMs) : null,
    serverNow: now,
    contentVersion: s.content_version,
    groupCount: s.group_count,
    preDurationMs: s.pre_duration_ms,
    postDurationMs: s.post_duration_ms,
    pinRequired: Boolean(s.join_pin),
    splitPredictGate: Boolean(cfg.splitPredictGate),
    predictUnlocked: Boolean(cfg.predictUnlocked),
    optionalExtraReviews: Boolean(cfg.optionalExtraReviews),
    projectorPostAggregate: Boolean(cfg.projectorPostAggregate),
    projectorMode: cfg.projectorMode || 'STATUS',
    projectorRevealStep: Number(cfg.projectorRevealStep || 0),
    projectorGroupId: cfg.projectorGroupId || null,
    projectorMaskHeader: cfg.projectorMaskHeader !== false,
    presenterGroupId: cfg.presenterGroupId || null,
    projectorWrenchReveal: Boolean(cfg.projectorWrenchReveal),
    isArchived: eff === 'ARCHIVED',
    lifecycleStatus: s.lifecycle_status
  };
  if (isTeacher) {
    out.tabName = s.tab_name;
    out.seed = s.seed;
    out.joinPin = s.join_pin || '';
    out.predictSpec = s.predict_spec;
    out.rosterSnapshotVersion = s.roster_snapshot_version;
    out.editUnlockedGroups = Array.isArray(cfg.editUnlockedGroups) ? cfg.editUnlockedGroups : [];
  } else if (s.predict_spec) {
    out.predictSpecPublic = mlPublicPredictSpec_(s.predict_spec);
  }
  return out;
}

function mlAllSessions_(book) {
  mlEnsureCore_(book);
  return mlReadTab_(book, ML_TABS.sessions).map(mlHydrateSession_);
}

function mlFindSession_(book, sessionId, skipCache) {
  if (!sessionId) return null;
  var sid = String(sessionId);
  if (!skipCache) {
    var cached = mlParseJsonSafe_(mlCache_().get('ml:v2:session:' + sid), null);
    if (cached && cached.session_id === sid) return cached;
  }
  var all = mlReadTab_(book, ML_TABS.sessions);
  for (var i = 0; i < all.length; i++) {
    if (String(all[i].session_id) === sid) {
      var hydrated = mlHydrateSession_(all[i]);
      try { mlCache_().put('ml:v2:session:' + sid, JSON.stringify(hydrated), 20); } catch (e) {}
      return hydrated;
    }
  }
  return null;
}

function mlGetActiveSession_(book, skipCache) {
  if (!skipCache) {
    var cached = mlParseJsonSafe_(mlCache_().get('ml:v2:activeSession'), null);
    if (cached && Object.prototype.hasOwnProperty.call(cached, 'session')) {
      return cached.session;
    }
  }
  var settings = mlGetSettingsMap_(book, skipCache);
  var id = settings.active_session_id;
  var s = null;
  if (id) {
    var found = mlFindSession_(book, id, skipCache);
    if (found && found.lifecycle_status === 'READY') s = found;
  }
  try { mlCache_().put('ml:v2:activeSession', JSON.stringify({ session: s }), 20); } catch (e) {}
  return s;
}

function mlRoundTabName_(session, suffix) {
  return String(session.tab_name) + '_' + suffix;
}

function mlNormalizeRosterStudentId_(raw) {
  if (raw === null || raw === undefined) return '';
  var s = String(raw).trim();
  return s;
}

/** Parse CSV/TSV text into rows of objects for roster import. */
function mlParseRosterCsv_(csvText) {
  var text = String(csvText || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  var lines = text.split('\n').filter(function (l) { return l.trim().length > 0; });
  if (lines.length < 2) fail_('INVALID_ROSTER_FORMAT');
  var sep = lines[0].indexOf('\t') >= 0 ? '\t' : ',';
  function splitLine(line) {
    var out = [], cur = '', inQ = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (ch === '"') {
        if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
        else inQ = !inQ;
      } else if (ch === sep && !inQ) {
        out.push(cur.trim()); cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }
  var headers = splitLine(lines[0]).map(function (h) { return h.toLowerCase().replace(/\s+/g, '_'); });
  var rows = [];
  for (var r = 1; r < lines.length; r++) {
    var cols = splitLine(lines[r]);
    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      obj[headers[c]] = cols[c] !== undefined ? cols[c] : '';
    }
    rows.push(obj);
  }
  return rows;
}

/** Validate roster import rows without mutating ML_Students (dry-run preview). */
function mlValidateRosterImport_(book, data) {
  mlEnsureCore_(book);
  var rawRows = Array.isArray(data.rows) ? data.rows : (data.csvText ? mlParseRosterCsv_(data.csvText) : null);
  if (!rawRows || !rawRows.length) fail_('INVALID_ROSTER_FORMAT');
  if (rawRows.length > 500) fail_('INVALID_ROSTER_FORMAT');
  var mode = data.mode === 'replaceRoom' ? 'replaceRoom' : 'merge';
  var replaceRoom = mode === 'replaceRoom' ? mlRequireRoom_(data.room).classroom : null;

  var existingRows = mlReadTab_(book, ML_TABS.students);
  var existingById = {};
  var existingActiveSeat = {};
  existingRows.forEach(function (r) {
    var sid = mlNormalizeRosterStudentId_(r.student_id);
    if (!sid) return;
    if (mode === 'replaceRoom' && String(r.classroom) === replaceRoom) return;
    existingById[sid] = r;
    if (mlParseNullableBool_(r.active) !== false) {
      existingActiveSeat[String(r.classroom) + ':' + Number(r.student_no)] = sid;
    }
  });

  var seenIds = {};
  var seenActiveSeats = {};
  var normalized = [];
  var errors = [];
  var summaryByRoom = {};

  rawRows.forEach(function (raw, idx) {
    var rowNum = idx + 1;
    var sid = mlNormalizeRosterStudentId_(raw.student_id != null ? raw.student_id : raw.id);
    var first = mlCleanText_(raw.first_name != null ? raw.first_name : raw.firstname, 80);
    var last = mlCleanText_(raw.last_name != null ? raw.last_name : raw.lastname, 80);
    var roomObj = mlNormalizeRoom_(raw.classroom != null ? raw.classroom : raw.room);
    var no = Number(raw.student_no != null ? raw.student_no : raw.no);
    var activeRaw = raw.active;
    var active = (activeRaw === '' || activeRaw === null || activeRaw === undefined)
      ? true
      : (String(activeRaw).trim().toLowerCase() !== 'false' && String(activeRaw).trim() !== '0');

    var rowErrs = [];
    if (!/^\d{5}$/.test(sid)) rowErrs.push('รหัสนักเรียนต้องเป็นตัวเลข 5 หลัก (รักษาเลข 0 นำหน้า)');
    if (!first) rowErrs.push('ต้องระบุชื่อ');
    if (!last) rowErrs.push('ต้องระบุนามสกุล');
    if (!roomObj) rowErrs.push('ห้องเรียนไม่ถูกต้อง');
    if (replaceRoom && roomObj && roomObj.classroom !== replaceRoom) rowErrs.push('ห้องไม่ตรงกับห้องที่เลือกแทนที่');
    if (!Number.isInteger(no) || no < 1 || (roomObj && no > roomObj.rosterSize)) {
      rowErrs.push('เลขที่ไม่อยู่ในช่วงของห้องเรียน');
    }
    if (sid && seenIds[sid]) rowErrs.push('รหัสนักเรียนซ้ำในชุดข้อมูลนำเข้า');
    if (sid) seenIds[sid] = true;

    if (active && roomObj && Number.isInteger(no)) {
      var seatKey = roomObj.classroom + ':' + no;
      if (seenActiveSeats[seatKey]) rowErrs.push('เลขที่ซ้ำในห้องเดียวกันภายในไฟล์');
      if (existingActiveSeat[seatKey] && existingActiveSeat[seatKey] !== sid) {
        rowErrs.push('เลขที่ซ้ำกับนักเรียนที่ active อยู่เดิมในห้องเดียวกัน');
      }
      seenActiveSeats[seatKey] = sid || ('row-' + rowNum);
    }

    if (rowErrs.length) {
      errors.push({ row: rowNum, studentId: sid || '(ว่าง)', reasons: rowErrs });
    } else {
      normalized.push({
        student_id: sid,
        first_name: first,
        last_name: last,
        student_no: no,
        classroom: roomObj.classroom,
        active: active,
        updated_at: mlIso_()
      });
      summaryByRoom[roomObj.classroom] = (summaryByRoom[roomObj.classroom] || 0) + (active ? 1 : 0);
    }
  });

  var commitToken = digest_(JSON.stringify({ mode: mode, replaceRoom: replaceRoom, rows: normalized.map(function (r) { return [r.student_id, r.first_name, r.last_name, r.student_no, r.classroom, r.active]; }) }));

  return {
    valid: errors.length === 0 && normalized.length > 0,
    mode: mode,
    replaceRoom: replaceRoom,
    totalRows: rawRows.length,
    validCount: normalized.length,
    errorCount: errors.length,
    errors: errors.slice(0, 50),
    summaryByRoom: summaryByRoom,
    sample: normalized.slice(0, 5).map(function (r) {
      return { studentId: r.student_id, studentNo: r.student_no, classroom: r.classroom, active: r.active, firstName: r.first_name, lastName: r.last_name };
    }),
    commitHash: commitToken,
    normalized: normalized,
    existingRows: existingRows
  };
}

function mlImportRosterPreview_(book, data) {
  var res = mlValidateRosterImport_(book, data);
  delete res.normalized;
  delete res.existingRows;
  return res;
}

function mlImportRosterCommit_(book, data) {
  var res = mlValidateRosterImport_(book, data);
  if (!res.valid) fail_('INVALID_ROSTER_FORMAT');
  if (data.commitHash && data.commitHash !== res.commitHash) fail_('ROSTER_PREVIEW_MISMATCH');

  var existing = res.existingRows || mlReadTab_(book, ML_TABS.students);
  var byId = {};
  existing.forEach(function (r) {
    var sid = mlNormalizeRosterStudentId_(r.student_id);
    if (!sid) return;
    if (res.mode === 'replaceRoom' && String(r.classroom) === res.replaceRoom) return;
    byId[sid] = {
      student_id: sid,
      first_name: String(r.first_name || ''),
      last_name: String(r.last_name || ''),
      student_no: Number(r.student_no),
      classroom: String(r.classroom || ''),
      active: mlParseNullableBool_(r.active) !== false,
      updated_at: String(r.updated_at || mlIso_())
    };
  });

  res.normalized.forEach(function (r) {
    byId[r.student_id] = r;
  });

  var merged = Object.keys(byId).map(function (k) { return byId[k]; });
  merged.sort(function (a, b) {
    if (a.classroom !== b.classroom) return a.classroom < b.classroom ? -1 : 1;
    if (a.student_no !== b.student_no) return a.student_no - b.student_no;
    return a.student_id < b.student_id ? -1 : 1;
  });

  mlWriteTabRows_(book, ML_TABS.students, ML_HEADERS.students, merged, ['student_id', 'first_name', 'last_name', 'classroom']);
  mlAudit_(book, '', 'teacher', 'ROSTER_IMPORT', res.mode + ':' + (res.replaceRoom || 'all'), { imported: res.validCount, total: merged.length });
  SpreadsheetApp.flush();
  mlInvalidateMetaCache_();

  return {
    committed: true,
    importedCount: res.validCount,
    totalMasterCount: merged.length,
    summaryByRoom: res.summaryByRoom
  };
}

function mlGetRosterCountsByRoom_(book, skipCache) {
  if (!skipCache) {
    var cached = mlParseJsonSafe_(mlCache_().get('ml:v2:rosterCounts'), null);
    if (cached && typeof cached === 'object') return cached;
  }
  mlEnsureCore_(book);
  var rows = mlReadTab_(book, ML_TABS.students);
  var counts = {};
  ML_CLASSROOMS.forEach(function (c) { counts[c.classroom] = 0; });
  rows.forEach(function (r) {
    if (mlParseNullableBool_(r.active) !== false && r.classroom) {
      counts[String(r.classroom)] = (counts[String(r.classroom)] || 0) + 1;
    }
  });
  try { mlCache_().put('ml:v2:rosterCounts', JSON.stringify(counts), 60); } catch (e) {}
  return counts;
}

/** Public rooms status (minimal, zero PII). */
function mlPublicRoomsStatus_(book) {
  var cached = mlParseJsonSafe_(mlCache_().get('ml:v2:roomsStatus'), null);
  if (cached) {
    cached.serverNow = mlNow_();
    return cached;
  }
  var active = mlGetActiveSession_(book || mlBook_());
  var now = mlNow_();
  var activeView = active ? mlPublicSessionView_(active, false) : null;
  var rooms = ML_CLASSROOMS.map(function (c) {
    var isThisActive = activeView && activeView.room === c.classroom && !activeView.isArchived;
    return {
      classroom: c.classroom,
      rosterSize: c.rosterSize,
      defaultGroups: c.defaultGroups,
      hasActiveSession: Boolean(isThisActive),
      activeSession: isThisActive ? activeView : null
    };
  });
  var status = {
    schemaVersion: ML_SCHEMA_VERSION,
    serverNow: now,
    activeSession: activeView,
    rooms: rooms
  };
  // Public metadata only. A phase/config change immediately invalidates this cache.
  try { mlCache_().put('ml:v2:roomsStatus', JSON.stringify(status), 15); } catch (e) {}
  return status;
}

/** Create a new round with 3 per-round tabs, roster snapshot, circular peer groups, and 10-round cap. */
function mlCreateSession_(book, data) {
  mlEnsureCore_(book);
  var room = mlRequireRoom_(data.room);
  var openAll = Boolean(data.openAll);
  var purpose = String(data.purpose || (openAll ? 'REAL' : 'TEST')).toUpperCase();
  if (ML_PURPOSES.indexOf(purpose) < 0) fail_('INVALID_REQUEST');
  var label = mlCleanText_(data.label || (room.classroom + ' · ' + (openAll ? mlBangkokDateTimeStamp_() : purpose)), 80);
  if (!label) fail_('INVALID_REQUEST');

  var requestId = mlCleanText_(data.requestId || '', 100);
  var sessions = mlAllSessions_(book);

  // Idempotent retry by requestId
  if (requestId) {
    for (var i = 0; i < sessions.length; i++) {
      if (sessions[i].request_id === requestId && sessions[i].lifecycle_status === 'READY') {
        return mlPublicSessionView_(sessions[i], true);
      }
    }
  }

  // Enforce no switching while an existing active session is accepting live responses
  var prevActive = mlGetActiveSession_(book, true);
  if (prevActive) {
    var prevEff = mlEffectivePhase_(prevActive);
    if (ML_LIVE_ACCEPTING_PHASES.indexOf(prevEff) >= 0) {
      fail_('ACTIVE_SESSION_LIVE');
    }
  }

  // Check session cap (default 10 total across rooms; never auto-delete)
  var settings = mlGetSettingsMap_(book, true);
  var maxSessions = mlParseNullableNum_(settings.max_sessions) || mlGetConfig_().maxSessions || ML_DEFAULT_MAX_SESSIONS;
  var readyCount = sessions.filter(function (s) { return s.lifecycle_status === 'READY'; }).length;
  if (readyCount >= maxSessions) fail_('SESSION_CAP_REACHED');

  // Snapshot active roster for room
  var masterStudents = mlReadTab_(book, ML_TABS.students).filter(function (r) {
    return String(r.classroom) === room.classroom && mlParseNullableBool_(r.active) !== false;
  });
  if (!masterStudents.length) fail_('ROSTER_EMPTY');
  masterStudents.sort(function (a, b) { return Number(a.student_no) - Number(b.student_no); });

  var groupCount = data.groupCount != null ? Number(data.groupCount) : room.defaultGroups;
  if (!Number.isInteger(groupCount) || groupCount < 2 || groupCount > 15) fail_('INVALID_REQUEST');

  var preDurationMs = data.preDurationMs != null ? Number(data.preDurationMs) : ML_DEFAULT_PRE_MS;
  var postDurationMs = data.postDurationMs != null ? Number(data.postDurationMs) : ML_DEFAULT_POST_MS;
  if (!Number.isInteger(preDurationMs) || preDurationMs < 60000 || preDurationMs > 1800000) fail_('INVALID_REQUEST');
  if (!Number.isInteger(postDurationMs) || postDurationMs < 60000 || postDurationMs > 1800000) fail_('INVALID_REQUEST');

  var pinRequired = data.requirePin !== undefined ? Boolean(data.requirePin) : mlGetConfig_().pinRequired;
  var joinPin = '';
  if (pinRequired) {
    joinPin = data.joinPin ? mlCleanText_(data.joinPin, 8) : String(1000 + Math.floor(Math.random() * 9000));
    if (!/^[0-9A-Za-z]{4,8}$/.test(joinPin)) fail_('INVALID_REQUEST');
  }

  // Build & freeze Predict Q4 spec (daily Bangkok seed or validated teacher override)
  var now = mlNow_();
  var bangkokDate = mlBangkokDateStr_(now);
  var seed = data.seed ? mlCleanText_(data.seed, 80) : (room.classroom + '|' + bangkokDate);
  var predictSpec = mlBuildPredictSpec_({
    room: room.classroom,
    dateStr: bangkokDate,
    seed: seed,
    leftPosCm: data.predictLeftPosCm != null && data.predictLeftPosCm !== '' ? Number(data.predictLeftPosCm) : null
  });

  // Allocate monotonic round_no (never reused)
  var maxExistingRound = sessions.reduce(function (m, s) { return Math.max(m, s.round_no || 0); }, 0);
  var nextRoundNo = Math.max(mlParseNullableNum_(settings.next_round_no) || 1, maxExistingRound + 1);
  mlSetSetting_(book, 'next_round_no', String(nextRoundNo + 1));

  var tabName = 'R' + String(nextRoundNo).padStart(3, '0');
  var sessionId = Utilities.getUuid();
  var snapshotVer = 'ROSTER-' + bangkokDate + '-' + masterStudents.length;

  var sessionObj = {
    session_id: sessionId,
    round_no: nextRoundNo,
    label: label,
    room: room.classroom,
    purpose: purpose,
    phase: openAll ? 'OPEN_ALL' : 'PREP',
    roster_count: masterStudents.length,
    present_count: null,
    created_at: now,
    archived_at: null,
    phase_deadline: null,
    content_version: ML_CONTENT_VERSION,
    seed: seed,
    predict_spec: predictSpec,
    roster_snapshot_version: snapshotVer,
    tab_name: tabName,
    group_count: groupCount,
    config: {
      minGroupSize: room.minGroupSize,
      maxGroupSize: room.maxGroupSize,
      splitPredictGate: Boolean(data.splitPredictGate),
      predictUnlocked: !Boolean(data.splitPredictGate),
      optionalExtraReviews: Boolean(openAll),
      projectorPostAggregate: false,
      projectorMode: 'STATUS',
      projectorRevealStep: 0,
      projectorGroupId: null,
      projectorMaskHeader: true,
      presenterGroupId: null,
      projectorWrenchReveal: false,
      timerPausedRemainingMs: null,
      timerDurationMs: null,
      teacherReviewPending: true
    },
    lifecycle_status: 'CREATING',
    request_id: requestId,
    join_pin: joinPin,
    drive_folder_id: '',
    pre_duration_ms: preDurationMs,
    post_duration_ms: postDurationMs,
    updated_at: mlIso_(now)
  };

  // Persist CREATING row first so partial failure is visible and recoverable
  var rowNum = mlAppendTabRow_(book, ML_TABS.sessions, ML_HEADERS.sessions, mlSessionToRow_(sessionObj), ['session_id', 'label', 'room', 'tab_name', 'join_pin']);
  sessionObj._row = rowNum;
  SpreadsheetApp.flush();

  try {
    var respTab = tabName + '_Responses';
    var grpTab = tabName + '_Groups';
    var revTab = tabName + '_Reviews';

    // Ensure tabs do not collide with existing rounds
    if (book.getSheetByName(respTab) || book.getSheetByName(grpTab) || book.getSheetByName(revTab)) {
      fail_('TAB_COLLISION');
    }

    // Create 3 per-round tabs
    mlEnsureSheet_(book, respTab, ML_ROUND_HEADERS.responses, ['session_id', 'student_id', 'roster_first', 'roster_last', 'display_first', 'display_last', 'room']);
    mlEnsureSheet_(book, grpTab, ML_ROUND_HEADERS.groups, ['session_id', 'group_id', 'representative_student_id', 'target_group_id']);
    mlEnsureSheet_(book, revTab, ML_ROUND_HEADERS.reviews, ['review_id', 'session_id', 'from_group_id', 'to_group_id', 'representative_id']);

    // Populate Responses roster snapshot (null != 0)
    var respRows = masterStudents.map(function (st) {
      var sid = mlValidateStudentId_(st.student_id);
      return {
        session_id: sessionId,
        student_id: sid,
        roster_first: String(st.first_name || ''),
        roster_last: String(st.last_name || ''),
        roster_no: Number(st.student_no),
        display_first: String(st.first_name || ''),
        display_last: String(st.last_name || ''),
        display_no: Number(st.student_no),
        display_discrepancy: null,
        room: room.classroom,
        roster_status: 'ACTIVE',
        attendance_status: 'ABSENT',
        claim_hash: null,
        claim_expires_at: null,
        claim_reset_count: 0,
        pre_item_version: null,
        pre_parameters_json: null,
        pre_answers_json: null,
        pre_correct_q1: null,
        pre_correct_q2: null,
        pre_correct_q3: null,
        pre_raw_score: null,
        pre_submitted_at: null,
        pre_receipt: null,
        pre_submission_key: null,
        predict_position_cm: null,
        predict_reason: null,
        predict_spec_id: predictSpec.specId,
        post_item_version: null,
        post_parameters_json: null,
        post_answers_json: null,
        post_correct_q1: null,
        post_correct_q2: null,
        post_correct_q3: null,
        post_correct_q4: null,
        post_raw_score: null,
        post_submitted_at: null,
        post_receipt: null,
        post_submission_key: null,
        self_assess: null,
        next_step: null,
        pre_source: null,
        post_source: null,
        attempt_status: 'NOT_STARTED',
        intervention_json: null,
        updated_at: mlIso_(now)
      };
    });
    mlWriteTabRows_(book, respTab, ML_ROUND_HEADERS.responses, respRows, ['session_id', 'student_id', 'roster_first', 'roster_last', 'display_first', 'display_last', 'room']);

    // Pre-create group slots with circular peer mapping G01->G02 ... G08->G01
    var groupRows = [];
    for (var g = 1; g <= groupCount; g++) {
      var gid = 'G' + String(g).padStart(2, '0');
      var targetGid = 'G' + String((g % groupCount) + 1).padStart(2, '0');
      groupRows.push({
        session_id: sessionId,
        group_id: gid,
        group_no: g,
        representative_student_id: null,
        member_ids_json: '[]',
        member_display_snapshot_json: '[]',
        target_group_id: targetGid,
        registration_status: 'OPEN',
        pre_revision_file_ids_json: JSON.stringify([null, null]),
        pre_revision_meta_json: JSON.stringify([null, null]),
        uploaded_at: null,
        receipt: null,
        upload_status: 'EMPTY',
        revision_file_ids_json: '[]',
        teacher_note: null,
        source: null,
        updated_at: mlIso_(now)
      });
    }
    mlWriteTabRows_(book, grpTab, ML_ROUND_HEADERS.groups, groupRows, ['session_id', 'group_id', 'representative_student_id', 'target_group_id']);

    // Validate created tabs & counts before flipping active pointer
    var writtenResp = mlReadTab_(book, respTab);
    if (writtenResp.length !== masterStudents.length) fail_('STORAGE_UNCONFIRMED');
    if (mlReadTab_(book, grpTab).length !== groupCount) fail_('STORAGE_UNCONFIRMED');
    if (!book.getSheetByName(revTab)) fail_('STORAGE_UNCONFIRMED');
    mlSaveRowIndex_(sessionId, writtenResp);

    // Pre-create dedicated Drive subfolder (room + Bangkok date/time + round) immediately on round creation
    try {
      if (typeof mlEnsureRoundDriveFolder_ === 'function' && mlGetConfig_().driveFolderId) {
        mlEnsureRoundDriveFolder_(book, sessionObj);
      }
    } catch (e) {}

    // Archive previous active session (if not already archived) ONLY after new round is verified
    if (prevActive && prevActive.phase !== 'ARCHIVED') {
      mlFinishDueQuizzes_(book, prevActive, true, true);
      prevActive.phase = 'ARCHIVED';
      prevActive.archived_at = now;
      prevActive.phase_deadline = null;
      mlUpsertTabRow_(book, ML_TABS.sessions, ML_HEADERS.sessions, function (r) {
        return String(r.session_id) === prevActive.session_id;
      }, mlSessionToRow_(prevActive), ['session_id', 'label', 'room', 'tab_name', 'join_pin']);
      mlAudit_(book, prevActive.session_id, 'teacher', 'AUTO_ARCHIVE_ON_NEW_ROUND', prevActive.tab_name, { replacedBy: tabName });
    }

    // Final atomic switch: mark READY and update active pointer
    sessionObj.lifecycle_status = 'READY';
    mlUpsertTabRow_(book, ML_TABS.sessions, ML_HEADERS.sessions, function (r) {
      return String(r.session_id) === sessionId;
    }, mlSessionToRow_(sessionObj), ['session_id', 'label', 'room', 'tab_name', 'join_pin']);
    mlSetSetting_(book, 'active_session_id', sessionId);
    mlMarkQuizChange_();
    mlAudit_(book, sessionId, 'teacher', 'CREATE_SESSION', tabName, { room: room.classroom, purpose: purpose, rosterCount: masterStudents.length, groups: groupCount });
    SpreadsheetApp.flush();
    mlInvalidateMetaCache_();

    return mlPublicSessionView_(sessionObj, true);
  } catch (err) {
    // Mark FAILED without corrupting active_session_id
    sessionObj.lifecycle_status = 'FAILED';
    try {
      mlUpsertTabRow_(book, ML_TABS.sessions, ML_HEADERS.sessions, function (r) {
        return String(r.session_id) === sessionId;
      }, mlSessionToRow_(sessionObj), ['session_id', 'label', 'room', 'tab_name', 'join_pin']);
      mlAudit_(book, sessionId, 'system', 'CREATE_SESSION_FAILED', tabName, String(err && err.message || 'ERR'));
      SpreadsheetApp.flush();
    } catch (e2) {}
    throw err;
  }
}

/** Recover/cleanup ONLY an unactivated FAILED/CREATING session; never touches READY or active rounds. */
function mlRecoverFailedSession_(book, data) {
  mlEnsureCore_(book);
  var s = mlFindSession_(book, data.sessionId);
  if (!s) fail_('SESSION_NOT_FOUND');
  var activeId = mlGetSettingsMap_(book).active_session_id;
  if (s.session_id === activeId || s.lifecycle_status === 'READY') fail_('BAD_STATE');
  ['Responses', 'Groups', 'Reviews'].forEach(function (suffix) {
    var sh = book.getSheetByName(s.tab_name + '_' + suffix);
    if (sh) book.deleteSheet(sh);
  });
  s.lifecycle_status = 'FAILED_CLEANED';
  mlUpsertTabRow_(book, ML_TABS.sessions, ML_HEADERS.sessions, function (r) {
    return String(r.session_id) === s.session_id;
  }, mlSessionToRow_(s), ['session_id', 'label', 'room', 'tab_name', 'join_pin']);
  mlAudit_(book, s.session_id, 'teacher', 'RECOVER_FAILED_SESSION', s.tab_name, 'cleaned');
  SpreadsheetApp.flush();
  return { recovered: true, sessionId: s.session_id, tabName: s.tab_name };
}

function mlListSessions_(book, data) {
  var all = mlAllSessions_(book);
  var settings = mlGetSettingsMap_(book);
  var activeId = settings.active_session_id || '';
  var roomFilter = data && data.room ? mlNormalizeRoom_(data.room) : null;
  var purposeFilter = data && data.purpose ? String(data.purpose).toUpperCase() : '';
  var list = all.filter(function (s) {
    if (roomFilter && s.room !== roomFilter.classroom) return false;
    if (purposeFilter && s.purpose !== purposeFilter) return false;
    return true;
  });
  list.sort(function (a, b) { return b.round_no - a.round_no; });
  var maxSessions = mlParseNullableNum_(settings.max_sessions) || mlGetConfig_().maxSessions || ML_DEFAULT_MAX_SESSIONS;
  var readyCount = all.filter(function (s) { return s.lifecycle_status === 'READY'; }).length;
  return {
    activeSessionId: activeId,
    readyCount: readyCount,
    maxSessions: maxSessions,
    rosterCountsByRoom: mlGetRosterCountsByRoom_(book),
    sessions: list.map(function (s) {
      var view = mlPublicSessionView_(s, true);
      view.isActive = s.session_id === activeId && s.lifecycle_status === 'READY' && !view.isArchived;
      return view;
    })
  };
}

function mlResolveTeacherSession_(book, sessionId) {
  if (sessionId) {
    var found = mlFindSession_(book, sessionId);
    if (!found || found.lifecycle_status !== 'READY') fail_('SESSION_NOT_FOUND');
    return found;
  }
  var active = mlGetActiveSession_(book);
  if (!active) fail_('NO_ACTIVE_SESSION');
  return active;
}

function mlPlannedDurationMs_(s, phase) {
  if (phase === 'PRE_OPEN') return s.pre_duration_ms;
  if (phase === 'POST_OPEN') return s.post_duration_ms;
  return ML_ACTIVITY_TIMER_DEFAULTS_MS[phase] || null;
}

/** Teacher phase transition: supports guided flow AND fast 1-click forceJump across any non-ARCHIVED step. */
function mlSetPhase_(book, data) {
  var s = mlResolveTeacherSession_(book, data.sessionId);
  var activeId = mlGetSettingsMap_(book).active_session_id;
  if (!activeId || activeId !== s.session_id) fail_('SESSION_ARCHIVED');
  var now = mlNow_();
  var current = mlEffectivePhase_(s, now);
  if (current === 'ARCHIVED') fail_('SESSION_ARCHIVED');

  var target = String(data.phase || '').toUpperCase();
  if (ML_PHASES.indexOf(target) < 0) fail_('INVALID_REQUEST');
  if (target === current) return mlPublicSessionView_(s, true);

  // Allow adjusting duration/predict override while still in PREP before opening
  if (current === 'PREP' && target === 'PRE_OPEN') {
    if (data.preDurationMs != null) {
      var dur = Number(data.preDurationMs);
      if (!Number.isInteger(dur) || dur < 60000 || dur > 1800000) fail_('INVALID_REQUEST');
      s.pre_duration_ms = dur;
    }
    if (data.splitPredictGate !== undefined) {
      s.config.splitPredictGate = Boolean(data.splitPredictGate);
      s.config.predictUnlocked = !Boolean(data.splitPredictGate);
    }
  }
  if (target === 'POST_OPEN' && data.postDurationMs != null) {
    var postDur = Number(data.postDurationMs);
    if (!Number.isInteger(postDur) || postDur < 60000 || postDur > 1800000) fail_('INVALID_REQUEST');
    s.post_duration_ms = postDur;
  }

  var forceJump = Boolean(data.forceJump);
  if (!forceJump) {
    var allowed = {
      PREP: ['OPEN_ALL', 'PRE_OPEN', 'DEMO', 'GROUP_REGISTER', 'GROUP_UPLOAD', 'PEER_REVIEW', 'GROUP_DISCUSS', 'B_PRACTICE', 'ARCHIVED'],
      OPEN_ALL: ['PRE_OPEN', 'PRE_CLOSED', 'DEMO', 'GROUP_REGISTER', 'GROUP_UPLOAD', 'PEER_REVIEW', 'GROUP_DISCUSS', 'B_PRACTICE', 'POST_OPEN', 'POST_CLOSED', 'ARCHIVED'],
      PRE_OPEN: ['PRE_CLOSED', 'DEMO', 'GROUP_REGISTER', 'GROUP_UPLOAD', 'PEER_REVIEW', 'GROUP_DISCUSS', 'B_PRACTICE', 'POST_OPEN', 'ARCHIVED'],
      PRE_CLOSED: ['DEMO', 'GROUP_REGISTER', 'GROUP_UPLOAD', 'PEER_REVIEW', 'GROUP_DISCUSS', 'B_PRACTICE', 'POST_OPEN', 'ARCHIVED'],
      DEMO: ['GROUP_REGISTER', 'GROUP_UPLOAD', 'PEER_REVIEW', 'GROUP_DISCUSS', 'B_PRACTICE', 'POST_OPEN', 'ARCHIVED'],
      GROUP_REGISTER: ['GROUP_UPLOAD', 'PEER_REVIEW', 'GROUP_DISCUSS', 'B_PRACTICE', 'POST_OPEN', 'ARCHIVED'],
      GROUP_UPLOAD: ['GROUP_REGISTER', 'PEER_REVIEW', 'GROUP_DISCUSS', 'B_PRACTICE', 'POST_OPEN', 'ARCHIVED'],
      PEER_REVIEW: ['GROUP_UPLOAD', 'GROUP_DISCUSS', 'B_PRACTICE', 'POST_OPEN', 'ARCHIVED'],
      GROUP_DISCUSS: ['GROUP_UPLOAD', 'PEER_REVIEW', 'B_PRACTICE', 'POST_OPEN', 'ARCHIVED'],
      B_PRACTICE: ['GROUP_DISCUSS', 'POST_OPEN', 'ARCHIVED'],
      POST_OPEN: ['POST_CLOSED', 'ARCHIVED'],
      POST_CLOSED: ['ARCHIVED'],
      ARCHIVED: []
    };

    if ((allowed[current] || []).indexOf(target) < 0) {
      fail_('BAD_STATE');
    }
  }

  // Closing admission leaves each started student their full four minutes.
  // Archiving is final and captures all remaining drafts before the round becomes read-only.
  mlFinishDueQuizzes_(book, s, true, target === 'ARCHIVED');
  s.phase = target;
  if (['GROUP_DISCUSS', 'B_PRACTICE', 'POST_OPEN', 'POST_CLOSED', 'ARCHIVED'].indexOf(target) >= 0) {
    if (s.config && Array.isArray(s.config.editUnlockedGroups) && s.config.editUnlockedGroups.length) {
      s.config.editUnlockedGroups = [];
    }
  }
  // Legacy room-wide cues never change the individual quiz deadlines.
  var timerMs = data.startTimer === true ? mlPlannedDurationMs_(s, target) : null;
  s.config.timerPausedRemainingMs = null;
  s.config.timerDurationMs = timerMs;
  s.phase_deadline = timerMs ? now + timerMs : null;
  if (data.projectorMode !== undefined) {
    var modes = ['STATUS', 'PREDICT', 'PRE_DIST', 'GROUP', 'POST_DIST'];
    if (modes.indexOf(String(data.projectorMode)) >= 0) {
      s.config.projectorMode = String(data.projectorMode);
    }
  }
  if (target === 'ARCHIVED') s.archived_at = now;

  mlUpsertTabRow_(book, ML_TABS.sessions, ML_HEADERS.sessions, function (r) {
    return String(r.session_id) === s.session_id;
  }, mlSessionToRow_(s), ['session_id', 'label', 'room', 'tab_name', 'join_pin']);
  mlMarkQuizChange_();
  mlAudit_(book, s.session_id, 'teacher', 'SET_PHASE', s.tab_name, { from: current, to: target });
  SpreadsheetApp.flush();
  mlInvalidateMetaCache_();

  return mlPublicSessionView_(s, true);
}

function mlClosePhase_(book, data) {
  var s = mlResolveTeacherSession_(book, data.sessionId);
  var current = mlEffectivePhase_(s);
  if (current === 'PRE_OPEN') return mlSetPhase_(book, { sessionId: s.session_id, phase: 'PRE_CLOSED' });
  if (current === 'POST_OPEN') return mlSetPhase_(book, { sessionId: s.session_id, phase: 'POST_CLOSED' });
  if (current === 'GROUP_UPLOAD') return mlSetPhase_(book, { sessionId: s.session_id, phase: 'PEER_REVIEW' });
  if (current === 'PEER_REVIEW') return mlSetPhase_(book, { sessionId: s.session_id, phase: 'GROUP_DISCUSS' });
  if (current === 'PRE_CLOSED' || current === 'POST_CLOSED') return mlPublicSessionView_(s, true);
  fail_('BAD_STATE');
}

function mlUpdateSessionConfig_(book, data) {
  var s = mlResolveTeacherSession_(book, data.sessionId);
  var eff = mlEffectivePhase_(s);
  if (eff === 'ARCHIVED') fail_('SESSION_ARCHIVED');

  if (data.presentCount !== undefined) {
    if (data.presentCount === null || data.presentCount === '') {
      s.present_count = null;
    } else {
      var pc = Number(data.presentCount);
      if (!Number.isInteger(pc) || pc < 0 || pc > s.roster_count) fail_('INVALID_REQUEST');
      s.present_count = pc;
    }
  }
  if (data.unlockPredictQ4 === true && (eff === 'PRE_OPEN' || eff === 'OPEN_ALL')) {
    s.config.predictUnlocked = true;
    if (typeof mlMarkQuizChange_ === 'function') mlMarkQuizChange_();
  }
  if (data.optionalExtraReviews !== undefined) {
    s.config.optionalExtraReviews = Boolean(data.optionalExtraReviews);
  }
  if (data.projectorPostAggregate !== undefined) {
    s.config.projectorPostAggregate = Boolean(data.projectorPostAggregate);
  }
  if (data.projectorMode !== undefined) {
    var modes = ['STATUS', 'PREDICT', 'PRE_DIST', 'GROUP', 'POST_DIST'];
    if (modes.indexOf(String(data.projectorMode)) < 0) fail_('INVALID_REQUEST');
    s.config.projectorMode = String(data.projectorMode);
  }
  if (data.projectorRevealStep !== undefined) {
    var step = Number(data.projectorRevealStep);
    if (!Number.isInteger(step) || step < 0 || step > 5) fail_('INVALID_REQUEST');
    if (step > 0 && (eff === 'PREP' || eff === 'PRE_OPEN')) fail_('BAD_STATE');
    s.config.projectorRevealStep = step;
  }
  if (data.projectorGroupId !== undefined) {
    s.config.projectorGroupId = data.projectorGroupId ? mlCleanText_(data.projectorGroupId, 16) : null;
  }
  if (data.projectorMaskHeader !== undefined) {
    s.config.projectorMaskHeader = Boolean(data.projectorMaskHeader);
  }
  if (data.presenterGroupId !== undefined) {
    s.config.presenterGroupId = data.presenterGroupId ? mlCleanText_(data.presenterGroupId, 16).toUpperCase() : null;
  }
  if (data.projectorWrenchReveal !== undefined) {
    s.config.projectorWrenchReveal = Boolean(data.projectorWrenchReveal);
  }
  if (data.timerAction !== undefined) {
    var tNow = mlNow_();
    var act = String(data.timerAction || '').toLowerCase();
    var defaultDurMs = mlPlannedDurationMs_(s, eff);
    if (!defaultDurMs) fail_('BAD_STATE');

    if (act === 'start') {
      var tMs = data.timerMs != null ? Number(data.timerMs) : defaultDurMs;
      if (!Number.isInteger(tMs) || tMs < 30000 || tMs > 3600000) fail_('INVALID_REQUEST');
      s.phase_deadline = tNow + tMs;
      s.config.timerDurationMs = tMs;
      s.config.timerPausedRemainingMs = null;
    } else if (act === 'pause') {
      var remPause = s.phase_deadline != null
        ? Math.max(0, s.phase_deadline - tNow)
        : (s.config.timerPausedRemainingMs != null ? Math.max(0, Number(s.config.timerPausedRemainingMs)) : 0);
      s.phase_deadline = null;
      s.config.timerPausedRemainingMs = remPause;
      if (!s.config.timerDurationMs) s.config.timerDurationMs = Math.max(remPause, defaultDurMs);
    } else if (act === 'resume') {
      var remRes = s.config.timerPausedRemainingMs != null && Number(s.config.timerPausedRemainingMs) > 0
        ? Number(s.config.timerPausedRemainingMs)
        : defaultDurMs;
      s.phase_deadline = tNow + remRes;
      s.config.timerPausedRemainingMs = null;
      if (!s.config.timerDurationMs || remRes > s.config.timerDurationMs) s.config.timerDurationMs = remRes;
    } else if (act === 'extend') {
      var extMs = data.extendMs != null ? Number(data.extendMs) : 60000;
      if (!Number.isInteger(extMs) || extMs < 30000 || extMs > 900000) fail_('INVALID_REQUEST');
      if (s.config.timerPausedRemainingMs != null && s.phase_deadline == null) {
        s.config.timerPausedRemainingMs = Math.max(0, Number(s.config.timerPausedRemainingMs)) + extMs;
        s.config.timerDurationMs = Math.max(Number(s.config.timerDurationMs || defaultDurMs), s.config.timerPausedRemainingMs);
      } else {
        s.phase_deadline = Math.max(tNow, s.phase_deadline || tNow) + extMs;
        var newRem = s.phase_deadline - tNow;
        s.config.timerDurationMs = Math.max(Number(s.config.timerDurationMs || defaultDurMs), newRem);
        s.config.timerPausedRemainingMs = null;
      }
    } else if (act === 'stop') {
      s.phase_deadline = null;
      s.config.timerPausedRemainingMs = null;
    } else {
      fail_('INVALID_REQUEST');
    }
  }
  // Allow changing predict spec ONLY in PREP before opening!
  if (data.predictLeftPosCm !== undefined && data.predictLeftPosCm !== null && data.predictLeftPosCm !== '') {
    if (eff !== 'PREP') fail_('BAD_STATE');
    var newSpec = mlBuildPredictSpec_({
      room: s.room,
      dateStr: mlBangkokDateStr_(s.created_at),
      seed: s.seed,
      leftPosCm: Number(data.predictLeftPosCm)
    });
    s.predict_spec = newSpec;
  }

  mlUpsertTabRow_(book, ML_TABS.sessions, ML_HEADERS.sessions, function (r) {
    return String(r.session_id) === s.session_id;
  }, mlSessionToRow_(s), ['session_id', 'label', 'room', 'tab_name', 'join_pin']);
  mlAudit_(book, s.session_id, 'teacher', 'UPDATE_CONFIG', s.tab_name, Object.keys(data || {}).join(','));
  SpreadsheetApp.flush();
  mlInvalidateMetaCache_();
  return mlPublicSessionView_(s, true);
}

/** Read a response by student ID. Signed/cached row numbers are hints only: a sorted
 * sheet must never allow access to the wrong student's answers. */
function mlStudentRecord_(book, session, studentId, rowHint, allowSingleRow) {
  var tab = mlRoundTabName_(session, 'Responses');
  var auth = { book: book, session: session, respTab: tab, isActive: true };
  function matches(row) {
    return String(row.session_id) === session.session_id && String(row.student_id) === studentId;
  }
  var useSingle = allowSingleRow !== false && (rowHint >= 2 || allowSingleRow === true);
  var effectiveHint = rowHint >= 2 ? rowHint : (allowSingleRow === true ? mlGetRowHint_(session.session_id, studentId) : null);
  if (useSingle && effectiveHint >= 2) {
    auth.sheet = book.getSheetByName(tab);
    if (auth.sheet && effectiveHint <= auth.sheet.getLastRow()) {
      auth.headers = mlCachedHeaders_(auth.sheet, tab, ML_ROUND_HEADERS.responses);
      if (auth.headers.length) {
        var values = auth.sheet.getRange(effectiveHint, 1, 1, auth.headers.length).getValues()[0];
        var row = mlRowFromValues_(auth.headers, values, effectiveHint);
        if (matches(row)) {
          auth.row = row;
          auth.rows = [row];
          mlCacheClaimMeta_(session.session_id, row);
          return auth;
        }
      }
    }
  }
  auth.rows = mlReadTab_(book, tab, auth);
  mlSaveRowIndex_(session.session_id, auth.rows);
  auth.row = auth.rows.find(matches);
  if (auth.row) mlCacheClaimMeta_(session.session_id, auth.row);
  return auth;
}

/** Both steps recheck the active room, PIN and roster. Shared devices and
 * clients without an identifier must not share a tiny anonymous quota. */
function mlIdentityContext_(book, data, action, needAllRows) {
  mlRateLimit_(action + '_global', 'all', 300, 60);
  var room = mlRequireRoom_(data.room);
  var studentId = mlValidateStudentId_(data.studentId);
  mlRateLimit_(action, room.classroom + ':' + studentId, 40, 60);
  var active = mlGetActiveSession_(book);
  if (!active || active.room !== room.classroom) fail_('NOT_OPEN');
  if (data.sessionId && String(data.sessionId) !== active.session_id) fail_('SESSION_CHANGED');
  if (mlEffectivePhase_(active) === 'ARCHIVED') fail_('NOT_OPEN');
  if (active.join_pin) {
    var pin = mlCleanText_(data.joinPin || '', 16);
    if (!pin || !equal_(pin, active.join_pin)) fail_('INVALID_PIN');
  }

  var auth = mlStudentRecord_(book, active, studentId, null, !needAllRows);
  if (!auth.row || String(auth.row.roster_status || 'ACTIVE') !== 'ACTIVE') fail_('INVALID_STUDENT');
  return auth;
}

function mlLookupStudent_(book, data) {
  var auth = mlIdentityContext_(book, data, 'lookup', false);
  var active = auth.session;
  var found = auth.row;
  return {
    sessionId: active.session_id,
    room: active.room,
    studentId: String(found.student_id),
    displayFirst: String(found.display_first || found.roster_first || ''),
    displayLast: String(found.display_last || found.roster_last || ''),
    displayNo: Number(found.display_no != null ? found.display_no : found.roster_no),
    rosterSize: mlRequireRoom_(active.room).rosterSize,
    preSubmitted: Boolean(found.pre_receipt),
    postSubmitted: Boolean(found.post_receipt),
    phase: mlEffectivePhase_(active)
  };
}

/** Independent credentials expire individually. Rotating the server secret or
 * incrementing this student's reset counter invalidates previously signed logins. */
function mlClaimSignature_(row, payload) {
  if (typeof MC_SECRET_HASH === 'undefined' || typeof MC_SECRET_SALT === 'undefined') fail_('NOT_CONFIGURED');
  var key = digest_('ml:v2:student-claims:' + MC_SECRET_SALT + ':' + MC_SECRET_HASH);
  var msg = JSON.stringify([row.session_id, String(row.student_id), Number(row.claim_reset_count || 0), payload]);
  return Utilities.computeHmacSha256Signature(msg, key, Utilities.Charset.UTF_8).map(function (b) {
    return ('0' + ((b + 256) % 256).toString(16)).slice(-2);
  }).join('');
}

/** Patch only the listed columns, coalescing adjacent ones into a single write.
 * In particular, check-in must never overwrite a concurrent draft or receipt. */
function mlPatchStudentFields_(auth, fields) {
  var columns = fields.map(function (name) {
    var col = auth.headers.indexOf(name);
    if (col < 0) fail_('STORAGE_UNCONFIRMED');
    return col;
  }).sort(function (a, b) { return a - b; });
  for (var i = 0; i < columns.length;) {
    var start = columns[i];
    var values = [];
    while (i < columns.length && columns[i] === start + values.length) {
      values.push(mlCellForSheet_(auth.row[auth.headers[columns[i++]]]));
    }
    auth.sheet.getRange(auth.row._row, start + 1, 1, values.length).setValues([values]);
  }
}

/** Optional display edits affect this round only. */
function mlEditDisplay_(auth, data) {
  var room = mlRequireRoom_(auth.session.room);
  var found = auth.row;
  var rows = auth.rows;
  var studentId = String(found.student_id);
  var dispFirst = data.displayFirst !== undefined ? mlCleanText_(data.displayFirst, 80) : String(found.display_first || found.roster_first || '');
  var dispLast = data.displayLast !== undefined ? mlCleanText_(data.displayLast, 80) : String(found.display_last || found.roster_last || '');
  var dispNo = data.displayNo !== undefined && data.displayNo !== '' ? Number(data.displayNo) : Number(found.display_no != null ? found.display_no : found.roster_no);
  if (!dispFirst || !dispLast || !Number.isInteger(dispNo) || dispNo < 1 || dispNo > room.rosterSize) {
    fail_('INVALID_STUDENT');
  }

  var discrepancy = null;
  var changedFields = [];
  if (dispFirst !== String(found.roster_first || '')) changedFields.push('first_name');
  if (dispLast !== String(found.roster_last || '')) changedFields.push('last_name');
  if (dispNo !== Number(found.roster_no)) changedFields.push('student_no');

  var duplicateNo = false;
  for (var j = 0; j < rows.length; j++) {
    var other = rows[j];
    if (String(other.student_id) === studentId) continue;
    var otherNo = Number(other.display_no != null ? other.display_no : other.roster_no);
    if (otherNo === dispNo || Number(other.roster_no) === dispNo) {
      duplicateNo = true;
      break;
    }
  }
  if (changedFields.length || duplicateNo) {
    discrepancy = JSON.stringify({
      changedFields: changedFields,
      duplicateDisplayNo: duplicateNo,
      recordedAt: mlIso_()
    });
  }

  found.display_first = dispFirst;
  found.display_last = dispLast;
  found.display_no = dispNo;
  found.display_discrepancy = discrepancy;
  found.updated_at = mlIso_();
  mlPatchStudentFields_(auth, ['display_first', 'display_last', 'display_no', 'display_discrepancy', 'updated_at']);
}

function mlConfirmIdentity_(book, data, receivedAt) {
  var editing = data.displayFirst !== undefined || data.displayLast !== undefined || data.displayNo !== undefined;
  var lock = editing ? LockService.getScriptLock() : null;
  if (lock && !lock.tryLock(20000)) fail_('BUSY');
  try {
    var auth = mlIdentityContext_(book, data, 'confirm', editing);
    var found = auth.row;
    var active = auth.session;
    var studentId = String(found.student_id);
    var expiresAt = mlNow_() + ML_CLAIM_TTL_MS;
    var payload = ['S', expiresAt, found._row, Utilities.getUuid().replace(/-/g, '')].join('.');
    var token = payload + '.' + mlClaimSignature_(found, payload);
    if (editing) mlEditDisplay_(auth, data);
    var duplicateNo = Boolean(mlParseJsonSafe_(found.display_discrepancy, {}).duplicateDisplayNo);
    // These contiguous columns are presence metadata, never an exclusive lease.
    found.attendance_status = 'PRESENT';
    found.claim_hash = digest_(token);
    found.claim_expires_at = expiresAt;
    mlPatchStudentFields_(auth, ['attendance_status', 'claim_hash', 'claim_expires_at']);
    mlCacheClaimMeta_(active.session_id, found);
    mlAudit_(book, active.session_id, 'student', 'CONFIRM_IDENTITY', studentId, { edited: editing, dupNo: duplicateNo });
    if (editing) SpreadsheetApp.flush();
  } finally {
    if (lock) lock.releaseLock();
  }
  var result = {
    session: mlPublicSessionView_(active, false),
    claimToken: token,
    claimExpiresAt: expiresAt,
    student: {
      studentId: studentId,
      displayFirst: String(found.display_first || found.roster_first || ''),
      displayLast: String(found.display_last || found.roster_last || ''),
      displayNo: Number(found.display_no != null ? found.display_no : found.roster_no),
      room: active.room,
      discrepancyWarning: duplicateNo ? 'เลขที่แสดงผลซ้ำกับผู้อื่นในห้อง ระบบบันทึกหมายเหตุไว้ให้ครูตรวจสอบแล้ว โดยยังคงใช้รหัสนักเรียนเดิมเป็นหลัก' : null
    }
  };
  if (data.menu === 'pre' || data.menu === 'post') {
    result.snapshot = mlStudentSnapshotFromAuth_(auth, data, receivedAt);
  }
  return result;
}

/** Verify server-issued student claim against exact session + studentId (never trusts client room/no/name). */
function mlRequireStudentClaim_(book, data, allowArchivedRead, singleStudent) {
  var sessionId = String(data && data.sessionId || '');
  var studentId = mlValidateStudentId_(data && data.studentId);
  var claimToken = String(data && data.claimToken || '');
  var signed = /^(S\.(\d{1,13})\.(\d{1,6})\.[a-f0-9]{32})\.([a-f0-9]{64})$/.exec(claimToken);
  if (!sessionId || (!signed && !/^[a-f0-9]{64}$/.test(claimToken))) fail_('CLAIM_INVALID');

  var session = mlFindSession_(book, sessionId);
  if (!session || session.lifecycle_status !== 'READY') fail_('SESSION_CHANGED');
  var activeId = mlGetSettingsMap_(book).active_session_id || '';
  var isActive = activeId === session.session_id;
  if (!allowArchivedRead && !isActive) {
    fail_('SESSION_CHANGED');
  }
  if (data.room) {
    var reqRoom = mlRequireRoom_(data.room);
    if (reqRoom.classroom !== session.room) fail_('INVALID_ROOM');
  }

  var auth = mlStudentRecord_(book, session, studentId, singleStudent && signed ? Number(signed[3]) : null, Boolean(singleStudent));
  auth.isActive = isActive;
  var found = auth.row;
  if (!found || String(found.roster_status || 'ACTIVE') !== 'ACTIVE') fail_('CLAIM_INVALID');
  if (signed) {
    if (!equal_(mlClaimSignature_(found, signed[1]), signed[4])) fail_('CLAIM_INVALID');
    if (Number(signed[2]) <= mlNow_()) fail_('CLAIM_EXPIRED');
  } else {
    // Allow an in-flight login issued before the multi-device upgrade.
    if (!found.claim_hash || !equal_(String(found.claim_hash), digest_(claimToken))) fail_('CLAIM_INVALID');
    if (!(mlParseNullableNum_(found.claim_expires_at) > mlNow_())) fail_('CLAIM_EXPIRED');
  }
  return auth;
}

/** Fast cache-backed claim verifier for hot draft writes (zero Sheets reads when warm;
 * falls back to full mlRequireStudentClaim_ on any cache miss; immediately invalidated on resetClaim). */
function mlFastVerifyDraftClaim_(data) {
  var sessionId = String(data && data.sessionId || '');
  var studentId = mlValidateStudentId_(data && data.studentId);
  var claimToken = String(data && data.claimToken || '');
  var signed = /^(S\.(\d{1,13})\.(\d{1,6})\.[a-f0-9]{32})\.([a-f0-9]{64})$/.exec(claimToken);
  if (!sessionId || !signed) return null;
  var cache = mlCache_();
  var session = mlParseJsonSafe_(cache.get('ml:v2:session:' + sessionId), null);
  var settings = mlParseJsonSafe_(cache.get('ml:v2:settings'), null);
  var meta = mlGetClaimMeta_(sessionId, studentId);
  if (!session || session.session_id !== sessionId || !settings || !meta) return null;
  if (session.lifecycle_status !== 'READY' || String(settings.active_session_id || '') !== sessionId) {
    fail_('SESSION_CHANGED');
  }
  if (data.room) {
    var reqRoom = mlRequireRoom_(data.room);
    if (reqRoom.classroom !== session.room) fail_('INVALID_ROOM');
  }
  if (!meta.active) fail_('CLAIM_INVALID');
  var synthRow = { session_id: sessionId, student_id: studentId, claim_reset_count: meta.resetCount };
  if (!equal_(mlClaimSignature_(synthRow, signed[1]), signed[4])) fail_('CLAIM_INVALID');
  if (Number(signed[2]) <= mlNow_()) fail_('CLAIM_EXPIRED');
  return { session: session, studentId: studentId, rowNum: meta.rowNum };
}

/** Teacher revocation invalidates all existing logins, preserving submitted answers. */
function mlResetClaim_(book, data) {
  var s = mlResolveTeacherSession_(book, data.sessionId);
  if (mlEffectivePhase_(s) === 'ARCHIVED') fail_('SESSION_ARCHIVED');
  var studentId = mlValidateStudentId_(data.studentId);
  var respTab = mlRoundTabName_(s, 'Responses');
  var rows = mlReadTab_(book, respTab);
  var found = null;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].student_id) === studentId) { found = rows[i]; break; }
  }
  if (!found) fail_('INVALID_STUDENT');

  found.claim_hash = null;
  found.claim_expires_at = null;
  found.claim_reset_count = (mlParseNullableNum_(found.claim_reset_count) || 0) + 1;
  found.updated_at = mlIso_();

  mlUpsertTabRow_(book, respTab, ML_ROUND_HEADERS.responses, null, found, ['session_id', 'student_id', 'roster_first', 'roster_last', 'display_first', 'display_last', 'room']);
  mlInvalidateClaimMeta_(s.session_id, studentId);
  if (typeof mlMarkQuizChange_ === 'function') mlMarkQuizChange_();
  mlAudit_(book, s.session_id, 'teacher', 'RESET_CLAIM', studentId, { count: found.claim_reset_count });
  SpreadsheetApp.flush();
  return { reset: true, studentId: studentId, resetCount: found.claim_reset_count };
}

/** Read-only summary of legacy V1 MC_* tabs (never mutates legacy data). */
function mlLegacySummary_(book) {
  var out = { available: false, sessions: [] };
  if (typeof MC_TABS === 'undefined') return out;
  var sessSheet = book.getSheetByName(MC_TABS.sessions);
  var subSheet = book.getSheetByName(MC_TABS.submissions);
  if (!sessSheet || sessSheet.getLastRow() < 2) return out;
  out.available = true;
  var sessRaw = sessSheet.getRange(2, 1, sessSheet.getLastRow() - 1, 2).getValues();
  var subCounts = {};
  if (subSheet && subSheet.getLastRow() >= 2) {
    var subRaw = subSheet.getRange(2, 1, subSheet.getLastRow() - 1, 2).getValues();
    subRaw.forEach(function (r) {
      var obj = mlParseJsonSafe_(r[1], null);
      if (obj && obj.sessionId) subCounts[obj.sessionId] = (subCounts[obj.sessionId] || 0) + 1;
    });
  }
  sessRaw.forEach(function (r) {
    var obj = mlParseJsonSafe_(r[1], null);
    if (obj && obj.sessionId) {
      out.sessions.push({
        sessionId: obj.sessionId,
        classroom: obj.classroom || '—',
        state: obj.state || '—',
        openedAt: obj.openedAt || null,
        submittedCount: subCounts[obj.sessionId] || 0,
        paperFallbackCount: obj.paperFallbackCount || 0
      });
    }
  });
  out.sessions.sort(function (a, b) { return (b.openedAt || 0) - (a.openedAt || 0); });
  return out;
}
