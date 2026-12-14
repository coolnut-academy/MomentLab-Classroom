/**
 * Moment Lab Classroom V2.0 — Precheck+Predict, Group Workspace, Peer Review,
 * Postcheck+Exit Ticket, Paired Outcomes, Sanitized Projection & Exports.
 */

var ML_MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB hard cap per worksheet page
var ML_ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/webp', 'image/png'];

function mlShortId_() {
  return Utilities.getUuid().replace(/-/g, '').slice(0, 12).toUpperCase();
}

function mlRound1_(num) {
  return Math.round(num * 10) / 10;
}

// The room gate controls new starts. A student's deadline belongs to the round,
// student and quiz, independently of browser, teacher pacing cues and reloads.
var ML_INDIVIDUAL_QUIZ_MS = 4 * 60 * 1000;

function mlQuizKey_(s, kind, studentId) {
  return 'ml:quiz:' + s.session_id + ':' + kind + ':' + studentId;
}

function mlQuizLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(12000)) fail_('BUSY');
  try { return fn(); } finally { lock.releaseLock(); }
}

// Keep ONLY unfinished attempts in durable Script Properties. Starting or editing
// a draft never queues a full spreadsheet read/write behind other learners.
function mlMarkQuizChange_() {
  PropertiesService.getScriptProperties().setProperty('ml:lastQuizChange', String(mlNow_()));
}

function mlOpenQuiz_(key, auth, kind, receivedAt) {
  return mlQuizLock_(function () {
    var props = PropertiesService.getScriptProperties();
    var state = mlParseJsonSafe_(props.getProperty(key), null);
    if (!state) {
      // A receipt, claim reset, or phase could have changed after authentication
      // but before acquiring this lock. Re-read only for overlapping writes.
      if (Number(props.getProperty('ml:lastQuizChange')) >= receivedAt) {
        var current = mlGetActiveSession_(auth.book);
        if (!current || current.session_id !== auth.session.session_id || current.phase !== auth.session.phase) fail_('BUSY');
        var fresh = mlStudentRecord_(auth.book, current, String(auth.row.student_id), auth.row._row, true).row;
        if (!fresh || Number(fresh.claim_reset_count || 0) !== Number(auth.row.claim_reset_count || 0)) fail_('CLAIM_INVALID');
        if (fresh[kind + '_receipt']) {
          auth.row = fresh;
          return null;
        }
      }
      var now = mlNow_();
      state = { id: mlShortId_(), startedAt: now, deadlineAt: now + ML_INDIVIDUAL_QUIZ_MS, draft: { answers: {} } };
      props.setProperty(key, JSON.stringify(state));
      try { mlCache_().remove('ml:v2:quizEmpty:' + auth.session.session_id); } catch (e) {}
    }
    return state;
  });
}

function mlQuizReceipt_(s, row, kind) {
  if (!row[kind + '_receipt']) return null;
  var meta = mlParseJsonSafe_(row[kind + '_answers_json'], {});
  return {
    receipt: String(row[kind + '_receipt']),
    submittedAtServer: mlParseNullableNum_(row[kind + '_submitted_at']),
    sessionId: s.session_id,
    source: row[kind + '_source'] || 'digital',
    autoFilled: meta.autoFilled || []
  };
}

function mlStudentSnapshot_(book, data, receivedAt) {
  return mlStudentSnapshotFromAuth_(mlRequireStudentClaim_(book, data, true, true), data, receivedAt);
}

function mlStudentSnapshotFromAuth_(auth, data, receivedAt) {
  var s = auth.session;
  var row = auth.row;
  var eff = mlEffectivePhase_(s);
  var menu = data.menu;
  // Older clients request the current quiz without a menu. Explicit room, group,
  // wait and identity checks can never start an individual clock.
  var kind = menu || (eff === 'PRE_OPEN' ? 'pre' : eff === 'POST_OPEN' ? 'post' : '');
  var out = { preQuiz: null, postQuiz: null, group: null };
  if (auth.isActive && eff !== 'ARCHIVED') {
    var props = PropertiesService.getScriptProperties();
    var timedOut = false;
    ['pre', 'post'].forEach(function (name) {
      if (row[name + '_receipt']) return;
      var key = mlQuizKey_(s, name, row.student_id);
      var state = mlParseJsonSafe_(props.getProperty(key), null);
      if (!state && kind === name && (eff === name.toUpperCase() + '_OPEN' || eff === 'OPEN_ALL')) {
        state = mlOpenQuiz_(key, auth, name, receivedAt);
        row = auth.row;
      }
      if (!state) return;
      if (mlNow_() >= state.deadlineAt) {
        timedOut = true;
        return;
      }
      out[name + 'InProgress'] = true;
      if (kind !== name) return;
      var quiz = name === 'pre'
        ? mlPublicPreQuizPayload_(mlGeneratePreQuiz_(s, String(row.student_id), Number(row.roster_no)),
            !s.config.splitPredictGate || Boolean(s.config.predictUnlocked))
        : mlPublicPostQuizPayload_(mlGeneratePostQuiz_(s, String(row.student_id), Number(row.roster_no)));
      quiz.attemptId = state.id;
      quiz.startedAt = state.startedAt;
      quiz.deadlineAt = state.deadlineAt;
      quiz.draft = state.draft;
      out[name + 'Quiz'] = quiz;
    });
    if (timedOut) {
      // One wake-up can finish the whole wave, even for students who went offline.
      mlFinishDueQuizzes_(auth.book, s, false, false);
      row = mlStudentRecord_(auth.book, s, String(row.student_id), row._row, true).row;
      if (!row) fail_('SESSION_CHANGED');
    }
  }
  out.student = {
    studentId: String(row.student_id),
    displayFirst: String(row.display_first || row.roster_first || ''),
    displayLast: String(row.display_last || row.roster_last || ''),
    displayNo: Number(row.display_no != null ? row.display_no : row.roster_no),
    room: s.room
  };
  out.preReceipt = mlQuizReceipt_(s, row, 'pre');
  out.postReceipt = mlQuizReceipt_(s, row, 'post');
  if ((!menu || menu === 'group' || menu === 'room') &&
      ['OPEN_ALL', 'GROUP_REGISTER', 'GROUP_UPLOAD', 'PEER_REVIEW', 'GROUP_DISCUSS', 'B_PRACTICE', 'POST_OPEN', 'POST_CLOSED', 'ARCHIVED'].indexOf(eff) >= 0) {
    out.group = mlStudentGroupContext_(auth.book, s, String(row.student_id), eff);
  }
  out.session = mlPublicSessionView_(s, false);
  return out;
}

// Patch only edited fields. An idle second device must never clear another
// device's answers, including when its local countdown expires.
function mlSaveQuizDraft_(book, data, receivedAt) {
  var kind = data.kind;
  if (kind !== 'pre' && kind !== 'post') fail_('INVALID_REQUEST');
  var patch = data.patch;
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) fail_('INVALID_REQUEST');
  var s, studentId, auth = null;
  var fast = mlFastVerifyDraftClaim_(data);
  if (fast) {
    s = fast.session;
    studentId = fast.studentId;
  } else {
    auth = mlRequireStudentClaim_(book || mlBook_(), data, false, true);
    s = auth.session;
    studentId = String(auth.row.student_id);
    var existingReceipt = mlQuizReceipt_(s, auth.row, kind);
    if (existingReceipt) return existingReceipt;
  }

  // Validate patch fields in memory before acquiring the ScriptLock.
  var cleanPatch = {};
  Object.keys(patch).forEach(function (field) {
    var val = String(patch[field] == null ? '' : patch[field]);
    if ((kind === 'pre' ? /^PRE-[123]$/ : /^POST-[1234]$/).test(field)) {
      if (!/^O[1-4]$/.test(val)) fail_('INVALID_ANSWERS');
      cleanPatch[field] = { kind: 'answer', val: val };
    } else if (kind === 'pre' && (field === 'predictPositionCm' || field === 'predictReason')) {
      if (s.config.splitPredictGate && !s.config.predictUnlocked) fail_('PREDICT_LOCKED');
      if (field === 'predictReason') cleanPatch[field] = { kind: 'field', val: mlCleanText_(val, 300) };
      else cleanPatch[field] = { kind: 'field', val: val.trim() && Number.isFinite(Number(val)) && Number(val) >= 0 && Number(val) <= 100 ? Number(val) : '' };
    } else if (kind === 'post' && field === 'selfAssess' && ML_SELF_ASSESS_OPTIONS.some(function (opt) { return opt.id === val; })) {
      cleanPatch[field] = { kind: 'field', val: val };
    } else if (kind === 'post' && field === 'nextStep') {
      cleanPatch[field] = { kind: 'field', val: mlCleanText_(val, 140) };
    } else fail_('INVALID_ANSWERS');
  });

  var key = mlQuizKey_(s, kind, studentId);
  var missingState = false;
  var lockOut = mlQuizLock_(function () {
    var props = PropertiesService.getScriptProperties();
    var state = mlParseJsonSafe_(props.getProperty(key), null);
    if (!state) {
      missingState = true;
      return null;
    }
    if (state.id !== data.attemptId) fail_('NOT_OPEN');
    if (receivedAt >= state.deadlineAt) fail_('DEADLINE_PASSED');
    var d = state.draft;
    Object.keys(cleanPatch).forEach(function (field) {
      var item = cleanPatch[field];
      if (item.kind === 'answer') d.answers[field] = item.val;
      else d[field] = item.val;
    });
    props.setProperty(key, JSON.stringify(state));
    return { saved: true, serverNow: mlNow_(), deadlineAt: state.deadlineAt };
  });
  if (!missingState) return lockOut;
  // Draft key was deleted (already submitted or never opened): check receipt via Sheets.
  if (!auth) auth = mlRequireStudentClaim_(book || mlBook_(), data, false, true);
  var receipt = mlQuizReceipt_(auth.session, auth.row, kind);
  if (receipt) return receipt;
  fail_('NOT_OPEN');
}

// One grading path for manual, partial and timed submissions. Random choices
// are recorded with provenance, but only the student's own answers are graded.
function mlRecordQuiz_(s, row, kind, data, state, automatic, now) {
  var pre = kind === 'pre';
  var prefix = kind.toUpperCase();
  var rosterNo = Number(row.roster_no);
  var quiz = pre ? mlGeneratePreQuiz_(s, String(row.student_id), rosterNo) : mlGeneratePostQuiz_(s, String(row.student_id), rosterNo);
  var partial = automatic || Boolean(data.allowPartial);
  var resolved = mlResolveCanonicalAnswers_(quiz, data.answers, partial);
  var position = null, reason = '', self = null, next = '';
  if (pre) {
    if (data.predictPositionCm != null && data.predictPositionCm !== '') {
      position = Number(data.predictPositionCm);
      if (!Number.isFinite(position) || position < 0 || position > 100) fail_('INVALID_ANSWERS');
      position = mlRound1_(position);
    }
    reason = mlCleanText_(data.predictReason || '', 300);
    if (!partial && (position === null || !reason)) fail_('INVALID_ANSWERS');
  } else {
    self = data.selfAssess ? String(data.selfAssess).trim() : null;
    if (self && !ML_SELF_ASSESS_OPTIONS.some(function (opt) { return opt.id === self; })) fail_('INVALID_ANSWERS');
    next = mlCleanText_(data.nextStep || '', 140);
    if (!partial && (!self || !next)) fail_('INVALID_ANSWERS');
  }

  if (row[kind + '_receipt']) {
    var prev = mlParseJsonSafe_(row[kind + '_answers_json'], {});
    var same = String(row[kind + '_submission_key']) === data.submissionKey
      && JSON.stringify(prev.canonical || {}) === JSON.stringify(resolved.canonical)
      && (pre ? mlParseNullableNum_(row.predict_position_cm) === position && String(row.predict_reason || '') === reason
        : String(row.self_assess || '') === String(self || '') && String(row.next_step || '') === next);
    if (!same) fail_('SUBMISSION_CONFLICT');
    return false;
  }

  var graded = pre ? mlGradePre_(quiz, resolved.canonical) : mlGradePost_(quiz, resolved.canonical);
  var filled = [];
  if (automatic) {
    quiz.items.forEach(function (item) {
      if (resolved.opaque[item.questionId]) return;
      var idx = Math.floor(Math.random() * item.choices.length);
      resolved.opaque[item.questionId] = 'O' + (idx + 1);
      resolved.canonical[item.questionId] = item.choices[idx].canonicalId;
      filled.push(item.questionId);
    });
    if (pre && position === null && (!s.config.splitPredictGate || s.config.predictUnlocked)) {
      position = Math.floor(Math.random() * 201) / 2;
      filled.push('PREDICT-4');
    }
  }
  if (state) {
    resolved.startedAt = state.startedAt;
    resolved.deadlineAt = state.deadlineAt;
    resolved.autoFilled = filled;
  }
  row[kind + '_item_version'] = quiz.version;
  row[kind + '_parameters_json'] = JSON.stringify({
    rosterNo: rosterNo,
    items: quiz.items.map(function (it) {
      return { questionId: it.questionId, params: it.params, choiceOrder: it.choices.map(function (c) { return c.canonicalId; }) };
    })
  });
  row[kind + '_answers_json'] = JSON.stringify(resolved);
  Object.keys(graded).forEach(function (field) { row[field] = graded[field]; });
  row[kind + '_submitted_at'] = automatic ? Math.min(now, state.deadlineAt) : now;
  row[kind + '_receipt'] = prefix + '-' + mlShortId_();
  row[kind + '_submission_key'] = automatic ? 'timeout-' + state.id : data.submissionKey;
  row[kind + '_source'] = automatic ? (now < state.deadlineAt ? 'digital_archive' : 'digital_timeout') : partial ? 'digital_partial' : 'digital';
  row.attempt_status = prefix + (automatic ? '_AUTO' : partial ? '_PARTIAL' : '_SUBMITTED');
  row.updated_at = mlIso_(now);
  if (pre) {
    row.predict_position_cm = position;
    row.predict_reason = reason;
    row.predict_spec_id = quiz.predict.specId;
  } else {
    row.self_assess = self;
    row.next_step = next;
  }
  return true;
}

// Hold the write lock through a single flush and receipt read-back. Only touch
// quiz columns. Concurrent logins update a disjoint set of columns.
function mlPersistQuizzes_(sheet, headers, rows, checks) {
  var first = headers.indexOf('pre_item_version');
  var last = headers.indexOf('updated_at');
  if (first < 0 || last < first || headers.slice(first, last + 1).join('|') !==
      ML_ROUND_HEADERS.responses.slice(ML_ROUND_HEADERS.responses.indexOf('pre_item_version')).join('|')) {
    fail_('STORAGE_UNCONFIRMED');
  }
  var columns = headers.slice(first, last + 1);
  for (var i = 0; i < rows.length;) {
    var start = rows[i]._row;
    var matrix = [];
    while (i < rows.length && rows[i]._row === start + matrix.length) {
      var row = rows[i++];
      matrix.push(columns.map(function (h) { return mlCellForSheet_(row[h]); }));
    }
    sheet.getRange(start, first + 1, matrix.length, columns.length).setValues(matrix);
  }
  SpreadsheetApp.flush();
  mlMarkQuizChange_();
  var top = rows[0]._row;
  var from = headers.indexOf(checks[0].kind + '_receipt');
  var to = from;
  checks.forEach(function (c) {
    var col = headers.indexOf(c.kind + '_receipt');
    from = Math.min(from, col);
    to = Math.max(to, col);
  });
  var saved = sheet.getRange(top, from + 1, rows[rows.length - 1]._row - top + 1, to - from + 1).getValues();
  checks.forEach(function (c) {
    var key = c.kind + '_receipt';
    if (saved[c.row._row - top][headers.indexOf(key) - from] !== c.row[key]) fail_('STORAGE_UNCONFIRMED');
  });
}

