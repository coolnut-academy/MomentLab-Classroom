/**
 * Moment Lab Classroom V2.0 — Authoritative Google Apps Script Backend.
 * Public entry points: doGet, api, apiUpload, setup, setupV2.
 * All helper functions end with '_' and are bridge-private.
 * Preserves legacy MC_* endpoints and tabs read-only for backward compatibility.
 */

var MC_CONFIG = {
  durationMs: 180000,
  classrooms: [
    { classroom: 'ม.4/1', rosterSize: 30 },
    { classroom: 'ม.4/3', rosterSize: 30 },
    { classroom: 'ม.4/4', rosterSize: 39 },
    { classroom: 'ม.4/5', rosterSize: 39 }
  ]
};
var MC_TABS = { sessions: 'MC_Sessions', students: 'MC_Students', submissions: 'MC_Submissions', config: 'MC_Config', audit: 'MC_Audit' };

var ML_KNOWN_ERRORS = [
  'INVALID_REQUEST', 'INVALID_STUDENT', 'INVALID_ROOM', 'INVALID_PIN', 'INVALID_GROUP',
  'INVALID_GROUP_SIZE', 'INVALID_REVIEW', 'INVALID_IMAGE', 'IMAGE_TOO_LARGE', 'IMAGE_NOT_FOUND',
  'INVALID_ROSTER_FORMAT', 'ROSTER_PREVIEW_MISMATCH', 'ROSTER_EMPTY', 'INVALID_PREDICT_SPEC',
  'SEAT_TAKEN', 'CLAIM_INVALID', 'CLAIM_EXPIRED', 'SESSION_CHANGED',
  'SESSION_NOT_FOUND', 'NO_ACTIVE_SESSION', 'SESSION_ARCHIVED', 'SESSION_CAP_REACHED',
  'ACTIVE_SESSION_LIVE', 'TAB_COLLISION', 'NOT_OPEN', 'NOT_LIVE', 'DEADLINE_PASSED',
  'PREDICT_LOCKED', 'INVALID_ANSWERS', 'SUBMISSION_CONFLICT', 'CONTENT_PENDING',
  'ALREADY_STARTED', 'BAD_STATE', 'INVALID_PAPER', 'TEACHER_DENIED', 'TEACHER_EXPIRED',
  'TOO_MANY_ATTEMPTS', 'BUSY', 'NOT_CONFIGURED', 'STORAGE_UNCONFIRMED',
  'GROUP_TAKEN', 'GROUP_LOCKED', 'GROUP_NOT_REGISTERED', 'REP_MUST_BE_MEMBER',
  'DUPLICATE_GROUP_MEMBER', 'INCOMPLETE_UPLOAD', 'SELF_REVIEW_DENIED',
  'REVIEW_NOT_ASSIGNED', 'DUPLICATE_REVIEW', 'ACCESS_DENIED'
];

/** One-time owner run in the Apps Script editor to verify V2 schema (dryRun=true by default for safety). */
function setupV2(dryRun) {
  var active = String(Session.getActiveUser().getEmail() || '');
  var effective = String(Session.getEffectiveUser().getEmail() || '');
  if (!active || active !== effective) throw new Error('SETUP_OWNER_ONLY');
  var isDry = dryRun !== false;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var book = mlBook_();
    var report = mlInitSchema_(book, isDry);
    mlDriveRoot_().getName();
    Logger.log('Moment Lab Classroom V2 setup (' + (isDry ? 'DRY-RUN' : 'APPLIED') + '): ' + JSON.stringify(report));
    return report;
  } finally {
    lock.releaseLock();
  }
}

/** One-click owner run from Apps Script dropdown to actually create/verify V2 tabs (preserves legacy MC_*). */
function setupV2Apply() {
  return setupV2(false);
}

/** Legacy owner setup preserved for compatibility (reads IDs from Script Properties / private config). */
function setup() {
  var active = String(Session.getActiveUser().getEmail() || '');
  var effective = String(Session.getEffectiveUser().getEmail() || '');
  if (!active || active !== effective) throw new Error('SETUP_OWNER_ONLY');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var book = book_();
    MC_CONFIG.classrooms.forEach(function (room) { ensure_(book, room.classroom); });
    mlDriveRoot_().getName();
    Logger.log('Legacy setup check complete.');
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  var out = HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Moment Lab Classroom · โมเมนต์ของแรง')
    .addMetaTag('viewport', 'width=device-width,initial-scale=1');
  if (typeof out.setFaviconUrl === 'function') {
    out.setFaviconUrl('https://coolnut-academy.github.io/MomentLab-Classroom/favicon.png');
  }
  return out;
}