function mlFinishDueQuizzes_(book, s, alreadyLocked, archive) {
  var emptyKey = 'ml:v2:quizEmpty:' + s.session_id;
  if (!archive && mlCache_().get(emptyKey) === '1') {
    return { pre: 0, post: 0 };
  }
  var props = PropertiesService.getScriptProperties();
  var prefix = 'ml:quiz:' + s.session_id + ':';
  var pending = { pre: 0, post: 0 };
  function dueStates() {
    pending.pre = pending.post = 0;
    var all = props.getProperties();
    var due = {};
    Object.keys(all).forEach(function (key) {
      if (key.indexOf(prefix) !== 0) return;
      var state = mlParseJsonSafe_(all[key], null);
      if (state && (archive || state.deadlineAt <= mlNow_())) due[key] = state;
      else if (state) pending[key.slice(prefix.length).split(':')[0]]++;
    });
    return due;
  }
  var committedCount = 0;
  function commit(due) {
    var keys = Object.keys(due);
    if (!keys.length) return;
    var tab = mlRoundTabName_(s, 'Responses');
    var meta = {};
    var changed = [], checks = [];
    var now = mlNow_();
    mlReadTab_(book, tab, meta).forEach(function (row) {
      var dirty = false;
      ['pre', 'post'].forEach(function (kind) {
        var state = due[mlQuizKey_(s, kind, row.student_id)];
        if (!state || row[kind + '_receipt']) return;
        mlRecordQuiz_(s, row, kind, state.draft, state, true, now);
        dirty = true;
        checks.push({ row: row, kind: kind });
      });
      if (dirty) changed.push(row);
    });
    if (changed.length) {
      mlPersistQuizzes_(meta.sheet, meta.headers, changed, checks);
      committedCount = checks.length;
    }
    keys.forEach(function (key) { props.deleteProperty(key); });
    if (pending.pre === 0 && pending.post === 0) {
      try { mlCache_().put(emptyKey, '1', 15); } catch (e) {}
    }
  }
  var due = dueStates();
  if (!Object.keys(due).length) {
    if (pending.pre === 0 && pending.post === 0) {
      try { mlCache_().put(emptyKey, '1', 15); } catch (e) {}
    }
    return pending;
  }
  if (alreadyLocked) {
    commit(due);
    if (committedCount > 0) {
      mlAudit_(book, s.session_id, 'system', 'AUTO_SUBMIT', s.tab_name, { count: committedCount, archive: archive });
    }
  } else {
    mlQuizLock_(function () { commit(dueStates()); });
    if (committedCount > 0) {
      mlAudit_(book, s.session_id, 'system', 'AUTO_SUBMIT', s.tab_name, { count: committedCount, archive: archive });
    }
  }
  return pending;
}

// Acquires ScriptLock only for the critical read-check-write section (auth/idempotency
// fast-paths and append-safe audit run outside the global lock).
function mlSubmitQuiz_(book, data, kind, receivedAt) {
  var auth = mlRequireStudentClaim_(book, data, true, true);
  var s = auth.session, row = auth.row;
  var key = mlQuizKey_(s, kind, row.student_id);
  var props = PropertiesService.getScriptProperties();

  // Fast idempotent return outside lock if receipt already exists.
  var preExisting = mlQuizReceipt_(s, row, kind);
  if (preExisting && /^digital_(timeout|archive)$/.test(preExisting.source)) {
    preExisting.accepted = preExisting.idempotent = true;
    return preExisting;
  }
  if (!/^[a-zA-Z0-9_-]{16,100}$/.test(String(data.submissionKey || ''))) fail_('INVALID_REQUEST');
  if (preExisting) {
    mlRecordQuiz_(s, row, kind, data, null, false, receivedAt);
    preExisting.accepted = preExisting.idempotent = true;
    return preExisting;
  }
  if (!auth.isActive) fail_('SESSION_CHANGED');

  var auditPayload = null;
  var result = null;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) fail_('BUSY');
  try {
    // Re-read authoritative row/session only if overlapping quiz/phase/claim write occurred.
    if (Number(props.getProperty('ml:lastQuizChange')) >= receivedAt) {
      var freshSession = mlFindSession_(book, s.session_id);
      if (!freshSession || freshSession.lifecycle_status !== 'READY') fail_('SESSION_CHANGED');
      var activeId = mlGetSettingsMap_(book).active_session_id || '';
      auth.isActive = activeId === freshSession.session_id;
      var freshAuth = mlStudentRecord_(book, freshSession, String(row.student_id), row._row, true);
      if (!freshAuth.row || Number(freshAuth.row.claim_reset_count || 0) !== Number(row.claim_reset_count || 0)) {
        fail_('CLAIM_INVALID');
      }
      s = freshSession;
      row = freshAuth.row;
      auth.sheet = freshAuth.sheet;
      auth.headers = freshAuth.headers;
    }

    var state = mlParseJsonSafe_(props.getProperty(key), null);
    var previous = mlQuizReceipt_(s, row, kind);
    if (previous && /^digital_(timeout|archive)$/.test(previous.source)) {
      previous.accepted = previous.idempotent = true;
      return previous;
    }
    if (!previous) {
      if (!auth.isActive) fail_('SESSION_CHANGED');
      if (s.phase === 'ARCHIVED' || (!state && s.phase !== kind.toUpperCase() + '_OPEN' && s.phase !== 'OPEN_ALL')) fail_('NOT_OPEN');
      if (data.attemptId && (!state || state.id !== data.attemptId)) fail_('NOT_OPEN');
    }
    var automatic = !previous && state && receivedAt >= state.deadlineAt;
    if (!previous && !automatic && kind === 'pre' && s.config.splitPredictGate && !s.config.predictUnlocked) fail_('PREDICT_LOCKED');
    var changed = mlRecordQuiz_(s, row, kind, automatic ? state.draft : data, state, automatic, receivedAt);
    if (changed) {
      mlPersistQuizzes_(auth.sheet, auth.headers, [row], [{ row: row, kind: kind }]);
      if (state) props.deleteProperty(key);
      auditPayload = {
        actor: automatic ? 'system' : 'student',
        studentId: String(row.student_id),
        receipt: row[kind + '_receipt'],
        source: row[kind + '_source']
      };
    }
    result = mlQuizReceipt_(s, row, kind);
    result.accepted = true;
    if (!changed) result.idempotent = true;
  } finally {
    lock.releaseLock();
  }
  if (auditPayload) {
    mlAudit_(book, s.session_id, auditPayload.actor, 'SUBMIT_' + kind.toUpperCase(), auditPayload.studentId,
      { receipt: auditPayload.receipt, source: auditPayload.source });
  }
  return result;
}

// ============================================================================
// PHASE 3 — GROUP WORKSPACE, PRIVATE IMAGE UPLOAD & PEER ASSESSMENT
// ============================================================================

function mlHydrateGroup_(row) {
  var memberIds = mlParseJsonSafe_(row.member_ids_json, []);
  var memberDisplay = mlParseJsonSafe_(row.member_display_snapshot_json, []);
  var preFiles = mlParseJsonSafe_(row.pre_revision_file_ids_json, [null, null]);
  var preMeta = mlParseJsonSafe_(row.pre_revision_meta_json, [null, null]);
  var revFiles = mlParseJsonSafe_(row.revision_file_ids_json, []);
  return {
    _row: row._row,
    session_id: String(row.session_id || ''),
    group_id: String(row.group_id || ''),
    group_no: Number(row.group_no || 0),
    representative_student_id: row.representative_student_id ? String(row.representative_student_id) : null,
    member_ids: Array.isArray(memberIds) ? memberIds.map(String) : [],
    member_display_snapshot: Array.isArray(memberDisplay) ? memberDisplay : [],
    target_group_id: row.target_group_id ? String(row.target_group_id) : null,
    registration_status: String(row.registration_status || 'OPEN'),
    pre_revision_file_ids: Array.isArray(preFiles) && preFiles.length === 2 ? preFiles : [null, null],
    pre_revision_meta: Array.isArray(preMeta) && preMeta.length === 2 ? preMeta : [null, null],
    uploaded_at: mlParseNullableNum_(row.uploaded_at),
    receipt: row.receipt ? String(row.receipt) : null,
    upload_status: String(row.upload_status || 'EMPTY'),
    revision_file_ids: Array.isArray(revFiles) ? revFiles : [],
    teacher_note: row.teacher_note ? String(row.teacher_note) : null,
    source: row.source ? String(row.source) : null,
    updated_at: row.updated_at || ''
  };
}

function mlGroupToRow_(g) {
  return {
    _row: g._row,
    session_id: g.session_id,
    group_id: g.group_id,
    group_no: g.group_no,
    representative_student_id: g.representative_student_id,
    member_ids_json: JSON.stringify(g.member_ids || []),
    member_display_snapshot_json: JSON.stringify(g.member_display_snapshot || []),
    target_group_id: g.target_group_id,
    registration_status: g.registration_status,
    pre_revision_file_ids_json: JSON.stringify(g.pre_revision_file_ids || [null, null]),
    pre_revision_meta_json: JSON.stringify(g.pre_revision_meta || [null, null]),
    uploaded_at: g.uploaded_at,
    receipt: g.receipt,
    upload_status: g.upload_status,
    revision_file_ids_json: JSON.stringify(g.revision_file_ids || []),
    teacher_note: g.teacher_note,
    source: g.source,
    updated_at: mlIso_()
  };
}

function mlGroupUploadStatus_(preFiles) {
  var p1 = Boolean(preFiles && preFiles[0]);
  var p2 = Boolean(preFiles && preFiles[1]);
  if (p1 && p2) return 'STAGED_BOTH';
  if (p1 || p2) return 'PARTIAL';
  return 'EMPTY';
}

function mlIsGroupEditUnlocked_(s, groupId) {
  if (!s || !s.config || !Array.isArray(s.config.editUnlockedGroups)) return false;
  return s.config.editUnlockedGroups.indexOf(String(groupId || '').toUpperCase()) >= 0;
}

function mlSetGroupEditUnlock_(book, s, groupId, unlocked, deletedPage) {
  var gid = String(groupId || '').toUpperCase();
  if (!gid) return;
  if (!Array.isArray(s.config.editUnlockedGroups)) s.config.editUnlockedGroups = [];
  if (!s.config.teacherDeletedPages || typeof s.config.teacherDeletedPages !== 'object') {
    s.config.teacherDeletedPages = {};
  }
  var changed = false;
  if (unlocked) {
    if (s.config.editUnlockedGroups.indexOf(gid) < 0) {
      s.config.editUnlockedGroups.push(gid);
      changed = true;
    }
    if (deletedPage === 1 || deletedPage === 2) {
      s.config.teacherDeletedPages[gid] = deletedPage;
      changed = true;
    }
  } else {
    var nextList = s.config.editUnlockedGroups.filter(function (id) { return id !== gid; });
    if (nextList.length !== s.config.editUnlockedGroups.length) {
      s.config.editUnlockedGroups = nextList;
      changed = true;
    }
    if (Object.prototype.hasOwnProperty.call(s.config.teacherDeletedPages, gid)) {
      delete s.config.teacherDeletedPages[gid];
      changed = true;
    }
  }
  if (changed) {
    mlUpsertTabRow_(book, ML_TABS.sessions, ML_HEADERS.sessions, function (r) {
      return String(r.session_id) === s.session_id;
    }, mlSessionToRow_(s), ['session_id', 'label', 'room', 'tab_name', 'join_pin']);
    mlInvalidateMetaCache_();
  }
}

function mlCanGroupEditUpload_(s, groupId, eff) {
  if (eff === 'ARCHIVED') return false;
  if (eff === 'GROUP_UPLOAD' || eff === 'OPEN_ALL') return true;
  if (['GROUP_REGISTER', 'PEER_REVIEW', 'GROUP_DISCUSS', 'B_PRACTICE', 'POST_OPEN', 'POST_CLOSED'].indexOf(eff) >= 0 && mlIsGroupEditUnlocked_(s, groupId)) {
    return true;
  }
  return false;
}

function mlFindStudentGroup_(groups, studentId) {
  var sid = String(studentId);
  for (var i = 0; i < groups.length; i++) {
    if (groups[i].member_ids.indexOf(sid) >= 0 || groups[i].representative_student_id === sid) {
      return groups[i];
    }
  }
  return null;
}

function mlStudentGroupContext_(book, s, studentId, eff) {
  var grpRows = mlReadTab_(book, mlRoundTabName_(s, 'Groups')).map(mlHydrateGroup_);
  var revRows = mlReadTab_(book, mlRoundTabName_(s, 'Reviews'));
  var myGroup = mlFindStudentGroup_(grpRows, studentId);

  var slots = grpRows.map(function (g) {
    return {
      groupId: g.group_id,
      groupNo: g.group_no,
      registrationStatus: g.registration_status,
      memberCount: g.member_ids.length,
      uploadStatus: g.upload_status,
      isMine: myGroup ? g.group_id === myGroup.group_id : false
    };
  });

  var assignedPeer = null;
  var mySubmittedReview = null;
  var mySubmittedReviews = [];
  var extraReviewTargets = [];
  var receivedFeedback = [];

  if (myGroup) {
    mySubmittedReviews = revRows
      .filter(function (r) { return String(r.from_group_id) === myGroup.group_id && String(r.status) === 'SUBMITTED'; })
      .map(function (r) {
        return {
          reviewId: String(r.review_id),
          toGroupId: String(r.to_group_id),
          stars: Number(r.stars),
          comment: String(r.comment || ''),
          receipt: String(r.receipt || ''),
          submittedAt: mlParseNullableNum_(r.submitted_at)
        };
      });
  }

  if (myGroup && myGroup.target_group_id) {
    var target = grpRows.filter(function (g) { return g.group_id === myGroup.target_group_id; })[0];
    if (target) {
      assignedPeer = {
        targetGroupId: target.group_id,
        uploadStatus: target.upload_status,
        hasPage1: Boolean(target.pre_revision_file_ids[0]),
        hasPage2: Boolean(target.pre_revision_file_ids[1]),
        source: target.source,
        uploadedAt: target.uploaded_at,
        updatedAt: target.updated_at
      };
    }
    mySubmittedReview = mySubmittedReviews.filter(function (r) {
      return r.toGroupId === myGroup.target_group_id;
    })[0] || null;
  }

  var allowAllPeers = Boolean(s.config.optionalExtraReviews) || eff === 'OPEN_ALL';
  var myReviewsByTo = {};
  mySubmittedReviews.forEach(function (r) { myReviewsByTo[r.toGroupId] = r; });

  var allPeerGroups = [];
  if (myGroup && allowAllPeers && (eff === 'PEER_REVIEW' || eff === 'OPEN_ALL')) {
    allPeerGroups = grpRows.map(function (g) {
      return {
        groupId: g.group_id,
        groupNo: g.group_no,
        isMine: g.group_id === myGroup.group_id,
        isAssigned: g.group_id === myGroup.target_group_id,
        memberCount: g.member_ids.length,
        uploadStatus: g.upload_status,
        hasPage1: Boolean(g.pre_revision_file_ids[0]),
        hasPage2: Boolean(g.pre_revision_file_ids[1]),
        source: g.source,
        uploadedAt: g.uploaded_at,
        updatedAt: g.updated_at,
        myReview: myReviewsByTo[g.group_id] || null
      };
    });
    extraReviewTargets = grpRows
      .filter(function (g) {
        if (g.group_id === myGroup.group_id) return false;
        if (g.group_id === myGroup.target_group_id) return false;
        if (myReviewsByTo[g.group_id]) return false;
        return Boolean(g.pre_revision_file_ids[0] || g.pre_revision_file_ids[1] || g.source === 'paper' || g.member_ids.length);
      })
      .map(function (g) {
        return {
          groupId: g.group_id,
          uploadStatus: g.upload_status,
          hasPage1: Boolean(g.pre_revision_file_ids[0]),
          hasPage2: Boolean(g.pre_revision_file_ids[1]),
          source: g.source,
          updatedAt: g.updated_at
        };
      });
  }

  // Feedback visible to receiving group after peer review closes, or in OPEN_ALL once this group submits at least 1 review
  if (myGroup && (['GROUP_DISCUSS', 'B_PRACTICE', 'POST_OPEN', 'POST_CLOSED', 'ARCHIVED'].indexOf(eff) >= 0 || (eff === 'OPEN_ALL' && mySubmittedReviews.length > 0))) {
    receivedFeedback = revRows
      .filter(function (r) { return String(r.to_group_id) === myGroup.group_id && String(r.status) === 'SUBMITTED'; })
      .map(function (r) {
        return {
          reviewId: String(r.review_id),
          fromGroupId: String(r.from_group_id),
          stars: Number(r.stars),
          comment: String(r.comment || ''),
          submittedAt: mlParseNullableNum_(r.submitted_at),
          source: String(r.source || 'digital')
        };
      });
  }

  return {
    minGroupSize: s.config.minGroupSize || 3,
    maxGroupSize: s.config.maxGroupSize || 4,
    optionalExtraReviews: allowAllPeers,
    slots: slots,
    allPeerGroups: allPeerGroups,
    myGroup: myGroup ? {
      groupId: myGroup.group_id,
      groupNo: myGroup.group_no,
      isRepresentative: myGroup.representative_student_id === String(studentId),
      representativeStudentId: myGroup.representative_student_id,
      members: myGroup.member_display_snapshot,
      targetGroupId: myGroup.target_group_id,
      registrationStatus: myGroup.registration_status,
      uploadStatus: myGroup.upload_status,
      pagesUploaded: [Boolean(myGroup.pre_revision_file_ids[0]), Boolean(myGroup.pre_revision_file_ids[1])],
      pageMeta: myGroup.pre_revision_meta,
      canEditUpload: mlCanGroupEditUpload_(s, myGroup.group_id, eff),
      teacherEditUnlocked: mlIsGroupEditUnlocked_(s, myGroup.group_id),
      teacherDeletedPage: (s.config.teacherDeletedPages && s.config.teacherDeletedPages[myGroup.group_id]) || null,
      receipt: myGroup.receipt,
      uploadedAt: myGroup.uploaded_at,
      source: myGroup.source
    } : null,
    assignedPeer: assignedPeer,
    mySubmittedReview: mySubmittedReview,
    mySubmittedReviews: mySubmittedReviews,
    extraReviewTargets: extraReviewTargets,
    receivedFeedback: receivedFeedback
  };
}

/** Lookup one teammate by 5-digit ID strictly within same active session & room (rate limited). */
function mlLookupPeerMember_(book, data) {
  var auth = mlRequireStudentClaim_(book, data, false);
  var s = auth.session;
  var eff = mlEffectivePhase_(s);
  if (eff !== 'GROUP_REGISTER' && eff !== 'GROUP_UPLOAD' && eff !== 'OPEN_ALL') fail_('NOT_OPEN');
  mlRateLimit_('peer_lookup', s.session_id + ':' + String(auth.row.student_id), 60, 60);

  var targetId = mlValidateStudentId_(data.memberStudentId);
  var found = null;
  for (var i = 0; i < auth.rows.length; i++) {
    if (String(auth.rows[i].student_id) === targetId) { found = auth.rows[i]; break; }
  }
  if (!found || String(found.roster_status || 'ACTIVE') !== 'ACTIVE') fail_('INVALID_STUDENT');

  var groups = mlReadTab_(book, mlRoundTabName_(s, 'Groups')).map(mlHydrateGroup_);
  var existingGroup = mlFindStudentGroup_(groups, targetId);

  return {
    studentId: targetId,
    displayFirst: String(found.display_first || found.roster_first || ''),
    displayLast: String(found.display_last || found.roster_last || ''),
    displayNo: Number(found.display_no != null ? found.display_no : found.roster_no),
    alreadyInGroupId: existingGroup ? existingGroup.group_id : null
  };
}

/** Register group members (idempotent for same representative before finalization; unique member per round). */
function mlRegisterGroup_(book, data) {
  var auth = mlRequireStudentClaim_(book, data, false);
  var s = auth.session;
  var repId = String(auth.row.student_id);
  var eff = mlEffectivePhase_(s);
  if (eff !== 'GROUP_REGISTER' && eff !== 'GROUP_UPLOAD' && eff !== 'OPEN_ALL') fail_('NOT_OPEN');

  var groupId = mlCleanText_(data.groupId || '', 16).toUpperCase();
  var grpTab = mlRoundTabName_(s, 'Groups');
  var groups = mlReadTab_(book, grpTab).map(mlHydrateGroup_);
  var target = groups.filter(function (g) { return g.group_id === groupId; })[0];
  if (!target) fail_('INVALID_GROUP');
  if (target.upload_status === 'FINALIZED' || target.registration_status === 'FINALIZED') fail_('GROUP_LOCKED');
  if (target.representative_student_id && target.representative_student_id !== repId) fail_('GROUP_TAKEN');

  var rawMembers = Array.isArray(data.memberIds) ? data.memberIds : [];
  var uniqueMembers = [];
  var seen = {};
  rawMembers.forEach(function (id) {
    var clean = mlValidateStudentId_(id);
    if (!seen[clean]) {
      seen[clean] = true;
      uniqueMembers.push(clean);
    }
  });
  if (uniqueMembers.indexOf(repId) < 0) fail_('REP_MUST_BE_MEMBER');

  var maxGroupSize = Number(s.config.maxGroupSize || 4);
  if (uniqueMembers.length < 1 || uniqueMembers.length > maxGroupSize) fail_('INVALID_GROUP_SIZE');

  // Verify every member belongs to this exact session's active roster snapshot
  var respById = {};
  auth.rows.forEach(function (r) { respById[String(r.student_id)] = r; });
  uniqueMembers.forEach(function (sid) {
    var r = respById[sid];
    if (!r || String(r.roster_status || 'ACTIVE') !== 'ACTIVE') fail_('INVALID_STUDENT');
  });

  // Verify no member already belongs to another group in this round
  groups.forEach(function (g) {
    if (g.group_id === groupId) return;
    uniqueMembers.forEach(function (sid) {
      if (g.member_ids.indexOf(sid) >= 0 || g.representative_student_id === sid) {
        fail_('DUPLICATE_GROUP_MEMBER');
      }
    });
  });

  var overrides = (data.displayOverrides && typeof data.displayOverrides === 'object') ? data.displayOverrides : {};
  var roomObj = mlRequireRoom_(s.room);
  var snapshot = uniqueMembers.map(function (sid) {
    var r = respById[sid];
    var ov = overrides[sid] || {};
    var df = ov.displayFirst ? mlCleanText_(ov.displayFirst, 80) : String(r.display_first || r.roster_first || '');
    var dl = ov.displayLast ? mlCleanText_(ov.displayLast, 80) : String(r.display_last || r.roster_last || '');
    var dn = ov.displayNo != null && ov.displayNo !== '' ? Number(ov.displayNo) : Number(r.display_no != null ? r.display_no : r.roster_no);
    if (!Number.isInteger(dn) || dn < 1 || dn > roomObj.rosterSize) dn = Number(r.roster_no);
    return {
      studentId: sid,
      displayFirst: df,
      displayLast: dl,
      displayNo: dn,
      isRepresentative: sid === repId
    };
  });

  target.representative_student_id = repId;
  target.member_ids = uniqueMembers;
  target.member_display_snapshot = snapshot;
  target.registration_status = 'REGISTERED';
  target.updated_at = mlIso_();

  mlUpsertTabRow_(book, grpTab, ML_ROUND_HEADERS.groups, null, mlGroupToRow_(target), ['session_id', 'group_id', 'representative_student_id', 'target_group_id']);
  mlAudit_(book, s.session_id, 'student', 'REGISTER_GROUP', groupId, { rep: repId, count: uniqueMembers.length });
  SpreadsheetApp.flush();

  return mlStudentGroupContext_(book, s, repId, eff);
}

/** Teacher override to resolve duplicate/wrong group membership before finalization (audited). */
function mlTeacherUpdateGroup_(book, data) {
  var s = mlResolveTeacherSession_(book, data.sessionId);
  if (mlEffectivePhase_(s) === 'ARCHIVED') fail_('SESSION_ARCHIVED');
  var groupId = mlCleanText_(data.groupId || '', 16).toUpperCase();
  var grpTab = mlRoundTabName_(s, 'Groups');
  var groups = mlReadTab_(book, grpTab).map(mlHydrateGroup_);
  var target = groups.filter(function (g) { return g.group_id === groupId; })[0];
  if (!target) fail_('INVALID_GROUP');

  if (data.clearMembers === true || data.resetGroup === true) {
    if (data.resetGroup === true || target.upload_status === 'FINALIZED') {
      target.pre_revision_file_ids.forEach(function (fid) {
        if (fid) { try { DriveApp.getFileById(fid).setTrashed(true); } catch (e) {} }
      });
      target.pre_revision_file_ids = [null, null];
      target.pre_revision_meta = [null, null];
      target.upload_status = 'EMPTY';
      target.receipt = null;
      target.uploaded_at = null;
      target.source = null;
      mlSetGroupEditUnlock_(book, s, target.group_id, false, null);
    }
    target.representative_student_id = null;
    target.member_ids = [];
    target.member_display_snapshot = [];
    target.registration_status = 'OPEN';
  } else if (Array.isArray(data.memberIds)) {
    var respRows = mlReadTab_(book, mlRoundTabName_(s, 'Responses'));
    var respById = {};
    respRows.forEach(function (r) { respById[String(r.student_id)] = r; });
    var unique = [];
    var seen = {};
    data.memberIds.forEach(function (id) {
      var sid = mlValidateStudentId_(id);
      if (!respById[sid]) fail_('INVALID_STUDENT');
      if (!seen[sid]) { seen[sid] = true; unique.push(sid); }
    });
    // Remove reassigned members from other non-finalized groups cleanly
    groups.forEach(function (g) {
      if (g.group_id === groupId) return;
      var overlap = g.member_ids.filter(function (id) { return unique.indexOf(id) >= 0; });
      if (overlap.length) {
        if (g.upload_status === 'FINALIZED') fail_('GROUP_LOCKED');
        g.member_ids = g.member_ids.filter(function (id) { return unique.indexOf(id) < 0; });
        g.member_display_snapshot = g.member_display_snapshot.filter(function (m) { return unique.indexOf(m.studentId) < 0; });
        if (g.representative_student_id && unique.indexOf(g.representative_student_id) >= 0) {
          g.representative_student_id = g.member_ids[0] || null;
        }
        if (!g.member_ids.length) g.registration_status = 'OPEN';
        mlUpsertTabRow_(book, grpTab, ML_ROUND_HEADERS.groups, null, mlGroupToRow_(g), ['session_id', 'group_id', 'representative_student_id', 'target_group_id']);
      }
    });
    var repId = data.representativeStudentId ? mlValidateStudentId_(data.representativeStudentId) : (unique[0] || null);
    if (repId && unique.indexOf(repId) < 0) fail_('REP_MUST_BE_MEMBER');
    target.representative_student_id = repId;
    target.member_ids = unique;
    target.member_display_snapshot = unique.map(function (sid) {
      var r = respById[sid];
      return {
        studentId: sid,
        displayFirst: String(r.display_first || r.roster_first || ''),
        displayLast: String(r.display_last || r.roster_last || ''),
        displayNo: Number(r.display_no != null ? r.display_no : r.roster_no),
        isRepresentative: sid === repId
      };
    });
    target.registration_status = unique.length ? 'REGISTERED' : 'OPEN';
  }
  if (data.teacherNote !== undefined) {
    target.teacher_note = mlCleanText_(data.teacherNote, 300) || null;
  }
  mlUpsertTabRow_(book, grpTab, ML_ROUND_HEADERS.groups, null, mlGroupToRow_(target), ['session_id', 'group_id', 'representative_student_id', 'target_group_id']);
  mlAudit_(book, s.session_id, 'teacher', 'TEACHER_UPDATE_GROUP', groupId, { count: target.member_ids.length });
  SpreadsheetApp.flush();
  return target;
}

/** Validate base64 image payload, MIME allowlist, size cap (<=2MB), and magic bytes (OUTSIDE script lock). */
function mlValidateImagePayload_(data) {
  var mimeType = String(data && data.mimeType || '').trim().toLowerCase();
  if (ML_ALLOWED_IMAGE_MIMES.indexOf(mimeType) < 0) fail_('INVALID_IMAGE');
  var b64 = String(data && data.base64Data || '').trim();
  var commaIdx = b64.indexOf(',');
  if (b64.indexOf('data:') === 0 && commaIdx >= 0) b64 = b64.slice(commaIdx + 1);
  if (!b64 || b64.length > 3200000 || !/^[A-Za-z0-9+/=\r\n]+$/.test(b64)) fail_('INVALID_IMAGE');

  var bytes = Utilities.base64Decode(b64);
  if (!bytes || bytes.length < 16 || bytes.length > ML_MAX_IMAGE_BYTES) fail_('IMAGE_TOO_LARGE');

  // Convert signed Java/GAS bytes to unsigned 0..255
  var u = bytes.slice(0, 16).map(function (b) { return (b + 256) % 256; });
  var isJpeg = u[0] === 0xFF && u[1] === 0xD8 && u[2] === 0xFF;
  var isPng = u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4E && u[3] === 0x47 && u[4] === 0x0D && u[5] === 0x0A && u[6] === 0x1A && u[7] === 0x0A;
  var isWebp = u[0] === 0x52 && u[1] === 0x49 && u[2] === 0x46 && u[3] === 0x46 && u[8] === 0x57 && u[9] === 0x45 && u[10] === 0x42 && u[11] === 0x50;

  if ((mimeType === 'image/jpeg' && !isJpeg) ||
      (mimeType === 'image/png' && !isPng) ||
      (mimeType === 'image/webp' && !isWebp)) {
    fail_('INVALID_IMAGE');
  }

  var ext = mimeType === 'image/jpeg' ? 'jpg' : (mimeType === 'image/png' ? 'png' : 'webp');
  return {
    bytes: bytes,
    mimeType: mimeType,
    ext: ext,
    sizeBytes: bytes.length,
    sha256: digest_(b64.slice(0, 4096) + ':' + bytes.length)
  };
}