/**
 * HTTP POST JSON/Upload endpoint for external static hosting (e.g. GitHub Pages).
 * Client sends Content-Type: text/plain;charset=utf-8 (CORS simple request, no preflight).
 * Executes the exact same server-authoritative api() / apiUpload() guards.
 */
function doPost(e) {
  var out;
  try {
    var raw = e && e.postData && e.postData.contents ? String(e.postData.contents) : '';
    if (!raw || raw.length > 4200000) fail_('INVALID_REQUEST');
    var payload = JSON.parse(raw);
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) fail_('INVALID_REQUEST');
    var endpoint = payload.endpoint === 'apiUpload' ? 'apiUpload' : 'api';
    var req = {
      action: payload.action,
      data: payload.data || {},
      teacherToken: payload.teacherToken || ''
    };
    out = endpoint === 'apiUpload' ? apiUpload(req) : api(req);
  } catch (error) {
    out = formatError_(error);
  }
  return ContentService.createTextOutput(JSON.stringify(out))
    .setMimeType(ContentService.MimeType.JSON);
}

function formatError_(error) {
  var code = String(error && error.message || '');
  return { ok: false, code: ML_KNOWN_ERRORS.indexOf(code) >= 0 ? code : 'SERVICE_UNAVAILABLE' };
}

/** Primary JSON API (strict 24KB cap; image uploads use apiUpload instead). */
function api(request) {
  try {
    if (!request || typeof request !== 'object' || Array.isArray(request)) fail_('INVALID_REQUEST');
    var action = String(request.action || '');
    var data = request.data || {};
    var maxBytes = action === 'v2_importRosterPreview' || action === 'v2_importRosterCommit' ? 120000 : 24000;
    if (JSON.stringify(data).length > maxBytes) fail_('INVALID_REQUEST');

    if (action.indexOf('v2_') === 0) {
      return { ok: true, data: dispatchV2_(action, data, request.teacherToken) };
    }

    var publicActions = ['status', 'join', 'snapshot', 'submit', 'login'];
    var teacherActions = ['dashboard', 'start', 'close', 'review', 'archive', 'paper', 'resetSeat', 'newSession', 'export', 'logout'];
    if (publicActions.indexOf(action) < 0 && teacherActions.indexOf(action) < 0) fail_('INVALID_REQUEST');
    if (teacherActions.indexOf(action) >= 0) requireTeacher_(request.teacherToken);

    var value;
    if (action === 'login') value = login_(data);
    else if (action === 'logout') {
      CacheService.getScriptCache().remove('teacher:' + digest_(request.teacherToken));
      value = { loggedOut: true };
    } else if (action === 'status') value = publicStatus_(data);
    else if (action === 'snapshot') value = snapshot_(data);
    else if (action === 'dashboard') value = dashboard_(data);
    else value = writeAction_(action, data);
    return { ok: true, data: value };
  } catch (error) {
    return formatError_(error);
  }
}

/** Dedicated authenticated upload endpoint (separate from 24KB JSON cap; never holds lock during Drive I/O). */
function apiUpload(request) {
  try {
    if (!request || typeof request !== 'object' || Array.isArray(request)) fail_('INVALID_REQUEST');
    var action = String(request.action || '');
    var data = request.data || {};
    if (action !== 'v2_uploadGroupPage') fail_('INVALID_REQUEST');
    var isTeacher = false;
    if (request.teacherToken && (data.kind === 'revision' || data.asTeacher)) {
      requireTeacher_(request.teacherToken);
      isTeacher = true;
    } else if (data.kind === 'revision' || data.asTeacher) {
      fail_('TEACHER_DENIED');
    }
    var book = mlBook_();
    var value = mlUploadGroupPage_(book, data, isTeacher);
    return { ok: true, data: value };
  } catch (error) {
    return formatError_(error);
  }
}

function dispatchV2_(action, data, teacherToken) {
  var publicRead = ['v2_roomsStatus', 'v2_lookupStudent', 'v2_studentSnapshot', 'v2_lookupPeerMember', 'v2_getGroupImage'];
  var publicWrite = ['v2_confirmIdentity', 'v2_saveQuizDraft', 'v2_submitPre', 'v2_registerGroup', 'v2_deleteGroupPage', 'v2_reopenGroupUpload', 'v2_finalizeGroup', 'v2_submitReview', 'v2_submitPost'];
  var teacherRead = ['v2_listSessions', 'v2_previewPredict', 'v2_dashboard', 'v2_projection', 'v2_exportRound', 'v2_legacySummary', 'v2_importRosterPreview'];
  var teacherWrite = [
    'v2_schemaInit', 'v2_importRosterCommit', 'v2_createSession', 'v2_recoverFailedSession',
    'v2_setPhase', 'v2_closePhase', 'v2_updateConfig', 'v2_resetClaim',
    'v2_teacherUpdateGroup', 'v2_teacherDeleteGroupPage', 'v2_teacherReopenGroupUpload', 'v2_teacherFinalizeGroup',
    'v2_teacherDeleteReview', 'v2_teacherDeleteSubmission',
    'v2_remapPeers', 'v2_recordGroupPaperFallback',
    'v2_recordPaperFallback', 'v2_recordIntervention'
  ];

  var isTeacherAction = teacherRead.indexOf(action) >= 0 || teacherWrite.indexOf(action) >= 0;
  var isPublicAction = publicRead.indexOf(action) >= 0 || publicWrite.indexOf(action) >= 0;
  if (!isTeacherAction && !isPublicAction) fail_('INVALID_REQUEST');

  if (isTeacherAction) requireTeacher_(teacherToken);

  // Capture arrival before any Sheets I/O or contention for the write lock.
  var receivedAt = mlNow_();
  if (action === 'v2_roomsStatus') return mlPublicRoomsStatus_();
  // Warm draft saves verify HMAC + session/claim metadata from ScriptCache without opening Sheets.
  if (action === 'v2_saveQuizDraft') return mlSaveQuizDraft_(null, data, receivedAt);
  var book = mlBook_();
  if (action === 'v2_lookupStudent') return mlLookupStudent_(book, data);
  // Checking in needs a write lock only for an explicit display correction.
  if (action === 'v2_confirmIdentity') return mlConfirmIdentity_(book, data, receivedAt);
  if (action === 'v2_studentSnapshot') return mlStudentSnapshot_(book, data, receivedAt);
  // Quiz submissions manage a tight ScriptLock around persistence only (auth/audit outside lock).
  if (action === 'v2_submitPre') return mlSubmitQuiz_(book, data, 'pre', receivedAt);
  if (action === 'v2_submitPost') return mlSubmitQuiz_(book, data, 'post', receivedAt);
  if (action === 'v2_lookupPeerMember') return mlLookupPeerMember_(book, data);
  if (action === 'v2_getGroupImage') {
    var asTeacher = false;
    if (teacherToken && data.asTeacher) {
      requireTeacher_(teacherToken);
      asTeacher = true;
    }
    return mlGetGroupImage_(book, data, asTeacher);
  }

  if (action === 'v2_listSessions') return mlListSessions_(book, data);
  if (action === 'v2_importRosterPreview') return mlImportRosterPreview_(book, data);
  if (action === 'v2_previewPredict') {
    var spec = mlBuildPredictSpec_({
      room: data.room ? mlRequireRoom_(data.room).classroom : 'ม.4/1',
      dateStr: mlBangkokDateStr_(),
      seed: data.seed || '',
      leftPosCm: data.predictLeftPosCm !== undefined && data.predictLeftPosCm !== '' ? Number(data.predictLeftPosCm) : null
    });
    var resp = { predictSpec: spec, solutionSteps: mlPredictSolutionSteps_(spec) };
    if (data.worksheetA) resp.worksheetA = mlWorksheetAEquilibrium_(data.worksheetA);
    return resp;
  }
  if (action === 'v2_dashboard') return mlDashboard_(book, data);
  if (action === 'v2_projection') return mlProjection_(book, data);
  if (action === 'v2_exportRound') return mlExportRound_(book, data);
  if (action === 'v2_legacySummary') return mlLegacySummary_(book);


  // Critical write section protected by ScriptLock
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) fail_('BUSY');
  try {
    if (action === 'v2_registerGroup') return mlRegisterGroup_(book, data);
    if (action === 'v2_deleteGroupPage') return mlDeleteGroupPage_(book, data, false);
    if (action === 'v2_reopenGroupUpload') return mlReopenGroupUpload_(book, data, false);
    if (action === 'v2_finalizeGroup') return mlFinalizeGroup_(book, data);
    if (action === 'v2_submitReview') return mlSubmitReview_(book, data);

    if (action === 'v2_schemaInit') return mlInitSchema_(book, Boolean(data.dryRun));
    if (action === 'v2_importRosterCommit') return mlImportRosterCommit_(book, data);
    if (action === 'v2_createSession') return mlCreateSession_(book, data);
    if (action === 'v2_recoverFailedSession') return mlRecoverFailedSession_(book, data);
    if (action === 'v2_setPhase') return mlSetPhase_(book, data);
    if (action === 'v2_closePhase') return mlClosePhase_(book, data);
    if (action === 'v2_updateConfig') return mlUpdateSessionConfig_(book, data);
    if (action === 'v2_resetClaim') return mlResetClaim_(book, data);
    if (action === 'v2_teacherUpdateGroup') return mlTeacherUpdateGroup_(book, data);
    if (action === 'v2_teacherDeleteGroupPage') return mlDeleteGroupPage_(book, data, true);
    if (action === 'v2_teacherReopenGroupUpload') return mlReopenGroupUpload_(book, data, true);
    if (action === 'v2_teacherFinalizeGroup') return mlTeacherFinalizeGroup_(book, data);
    if (action === 'v2_teacherDeleteReview') return mlTeacherDeleteReview_(book, data);
    if (action === 'v2_teacherDeleteSubmission') return mlTeacherDeleteSubmission_(book, data);
    if (action === 'v2_remapPeers') return mlRemapPeerAssignments_(book, data);
    if (action === 'v2_recordGroupPaperFallback') return mlRecordGroupPaperFallback_(book, data);
    if (action === 'v2_recordPaperFallback') return mlRecordPaperFallback_(book, data);
    if (action === 'v2_recordIntervention') return mlRecordIntervention_(book, data);
    fail_('INVALID_REQUEST');
  } finally {
    lock.releaseLock();
  }
}