/** Get or create private round folder under school Drive root named by Room + Date + Time + Round (NEVER sets public sharing). */
function mlEnsureRoundDriveFolder_(book, session) {
  if (session.drive_folder_id) {
    try { return DriveApp.getFolderById(session.drive_folder_id); } catch (e) {}
  }
  var root = mlDriveRoot_();
  var roomLabel = String(session.room || 'room').replace(/[\/\\:*?"<>|]+/g, '-').trim() || 'room';
  var dtStamp = mlBangkokDateTimeStamp_(session.created_at || mlNow_());
  var folderName = roomLabel + '_' + dtStamp + '_' + session.tab_name;
  var it = root.getFoldersByName(folderName);
  var folder = it.hasNext() ? it.next() : root.createFolder(folderName);
  session.drive_folder_id = folder.getId();
  return folder;
}

/**
 * Upload one Worksheet A page (page 1 or 2) WITHOUT holding LockService during Drive I/O.
 * Acquires lock ONLY for brief metadata validation & atomic sheet commit.
 */
function mlUploadGroupPage_(book, data, isTeacher) {
  var kind = data.kind === 'revision' ? 'revision' : 'pre';
  if (kind === 'revision' && !isTeacher) fail_('TEACHER_DENIED');

  var page = Number(data.page);
  if (page !== 1 && page !== 2) fail_('INVALID_REQUEST');
  var uploadKey = mlCleanText_(data.uploadKey || ('upl-' + mlShortId_() + mlShortId_()), 100);
  if (!/^[a-zA-Z0-9_-]{8,100}$/.test(uploadKey)) fail_('INVALID_REQUEST');

  // 1. Pre-check auth, phase, group ownership & image magic bytes OUTSIDE lock
  var s, groupId, actorId, actorRole;
  if (isTeacher) {
    s = mlResolveTeacherSession_(book, data.sessionId);
    var teacherEff = mlEffectivePhase_(s);
    if (teacherEff === 'ARCHIVED') fail_('SESSION_ARCHIVED');
    groupId = mlCleanText_(data.groupId || '', 16).toUpperCase();
    var groupsPreT = mlReadTab_(book, mlRoundTabName_(s, 'Groups')).map(mlHydrateGroup_);
    var targetPreT = groupsPreT.filter(function (g) { return g.group_id === groupId; })[0];
    if (!targetPreT) fail_('INVALID_GROUP');
    actorId = 'teacher';
    actorRole = 'teacher';
  } else {
    var auth = mlRequireStudentClaim_(book, data, false, true);
    s = auth.session;
    var stuEff = mlEffectivePhase_(s);
    var groupsPre = mlReadTab_(book, mlRoundTabName_(s, 'Groups')).map(mlHydrateGroup_);
    var myGroupPre = mlFindStudentGroup_(groupsPre, String(auth.row.student_id));
    if (!myGroupPre) fail_('GROUP_NOT_REGISTERED');
    if (data.groupId && String(data.groupId).toUpperCase() !== myGroupPre.group_id) fail_('ACCESS_DENIED');
    if (!mlCanGroupEditUpload_(s, myGroupPre.group_id, stuEff)) fail_('NOT_OPEN');
    if (myGroupPre.upload_status === 'FINALIZED') fail_('GROUP_LOCKED');
    groupId = myGroupPre.group_id;
    actorId = String(auth.row.student_id);
    actorRole = 'student';
  }

  var parsedImg = mlValidateImagePayload_(data);

  // 2. Write private file to Drive OUTSIDE script lock (no student names in filename, no public link!)
  var folder = mlEnsureRoundDriveFolder_(book, s);
  var fileName = s.tab_name + '_' + groupId + '_P' + page + '_' + kind + '_' + mlShortId_() + '.' + parsedImg.ext;
  var blob = Utilities.newBlob(parsedImg.bytes, parsedImg.mimeType, fileName);
  var createdFile = folder.createFile(blob);
  var fileId = createdFile.getId();

  // 3. Brief critical section under Script Lock: re-validate phase + idempotency + commit Sheet row
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    try { createdFile.setTrashed(true); } catch (e) {}
    fail_('BUSY');
  }
  var trashAfterLock = null;
  var auditMeta = null;
  var responsePayload = null;
  try {
    var freshSession;
    if (!isTeacher) {
      freshSession = mlGetActiveSession_(book);
      if (!freshSession || freshSession.session_id !== s.session_id) fail_('SESSION_CHANGED');
      var freshEffStu = mlEffectivePhase_(freshSession);
      if (!mlCanGroupEditUpload_(freshSession, groupId, freshEffStu)) fail_('NOT_OPEN');
    } else {
      freshSession = mlFindSession_(book, s.session_id);
      if (!freshSession) fail_('SESSION_CHANGED');
      if (mlEffectivePhase_(freshSession) === 'ARCHIVED') fail_('SESSION_ARCHIVED');
    }
    if (!freshSession.drive_folder_id && s.drive_folder_id) {
      freshSession.drive_folder_id = s.drive_folder_id;
      mlUpsertTabRow_(book, ML_TABS.sessions, ML_HEADERS.sessions, function (r) {
        return String(r.session_id) === freshSession.session_id;
      }, mlSessionToRow_(freshSession), ['session_id', 'label', 'room', 'tab_name', 'join_pin']);
    }

    var grpTab = mlRoundTabName_(freshSession, 'Groups');
    var groups = mlReadTab_(book, grpTab).map(mlHydrateGroup_);
    var target = groups.filter(function (g) { return g.group_id === groupId; })[0];
    if (!target) fail_('INVALID_GROUP');

    var now = mlNow_();
    if (kind === 'pre') {
      // Idempotency check BEFORE locked check so retry with same uploadKey succeeds cleanly
      var prevMeta = target.pre_revision_meta[page - 1];
      if (prevMeta && prevMeta.uploadKey === uploadKey) {
        trashAfterLock = fileId;
        responsePayload = {
          uploaded: true,
          idempotent: true,
          groupId: groupId,
          page: page,
          fileId: target.pre_revision_file_ids[page - 1],
          uploadStatus: target.upload_status,
          bothPagesReady: Boolean(target.pre_revision_file_ids[0] && target.pre_revision_file_ids[1]),
          pagesUploaded: [Boolean(target.pre_revision_file_ids[0]), Boolean(target.pre_revision_file_ids[1])],
          pageMeta: target.pre_revision_meta
        };
      } else {
        if (!isTeacher && target.upload_status === 'FINALIZED') fail_('GROUP_LOCKED');

        // Defer Drive trash of superseded file until AFTER ScriptLock is released!
        var oldStagedId = target.pre_revision_file_ids[page - 1];
        if (oldStagedId && oldStagedId !== fileId) {
          trashAfterLock = oldStagedId;
        }

        target.pre_revision_file_ids[page - 1] = fileId;
        target.pre_revision_meta[page - 1] = {
          fileId: fileId,
          fileName: fileName,
          mimeType: parsedImg.mimeType,
          sizeBytes: parsedImg.sizeBytes,
          sha256: parsedImg.sha256,
          uploadKey: uploadKey,
          uploadedAt: now
        };
        var bothReady = Boolean(target.pre_revision_file_ids[0] && target.pre_revision_file_ids[1]);
        var keepFinalized = isTeacher && target.upload_status === 'FINALIZED' && bothReady;
        target.upload_status = keepFinalized ? 'FINALIZED' : (bothReady ? 'STAGED_BOTH' : 'PARTIAL');
        target.source = 'digital';
      }
    } else {
      // Optional teacher post-class revision image (never overwrites immutable pre-revision files!)
      target.revision_file_ids.push({
        page: page,
        fileId: fileId,
        fileName: fileName,
        mimeType: parsedImg.mimeType,
        sizeBytes: parsedImg.sizeBytes,
        uploadedAt: now
      });
    }

    if (!responsePayload) {
      target.updated_at = mlIso_(now);
      mlUpsertTabRow_(book, grpTab, ML_ROUND_HEADERS.groups, null, mlGroupToRow_(target), ['session_id', 'group_id', 'representative_student_id', 'target_group_id']);
      SpreadsheetApp.flush();
      auditMeta = { sessionId: freshSession.session_id, action: kind === 'pre' ? 'UPLOAD_GROUP_PAGE' : 'UPLOAD_REVISION_PAGE', size: parsedImg.sizeBytes };
      responsePayload = {
        uploaded: true,
        groupId: groupId,
        page: page,
        kind: kind,
        fileId: fileId,
        sizeBytes: parsedImg.sizeBytes,
        uploadStatus: target.upload_status,
        bothPagesReady: Boolean(target.pre_revision_file_ids[0] && target.pre_revision_file_ids[1]),
        pagesUploaded: [Boolean(target.pre_revision_file_ids[0]), Boolean(target.pre_revision_file_ids[1])],
        pageMeta: target.pre_revision_meta
      };
    }
  } catch (err) {
    // Cleanup orphan staged file if lock validation failed!
    try { createdFile.setTrashed(true); } catch (e) {}
    throw err;
  } finally {
    lock.releaseLock();
  }
  if (trashAfterLock) {
    try { DriveApp.getFileById(trashAfterLock).setTrashed(true); } catch (e) {}
  }
  if (auditMeta) {
    mlAudit_(book, auditMeta.sessionId, actorRole, auditMeta.action, groupId + ':P' + page, { size: auditMeta.size });
  }
  return responsePayload;
}

/**
 * Delete one Worksheet A page (page 1 or 2); trashes old Drive file cleanly.
 * - Students: allowed only when unlocked & not FINALIZED (protects submitted evidence).
 * - Teachers: allowed freely in ANY non-ARCHIVED phase, even if FINALIZED!
 *   Automatically unlocks that group so students see the deleted page disappear on refresh
 *   and can immediately re-upload ONLY that missing page while keeping the other page intact.
 */
function mlDeleteGroupPage_(book, data, isTeacher) {
  var page = Number(data.page);
  if (page !== 1 && page !== 2) fail_('INVALID_REQUEST');

  var s, eff, target, grpTab, actorRole;
  if (isTeacher) {
    s = mlResolveTeacherSession_(book, data.sessionId);
    eff = mlEffectivePhase_(s);
    if (eff === 'ARCHIVED') fail_('SESSION_ARCHIVED');
    var groupIdT = mlCleanText_(data.groupId || '', 16).toUpperCase();
    grpTab = mlRoundTabName_(s, 'Groups');
    var groupsT = mlReadTab_(book, grpTab).map(mlHydrateGroup_);
    target = groupsT.filter(function (g) { return g.group_id === groupIdT; })[0];
    if (!target) fail_('INVALID_GROUP');
    actorRole = 'teacher';
  } else {
    var auth = mlRequireStudentClaim_(book, data, false, true);
    s = auth.session;
    var active = mlGetActiveSession_(book);
    if (!active || active.session_id !== s.session_id) fail_('SESSION_CHANGED');
    eff = mlEffectivePhase_(s);
    grpTab = mlRoundTabName_(s, 'Groups');
    var groups = mlReadTab_(book, grpTab).map(mlHydrateGroup_);
    target = mlFindStudentGroup_(groups, String(auth.row.student_id));
    if (!target) fail_('GROUP_NOT_REGISTERED');
    if (data.groupId && String(data.groupId).toUpperCase() !== target.group_id) fail_('ACCESS_DENIED');
    if (!mlCanGroupEditUpload_(s, target.group_id, eff)) fail_('NOT_OPEN');
    if (target.upload_status === 'FINALIZED') fail_('GROUP_LOCKED');
    actorRole = 'student';
  }

  var oldFileId = target.pre_revision_file_ids[page - 1];
  var wasFinalized = target.upload_status === 'FINALIZED' || target.upload_status === 'PAPER_FALLBACK';
  if (!oldFileId && !wasFinalized) {
    return {
      deleted: true,
      idempotent: true,
      groupId: target.group_id,
      page: page,
      uploadStatus: target.upload_status,
      teacherEditUnlocked: mlIsGroupEditUnlocked_(s, target.group_id),
      pagesUploaded: [Boolean(target.pre_revision_file_ids[0]), Boolean(target.pre_revision_file_ids[1])]
    };
  }

  if (oldFileId) {
    try { DriveApp.getFileById(oldFileId).setTrashed(true); } catch (e) {}
  }

  var now = mlNow_();
  target.pre_revision_file_ids[page - 1] = null;
  target.pre_revision_meta[page - 1] = null;
  target.upload_status = mlGroupUploadStatus_(target.pre_revision_file_ids);
  target.source = (target.pre_revision_file_ids[0] || target.pre_revision_file_ids[1]) ? 'digital' : null;
  if (isTeacher && wasFinalized) {
    target.registration_status = target.member_ids.length ? 'REGISTERED' : 'OPEN';
    target.receipt = null;
    target.uploaded_at = null;
  }
  target.updated_at = mlIso_(now);

  mlUpsertTabRow_(book, grpTab, ML_ROUND_HEADERS.groups, null, mlGroupToRow_(target), ['session_id', 'group_id', 'representative_student_id', 'target_group_id']);
  if (isTeacher) {
    mlSetGroupEditUnlock_(book, s, target.group_id, true, page);
  }
  mlAudit_(book, s.session_id, actorRole, isTeacher ? 'TEACHER_DELETE_GROUP_PAGE' : 'DELETE_GROUP_PAGE', target.group_id + ':P' + page, { uploadStatus: target.upload_status, wasFinalized: wasFinalized, phase: eff });
  SpreadsheetApp.flush();

  return {
    deleted: true,
    groupId: target.group_id,
    page: page,
    uploadStatus: target.upload_status,
    teacherEditUnlocked: mlIsGroupEditUnlocked_(s, target.group_id),
    pagesUploaded: [Boolean(target.pre_revision_file_ids[0]), Boolean(target.pre_revision_file_ids[1])]
  };
}

/**
 * Reopen a finalized group upload so students can delete/replace blurry or wrong photos.
 * - Students can ONLY self-reopen while phase is still GROUP_UPLOAD.
 * - Teachers can reopen ANY group freely in ANY non-ARCHIVED phase.
 */
function mlReopenGroupUpload_(book, data, isTeacher) {
  var s, eff, target, grpTab, actorRole;
  if (isTeacher) {
    s = mlResolveTeacherSession_(book, data.sessionId);
    eff = mlEffectivePhase_(s);
    if (eff === 'ARCHIVED') fail_('SESSION_ARCHIVED');
    var groupIdT = mlCleanText_(data.groupId || '', 16).toUpperCase();
    grpTab = mlRoundTabName_(s, 'Groups');
    var groupsT = mlReadTab_(book, grpTab).map(mlHydrateGroup_);
    target = groupsT.filter(function (g) { return g.group_id === groupIdT; })[0];
    if (!target) fail_('INVALID_GROUP');
    actorRole = 'teacher';
  } else {
    var auth = mlRequireStudentClaim_(book, data, false, true);
    s = auth.session;
    var active = mlGetActiveSession_(book);
    if (!active || active.session_id !== s.session_id) fail_('SESSION_CHANGED');
    eff = mlEffectivePhase_(s);
    if (eff !== 'GROUP_UPLOAD' && eff !== 'OPEN_ALL') fail_('NOT_OPEN');
    grpTab = mlRoundTabName_(s, 'Groups');
    var groups = mlReadTab_(book, grpTab).map(mlHydrateGroup_);
    target = mlFindStudentGroup_(groups, String(auth.row.student_id));
    if (!target) fail_('GROUP_NOT_REGISTERED');
    if (data.groupId && String(data.groupId).toUpperCase() !== target.group_id) fail_('ACCESS_DENIED');
    actorRole = 'student';
  }

  var alreadyUnlocked = !isTeacher
    ? target.upload_status !== 'FINALIZED'
    : (target.upload_status !== 'FINALIZED' && target.upload_status !== 'PAPER_FALLBACK' && (eff === 'GROUP_UPLOAD' || mlIsGroupEditUnlocked_(s, target.group_id)));

  if (alreadyUnlocked) {
    return {
      reopened: true,
      idempotent: true,
      groupId: target.group_id,
      uploadStatus: target.upload_status,
      teacherEditUnlocked: mlIsGroupEditUnlocked_(s, target.group_id),
      pagesUploaded: [Boolean(target.pre_revision_file_ids[0]), Boolean(target.pre_revision_file_ids[1])]
    };
  }

  var now = mlNow_();
  var prevStatus = target.upload_status;
  target.upload_status = mlGroupUploadStatus_(target.pre_revision_file_ids);
  target.registration_status = target.member_ids.length ? 'REGISTERED' : 'OPEN';
  target.receipt = null;
  target.uploaded_at = null;
  if (target.source === 'paper') {
    target.source = (target.pre_revision_file_ids[0] || target.pre_revision_file_ids[1]) ? 'digital' : null;
  }
  target.updated_at = mlIso_(now);

  mlUpsertTabRow_(book, grpTab, ML_ROUND_HEADERS.groups, null, mlGroupToRow_(target), ['session_id', 'group_id', 'representative_student_id', 'target_group_id']);

  if (isTeacher && eff !== 'GROUP_UPLOAD') {
    mlSetGroupEditUnlock_(book, s, target.group_id, true, null);
  }

  mlAudit_(book, s.session_id, actorRole, isTeacher ? 'TEACHER_REOPEN_GROUP_UPLOAD' : 'REOPEN_GROUP_UPLOAD', target.group_id, { from: prevStatus, to: target.upload_status, phase: eff });
  SpreadsheetApp.flush();

  return {
    reopened: true,
    groupId: target.group_id,
    uploadStatus: target.upload_status,
    teacherEditUnlocked: mlIsGroupEditUnlocked_(s, target.group_id),
    pagesUploaded: [Boolean(target.pre_revision_file_ids[0]), Boolean(target.pre_revision_file_ids[1])]
  };
}

/** Finalize group Worksheet A upload after BOTH page 1 and page 2 are confirmed; locks pre-revision evidence. */
function mlFinalizeGroup_(book, data) {
  var auth = mlRequireStudentClaim_(book, data, true, true);
  var s = auth.session;
  var repId = String(auth.row.student_id);
  var grpTab = mlRoundTabName_(s, 'Groups');
  var groups = mlReadTab_(book, grpTab).map(mlHydrateGroup_);
  var target = mlFindStudentGroup_(groups, repId);
  if (!target) fail_('GROUP_NOT_REGISTERED');

  if (target.upload_status === 'FINALIZED' && target.receipt) {
    return {
      finalized: true,
      idempotent: true,
      groupId: target.group_id,
      receipt: target.receipt,
      uploadedAt: target.uploaded_at
    };
  }

  var active = mlGetActiveSession_(book);
  if (!active || active.session_id !== s.session_id) fail_('SESSION_CHANGED');
  var eff = mlEffectivePhase_(s);
  if (!mlCanGroupEditUpload_(s, target.group_id, eff)) fail_('NOT_OPEN');
  if (!target.pre_revision_file_ids[0] || !target.pre_revision_file_ids[1]) fail_('INCOMPLETE_UPLOAD');

  var now = mlNow_();
  var receipt = 'GRP-' + mlShortId_();
  target.registration_status = 'FINALIZED';
  target.upload_status = 'FINALIZED';
  target.uploaded_at = now;
  target.receipt = receipt;
  target.source = 'digital';
  target.updated_at = mlIso_(now);

  mlUpsertTabRow_(book, grpTab, ML_ROUND_HEADERS.groups, null, mlGroupToRow_(target), ['session_id', 'group_id', 'representative_student_id', 'target_group_id']);

  // Clear one-time teacher edit unlock once group re-finalizes
  mlSetGroupEditUnlock_(book, s, target.group_id, false, null);

  mlAudit_(book, s.session_id, 'student', 'FINALIZE_GROUP_UPLOAD', target.group_id, { receipt: receipt });
  SpreadsheetApp.flush();

  return {
    finalized: true,
    groupId: target.group_id,
    receipt: receipt,
    uploadedAt: now
  };
}

/** Teacher finalizes a group upload (e.g. after assisting a group with a replacement photo). */
function mlTeacherFinalizeGroup_(book, data) {
  var s = mlResolveTeacherSession_(book, data.sessionId);
  var eff = mlEffectivePhase_(s);
  if (eff === 'ARCHIVED') fail_('SESSION_ARCHIVED');
  var groupId = mlCleanText_(data.groupId || '', 16).toUpperCase();
  var grpTab = mlRoundTabName_(s, 'Groups');
  var groups = mlReadTab_(book, grpTab).map(mlHydrateGroup_);
  var target = groups.filter(function (g) { return g.group_id === groupId; })[0];
  if (!target) fail_('INVALID_GROUP');

  if (target.upload_status === 'FINALIZED' && target.receipt) {
    return {
      finalized: true,
      idempotent: true,
      groupId: target.group_id,
      receipt: target.receipt,
      uploadedAt: target.uploaded_at
    };
  }
  if (!target.pre_revision_file_ids[0] || !target.pre_revision_file_ids[1]) fail_('INCOMPLETE_UPLOAD');

  var now = mlNow_();
  var receipt = 'GRP-' + mlShortId_();
  target.registration_status = 'FINALIZED';
  target.upload_status = 'FINALIZED';
  target.uploaded_at = now;
  target.receipt = receipt;
  target.source = 'digital';
  target.updated_at = mlIso_(now);

  mlUpsertTabRow_(book, grpTab, ML_ROUND_HEADERS.groups, null, mlGroupToRow_(target), ['session_id', 'group_id', 'representative_student_id', 'target_group_id']);

  mlSetGroupEditUnlock_(book, s, target.group_id, false, null);

  mlAudit_(book, s.session_id, 'teacher', 'TEACHER_FINALIZE_GROUP_UPLOAD', target.group_id, { receipt: receipt });
  SpreadsheetApp.flush();

  return {
    finalized: true,
    groupId: target.group_id,
    receipt: receipt,
    uploadedAt: now
  };
}

/** Private authenticated image fetch — verifies role/session/room/group, prevents Drive fileId spoofing.
 * Supports page=1, page=2, or page='both' (single round-trip for 2x faster teacher/student viewing).
 */
function mlGetGroupImage_(book, data, isTeacher) {
  var isBoth = String(data.page || '').toLowerCase() === 'both';
  var page = isBoth ? 0 : Number(data.page);
  if (!isBoth && page !== 1 && page !== 2) fail_('INVALID_REQUEST');
  var kind = data.kind === 'revision' ? 'revision' : 'pre';
  var groupId = mlCleanText_(data.groupId || '', 16).toUpperCase();
  var s, groups;

  if (isTeacher) {
    s = mlResolveTeacherSession_(book, data.sessionId);
    groups = mlReadTab_(book, mlRoundTabName_(s, 'Groups')).map(mlHydrateGroup_);
  } else {
    var auth = mlRequireStudentClaim_(book, data, true, true);
    s = auth.session;
    var eff = mlEffectivePhase_(s);
    groups = mlReadTab_(book, mlRoundTabName_(s, 'Groups')).map(mlHydrateGroup_);
    var myGroup = mlFindStudentGroup_(groups, String(auth.row.student_id));
    if (!myGroup) fail_('ACCESS_DENIED');
    var isOwn = myGroup.group_id === groupId;
    var isAssignedPeer = myGroup.target_group_id === groupId && ['OPEN_ALL', 'PEER_REVIEW', 'GROUP_DISCUSS', 'B_PRACTICE', 'POST_OPEN', 'POST_CLOSED', 'ARCHIVED'].indexOf(eff) >= 0;
    var isOptionalPeer = (Boolean(s.config.optionalExtraReviews) || eff === 'OPEN_ALL') && (eff === 'PEER_REVIEW' || eff === 'OPEN_ALL');
    if (!isOwn && !isAssignedPeer && !isOptionalPeer) fail_('ACCESS_DENIED');
    if (kind === 'revision' && !isOwn) fail_('ACCESS_DENIED');
  }

  var target = groups.filter(function (g) { return g.group_id === groupId; })[0];
  if (!target) fail_('INVALID_GROUP');

  function readOnePage_(pgNum) {
    var fid = null;
    if (kind === 'pre') {
      fid = target.pre_revision_file_ids[pgNum - 1];
    } else {
      var revMatch = target.revision_file_ids.filter(function (r) { return Number(r.page) === pgNum; });
      fid = revMatch.length ? revMatch[revMatch.length - 1].fileId : null;
    }
    if (!fid) return { fileId: null, mimeType: null, dataUrl: null, missing: true };
    var file = DriveApp.getFileById(fid);
    var blob = file.getBlob();
    var mime = blob.getContentType() || 'image/jpeg';
    var b64 = Utilities.base64Encode(blob.getBytes());
    return {
      fileId: fid,
      mimeType: mime,
      dataUrl: 'data:' + mime + ';base64,' + b64,
      missing: false
    };
  }

  if (isBoth) {
    var outPages = [null, null];
    var outFileIds = [null, null];
    var outErrors = [null, null];
    [1, 2].forEach(function (pgNum) {
      try {
        var r = readOnePage_(pgNum);
        outPages[pgNum - 1] = r.dataUrl;
        outFileIds[pgNum - 1] = r.fileId;
      } catch (e) {
        outErrors[pgNum - 1] = String(e && e.message || 'READ_ERROR');
      }
    });
    return {
      groupId: groupId,
      kind: kind,
      page1: outPages[0],
      page2: outPages[1],
      fileIds: outFileIds,
      errors: outErrors
    };
  }

  var single = readOnePage_(page);
  if (single.missing) fail_('IMAGE_NOT_FOUND');
  return {
    groupId: groupId,
    page: page,
    kind: kind,
    fileId: single.fileId,
    mimeType: single.mimeType,
    dataUrl: single.dataUrl
  };
}

/** Submit peer review (1–3 stars + 1 reason); enforces uniqueness, no self-review, and assigned peer gate. */
function mlSubmitReview_(book, data) {
  var auth = mlRequireStudentClaim_(book, data, true, true);
  var s = auth.session;
  var repId = String(auth.row.student_id);

  var groups = mlReadTab_(book, mlRoundTabName_(s, 'Groups')).map(mlHydrateGroup_);
  var fromGroup = mlFindStudentGroup_(groups, repId);
  if (!fromGroup) fail_('GROUP_NOT_REGISTERED');

  var toGroupId = mlCleanText_(data.toGroupId || '', 16).toUpperCase();
  var toGroup = groups.filter(function (g) { return g.group_id === toGroupId; })[0];
  if (!toGroup) fail_('INVALID_GROUP');
  if (toGroup.group_id === fromGroup.group_id) fail_('SELF_REVIEW_DENIED');

  var revEff = mlEffectivePhase_(s);
  var allowAllPeers = Boolean(s.config.optionalExtraReviews) || revEff === 'OPEN_ALL';
  var isAssigned = fromGroup.target_group_id === toGroup.group_id;
  if (!isAssigned && !allowAllPeers) fail_('REVIEW_NOT_ASSIGNED');

  var stars = Number(data.stars);
  if (!Number.isInteger(stars) || stars < 1 || stars > 3) fail_('INVALID_REVIEW');
  var comment = mlCleanText_(data.comment || '', 300);
  if (comment.length < 3) fail_('INVALID_REVIEW');
  var submissionKey = mlCleanText_(data.submissionKey || '', 100);
  if (!/^[a-zA-Z0-9_-]{16,100}$/.test(submissionKey)) fail_('INVALID_REQUEST');

  var revTab = mlRoundTabName_(s, 'Reviews');
  var existingRows = mlReadTab_(book, revTab);
  var existing = null;
  var existingAnyFromGroup = null;
  for (var i = 0; i < existingRows.length; i++) {
    var rowStatus = String(existingRows[i].status || 'SUBMITTED').trim().toUpperCase();
    if (rowStatus !== 'SUBMITTED') continue;
    var rFrom = String(existingRows[i].from_group_id || '').trim().toUpperCase();
    var rTo = String(existingRows[i].to_group_id || '').trim().toUpperCase();
    if (rFrom === fromGroup.group_id) {
      if (!existingAnyFromGroup) existingAnyFromGroup = existingRows[i];
      if (rTo === toGroup.group_id) {
        existing = existingRows[i];
        break;
      }
    }
  }
  if (existing) {
    if (String(existing.submission_key || '') === submissionKey && Number(existing.stars) === stars && String(existing.comment || '') === comment) {
      return {
        accepted: true,
        idempotent: true,
        reviewId: String(existing.review_id),
        receipt: String(existing.receipt),
        submittedAtServer: mlParseNullableNum_(existing.submitted_at)
      };
    }
    fail_('DUPLICATE_REVIEW');
  }
  // Strict single-vote lock per group when optionalExtraReviews is OFF (prevents double-voting even after peer remap!)
  if (!allowAllPeers && existingAnyFromGroup) {
    fail_('DUPLICATE_REVIEW');
  }

  var active = mlGetActiveSession_(book);
  if (!active || active.session_id !== s.session_id) fail_('SESSION_CHANGED');
  if (revEff !== 'PEER_REVIEW' && revEff !== 'OPEN_ALL') fail_('NOT_OPEN');

  var now = mlNow_();
  var reviewId = Utilities.getUuid();
  var receipt = 'REV-' + mlShortId_();
  mlAppendTabRow_(book, revTab, ML_ROUND_HEADERS.reviews, {
    review_id: reviewId,
    session_id: s.session_id,
    from_group_id: fromGroup.group_id,
    to_group_id: toGroup.group_id,
    stars: stars,
    comment: comment,
    representative_id: repId,
    submitted_at: now,
    receipt: receipt,
    submission_key: submissionKey,
    source: 'digital',
    status: 'SUBMITTED',
    updated_at: mlIso_(now)
  }, ['review_id', 'session_id', 'from_group_id', 'to_group_id', 'representative_id']);
  mlAudit_(book, s.session_id, 'student', 'SUBMIT_REVIEW', fromGroup.group_id + '->' + toGroup.group_id, { stars: stars, receipt: receipt });
  SpreadsheetApp.flush();

  return {
    accepted: true,
    reviewId: reviewId,
    fromGroupId: fromGroup.group_id,
    toGroupId: toGroup.group_id,
    receipt: receipt,
    submittedAtServer: now
  };
}

/** Teacher remaps peer review assignments when some groups are absent/missing (no self-review). */
function mlRemapPeerAssignments_(book, data) {
  var s = mlResolveTeacherSession_(book, data.sessionId);
  if (mlEffectivePhase_(s) === 'ARCHIVED') fail_('SESSION_ARCHIVED');
  var grpTab = mlRoundTabName_(s, 'Groups');
  var groups = mlReadTab_(book, grpTab).map(mlHydrateGroup_);
  var validIds = groups.map(function (g) { return g.group_id; });

  var mapping = {};
  if (data.mapping && typeof data.mapping === 'object') {
    Object.keys(data.mapping).forEach(function (fromId) {
      var toId = data.mapping[fromId] ? String(data.mapping[fromId]).toUpperCase() : null;
      var f = String(fromId).toUpperCase();
      if (validIds.indexOf(f) < 0) fail_('INVALID_GROUP');
      if (toId !== null) {
        if (validIds.indexOf(toId) < 0 || toId === f) fail_('SELF_REVIEW_DENIED');
      }
      mapping[f] = toId;
    });
  } else if (Array.isArray(data.activeGroupIds)) {
    var activeIds = data.activeGroupIds.map(function (id) { return String(id).toUpperCase(); }).filter(function (id) { return validIds.indexOf(id) >= 0; });
    if (activeIds.length < 2) fail_('INVALID_GROUP');
    groups.forEach(function (g) { mapping[g.group_id] = null; });
    for (var i = 0; i < activeIds.length; i++) {
      mapping[activeIds[i]] = activeIds[(i + 1) % activeIds.length];
    }
  } else {
    fail_('INVALID_REQUEST');
  }

  groups.forEach(function (g) {
    if (Object.prototype.hasOwnProperty.call(mapping, g.group_id)) {
      g.target_group_id = mapping[g.group_id];
      g.updated_at = mlIso_();
      mlUpsertTabRow_(book, grpTab, ML_ROUND_HEADERS.groups, null, mlGroupToRow_(g), ['session_id', 'group_id', 'representative_student_id', 'target_group_id']);
    }
  });
  mlAudit_(book, s.session_id, 'teacher', 'REMAP_PEERS', s.tab_name, mapping);
  SpreadsheetApp.flush();
  return { mapping: mapping };
}

/** Teacher records real paper fallback for a group upload or a paper peer review (never fabricates). */
function mlRecordGroupPaperFallback_(book, data) {
  var s = mlResolveTeacherSession_(book, data.sessionId);
  if (mlEffectivePhase_(s) === 'ARCHIVED') fail_('SESSION_ARCHIVED');
  var kind = String(data.kind || 'upload');
  var now = mlNow_();

  if (kind === 'upload') {
    var groupId = mlCleanText_(data.groupId || '', 16).toUpperCase();
    var grpTab = mlRoundTabName_(s, 'Groups');
    var groups = mlReadTab_(book, grpTab).map(mlHydrateGroup_);
    var target = groups.filter(function (g) { return g.group_id === groupId; })[0];
    if (!target) fail_('INVALID_GROUP');
    if (target.upload_status === 'FINALIZED') fail_('GROUP_LOCKED');
    target.upload_status = 'PAPER_FALLBACK';
    target.source = 'paper';
    target.teacher_note = mlCleanText_(data.note || 'ส่งใบงานกระดาษจริง (ไม่ได้อัปโหลดภาพ)', 300);
    target.updated_at = mlIso_(now);
    mlUpsertTabRow_(book, grpTab, ML_ROUND_HEADERS.groups, null, mlGroupToRow_(target), ['session_id', 'group_id', 'representative_student_id', 'target_group_id']);
    mlAudit_(book, s.session_id, 'teacher', 'GROUP_PAPER_FALLBACK', groupId, target.teacher_note);
    SpreadsheetApp.flush();
    return { recorded: true, groupId: groupId, uploadStatus: target.upload_status };
  }

  if (kind === 'review') {
    var fromId = mlCleanText_(data.fromGroupId || '', 16).toUpperCase();
    var toId = mlCleanText_(data.toGroupId || '', 16).toUpperCase();
    if (!fromId || !toId || fromId === toId) fail_('SELF_REVIEW_DENIED');
    var stars = Number(data.stars);
    if (!Number.isInteger(stars) || stars < 1 || stars > 3) fail_('INVALID_REVIEW');
    var comment = mlCleanText_(data.comment || '', 300);
    if (comment.length < 3) fail_('INVALID_REVIEW');

    var revTab = mlRoundTabName_(s, 'Reviews');
    var existing = mlReadTab_(book, revTab).filter(function (r) {
      return String(r.status || 'SUBMITTED').trim().toUpperCase() === 'SUBMITTED'
        && String(r.from_group_id || '').trim().toUpperCase() === fromId
        && String(r.to_group_id || '').trim().toUpperCase() === toId;
    })[0];
    if (existing) fail_('DUPLICATE_REVIEW');

    var revId = Utilities.getUuid();
    mlAppendTabRow_(book, revTab, ML_ROUND_HEADERS.reviews, {
      review_id: revId,
      session_id: s.session_id,
      from_group_id: fromId,
      to_group_id: toId,
      stars: stars,
      comment: comment,
      representative_id: 'TEACHER_PAPER_ENTRY',
      submitted_at: now,
      receipt: 'PAPER-REV-' + mlShortId_(),
      submission_key: 'paper-' + revId,
      source: 'paper_verified',
      status: 'SUBMITTED',
      updated_at: mlIso_(now)
    }, ['review_id', 'session_id', 'from_group_id', 'to_group_id', 'representative_id']);
    mlAudit_(book, s.session_id, 'teacher', 'PAPER_REVIEW_RECORDED', fromId + '->' + toId, { stars: stars });
    SpreadsheetApp.flush();
    return { recorded: true, reviewId: revId };
  }

  fail_('INVALID_REQUEST');
}

/** Teacher deletes an erroneous or inappropriate peer review (soft-marks DELETED so fromGroup can revote cleanly). */
function mlTeacherDeleteReview_(book, data) {
  var s = mlResolveTeacherSession_(book, data.sessionId);
  if (mlEffectivePhase_(s) === 'ARCHIVED') fail_('SESSION_ARCHIVED');
  var reviewId = mlCleanText_(data.reviewId || '', 100);
  if (!reviewId) fail_('INVALID_REQUEST');

  var revTab = mlRoundTabName_(s, 'Reviews');
  var rows = mlReadTab_(book, revTab);
  var found = null;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].review_id) === reviewId) { found = rows[i]; break; }
  }
  if (!found) fail_('INVALID_REQUEST');

  if (String(found.status || '').toUpperCase() === 'DELETED') {
    return { deleted: true, idempotent: true, reviewId: reviewId, fromGroupId: String(found.from_group_id), toGroupId: String(found.to_group_id) };
  }

  found.status = 'DELETED';
  found.updated_at = mlIso_();
  mlUpsertTabRow_(book, revTab, ML_ROUND_HEADERS.reviews, null, found, ['review_id', 'session_id', 'from_group_id', 'to_group_id', 'representative_id']);
  mlAudit_(book, s.session_id, 'teacher', 'TEACHER_DELETE_REVIEW', String(found.from_group_id) + '->' + String(found.to_group_id), { reviewId: reviewId, stars: Number(found.stars) });
  SpreadsheetApp.flush();

  return {
    deleted: true,
    reviewId: reviewId,
    fromGroupId: String(found.from_group_id),
    toGroupId: String(found.to_group_id)
  };
}

/** Teacher clears a student's Precheck or Postcheck submission so the student can retake cleanly on a live session. */
function mlTeacherDeleteSubmission_(book, data) {
  var s = mlResolveTeacherSession_(book, data.sessionId);
  if (mlEffectivePhase_(s) === 'ARCHIVED') fail_('SESSION_ARCHIVED');
  var studentId = mlValidateStudentId_(data.studentId);
  var target = String(data.target || '').toLowerCase();
  if (target !== 'pre' && target !== 'post') fail_('INVALID_REQUEST');

  var respTab = mlRoundTabName_(s, 'Responses');
  var rows = mlReadTab_(book, respTab);
  var row = null;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].student_id) === studentId) { row = rows[i]; break; }
  }
  if (!row) fail_('INVALID_STUDENT');

  if (target === 'pre') {
    row.pre_item_version = '';
    row.pre_answers_json = '';
    row.pre_correct_q1 = '';
    row.pre_correct_q2 = '';
    row.pre_correct_q3 = '';
    row.pre_raw_score = '';
    row.predict_position_cm = '';
    row.predict_reason = '';
    row.pre_submitted_at = '';
    row.pre_receipt = '';
    row.pre_submission_key = '';
    row.pre_source = '';
  } else {
    row.post_item_version = '';
    row.post_answers_json = '';
    row.post_correct_q1 = '';
    row.post_correct_q2 = '';
    row.post_correct_q3 = '';
    row.post_correct_q4 = '';
    row.post_raw_score = '';
    row.self_assess = '';
    row.next_step = '';
    row.post_submitted_at = '';
    row.post_receipt = '';
    row.post_submission_key = '';
    row.post_source = '';
  }
  row.updated_at = mlIso_();

  mlUpsertTabRow_(book, respTab, ML_ROUND_HEADERS.responses, null, row, ['session_id', 'student_id', 'roster_first', 'roster_last', 'display_first', 'display_last', 'room']);
  mlAudit_(book, s.session_id, 'teacher', 'TEACHER_DELETE_SUBMISSION', studentId + ':' + target, {});
  SpreadsheetApp.flush();

  mlMarkQuizChange_();
  PropertiesService.getScriptProperties().deleteProperty(mlQuizKey_(s, target, studentId));
  return { deleted: true, studentId: studentId, target: target };
}