function fail_(code) { throw new Error(code); }
function classroom_(value) {
  var name = value == null || value === '' ? MC_CONFIG.classrooms[0].classroom : String(value).trim();
  if (/^4\/[1345]$/.test(name)) name = 'ม.' + name;
  var room = MC_CONFIG.classrooms.filter(function (room) { return room.classroom === name; })[0];
  if (!room) fail_('INVALID_ROOM');
  return room;
}
function classroomList_() { return MC_CONFIG.classrooms.map(function (room) { return { classroom: room.classroom, rosterSize: room.rosterSize }; }); }
function digest_(value) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(value), Utilities.Charset.UTF_8).map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join(''); }
function random_() { return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''); }
function equal_(a, b) { if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false; var result = 0; for (var i = 0; i < a.length; i++) result |= a.charCodeAt(i) ^ b.charCodeAt(i); return result === 0; }

function login_(data) {
  if (typeof data.code !== 'string' || data.code.length < 6 || data.code.length > 200) fail_('TEACHER_DENIED');
  var device = String(data.deviceId || '');
  if (!/^[a-zA-Z0-9_-]{16,100}$/.test(device)) fail_('INVALID_REQUEST');
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) fail_('BUSY');
  try {
    var cache = CacheService.getScriptCache(), now = Date.now(), key = 'login:' + digest_(device), globalKey = 'login:all';
    var attempt = JSON.parse(cache.get(key) || '{"count":0,"until":0}');
    var global = JSON.parse(cache.get(globalKey) || '{"count":0,"until":0}');
    if (attempt.until < now) attempt = { count: 0, until: now + 300000 };
    if (global.until < now) global = { count: 0, until: now + 60000 };
    if (attempt.count >= 5 || global.count >= 60) fail_('TOO_MANY_ATTEMPTS');
    if (typeof MC_SECRET_SALT === 'undefined' || typeof MC_SECRET_HASH === 'undefined') fail_('NOT_CONFIGURED');
    if (!equal_(digest_(MC_SECRET_SALT + data.code), MC_SECRET_HASH)) {
      attempt.count++; global.count++;
      cache.put(key, JSON.stringify(attempt), 300);
      cache.put(globalKey, JSON.stringify(global), 60);
      fail_('TEACHER_DENIED');
    }
    cache.remove(key);
    var token = random_(), expiresAt = now + 21600000;
    cache.put('teacher:' + digest_(token), JSON.stringify({ expiresAt: expiresAt }), 21600);
    return { teacherToken: token, expiresAt: expiresAt };
  } finally {
    lock.releaseLock();
  }
}

function requireTeacher_(token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) fail_('TEACHER_EXPIRED');
  var raw = CacheService.getScriptCache().get('teacher:' + digest_(token));
  if (!raw || JSON.parse(raw).expiresAt <= Date.now()) fail_('TEACHER_EXPIRED');
}

// ============================================================================
// LEGACY V1 COMPATIBILITY LAYER (preserves MC_* tables & existing regression suite)
// ============================================================================