// ============================================================================
// PHASE 4 & 5 — PAIRED OUTCOMES, DASHBOARD, PROJECTOR, INTERVENTIONS & EXPORTS
// ============================================================================

/**
 * Paired outcomes on stable (session_id, student_id) ONLY for PRE-1<->POST-1, 2<->2, 3<->3.
 * Never compares PRE total (3) vs POST total (4). Returns null (UI: N/A) when denominator is 0.
 */
function mlComputePairedOutcomes_(respRows) {
  var itemPairs = [1, 2, 3].map(function (idx) {
    var preKey = 'pre_correct_q' + idx;
    var postKey = 'post_correct_q' + idx;
    var pairedN = 0, preOnlyN = 0, postOnlyN = 0, missingBothN = 0;
    var paperPreN = 0, paperPostN = 0;
    var t00 = 0, t01 = 0, t10 = 0, t11 = 0;

    respRows.forEach(function (r) {
      var preVal = mlParseNullableNum_(r[preKey]);
      var postVal = mlParseNullableNum_(r[postKey]);
      var hasPre = preVal === 0 || preVal === 1;
      var hasPost = postVal === 0 || postVal === 1;
      if (r.pre_source && String(r.pre_source).indexOf('paper') === 0) paperPreN++;
      if (r.post_source && String(r.post_source).indexOf('paper') === 0) paperPostN++;

      if (hasPre && hasPost) {
        pairedN++;
        if (preVal === 0 && postVal === 0) t00++;
        else if (preVal === 0 && postVal === 1) t01++;
        else if (preVal === 1 && postVal === 0) t10++;
        else if (preVal === 1 && postVal === 1) t11++;
      } else if (hasPre) {
        preOnlyN++;
      } else if (hasPost) {
        postOnlyN++;
      } else {
        missingBothN++;
      }
    });

    var beforeCorrect = t10 + t11;
    var afterCorrect = t01 + t11;
    var beforePct = pairedN > 0 ? mlRound1_(beforeCorrect / pairedN * 100) : null;
    var afterPct = pairedN > 0 ? mlRound1_(afterCorrect / pairedN * 100) : null;
    var changePp = pairedN > 0 ? mlRound1_(afterPct - beforePct) : null;

    return {
      pairId: 'Q' + idx,
      preId: 'PRE-' + idx,
      postId: 'POST-' + idx,
      pairedN: pairedN,
      preOnlyN: preOnlyN,
      postOnlyN: postOnlyN,
      missingBothN: missingBothN,
      paperPreN: paperPreN,
      paperPostN: paperPostN,
      beforeCorrect: beforeCorrect,
      afterCorrect: afterCorrect,
      beforePct: beforePct,
      afterPct: afterPct,
      changePp: changePp,
      transitions: { t00: t00, t01: t01, t10: t10, t11: t11, sumCheck: t00 + t01 + t10 + t11 }
    };
  });

  // Raw Pre (0–3) and Raw Post (0–4) reported strictly SEPARATELY
  var preRawVals = respRows.map(function (r) { return mlParseNullableNum_(r.pre_raw_score); }).filter(function (v) { return v !== null; });
  var postRawVals = respRows.map(function (r) { return mlParseNullableNum_(r.post_raw_score); }).filter(function (v) { return v !== null; });
  var post4Vals = respRows.map(function (r) { return mlParseNullableNum_(r.post_correct_q4); }).filter(function (v) { return v === 0 || v === 1; });

  var exitCounts = { INDEPENDENT: 0, PARTIAL: 0, NEED_HELP: 0 };
  var exitTotal = 0;
  respRows.forEach(function (r) {
    if (r.self_assess && Object.prototype.hasOwnProperty.call(exitCounts, String(r.self_assess))) {
      exitCounts[String(r.self_assess)]++;
      exitTotal++;
    }
  });

  function meanOrNull(arr) {
    if (!arr.length) return null;
    var sum = arr.reduce(function (a, b) { return a + b; }, 0);
    return mlRound1_(sum / arr.length);
  }

  return {
    pairedItems: itemPairs,
    rawPreSummary: { maxScore: 3, n: preRawVals.length, mean: meanOrNull(preRawVals) },
    rawPostSummary: { maxScore: 4, n: postRawVals.length, mean: meanOrNull(postRawVals) },
    post4Application: {
      questionId: 'POST-4',
      n: post4Vals.length,
      correct: post4Vals.filter(function (v) { return v === 1; }).length,
      correctPct: post4Vals.length ? mlRound1_(post4Vals.filter(function (v) { return v === 1; }).length / post4Vals.length * 100) : null
    },
    exitSelfAssess: {
      n: exitTotal,
      counts: exitCounts
    }
  };
}

/** Build canonical distribution counts for Pre Q1–Q3 or Post Q1–Q4 (never merges raw numbers from different seeds). */
function mlCanonicalDist_(respRows, prefix, itemIds) {
  var ansCol = prefix + '_answers_json';
  return itemIds.map(function (qid, idx) {
    var labelKey = qid.replace('-', '_');
    var labels = ML_CANONICAL_LABELS[labelKey] || {};
    var counts = {};
    Object.keys(labels).forEach(function (k) { counts[k] = 0; });
    var validN = 0;
    var correctN = 0;
    var corrCol = prefix + '_correct_q' + (idx + 1);

    respRows.forEach(function (r) {
      var parsed = mlParseJsonSafe_(r[ansCol], null);
      var canon = parsed && parsed.canonical && (parsed.autoFilled || []).indexOf(qid) < 0 ? parsed.canonical[qid] : null;
      if (canon) {
        validN++;
        counts[canon] = (counts[canon] || 0) + 1;
      }
      var corr = mlParseNullableNum_(r[corrCol]);
      if (corr === 1) correctN++;
    });

    var categories = Object.keys(counts).map(function (cid) {
      return {
        canonicalId: cid,
        label: labels[cid] || cid,
        count: counts[cid],
        pct: validN > 0 ? mlRound1_(counts[cid] / validN * 100) : null
      };
    });

    return {
      questionId: qid,
      denominator: validN,
      correctCount: correctN,
      correctPct: validN > 0 ? mlRound1_(correctN / validN * 100) : null,
      categories: categories
    };
  });
}

function mlPredictHistogram_(respRows) {
  var buckets = {};
  var n = 0;
  respRows.forEach(function (r) {
    if ((mlParseJsonSafe_(r.pre_answers_json, {}).autoFilled || []).indexOf('PREDICT-4') >= 0) return;
    var pos = mlParseNullableNum_(r.predict_position_cm);
    if (pos !== null) {
      n++;
      var key = String(pos);
      buckets[key] = (buckets[key] || 0) + 1;
    }
  });
  var bars = Object.keys(buckets)
    .map(function (k) { return { positionCm: Number(k), count: buckets[k], pct: n > 0 ? mlRound1_(buckets[k] / n * 100) : null }; })
    .sort(function (a, b) { return a.positionCm - b.positionCm; });
  return { n: n, bars: bars };
}

function mlComputeStarHighlights_(grpRows, revRows, presenterGroupId) {
  var submitted = (revRows || []).filter(function (r) {
    return String(r.status || 'SUBMITTED') === 'SUBMITTED';
  });
  var byGroup = grpRows.map(function (g) {
    var rec = submitted.filter(function (r) { return String(r.to_group_id) === g.group_id; });
    var total = rec.reduce(function (sum, r) { return sum + (Number(r.stars) || 0); }, 0);
    return {
      groupId: g.group_id,
      receivedReviewsCount: rec.length,
      receivedStarsTotal: total,
      avgStars: rec.length ? mlRound1_(total / rec.length) : null
    };
  });
  var maxStars = 0;
  byGroup.forEach(function (item) {
    if (item.receivedReviewsCount > 0 && item.receivedStarsTotal > maxStars) {
      maxStars = item.receivedStarsTotal;
    }
  });
  var topGroupIds = maxStars > 0
    ? byGroup.filter(function (item) { return item.receivedReviewsCount > 0 && item.receivedStarsTotal === maxStars; }).map(function (item) { return item.groupId; })
    : [];
  var validGroupIds = grpRows.map(function (g) { return g.group_id; });
  var cleanPresenter = presenterGroupId && validGroupIds.indexOf(String(presenterGroupId).toUpperCase()) >= 0
    ? String(presenterGroupId).toUpperCase()
    : null;
  var effectivePresenterGroupId = cleanPresenter || (topGroupIds.length === 1 ? topGroupIds[0] : null);
  return {
    totalReviewsSubmitted: submitted.length,
    maxStars: maxStars,
    topGroupIds: topGroupIds,
    isTie: topGroupIds.length > 1,
    presenterGroupId: cleanPresenter,
    effectivePresenterGroupId: effectivePresenterGroupId,
    byGroup: byGroup
  };
}

/** Teacher-only full dashboard for ONE selected round (never scans historical tabs). */
function mlDashboard_(book, data) {
  var s = mlResolveTeacherSession_(book, data && data.sessionId);
  var pending = mlFinishDueQuizzes_(book, s, false, false);
  var eff = mlEffectivePhase_(s);
  var respRows = mlReadTab_(book, mlRoundTabName_(s, 'Responses'));
  var grpRows = mlReadTab_(book, mlRoundTabName_(s, 'Groups')).map(mlHydrateGroup_);
  var revRows = mlReadTab_(book, mlRoundTabName_(s, 'Reviews'));

  var confirmedCount = respRows.filter(function (r) { return String(r.attendance_status) === 'PRESENT'; }).length;
  var preDigitalCount = respRows.filter(function (r) { return r.pre_receipt && String(r.pre_source || '').indexOf('digital') === 0; }).length;
  var prePaperCount = respRows.filter(function (r) { return r.pre_source && String(r.pre_source).indexOf('paper') === 0; }).length;
  var postDigitalCount = respRows.filter(function (r) { return r.post_receipt && String(r.post_source || '').indexOf('digital') === 0; }).length;
  var postPaperCount = respRows.filter(function (r) { return r.post_source && String(r.post_source).indexOf('paper') === 0; }).length;

  var preDist = mlCanonicalDist_(respRows, 'pre', ['PRE-1', 'PRE-2', 'PRE-3']);
  var postDist = mlCanonicalDist_(respRows, 'post', ['POST-1', 'POST-2', 'POST-3', 'POST-4']);
  var predictHist = mlPredictHistogram_(respRows);
  var paired = mlComputePairedOutcomes_(respRows);

  // Teacher-only per-student table
  var students = respRows.map(function (r) {
    return {
      studentId: String(r.student_id),
      rosterFirst: String(r.roster_first || ''),
      rosterLast: String(r.roster_last || ''),
      rosterNo: Number(r.roster_no),
      displayFirst: String(r.display_first || ''),
      displayLast: String(r.display_last || ''),
      displayNo: Number(r.display_no != null ? r.display_no : r.roster_no),
      discrepancy: mlParseJsonSafe_(r.display_discrepancy, null),
      attendanceStatus: String(r.attendance_status || 'ABSENT'),
      hasActiveClaim: Boolean(r.claim_hash && mlParseNullableNum_(r.claim_expires_at) > mlNow_()),
      claimResetCount: mlParseNullableNum_(r.claim_reset_count) || 0,
      preSubmittedAt: mlParseNullableNum_(r.pre_submitted_at),
      preReceipt: r.pre_receipt || null,
      preSource: r.pre_source || null,
      preAutoFilled: mlParseJsonSafe_(r.pre_answers_json, {}).autoFilled || [],
      preCorrect: [mlParseNullableNum_(r.pre_correct_q1), mlParseNullableNum_(r.pre_correct_q2), mlParseNullableNum_(r.pre_correct_q3)],
      preRawScore: mlParseNullableNum_(r.pre_raw_score),
      predictPositionCm: mlParseNullableNum_(r.predict_position_cm),
      predictReason: r.predict_reason || null,
      postSubmittedAt: mlParseNullableNum_(r.post_submitted_at),
      postReceipt: r.post_receipt || null,
      postSource: r.post_source || null,
      postAutoFilled: mlParseJsonSafe_(r.post_answers_json, {}).autoFilled || [],
      postCorrect: [mlParseNullableNum_(r.post_correct_q1), mlParseNullableNum_(r.post_correct_q2), mlParseNullableNum_(r.post_correct_q3), mlParseNullableNum_(r.post_correct_q4)],
      postRawScore: mlParseNullableNum_(r.post_raw_score),
      selfAssess: r.self_assess || null,
      nextStep: r.next_step || null,
      interventions: mlParseJsonSafe_(r.intervention_json, [])
    };
  });
  students.sort(function (a, b) { return a.rosterNo - b.rosterNo; });

  var reviews = revRows.map(function (r) {
    return {
      reviewId: String(r.review_id),
      fromGroupId: String(r.from_group_id),
      toGroupId: String(r.to_group_id),
      stars: Number(r.stars),
      comment: String(r.comment || ''),
      submittedAt: mlParseNullableNum_(r.submitted_at),
      source: String(r.source || 'digital'),
      status: String(r.status || 'SUBMITTED')
    };
  });

  var starHighlights = mlComputeStarHighlights_(grpRows, revRows, s.config.presenterGroupId);
  var groups = grpRows.map(function (g) {
    var received = reviews.filter(function (rv) { return rv.toGroupId === g.group_id && rv.status === 'SUBMITTED'; });
    var given = reviews.filter(function (rv) { return rv.fromGroupId === g.group_id && rv.status === 'SUBMITTED'; });
    var receivedStarsTotal = received.reduce(function (sum, rv) { return sum + (Number(rv.stars) || 0); }, 0);
    return {
      groupId: g.group_id,
      groupNo: g.group_no,
      representativeStudentId: g.representative_student_id,
      memberIds: g.member_ids,
      members: g.member_display_snapshot,
      targetGroupId: g.target_group_id,
      registrationStatus: g.registration_status,
      uploadStatus: g.upload_status,
      pagesUploaded: [Boolean(g.pre_revision_file_ids[0]), Boolean(g.pre_revision_file_ids[1])],
      pageMeta: g.pre_revision_meta,
      teacherEditUnlocked: mlIsGroupEditUnlocked_(s, g.group_id),
      revisionCount: g.revision_file_ids.length,
      uploadedAt: g.uploaded_at,
      receipt: g.receipt,
      source: g.source,
      teacherNote: g.teacher_note,
      givenReviewsCount: given.length,
      receivedReviewsCount: received.length,
      receivedStarsTotal: receivedStarsTotal,
      receivedReviews: received
    };
  });

  return {
    session: mlPublicSessionView_(s, true),
    counts: {
      rosterCount: respRows.length,
      presentCount: s.present_count,
      confirmedCount: confirmedCount,
      preInProgress: pending.pre,
      postInProgress: pending.post,
      preDigitalCount: preDigitalCount,
      preAutoCount: respRows.filter(function (r) { return /^digital_(timeout|archive)$/.test(r.pre_source); }).length,
      prePaperCount: prePaperCount,
      postDigitalCount: postDigitalCount,
      postAutoCount: respRows.filter(function (r) { return /^digital_(timeout|archive)$/.test(r.post_source); }).length,
      postPaperCount: postPaperCount,
      groupsRegistered: groups.filter(function (g) { return g.memberIds.length > 0; }).length,
      groupsFinalized: groups.filter(function (g) { return g.uploadStatus === 'FINALIZED' || g.uploadStatus === 'PAPER_FALLBACK'; }).length,
      reviewsSubmitted: reviews.filter(function (rv) { return rv.status === 'SUBMITTED'; }).length
    },
    preDistribution: preDist,
    postDistribution: postDist,
    predictHistogram: predictHist,
    predictSolutionSteps: mlPredictSolutionSteps_(s.predict_spec),
    pairedOutcomes: paired,
    starHighlights: starHighlights,
    students: students,
    groups: groups,
    reviews: reviews,
    canRevealPreAnswers: ['PREP', 'PRE_OPEN'].indexOf(eff) < 0,
    canRevealPostAnswers: ['OPEN_ALL', 'POST_CLOSED', 'ARCHIVED'].indexOf(eff) >= 0
  };
}

/**
 * Sanitized Classroom Projection endpoint — STRICTLY ZERO PII!
 * Never returns student_id, names, seat numbers, individual reasons, individual scores, or tokens.
 */
function mlProjection_(book, data) {
  var s = mlResolveTeacherSession_(book, data && data.sessionId);
  mlFinishDueQuizzes_(book, s, false, false);
  var eff = mlEffectivePhase_(s);
  var respRows = mlReadTab_(book, mlRoundTabName_(s, 'Responses'));
  var grpRows = mlReadTab_(book, mlRoundTabName_(s, 'Groups')).map(mlHydrateGroup_);
  var revRows = mlReadTab_(book, mlRoundTabName_(s, 'Reviews'));

  var canShowPreResults = ['PREP', 'PRE_OPEN'].indexOf(eff) < 0;
  var canShowPostResults = ['OPEN_ALL', 'POST_CLOSED', 'ARCHIVED'].indexOf(eff) >= 0 && Boolean(s.config.projectorPostAggregate);
  var revealStep = canShowPreResults ? Number(s.config.projectorRevealStep || 0) : 0;

  var fullSteps = canShowPreResults ? mlPredictSolutionSteps_(s.predict_spec) : [];
  var revealedSteps = revealStep > 0 ? fullSteps.slice(0, revealStep) : [];

  var starHighlights = mlComputeStarHighlights_(grpRows, revRows, s.config.presenterGroupId);
  var selectedGroup = null;
  if (s.config.projectorGroupId) {
    var gMatch = grpRows.filter(function (g) { return g.group_id === s.config.projectorGroupId; })[0];
    if (gMatch) {
      var gStarInfo = starHighlights.byGroup.filter(function (x) { return x.groupId === gMatch.group_id; })[0];
      selectedGroup = {
        groupId: gMatch.group_id,
        uploadStatus: gMatch.upload_status,
        hasPage1: Boolean(gMatch.pre_revision_file_ids[0]),
        hasPage2: Boolean(gMatch.pre_revision_file_ids[1]),
        receivedReviewsCount: gStarInfo ? gStarInfo.receivedReviewsCount : 0,
        receivedStarsTotal: gStarInfo ? gStarInfo.receivedStarsTotal : 0,
        maskHeader: s.config.projectorMaskHeader !== false
      };
    }
  }

  return {
    sanitized: true,
    session: {
      sessionId: s.session_id,
      roundNo: s.round_no,
      label: s.label,
      room: s.room,
      purpose: s.purpose,
      phase: eff,
      phaseDeadline: s.phase_deadline,
      timerPausedRemainingMs: s.config.timerPausedRemainingMs != null ? Number(s.config.timerPausedRemainingMs) : null,
      timerDurationMs: s.config.timerDurationMs != null ? Number(s.config.timerDurationMs) : null,
      serverNow: mlNow_(),
      rosterCount: respRows.length,
      presentCount: s.present_count,
      preDurationMs: s.pre_duration_ms,
      postDurationMs: s.post_duration_ms,
      projectorMode: s.config.projectorMode || 'STATUS',
      projectorRevealStep: revealStep,
      projectorPostAggregate: Boolean(s.config.projectorPostAggregate),
      projectorMaskHeader: s.config.projectorMaskHeader !== false,
      presenterGroupId: s.config.presenterGroupId || null,
      projectorWrenchReveal: Boolean(s.config.projectorWrenchReveal)
    },
    counts: {
      confirmedCount: respRows.filter(function (r) { return String(r.attendance_status) === 'PRESENT'; }).length,
      preSubmittedCount: respRows.filter(function (r) { return Boolean(r.pre_receipt); }).length,
      postSubmittedCount: respRows.filter(function (r) { return Boolean(r.post_receipt); }).length,
      groupsRegisteredCount: grpRows.filter(function (g) { return g.member_ids.length > 0; }).length,
      groupsUploadedCount: grpRows.filter(function (g) { return g.upload_status === 'FINALIZED' || g.upload_status === 'PAPER_FALLBACK'; }).length,
      groupCount: grpRows.length,
      reviewsSubmittedCount: revRows.filter(function (r) { return String(r.status || 'SUBMITTED').trim().toUpperCase() === 'SUBMITTED'; }).length
    },
    predictSpecPublic: mlPublicPredictSpec_(s.predict_spec),
    predictExpectedPosCm: revealStep >= 4 ? s.predict_spec.expectedPosCm : null,
    predictSolutionSteps: revealedSteps,
    predictHistogram: canShowPreResults ? mlPredictHistogram_(respRows) : null,
    preDistribution: canShowPreResults ? mlCanonicalDist_(respRows, 'pre', ['PRE-1', 'PRE-2', 'PRE-3']) : null,
    postDistribution: canShowPostResults ? mlCanonicalDist_(respRows, 'post', ['POST-1', 'POST-2', 'POST-3', 'POST-4']) : null,
    starHighlights: starHighlights,
    groupSummary: grpRows.map(function (g) {
      var stInfo = starHighlights.byGroup.filter(function (x) { return x.groupId === g.group_id; })[0];
      var givenCnt = revRows.filter(function (r) {
        return String(r.status || 'SUBMITTED') === 'SUBMITTED' && String(r.from_group_id || '').trim().toUpperCase() === g.group_id;
      }).length;
      return {
        groupId: g.group_id,
        memberCount: g.member_ids.length,
        targetGroupId: g.target_group_id,
        registrationStatus: g.registration_status,
        uploadStatus: g.upload_status,
        hasPage1: Boolean(g.pre_revision_file_ids[0]),
        hasPage2: Boolean(g.pre_revision_file_ids[1]),
        givenReviewsCount: givenCnt,
        receivedReviewsCount: stInfo ? stInfo.receivedReviewsCount : 0,
        receivedStarsTotal: stInfo ? stInfo.receivedStarsTotal : 0
      };
    }),
    selectedGroup: selectedGroup
  };
}