function book_() { return mlBook_(); }
function table_(book, kind) { return book.getSheetByName(MC_TABS[kind]); }
function rows_(book, kind) { var sheet = table_(book, kind); if (!sheet || sheet.getLastRow() < 2) return []; return sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues().filter(function (r) { return r[0] && r[1]; }).map(function (r) { return { key: String(r[0]), value: JSON.parse(r[1]) }; }); }
function find_(book, kind, key) { var all = rows_(book, kind); for (var i = 0; i < all.length; i++) if (all[i].key === key) return all[i].value; return null; }
function put_(book, kind, key, value) {
  var sheet = table_(book, kind), last = sheet.getLastRow(), row = 0;
  if (last > 1) { var keys = sheet.getRange(2, 1, last - 1, 1).getValues(); for (var i = 0; i < keys.length; i++) if (String(keys[i][0]) === key) { row = i + 2; break; } }
  var target = row || last + 1;
  if (target > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 500);
  sheet.getRange(target, 1, 1, 2).setValues([[key, JSON.stringify(value)]]);
}
function appendAudit_(book, sessionId, action) { var entry = { id: Utilities.getUuid(), sessionId: sessionId, action: action, serverAt: new Date().toISOString() }; put_(book, 'audit', entry.id, entry); }
function contentReady_() { return typeof MC_CONTENT !== 'undefined' && MC_CONTENT.questions.length === 3 && ['Q0-01', 'Q0-02', 'Q0-03'].every(function (id) { var q = MC_CONTENT.questions.filter(function (q) { return q.question_id === id; })[0]; return q && typeof q.stem === 'string' && q.stem && q.choices.length === 4 && new Set(q.choices.map(function (c) { return c.choice_id; })).size === 4; }); }
function state_(s, now) { return s.state === 'LIVE' && now >= s.deadlineAt ? 'CLOSED' : s.state; }
function active_(book, value) {
  var room = classroom_(value), config = find_(book, 'config', 'activeSession:' + room.classroom);
  if (config) { var session = find_(book, 'sessions', config.sessionId); if (session && session.classroom === room.classroom) return session; }
  var legacy = find_(book, 'config', 'activeSession');
  if (legacy) { var old = find_(book, 'sessions', legacy.sessionId); if (old && old.classroom === room.classroom) return old; }
  return null;
}
function newSession_(book, value) {
  var room = classroom_(value);
  var s = { sessionId: Utilities.getUuid(), sessionCode: String(Math.floor(100000 + parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 8), 16) / 4294967296 * 900000)), classroom: room.classroom, rosterSize: room.rosterSize, state: 'LOBBY', contentVersion: MC_CONTENT.version, openedAt: Date.now(), startAt: null, deadlineAt: null, closedAt: null, reviewAt: null, archivedAt: null, paperFallbackCount: 0, paperStudentNos: [] };
  put_(book, 'sessions', s.sessionId, s); put_(book, 'config', 'activeSession:' + room.classroom, { sessionId: s.sessionId, classroom: room.classroom }); appendAudit_(book, s.sessionId, 'CREATE_SESSION'); SpreadsheetApp.flush(); return s;
}
function ensure_(book, value) {
  Object.keys(MC_TABS).forEach(function (kind) { var sheet = table_(book, kind); if (!sheet) { sheet = book.insertSheet(MC_TABS[kind]); sheet.getRange(1, 1, 1, 2).setValues([['recordId', 'recordJson']]); sheet.setFrozenRows(1); sheet.getRange(1, 1, 1, 2).setBackground('#164d42').setFontColor('#ffffff').setFontWeight('bold'); sheet.setColumnWidth(1, 310); sheet.setColumnWidth(2, 800); } });
  SpreadsheetApp.flush(); var room = classroom_(value), s = active_(book, room.classroom);
  if (!s) return newSession_(book, room.classroom);
  if (!find_(book, 'config', 'activeSession:' + room.classroom)) { put_(book, 'config', 'activeSession:' + room.classroom, { sessionId: s.sessionId, classroom: room.classroom }); SpreadsheetApp.flush(); }
  return s;
}
function safeSession_(s) { return { sessionId: s.sessionId, sessionCode: s.sessionCode, classroom: s.classroom, rosterSize: classroom_(s.classroom).rosterSize, classrooms: classroomList_(), state: state_(s, Date.now()), contentVersion: s.contentVersion, serverNow: Date.now(), startAt: s.startAt, deadlineAt: s.deadlineAt, contentReady: contentReady_() }; }
function publicStatus_(data) {
  var room = classroom_(data && data.classroom), book = book_(), s = active_(book, room.classroom);
  if (!s) { var lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) fail_('BUSY'); try { s = ensure_(book, room.classroom); } finally { lock.releaseLock(); } }
  return safeSession_(s);
}
function studentKey_(sessionId, no) { return sessionId + ':' + no; }
function validateNo_(no, rosterSize) { if (!Number.isInteger(rosterSize) || !Number.isInteger(no) || no < 1 || no > rosterSize) fail_('INVALID_STUDENT'); }
function claim_(book, data) {
  if (typeof data.sessionId !== 'string' || typeof data.claimToken !== 'string' || !/^[a-f0-9]{64}$/.test(data.claimToken)) fail_('CLAIM_INVALID');
  var session = find_(book, 'sessions', data.sessionId); if (!session) fail_('SESSION_CHANGED');
  validateNo_(data.studentNo, classroom_(session.classroom).rosterSize);
  if (data.classroom && classroom_(data.classroom).classroom !== session.classroom) fail_('INVALID_ROOM');
  var student = find_(book, 'students', studentKey_(data.sessionId, data.studentNo));
  if (!student || !equal_(student.claimHash, digest_(data.claimToken))) fail_('CLAIM_INVALID'); return student;
}
function studentSnapshot_(book, s, student) {
  var result = safeSession_(s), response = find_(book, 'submissions', studentKey_(s.sessionId, student.studentNo));
  result.studentNo = student.studentNo; result.studentName = student.studentName;
  if (response) { result.receipt = { submissionId: response.submissionId, submittedAtServer: response.submittedAtServer, sessionId: response.sessionId }; return result; }
  if (result.state === 'LIVE' && contentReady_()) result.questions = MC_CONTENT.questions.map(function (q) { return { question_id: q.question_id, stem: q.stem, choices: student.orders[q.question_id].map(function (id) { var c = q.choices.filter(function (c) { return c.choice_id === id; })[0]; return { choice_id: c.choice_id, text: c.text }; }) }; });
  return result;
}
function snapshot_(data) { var book = book_(), s = find_(book, 'sessions', data.sessionId); if (!s) fail_('SESSION_CHANGED'); var current = active_(book, s.classroom); if (!current || current.sessionId !== data.sessionId) fail_('SESSION_CHANGED'); var student = claim_(book, data); return studentSnapshot_(book, s, student); }
function orders_() { var orders = {}; MC_CONTENT.questions.forEach(function (q) { var choices = q.choices.map(function (c) { return { id: c.choice_id, seed: Utilities.getUuid() }; }); choices.sort(function (a, b) { return a.seed < b.seed ? -1 : a.seed > b.seed ? 1 : 0; }); orders[q.question_id] = choices.map(function (c) { return c.id; }); }); return orders; }
function writeAction_(action, data) {
  var lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) fail_('BUSY');
  try {
    var book = book_(), requestedRoom = data.classroom;
    if (action === 'submit') { var requestedSession = find_(book, 'sessions', data.sessionId); if (!requestedSession) fail_('SESSION_CHANGED'); if (data.classroom && classroom_(data.classroom).classroom !== requestedSession.classroom) fail_('INVALID_ROOM'); requestedRoom = requestedSession.classroom; }
    var s = ensure_(book, requestedRoom), now = Date.now(), p = state_(s, now);
    if (action === 'join') {
      validateNo_(data.studentNo, s.rosterSize); if (String(data.sessionCode) !== s.sessionCode) fail_('INVALID_ROOM');
      if (p !== 'LOBBY' && p !== 'LIVE') fail_('NOT_OPEN');
      if (typeof data.studentName !== 'string' || !data.studentName.trim() || data.studentName.length > 120 || classroom_(data.classroom).classroom !== s.classroom) fail_('INVALID_STUDENT');
      var key = studentKey_(s.sessionId, data.studentNo), student = find_(book, 'students', key), token = data.claimToken;
      if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) fail_('CLAIM_INVALID');
      if (student && student.reset) student = null;
      if (student && !equal_(student.claimHash, digest_(token))) fail_('SEAT_TAKEN');
      if (!student) { student = { sessionId: s.sessionId, studentNo: data.studentNo, studentName: data.studentName.trim(), classroom: s.classroom, claimHash: digest_(token), joinedAt: now, orders: orders_() }; put_(book, 'students', key, student); SpreadsheetApp.flush(); var saved = find_(book, 'students', key); if (!saved || saved.claimHash !== student.claimHash) fail_('STORAGE_UNCONFIRMED'); appendAudit_(book, s.sessionId, 'STUDENT_JOIN'); }
      return studentSnapshot_(book, s, student);
    }
    if (action === 'submit') {
      var claimant = claim_(book, data), session = find_(book, 'sessions', data.sessionId); if (!session) fail_('SESSION_CHANGED');
      var submissionKey = String(data.submissionKey || ''); if (!/^[a-zA-Z0-9_-]{16,100}$/.test(submissionKey)) fail_('INVALID_REQUEST');
      var existing = find_(book, 'submissions', studentKey_(data.sessionId, data.studentNo));
      var ids = ['Q0-01', 'Q0-02', 'Q0-03'];
      if (existing) { if (existing.claimHash === claimant.claimHash && existing.submissionKey === submissionKey && data.answers && Object.keys(data.answers).length === 3 && ids.every(function (id) { return existing.answers[id] === data.answers[id]; })) return { accepted: true, submissionId: existing.submissionId, submittedAtServer: existing.submittedAtServer, sessionId: existing.sessionId }; fail_('SUBMISSION_CONFLICT'); }
      now = Date.now(); if (state_(session, now) !== 'LIVE') fail_('NOT_LIVE'); if (now >= session.deadlineAt) fail_('DEADLINE_PASSED');
      if (!contentReady_() || session.contentVersion !== MC_CONTENT.version) fail_('CONTENT_PENDING');
      if (!data.answers || typeof data.answers !== 'object' || Array.isArray(data.answers) || Object.keys(data.answers).length !== 3 || !MC_CONTENT.questions.every(function (q) { return q.choices.some(function (c) { return c.choice_id === data.answers[q.question_id]; }); })) fail_('INVALID_ANSWERS');
      var response = { sessionId: session.sessionId, studentNo: data.studentNo, claimHash: claimant.claimHash, submissionKey: submissionKey, answers: ids.reduce(function (o, id) { o[id] = data.answers[id]; return o; }, {}), submissionId: Utilities.getUuid(), submittedAtServer: now, contentVersion: session.contentVersion };
      var responseKey = studentKey_(session.sessionId, data.studentNo); put_(book, 'submissions', responseKey, response); SpreadsheetApp.flush();
      var confirmed = find_(book, 'submissions', responseKey); if (!confirmed || confirmed.submissionId !== response.submissionId) fail_('STORAGE_UNCONFIRMED');
      return { accepted: true, submissionId: confirmed.submissionId, submittedAtServer: confirmed.submittedAtServer, sessionId: confirmed.sessionId };
    }
    if (action === 'newSession') { if (p === 'LIVE') fail_('BAD_STATE'); return safeSession_(newSession_(book, s.classroom)); }
    if (action === 'start') {
      if (s.state !== 'LOBBY' || s.startAt) fail_('ALREADY_STARTED'); if (!contentReady_()) fail_('CONTENT_PENDING');
      rows_(book, 'students').filter(function (r) { return r.value.sessionId === s.sessionId; }).forEach(function (r) { if (Object.keys(r.value.orders).length !== 3) { r.value.orders = orders_(); put_(book, 'students', r.key, r.value); } });
      now = Date.now(); s.state = 'LIVE'; s.startAt = now; s.deadlineAt = now + 180000;
    } else if (action === 'close') { if (p !== 'LIVE' && p !== 'CLOSED') fail_('BAD_STATE'); s.state = 'CLOSED'; s.closedAt = now >= s.deadlineAt ? s.deadlineAt : now; }
    else if (action === 'review') { if (p !== 'CLOSED') fail_('BAD_STATE'); s.state = 'REVIEW'; s.closedAt = s.closedAt || s.deadlineAt; s.reviewAt = now; }
    else if (action === 'archive') { if (s.state !== 'REVIEW' && p !== 'CLOSED') fail_('BAD_STATE'); s.state = 'ARCHIVED'; s.archivedAt = now; }
    else if (action === 'paper') {
      if (!Number.isInteger(data.count) || data.count < 0 || data.count > s.rosterSize || !Array.isArray(data.studentNos) || data.studentNos.length > data.count || new Set(data.studentNos).size !== data.studentNos.length || data.studentNos.some(function (no) { return !Number.isInteger(no) || no < 1 || no > s.rosterSize; })) fail_('INVALID_PAPER');
      s.paperFallbackCount = data.count; s.paperStudentNos = data.studentNos;
    } else if (action === 'resetSeat') {
      validateNo_(data.studentNo, s.rosterSize); var resetKey = studentKey_(s.sessionId, data.studentNo); if (find_(book, 'submissions', resetKey)) fail_('SUBMISSION_CONFLICT');
      var old = find_(book, 'students', resetKey); if (old) { old.claimHash = digest_(random_()); old.reset = true; old.resetAt = now; put_(book, 'students', resetKey, old); } appendAudit_(book, s.sessionId, 'RESET_SEAT'); SpreadsheetApp.flush(); return { reset: true };
    } else if (action === 'export') return export_(book, s);
    else fail_('INVALID_REQUEST');
    put_(book, 'sessions', s.sessionId, s); appendAudit_(book, s.sessionId, action.toUpperCase()); SpreadsheetApp.flush(); return safeSession_(s);
  } finally { lock.releaseLock(); }
}
function dashboardData_(book, s) {
  var students = rows_(book, 'students').map(function (r) { return r.value; }).filter(function (r) { return r.sessionId === s.sessionId && !r.reset; });
  var responses = rows_(book, 'submissions').map(function (r) { return r.value; }).filter(function (r) { return r.sessionId === s.sessionId; });
  var items = MC_CONTENT.questions.map(function (q) { var counts = {}; q.choices.forEach(function (c) { counts[c.choice_id] = 0; }); responses.forEach(function (r) { if (Object.prototype.hasOwnProperty.call(counts, r.answers[q.question_id])) counts[r.answers[q.question_id]]++; }); return { question_id: q.question_id, stem: q.stem, choices: q.choices.map(function (c) { return { choice_id: c.choice_id, text: c.text, count: counts[c.choice_id], percentage: responses.length ? counts[c.choice_id] / responses.length * 100 : 0, misconception_tag: c.misconception_tag || null }; }) }; });
  return { session: safeSession_(s), readyCount: students.length, submittedCount: responses.length, paperFallbackCount: s.paperFallbackCount, paperStudentNos: s.paperStudentNos, overlapStudentNos: s.paperStudentNos.filter(function (no) { return responses.some(function (r) { return r.studentNo === no; }); }), students: students.map(function (c) { var r = responses.filter(function (r) { return r.studentNo === c.studentNo; })[0]; return { studentNo: c.studentNo, studentName: c.studentName, classroom: c.classroom, joinedAt: c.joinedAt, submittedAt: r ? r.submittedAtServer : null, submissionId: r ? r.submissionId : null }; }), items: items, answerKey: state_(s, Date.now()) === 'REVIEW' ? MC_CONTENT.questions.map(function (q) { return { question_id: q.question_id, correct_choice_id: q.correct_choice_id || null, explanation: q.explanation || '' }; }) : [] };
}
function dashboard_(data) { var room = classroom_(data && data.classroom), book = book_(), s = active_(book, room.classroom); if (!s) { var lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) fail_('BUSY'); try { s = ensure_(book, room.classroom); } finally { lock.releaseLock(); } } return dashboardData_(book, s); }
function export_(book, s) {
  var dashboard = dashboardData_(book, s), responses = rows_(book, 'submissions').map(function (r) { return r.value; }).filter(function (r) { return r.sessionId === s.sessionId; });
  var data = { schemaVersion: 'MOMENTCHECK_RESULT_1', session_id: s.sessionId, classroom: s.classroom, rosterSize: s.rosterSize, contentVersion: s.contentVersion, generatedAt: new Date().toISOString(), timestamps: { openedAt: s.openedAt, startAt: s.startAt, deadlineAt: s.deadlineAt, closedAt: s.closedAt, reviewAt: s.reviewAt, archivedAt: s.archivedAt }, nDigital: responses.length, nPaper: s.paperFallbackCount, paperStudentNos: s.paperStudentNos, items: dashboard.items.flatMap(function (q) { return q.choices.map(function (c) { return { question_id: q.question_id, canonical_choice_id: c.choice_id, count: c.count, percentage: c.percentage, misconception_tag: c.misconception_tag }; }); }), responses: responses.map(function (r) { return { studentNo: r.studentNo, answers: r.answers, submissionId: r.submissionId, submittedAtServer: r.submittedAtServer }; }) };
  var folder = mlDriveRoot_(), file = folder.createFile('MomentCheck-' + s.sessionCode + '-' + Date.now() + '.json', JSON.stringify(data, null, 2), MimeType.PLAIN_TEXT);
  appendAudit_(book, s.sessionId, 'EXPORT'); SpreadsheetApp.flush(); return { url: file.getUrl(), fileName: file.getName(), nDigital: responses.length, nPaper: s.paperFallbackCount };
}