/** Teacher records student paper fallback (never fabricates scores unless actual answers verified). */
function mlRecordPaperFallback_(book, data) {
  var s = mlResolveTeacherSession_(book, data.sessionId);
  if (mlEffectivePhase_(s) === 'ARCHIVED') fail_('SESSION_ARCHIVED');
  var studentId = mlValidateStudentId_(data.studentId);
  var target = String(data.target || 'pre').toLowerCase();
  if (target !== 'pre' && target !== 'post') fail_('INVALID_REQUEST');

  var respTab = mlRoundTabName_(s, 'Responses');
  var rows = mlReadTab_(book, respTab);
  var row = null;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].student_id) === studentId) { row = rows[i]; break; }
  }
  if (!row) fail_('INVALID_STUDENT');

  var now = mlNow_();
  var rosterNo = Number(row.roster_no);
  var hasCanonicalAnswers = data.canonicalAnswers && typeof data.canonicalAnswers === 'object' && Object.keys(data.canonicalAnswers).length > 0;
  var verified = Boolean(data.verified);

  if (target === 'pre') {
    if (row.pre_receipt && String(row.pre_source || '').indexOf('digital') === 0) fail_('SUBMISSION_CONFLICT');
    if (hasCanonicalAnswers && verified) {
      var fullPre = mlGeneratePreQuiz_(s, studentId, rosterNo);
      var graded = mlGradePre_(fullPre, data.canonicalAnswers);
      row.pre_item_version = fullPre.version;
      row.pre_answers_json = JSON.stringify({ opaque: null, canonical: data.canonicalAnswers });
      row.pre_correct_q1 = graded.pre_correct_q1;
      row.pre_correct_q2 = graded.pre_correct_q2;
      row.pre_correct_q3 = graded.pre_correct_q3;
      row.pre_raw_score = graded.pre_raw_score;
      row.pre_source = 'paper_verified';
    } else {
      // Unscored paper receipt: keep scores strictly null (NEVER 0 or fabricated!)
      row.pre_source = 'paper_unscored';
    }
    if (data.predictPositionCm !== undefined && data.predictPositionCm !== '' && data.predictPositionCm !== null) {
      var pPos = Number(data.predictPositionCm);
      if (Number.isFinite(pPos) && pPos >= 0 && pPos <= 100) row.predict_position_cm = pPos;
    }
    if (data.predictReason !== undefined) row.predict_reason = mlCleanText_(data.predictReason, 300) || null;
    row.pre_submitted_at = now;
    row.pre_receipt = 'PAPER-PRE-' + mlShortId_();
    row.attendance_status = 'PRESENT';
  } else {
    if (row.post_receipt && String(row.post_source || '').indexOf('digital') === 0) fail_('SUBMISSION_CONFLICT');
    if (hasCanonicalAnswers && verified) {
      var fullPost = mlGeneratePostQuiz_(s, studentId, rosterNo);
      var gradedPost = mlGradePost_(fullPost, data.canonicalAnswers);
      row.post_item_version = fullPost.version;
      row.post_answers_json = JSON.stringify({ opaque: null, canonical: data.canonicalAnswers });
      row.post_correct_q1 = gradedPost.post_correct_q1;
      row.post_correct_q2 = gradedPost.post_correct_q2;
      row.post_correct_q3 = gradedPost.post_correct_q3;
      row.post_correct_q4 = gradedPost.post_correct_q4;
      row.post_raw_score = gradedPost.post_raw_score;
      row.post_source = 'paper_verified';
    } else {
      row.post_source = 'paper_unscored';
    }
    if (data.selfAssess) row.self_assess = mlCleanText_(data.selfAssess, 32);
    if (data.nextStep !== undefined) row.next_step = mlCleanText_(data.nextStep, 140) || null;
    row.post_submitted_at = now;
    row.post_receipt = 'PAPER-POST-' + mlShortId_();
    row.attendance_status = 'PRESENT';
  }

  row.updated_at = mlIso_(now);
  mlUpsertTabRow_(book, respTab, ML_ROUND_HEADERS.responses, null, row, ['session_id', 'student_id', 'roster_first', 'roster_last', 'display_first', 'display_last', 'room']);
  mlAudit_(book, s.session_id, 'teacher', 'RECORD_PAPER_FALLBACK', studentId + ':' + target, { verified: verified && hasCanonicalAnswers });
  SpreadsheetApp.flush();

  mlMarkQuizChange_();
  PropertiesService.getScriptProperties().deleteProperty(mlQuizKey_(s, target, studentId));
  return { recorded: true, studentId: studentId, target: target, source: target === 'pre' ? row.pre_source : row.post_source };
}

/** Teacher records individual misconception/support intervention evidence. */
function mlRecordIntervention_(book, data) {
  var s = mlResolveTeacherSession_(book, data.sessionId);
  var studentId = mlValidateStudentId_(data.studentId);
  var note = mlCleanText_(data.note || '', 300);
  var strategy = mlCleanText_(data.strategy || '', 200);
  var followUp = mlCleanText_(data.followUp || '', 200);
  if (!note) fail_('INVALID_REQUEST');

  var respTab = mlRoundTabName_(s, 'Responses');
  var rows = mlReadTab_(book, respTab);
  var row = null;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].student_id) === studentId) { row = rows[i]; break; }
  }
  if (!row) fail_('INVALID_STUDENT');

  var list = mlParseJsonSafe_(row.intervention_json, []);
  if (!Array.isArray(list)) list = [];
  list.push({
    id: Utilities.getUuid(),
    note: note,
    strategy: strategy,
    followUp: followUp,
    recordedAt: mlIso_()
  });
  row.intervention_json = JSON.stringify(list);
  row.updated_at = mlIso_();

  mlUpsertTabRow_(book, respTab, ML_ROUND_HEADERS.responses, null, row, ['session_id', 'student_id', 'roster_first', 'roster_last', 'display_first', 'display_last', 'room']);
  mlAudit_(book, s.session_id, 'teacher', 'RECORD_INTERVENTION', studentId, { count: list.length });
  SpreadsheetApp.flush();

  return { recorded: true, studentId: studentId, interventions: list };
}

/** Convert array of objects to RFC-4180 UTF-8 CSV with spreadsheet formula-injection protection. */
function mlToCsv_(headers, rows) {
  var lines = [headers.map(mlCsvCell_).join(',')];
  rows.forEach(function (r) {
    lines.push(headers.map(function (h) {
      return mlCsvCell_(Object.prototype.hasOwnProperty.call(r, h) ? r[h] : '');
    }).join(','));
  });
  return '\uFEFF' + lines.join('\r\n');
}

/**
 * Teacher-only export for ONE selected round (active or archived).
 * Produces BOTH Private Raw and Anonymized Summary packages (JSON + UTF-8 CSV).
 */
function mlExportRound_(book, data) {
  var s = mlResolveTeacherSession_(book, data && data.sessionId);
  var dash = mlDashboard_(book, { sessionId: s.session_id });
  var generatedAt = mlIso_();

  var manifest = {
    schemaVersion: ML_SCHEMA_VERSION,
    exportType: 'SELECTED_ROUND_ONLY',
    sessionId: s.session_id,
    roundNo: s.round_no,
    tabName: s.tab_name,
    label: s.label,
    room: s.room,
    purpose: s.purpose,
    phase: dash.session.phase,
    contentVersion: s.content_version,
    seed: s.seed,
    predictSpec: s.predict_spec,
    rosterSnapshotVersion: s.roster_snapshot_version,
    counts: dash.counts,
    timestamps: {
      createdAt: s.created_at,
      archivedAt: s.archived_at,
      generatedAt: generatedAt
    }
  };

  // Private Raw CSV (teacher-only, includes student_id, roster & display fields, answers, scores, interventions)
  var rawHeaders = [
    'session_id', 'round_no', 'room', 'purpose', 'student_id',
    'roster_no', 'roster_first', 'roster_last',
    'display_no', 'display_first', 'display_last', 'display_discrepancy',
    'attendance_status', 'pre_source', 'pre_q1', 'pre_q2', 'pre_q3', 'pre_raw_score', 'pre_submitted_at', 'pre_receipt',
    'predict_position_cm', 'predict_reason',
    'post_source', 'post_q1', 'post_q2', 'post_q3', 'post_q4', 'post_raw_score', 'post_submitted_at', 'post_receipt',
    'self_assess', 'next_step', 'interventions_count', 'pre_auto_filled', 'post_auto_filled'
  ];
  var rawRows = dash.students.map(function (st) {
    return {
      session_id: s.session_id,
      round_no: s.round_no,
      room: s.room,
      purpose: s.purpose,
      student_id: st.studentId,
      roster_no: st.rosterNo,
      roster_first: st.rosterFirst,
      roster_last: st.rosterLast,
      display_no: st.displayNo,
      display_first: st.displayFirst,
      display_last: st.displayLast,
      display_discrepancy: st.discrepancy ? JSON.stringify(st.discrepancy) : '',
      attendance_status: st.attendanceStatus,
      pre_source: st.preSource || '',
      pre_auto_filled: st.preAutoFilled.join(' '),
      pre_q1: st.preCorrect[0] !== null ? st.preCorrect[0] : '',
      pre_q2: st.preCorrect[1] !== null ? st.preCorrect[1] : '',
      pre_q3: st.preCorrect[2] !== null ? st.preCorrect[2] : '',
      pre_raw_score: st.preRawScore !== null ? st.preRawScore : '',
      pre_submitted_at: st.preSubmittedAt ? mlIso_(st.preSubmittedAt) : '',
      pre_receipt: st.preReceipt || '',
      predict_position_cm: st.predictPositionCm !== null ? st.predictPositionCm : '',
      predict_reason: st.predictReason || '',
      post_source: st.postSource || '',
      post_auto_filled: st.postAutoFilled.join(' '),
      post_q1: st.postCorrect[0] !== null ? st.postCorrect[0] : '',
      post_q2: st.postCorrect[1] !== null ? st.postCorrect[1] : '',
      post_q3: st.postCorrect[2] !== null ? st.postCorrect[2] : '',
      post_q4: st.postCorrect[3] !== null ? st.postCorrect[3] : '',
      post_raw_score: st.postRawScore !== null ? st.postRawScore : '',
      post_submitted_at: st.postSubmittedAt ? mlIso_(st.postSubmittedAt) : '',
      post_receipt: st.postReceipt || '',
      self_assess: st.selfAssess || '',
      next_step: st.nextStep || '',
      interventions_count: (st.interventions || []).length
    };
  });
  var privateRawCsv = mlToCsv_(rawHeaders, rawRows);

  // Anonymized Summary JSON & CSV — strictly ZERO student_id, names, or seat numbers!
  var anonPairedHeaders = ['pair_id', 'pre_id', 'post_id', 'paired_n', 'pre_only_n', 'post_only_n', 'missing_both_n', 'paper_pre_n', 'paper_post_n', 'before_correct', 'after_correct', 'before_pct', 'after_pct', 'change_pp', 't00', 't01', 't10', 't11'];
  var anonPairedRows = dash.pairedOutcomes.pairedItems.map(function (p) {
    return {
      pair_id: p.pairId,
      pre_id: p.preId,
      post_id: p.postId,
      paired_n: p.pairedN,
      pre_only_n: p.preOnlyN,
      post_only_n: p.postOnlyN,
      missing_both_n: p.missingBothN,
      paper_pre_n: p.paperPreN,
      paper_post_n: p.paperPostN,
      before_correct: p.beforeCorrect,
      after_correct: p.afterCorrect,
      before_pct: p.beforePct !== null ? p.beforePct : 'N/A',
      after_pct: p.afterPct !== null ? p.afterPct : 'N/A',
      change_pp: p.changePp !== null ? p.changePp : 'N/A',
      t00: p.transitions.t00,
      t01: p.transitions.t01,
      t10: p.transitions.t10,
      t11: p.transitions.t11
    };
  });
  var anonymizedSummaryCsv = mlToCsv_(anonPairedHeaders, anonPairedRows);

  var anonymizedSummaryJson = {
    manifest: manifest,
    preDistribution: dash.preDistribution,
    predictHistogram: dash.predictHistogram,
    postDistribution: dash.postDistribution,
    pairedOutcomes: dash.pairedOutcomes,
    groupsSummary: dash.groups.map(function (g) {
      return {
        groupId: g.groupId,
        memberCount: g.memberIds.length,
        registrationStatus: g.registrationStatus,
        uploadStatus: g.uploadStatus,
        source: g.source,
        receivedReviewsCount: g.receivedReviewsCount
      };
    }),
    reviewsAnonymized: dash.reviews.map(function (r) {
      return {
        fromGroupId: r.fromGroupId,
        toGroupId: r.toGroupId,
        stars: r.stars,
        comment: r.comment,
        source: r.source
      };
    }),
    exitReflectionsAnonymized: dash.students
      .filter(function (st) { return st.selfAssess || st.nextStep; })
      .map(function (st) { return { selfAssess: st.selfAssess, nextStep: st.nextStep }; }),
    interventionsCount: dash.students.reduce(function (sum, st) { return sum + (st.interventions || []).length; }, 0)
  };

  var privateRawJson = {
    manifest: manifest,
    students: dash.students,
    groups: dash.groups,
    reviews: dash.reviews,
    pairedOutcomes: dash.pairedOutcomes
  };

  // Optional save to restricted Drive export subfolder (never public)
  var driveFiles = [];
  if (data && data.saveToDrive) {
    var root = mlDriveRoot_();
    var expIt = root.getFoldersByName('Exports');
    var expFolder = expIt.hasNext() ? expIt.next() : root.createFolder('Exports');
    var stamp = s.tab_name + '_' + mlRoomSafe_(s.room) + '_' + Date.now();
    var fRawCsv = expFolder.createFile('MomentLab_RAW_' + stamp + '.csv', privateRawCsv, MimeType.CSV);
    var fAnonJson = expFolder.createFile('MomentLab_ANON_' + stamp + '.json', JSON.stringify(anonymizedSummaryJson, null, 2), MimeType.PLAIN_TEXT);
    var fAnonCsv = expFolder.createFile('MomentLab_ANON_PAIRED_' + stamp + '.csv', anonymizedSummaryCsv, MimeType.CSV);
    driveFiles = [
      { kind: 'private_raw_csv', fileName: fRawCsv.getName(), url: fRawCsv.getUrl() },
      { kind: 'anonymized_summary_json', fileName: fAnonJson.getName(), url: fAnonJson.getUrl() },
      { kind: 'anonymized_paired_csv', fileName: fAnonCsv.getName(), url: fAnonCsv.getUrl() }
    ];
  }

  mlAudit_(book, s.session_id, 'teacher', 'EXPORT_ROUND', s.tab_name, { saveToDrive: Boolean(data && data.saveToDrive) });
  SpreadsheetApp.flush();

  return {
    manifest: manifest,
    privateRawCsv: privateRawCsv,
    privateRawJson: privateRawJson,
    anonymizedSummaryCsv: anonymizedSummaryCsv,
    anonymizedSummaryJson: anonymizedSummaryJson,
    driveFiles: driveFiles
  };
}
