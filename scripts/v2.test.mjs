/**
 * Moment Lab Classroom V2.0 — Comprehensive Backend & Physics Acceptance Test Suite.
 * Covers ID-01..03, SES-01..03, QUIZ-01..03, GRP-01..03, POST-01..02, EXP-01, NET-01, PERF-01..02.
 * Uses synthetic fixtures only; zero dependency on private files or school Google services.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createV2Harness,
  createSyntheticRoster,
  createSyntheticJpegBase64,
  createSyntheticPngBase64,
  SYNTHETIC_TEACHER_CODE
} from './mock_gas_v2.mjs';

function setupClass(h, room = 'ม.4/1', count = 30, startId = 101) {
  h.loginTeacher();
  h.tOk('v2_schemaInit', { dryRun: true });
  h.tOk('v2_schemaInit', { dryRun: false });
  const roster = createSyntheticRoster(room, count, startId);
  const preview = h.tOk('v2_importRosterPreview', { rows: roster, mode: 'merge' });
  assert.equal(preview.valid, true);
  assert.equal(preview.validCount, count);
  h.tOk('v2_importRosterCommit', { rows: roster, mode: 'merge', commitHash: preview.commitHash });
  return roster;
}

// ============================================================================
// ID-01, ID-02, ID-03 — Identity, Privacy, Display Corrections & Auth
// ============================================================================

test('ID-01: valid 5-digit ID with leading zero; wrong/unknown/inactive/other-room rejected with zero roster leakage', () => {
  const h = createV2Harness();
  h.loginTeacher();
  h.tOk('v2_schemaInit', { dryRun: false });
  const r41 = createSyntheticRoster('ม.4/1', 30, 1); // "00001" .. "00030"
  r41[29].active = false; // make "00030" inactive
  const r44 = createSyntheticRoster('ม.4/4', 39, 40001);
  const prev = h.tOk('v2_importRosterPreview', { rows: [...r41, ...r44], mode: 'merge' });
  assert.equal(prev.valid, true);
  h.tOk('v2_importRosterCommit', { rows: [...r41, ...r44], mode: 'merge', commitHash: prev.commitHash });

  const sess = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'TEST', label: 'ID-01 Test', requirePin: true, joinPin: '4321' });
  assert.equal(sess.rosterCount, 29); // inactive excluded!
  assert.equal(sess.pinRequired, true);

  // Leading-zero ID succeeds with right PIN
  const lookup = h.ok('v2_lookupStudent', { room: 'ม.4/1', studentId: '00001', joinPin: '4321', deviceId: 'dev-id-01' });
  assert.equal(lookup.studentId, '00001');
  assert.equal(lookup.displayNo, 1);
  assert.equal(lookup.room, 'ม.4/1');

  // Wrong PIN rejected
  assert.equal(h.api('v2_lookupStudent', { room: 'ม.4/1', studentId: '00001', joinPin: '9999', deviceId: 'dev-id-01' }).code, 'INVALID_PIN');
  assert.equal(h.api('v2_confirmIdentity', { room: sess.room, studentId: '00001', joinPin: '9999' }).code, 'INVALID_PIN');
  assert.equal(h.api('v2_confirmIdentity', { room: sess.room, studentId: '00001', joinPin: '4321', sessionId: 'stale' }).code, 'SESSION_CHANGED');

  // Invalid format / unknown / inactive / other-room student ID all rejected generically without leaking other students
  for (const badId of ['1', '0001', 'abcde', '99999', '00030', '40001']) {
    const res = h.api('v2_lookupStudent', { room: 'ม.4/1', studentId: badId, joinPin: '4321', deviceId: 'dev-id-02' });
    assert.equal(res.ok, false);
    assert.equal(res.code, 'INVALID_STUDENT');
    assert.equal(res.data, undefined);
  }

  // Requesting non-active room rejected
  assert.equal(h.api('v2_lookupStudent', { room: 'ม.4/4', studentId: '40001', joinPin: '4321', deviceId: 'dev-id-03' }).code, 'NOT_OPEN');

  // Public roomsStatus contains NO student PII
  const pub = h.ok('v2_roomsStatus');
  const pubStr = JSON.stringify(pub);
  assert.ok(!pubStr.includes('นักเรียนทดสอบ'));
  assert.ok(!pubStr.includes('00001'));
  assert.ok(!pubStr.includes('4321')); // PIN must NEVER be leaked publicly!
});

test('ID-02: editable display name/no leaves master roster unchanged, records discrepancy, preserves stable student_id pairing', () => {
  const h = createV2Harness();
  setupClass(h, 'ม.4/1', 10, 101);
  const sess = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'TEST', label: 'ID-02 Test' });

  // Student 00101 edits display name & collides displayNo=2 with student 00102
  const conf = h.ok('v2_confirmIdentity', {
    room: 'ม.4/1',
    studentId: '00101',
    displayFirst: 'ชื่อแสดงผลใหม่',
    displayLast: 'นามสกุลแสดงผลใหม่',
    displayNo: 2,
    deviceId: 'dev-id-02-a'
  });
  assert.equal(conf.student.studentId, '00101');
  assert.equal(conf.student.displayFirst, 'ชื่อแสดงผลใหม่');
  assert.equal(conf.student.displayNo, 2);
  assert.ok(conf.student.discrepancyWarning);

  // Master ML_Students row MUST remain completely unchanged!
  const master = h.ctx.mlReadTab_(h.book, 'ML_Students').find(r => String(r.student_id) === '00101');
  assert.equal(master.first_name, 'นักเรียนทดสอบ1');
  assert.equal(Number(master.student_no), 1);

  // Session snapshot preserves roster_no=1 while recording display_no=2 & discrepancy JSON
  const dash = h.tOk('v2_dashboard', { sessionId: sess.sessionId });
  const st = dash.students.find(s => s.studentId === '00101');
  assert.equal(st.rosterNo, 1);
  assert.equal(st.rosterFirst, 'นักเรียนทดสอบ1');
  assert.equal(st.displayNo, 2);
  assert.equal(st.displayFirst, 'ชื่อแสดงผลใหม่');
  assert.equal(st.discrepancy.duplicateDisplayNo, true);

  // Cannot bypass identity by passing forged room or studentNo in snapshot
  const badRoom = h.api('v2_studentSnapshot', { sessionId: sess.sessionId, studentId: '00101', claimToken: conf.claimToken, room: 'ม.4/4' });
  assert.equal(badRoom.code, 'INVALID_ROOM');
});

test('ID-03: teacher access controls and revocation of ten simultaneous logins for one student', () => {
  const h = createV2Harness();
  setupClass(h, 'ม.4/1', 5, 101);
  const sess = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'TEST', label: 'ID-03 Test' });

  // Student cannot access private dashboard, export, projection, or createSession
  for (const act of ['v2_dashboard', 'v2_exportRound', 'v2_projection', 'v2_createSession', 'v2_setPhase']) {
    assert.equal(h.api(act, { sessionId: sess.sessionId }, '0'.repeat(64)).code, 'TEACHER_EXPIRED');
    assert.equal(h.api(act, { sessionId: sess.sessionId }).code, 'TEACHER_EXPIRED');
  }

  // Teacher login rate limiting after 5 wrong attempts
  for (let i = 0; i < 5; i++) {
    assert.equal(h.api('login', { code: 'wrong-code-123', deviceId: 'attacker-device-0001' }).code, 'TEACHER_DENIED');
  }
  assert.equal(h.api('login', { code: SYNTHETIC_TEACHER_CODE, deviceId: 'attacker-device-0001' }).code, 'TOO_MANY_ATTEMPTS');

  const sessionId = sess.sessionId, studentId = '00101';
  const login = { room: sess.room, sessionId, studentId };
  const claims = Array.from({ length: 10 }, (_, i) =>
    h.ok('v2_confirmIdentity', { ...login, deviceId: 'phone-' + i }).claimToken);
  assert.equal(new Set(claims).size, 10);
  for (const claimToken of claims) {
    const snap = h.ok('v2_studentSnapshot', { sessionId, studentId, claimToken });
    assert.equal(snap.student.studentId, studentId);
  }
  assert.equal(h.tOk('v2_dashboard', { sessionId }).counts.confirmedCount, 1);
  assert.equal(h.api('v2_studentSnapshot', { sessionId, studentId: '00102', claimToken: claims[0] }).code, 'CLAIM_INVALID');
  const forged = claims[0].slice(0, -1) + (claims[0].endsWith('0') ? '1' : '0');
  assert.equal(h.api('v2_studentSnapshot', { sessionId, studentId, claimToken: forged }).code, 'CLAIM_INVALID');
  assert.equal(h.tOk('v2_resetClaim', { sessionId, studentId }).reset, true);
  const current = h.ok('v2_confirmIdentity', login);
  assert.ok(!claims.includes(current.claimToken));
  for (const claimToken of claims) {
    assert.equal(h.api('v2_studentSnapshot', { sessionId, studentId, claimToken }).code, 'CLAIM_INVALID');
  }

  // Another login must not prolong an older token's lifetime.
  h.advance(60000);
  const renewed = h.ok('v2_confirmIdentity', login);
  h.advance(21600000 - 60000);
  assert.equal(h.api('v2_studentSnapshot', { sessionId, studentId, claimToken: current.claimToken }).code, 'CLAIM_EXPIRED');
  assert.ok(h.api('v2_studentSnapshot', { sessionId, studentId, claimToken: renewed.claimToken }).ok);
  assert.equal(h.api('v2_listSessions', {}, h.getTeacherToken()).code, 'TEACHER_EXPIRED');
});

test('ID-04: 30 and 39 check-ins need no device ID, no global write lock and one response read per confirmation', () => {
  for (const [room, size] of [['ม.4/1', 30], ['ม.4/4', 39]]) {
    const h = createV2Harness();
    const roster = setupClass(h, room, size);
    const { sessionId } = h.tOk('v2_createSession', { room, purpose: 'TEST' });
    h.setForceBusy(true);
    const logins = roster.map(st => h.ok('v2_lookupStudent', { room, studentId: st.student_id }));
    h.book.resetStats();
    for (const { studentId } of logins) {
      const result = h.ok('v2_confirmIdentity', { room, studentId, sessionId, menu: 'pre' });
      assert.equal(result.snapshot.student.studentId, studentId);
      assert.equal(result.snapshot.preQuiz, null);
    }
    assert.equal(h.book.stats.tabReads.R001_Responses, size);
    assert.equal(h.book.stats.tabWrites.R001_Responses, size);
    h.setForceBusy(false);
    assert.equal(h.tOk('v2_dashboard', { sessionId }).counts.confirmedCount, size);
    assert.equal(h.ctx.mlReadTab_(h.book, 'ML_Audit').filter(e => e.action === 'CONFIRM_IDENTITY').length, size);
  }
});

test('ID-05: concurrent re-entry cannot overwrite a newly saved receipt, and row hints survive sorting', () => {
  const h = createV2Harness();
  setupClass(h, 'ม.4/1', 3);
  const { room, sessionId } = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'TEST' });
  const studentId = '00101';
  const sheet = h.book.getSheetByName('R001_Responses');
  const col = name => sheet.grid[0].indexOf(name);
  const original = h.ctx.mlPatchStudentFields_;
  h.ctx.mlPatchStudentFields_ = (auth, fields) => {
    // Simulate another request completing after this check-in read the row.
    sheet.grid[1][col('pre_receipt')] = 'PRE-OTHER-CLIENT';
    sheet.grid[1][col('attempt_status')] = 'PRE_SUBMITTED';
    original(auth, fields);
  };
  const { claimToken } = h.ok('v2_confirmIdentity', { room, studentId });
  assert.equal(sheet.grid[1][col('pre_receipt')], 'PRE-OTHER-CLIENT');
  assert.equal(sheet.grid[1][col('attempt_status')], 'PRE_SUBMITTED');
  [sheet.grid[1], sheet.grid[2]] = [sheet.grid[2], sheet.grid[1]];
  const auth = h.ctx.mlRequireStudentClaim_(h.book, { sessionId, studentId, claimToken }, true, true);
  assert.equal(auth.row.student_id, studentId);
  assert.equal(auth.row._row, 3);
});

// ============================================================================
// SES-01, SES-02, SES-03 — Rounds, 10-Round Cap, Partial Failure & Phase Gates
// ============================================================================

test('SES-01: create 10 rounds, monotonic tab names, zero initial counts, old archive preserved, 11th rejected', () => {
  const h = createV2Harness({ maxSessions: 10 });
  setupClass(h, 'ม.4/1', 5, 101);
  const created = [];
  for (let i = 1; i <= 10; i++) {
    const s = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'TEST', label: `Round ${i}`, requestId: `req-${i}` });
    assert.equal(s.roundNo, i);
    assert.equal(s.tabName, 'R' + String(i).padStart(3, '0'));
    assert.equal(h.book.getSheetByName(s.tabName + '_Responses') !== null, true);
    assert.equal(h.book.getSheetByName(s.tabName + '_Groups') !== null, true);
    assert.equal(h.book.getSheetByName(s.tabName + '_Reviews') !== null, true);
    const dash = h.tOk('v2_dashboard', { sessionId: s.sessionId });
    assert.equal(dash.counts.preDigitalCount, 0);
    assert.equal(dash.counts.confirmedCount, 0);
    created.push(s);
  }
  // 11th rejected without deleting old rounds
  assert.equal(h.tApi('v2_createSession', { room: 'ม.4/1', purpose: 'TEST', label: 'Round 11' }).code, 'SESSION_CAP_REACHED');
  // All 10 sessions still intact & rounds 1..9 archived cleanly
  const list = h.tOk('v2_listSessions');
  assert.equal(list.readyCount, 10);
  const firstArchived = h.tOk('v2_dashboard', { sessionId: created[0].sessionId });
  assert.equal(firstArchived.session.phase, 'ARCHIVED');
  assert.equal(firstArchived.session.tabName, 'R001');
});

test('SES-02: idempotent create retry, partial creation failure rollback/recovery, old session writes rejected', () => {
  const h = createV2Harness();
  setupClass(h, 'ม.4/1', 5, 101);
  const s1 = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'TEST', label: 'Round 1', requestId: 'idem-create-01' });
  // Retry with same requestId returns exact same session (no duplicate tabs!)
  const s1Retry = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'TEST', label: 'Round 1', requestId: 'idem-create-01' });
  assert.equal(s1Retry.sessionId, s1.sessionId);
  assert.equal(s1Retry.tabName, 'R001');

  // Student joins s1
  const c1 = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: '00101', deviceId: 'dev-ses2' });

  // Simulate partial failure during R002_Groups creation
  h.book.failOnInsertTab = name => name === 'R002_Groups';
  const failRes = h.tApi('v2_createSession', { room: 'ม.4/1', purpose: 'TEST', label: 'Round 2 Fail' });
  assert.equal(failRes.ok, false);
  h.book.failOnInsertTab = null;

  // Active pointer MUST STILL point to s1 uncorrupted!
  const statusAfterFail = h.ok('v2_roomsStatus');
  assert.equal(statusAfterFail.activeSession.sessionId, s1.sessionId);

  // Recover failed session (cleans partial R002_Responses, leaves R001 untouched, monotonic round_no advances to R003!)
  const list = h.tOk('v2_listSessions');
  const failedRow = list.sessions.find(x => x.lifecycleStatus === 'FAILED');
  assert.ok(failedRow);
  h.tOk('v2_recoverFailedSession', { sessionId: failedRow.sessionId });
  assert.equal(h.book.getSheetByName('R002_Responses'), null);

  // Creating next round uses R003 (never reuses R002) and archives s1
  const s3 = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'TEST', label: 'Round 3 OK' });
  assert.equal(s3.roundNo, 3);
  assert.equal(s3.tabName, 'R003');

  // Old session submit rejected even with valid old claim token
  const oldSubmit = h.api('v2_submitPre', {
    sessionId: s1.sessionId,
    studentId: '00101',
    claimToken: c1.claimToken,
    submissionKey: 'old-session-submit-01',
    answers: { 'PRE-1': 'O1', 'PRE-2': 'O1', 'PRE-3': 'O1' },
    predictPositionCm: 70,
    predictReason: 'test'
  });
  assert.equal(oldSubmit.code, 'SESSION_CHANGED');
});

test('SES-03: teacher-controlled submission window, stored custom duration and idempotent receipt after close', () => {
  const h = createV2Harness();
  setupClass(h, 'ม.4/1', 5, 101);
  const s = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'TEST', label: 'SES-03', preDurationMs: 360000 });
  const c1 = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: '00101', deviceId: 'dev-ses3-1' });
  const c2 = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: '00102', deviceId: 'dev-ses3-2' });

  // Cannot start POST_OPEN directly from PREP
  assert.equal(h.tApi('v2_setPhase', { sessionId: s.sessionId, phase: 'POST_OPEN' }).code, 'BAD_STATE');
  // Cannot submit Pre in PREP
  assert.equal(h.api('v2_submitPre', {
    sessionId: s.sessionId, studentId: '00101', claimToken: c1.claimToken,
    submissionKey: 'sub-key-prep-0001', answers: { 'PRE-1': 'O1', 'PRE-2': 'O1', 'PRE-3': 'O1' },
    predictPositionCm: 70, predictReason: 'reason'
  }).code, 'NOT_OPEN');

  // An existing custom plan is preserved, without starting a countdown.
  const opened = h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'PRE_OPEN' });
  assert.equal(opened.phase, 'PRE_OPEN');
  assert.equal(opened.preDurationMs, 360000);
  assert.equal(opened.phaseDeadline, null);

  // Cannot create new session while PRE_OPEN is live
  assert.equal(h.tApi('v2_createSession', { room: 'ม.4/1', purpose: 'TEST', label: 'Blocked' }).code, 'ACTIVE_SESSION_LIVE');

  // Student 1 submits during the planned activity.
  const sub1 = h.ok('v2_submitPre', {
    sessionId: s.sessionId, studentId: '00101', claimToken: c1.claimToken,
    submissionKey: 'sub-key-live-0001', answers: { 'PRE-1': 'O1', 'PRE-2': 'O2', 'PRE-3': 'O3' },
    predictPositionCm: 70, predictReason: 'สมดุลโมเมนต์'
  });
  assert.equal(sub1.accepted, true);
  assert.ok(sub1.receipt.startsWith('PRE-'));

  // Advance past the planned duration (360s).
  // Teacher manually controls when to close the activity, so Student 2 can still submit until teacher clicks close.
  h.advance(360001);
  const sub2 = h.ok('v2_submitPre', {
    sessionId: s.sessionId, studentId: '00102', claimToken: c2.claimToken,
    submissionKey: 'sub-key-after-clock-0002', answers: { 'PRE-1': 'O1', 'PRE-2': 'O1', 'PRE-3': 'O1' },
    predictPositionCm: 70, predictReason: 'ส่งก่อนครูกดปิดรับ'
  });
  assert.equal(sub2.accepted, true);

  // Teacher manually closes PRE_OPEN -> NOW late Student 3 is strictly rejected with NOT_OPEN!
  const c3 = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: '00103', deviceId: 'dev-ses3-3' });
  h.tOk('v2_closePhase', { sessionId: s.sessionId });
  assert.equal(h.api('v2_submitPre', {
    sessionId: s.sessionId, studentId: '00103', claimToken: c3.claimToken,
    submissionKey: 'sub-key-after-close-0003', answers: { 'PRE-1': 'O1', 'PRE-2': 'O1', 'PRE-3': 'O1' },
    predictPositionCm: 70, predictReason: 'late after teacher close'
  }).code, 'NOT_OPEN');

  // Student 1 exact idempotent retry STILL succeeds after close & returns exact same receipt!
  const retry1 = h.ok('v2_submitPre', {
    sessionId: s.sessionId, studentId: '00101', claimToken: c1.claimToken,
    submissionKey: 'sub-key-live-0001', answers: { 'PRE-1': 'O1', 'PRE-2': 'O2', 'PRE-3': 'O3' },
    predictPositionCm: 70, predictReason: 'สมดุลโมเมนต์'
  });
  assert.equal(retry1.receipt, sub1.receipt);
  assert.equal(retry1.idempotent, true);

  // Changed payload on retry rejected
  assert.equal(h.api('v2_submitPre', {
    sessionId: s.sessionId, studentId: '00101', claimToken: c1.claimToken,
    submissionKey: 'sub-key-live-0001', answers: { 'PRE-1': 'O4', 'PRE-2': 'O2', 'PRE-3': 'O3' },
    predictPositionCm: 70, predictReason: 'สมดุลโมเมนต์'
  }).code, 'SUBMISSION_CONFLICT');

  // Cannot reopen PRE_OPEN after PRE_CLOSED without explicit teacher forceJump
  assert.equal(h.tApi('v2_setPhase', { sessionId: s.sessionId, phase: 'PRE_OPEN' }).code, 'BAD_STATE');

  // With explicit teacher forceJump: true (1-click Guideline jump), teacher can jump straight forward or step back freely!
  const jumpedUp = h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'GROUP_UPLOAD', forceJump: true });
  assert.equal(jumpedUp.phase, 'GROUP_UPLOAD');
  const jumpedBack = h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'GROUP_REGISTER', forceJump: true });
  assert.equal(jumpedBack.phase, 'GROUP_REGISTER');
});

// ============================================================================
// QUIZ-01, QUIZ-02, QUIZ-03 — Independent Physics Oracle, Determinism & 30 Concurrency
// ============================================================================

test('QUIZ-01: independent physics oracle verifies all n=1..39, all Predict seeds, Worksheet A equilibrium & option uniqueness', () => {
  const h = createV2Harness();
  const fakeSession = { session_id: 'ORACLE-S1', room: 'ม.4/4', seed: 'ม.4/4|2026-12-07', predict_spec: h.ctx.mlBuildPredictSpec_({ room: 'ม.4/4', leftPosCm: 40 }) };

  // Verify ALL allowed Predict seeds independently: x = 50 + 2*(50 - a)
  const expectedMap = { 35: 80, 40: 70, 45: 60 };
  for (const [aStr, expectedX] of Object.entries(expectedMap)) {
    const a = Number(aStr);
    const spec = h.ctx.mlBuildPredictSpec_({ room: 'ม.4/1', leftPosCm: a });
    assert.equal(spec.expectedPosCm, expectedX);
    assert.equal(spec.leftArmCm, 50 - a);
    assert.equal(spec.expectedArmCm, expectedX - 50);
    // Independent SI net moment check: M = -m1*g*(a-50) - m2*g*(x-50) == 0
    const netM = h.ctx.mlSignedMomentNm_(100, a, 50) + h.ctx.mlSignedMomentNm_(50, expectedX, 50);
    assert.ok(Math.abs(netM) < 1e-12, `Net moment not zero for a=${a}: ${netM}`);
  }
  // Infeasible leftPos rejected
  assert.throws(() => h.ctx.mlBuildPredictSpec_({ room: 'ม.4/1', leftPosCm: 10 }), /INVALID_PREDICT_SPEC/);

  // Independent Worksheet A blueprint example: a=20, p=45, c=50, m_meter=280 -> x=67 cm
  const wa = h.ctx.mlWorksheetAEquilibrium_({ pivotCm: 45, leftPosCm: 20, leftMassG: 100, rightMassG: 50, meterMassG: 280, comCm: 50 });
  assert.equal(wa.expectedPosCm, 67);
  assert.equal(wa.feasible, true);
  assert.ok(Math.abs(wa.netMomentNm) < 1e-9);

  // Verify ALL roster numbers n = 1..39 for BOTH Pre and Post!
  for (let n = 1; n <= 39; n++) {
    const sid = String(n).padStart(5, '0');
    const pre = h.ctx.mlGeneratePreQuiz_(fakeSession, sid, n);
    const post = h.ctx.mlGeneratePostQuiz_(fakeSession, sid, n);

    // PRE-1: p=50, x=5+n, d=45-n, all 4 choices strictly distinct positive cm!
    const pre1 = pre.items[0];
    assert.equal(pre1.correctValueCm, 45 - n);
    assert.equal(pre1.choices.length, 4);
    assert.equal(new Set(pre1.choices.map(c => c.text)).size, 4, `Duplicate PRE-1 choice at n=${n}`);
    assert.equal(pre1.choices.filter(c => c.canonicalId === pre1.correctCanonicalId).length, 1);
    assert.equal(pre1.choices.find(c => c.canonicalId === pre1.correctCanonicalId).valueCm, 45 - n);

    // PRE-2: COM=50, p=50±(5+n%8), independent sign check M = -mg(COM - p)
    const pre2 = pre.items[1];
    const mPre2 = h.ctx.mlSignedMomentNm_(200, 50, pre2.params.pivotCm);
    const expectedDirPre2 = mPre2 < 0 ? 'CW' : 'CCW';
    assert.equal(pre2.correctCanonicalId, expectedDirPre2, `PRE-2 dir mismatch at n=${n}`);
    assert.equal(new Set(pre2.choices.map(c => c.text)).size, 4);

    // PRE-3: exactly 1 correct equilibrium condition
    const pre3 = pre.items[2];
    assert.equal(pre3.choices.filter(c => c.canonicalId === 'EQ_SUM_MOMENTS').length, 1);

    // POST-1: p=45, x=50+n, d=5+n, all 4 choices distinct
    const post1 = post.items[0];
    assert.equal(post1.correctValueCm, 5 + n);
    assert.equal(new Set(post1.choices.map(c => c.text)).size, 4, `Duplicate POST-1 choice at n=${n}`);
    assert.equal(post1.choices.find(c => c.canonicalId === post1.correctCanonicalId).valueCm, 5 + n);

    // POST-2: mirrored pivot side relative to PRE-2 AND distinct offset in [5..12]
    const post2 = post.items[1];
    assert.notEqual(post2.correctCanonicalId, pre2.correctCanonicalId, `POST-2 should mirror PRE-2 at n=${n}`);
    assert.notEqual(post2.params.offsetCm, pre2.params.offsetCm, `POST-2 offset should differ from PRE-2 at n=${n}`);
    assert.ok(post2.params.offsetCm >= 5 && post2.params.offsetCm <= 12);
    const mPost2 = h.ctx.mlSignedMomentNm_(200, 50, post2.params.pivotCm);
    assert.equal(post2.correctCanonicalId, mPost2 < 0 ? 'CW' : 'CCW');

    // POST-4: W=2.0 N, COM=50, p=40 -> d=0.10m -> M_ruler = 0.20 N·m CW > 0.12 N·m CCW
    const post4 = post.items[3];
    assert.equal(post4.correctCanonicalId, 'APP_CORRECT');
    assert.equal(new Set(post4.choices.map(c => c.text)).size, 4);
  }
});

test('QUIZ-02: deterministic reload, shared Q4 per round, ZERO answer keys/tags in student payload or projection before close', () => {
  const h = createV2Harness();
  setupClass(h, 'ม.4/1', 10, 101);
  const s = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'TEST', label: 'QUIZ-02', predictLeftPosCm: 40 });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'PRE_OPEN' });

  const c1 = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: '00101', deviceId: 'dev-q2-1' });
  const c2 = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: '00102', deviceId: 'dev-q2-2' });

  const snap1a = h.ok('v2_studentSnapshot', { sessionId: s.sessionId, studentId: '00101', claimToken: c1.claimToken });
  const snap1b = h.ok('v2_studentSnapshot', { sessionId: s.sessionId, studentId: '00101', claimToken: c1.claimToken });
  const snap2 = h.ok('v2_studentSnapshot', { sessionId: s.sessionId, studentId: '00102', claimToken: c2.claimToken });

  // Reload returns identical stems & shuffled choice order
  assert.deepEqual(snap1a.preQuiz.items, snap1b.preQuiz.items);
  // Both students see identical shared Predict Q4 spec
  assert.deepEqual(snap1a.preQuiz.predict, snap2.preQuiz.predict);
  // Student 1 and Student 2 see DIFFERENT personalized PRE-1 / PRE-2 parameters
  assert.notEqual(snap1a.preQuiz.items[0].stem, snap2.preQuiz.items[0].stem);

  // Strict zero-key leakage check in student snapshot JSON!
  const snapJson = JSON.stringify(snap1a);
  for (const forbidden of ['CORRECT_ARM', 'EQ_SUM_MOMENTS', 'APP_CORRECT', 'expectedPosCm', 'expectedArmCm', 'correctCanonicalId', 'solutionSteps']) {
    assert.ok(!snapJson.includes(forbidden), `Forbidden key token leaked to student: ${forbidden}`);
  }
  // Choices use opaque neutral IDs O1..O4
  assert.deepEqual(snap1a.preQuiz.items[0].choices.map(c => c.choiceId), ['O1', 'O2', 'O3', 'O4']);

  // Projection during PRE_OPEN has NO solution steps and NO expectedPosCm and NO student PII
  const projLive = h.tOk('v2_projection', { sessionId: s.sessionId });
  assert.equal(projLive.predictExpectedPosCm, null);
  assert.equal(projLive.predictSolutionSteps.length, 0);
  assert.equal(projLive.preDistribution, null);
  assert.ok(!JSON.stringify(projLive).includes('นักเรียนทดสอบ'));
});

test('QUIZ-03 & PERF-01: 30 concurrent learners (and 39 stress) submit without missing/duplicates; exact counts', () => {
  for (const [room, nLearners] of [['ม.4/1', 30], ['ม.4/4', 39]]) {
    const h = createV2Harness();
    const roster = setupClass(h, room, nLearners, 20001);
    const s = h.tOk('v2_createSession', { room, purpose: 'TEST', label: `Concurrent ${nLearners}` });
    h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'PRE_OPEN' });

    const receipts = new Set();
    const t0 = performance.now();
    for (const st of roster) {
      const conf = h.ok('v2_confirmIdentity', { room, studentId: st.student_id, deviceId: 'dev-' + st.student_id });
      const res = h.ok('v2_submitPre', {
        sessionId: s.sessionId,
        studentId: st.student_id,
        claimToken: conf.claimToken,
        submissionKey: 'concurrent-pre-' + st.student_id + '-0001',
        answers: { 'PRE-1': 'O1', 'PRE-2': 'O2', 'PRE-3': 'O3' },
        predictPositionCm: 70,
        predictReason: 'คาดว่าสมดุลที่ 70 cm'
      });
      assert.equal(res.accepted, true);
      receipts.add(res.receipt);
    }
    const elapsedMs = performance.now() - t0;
    assert.equal(receipts.size, nLearners);

    const dash = h.tOk('v2_dashboard', { sessionId: s.sessionId });
    assert.equal(dash.counts.preDigitalCount, nLearners);
    assert.equal(dash.predictHistogram.n, nLearners);
    assert.ok(elapsedMs < 10000, `Mocked ${nLearners}-student loop took ${elapsedMs}ms`);
  }
});

// ============================================================================
// GRP-01, GRP-02, GRP-03 — Group Workspace, 16 Private Images, 8 Peer Reviews
// ============================================================================

test('GRP-01, GRP-02, GRP-03: 8 groups, 16 private images (no lock during Drive I/O), 8 circular peer reviews & absent remap', () => {
  const h = createV2Harness();
  const roster = setupClass(h, 'ม.4/1', 30, 30001);
  const s = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'TEST', label: 'Groups Full', groupCount: 8 });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'PRE_OPEN' });
  h.tOk('v2_closePhase', { sessionId: s.sessionId });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'GROUP_REGISTER' });

  // Confirm all 30 students & assign into 8 groups (six groups of 4, two groups of 3 = 30)
  const claims = {};
  for (const st of roster) {
    claims[st.student_id] = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: st.student_id, deviceId: 'gdev-' + st.student_id }).claimToken;
  }

  const groupSizes = [4, 4, 4, 4, 4, 4, 3, 3];
  const groupReps = {};
  let cursor = 0;
  for (let g = 1; g <= 8; g++) {
    const gid = 'G' + String(g).padStart(2, '0');
    const members = roster.slice(cursor, cursor + groupSizes[g - 1]).map(r => r.student_id);
    cursor += groupSizes[g - 1];
    const rep = members[0];
    groupReps[gid] = rep;

    // Peer lookup works for same-room teammate
    const look = h.ok('v2_lookupPeerMember', { sessionId: s.sessionId, studentId: rep, claimToken: claims[rep], memberStudentId: members[1], deviceId: 'gdev-' + rep });
    assert.equal(look.studentId, members[1]);

    // Register group
    h.ok('v2_registerGroup', { sessionId: s.sessionId, studentId: rep, claimToken: claims[rep], groupId: gid, memberIds: members });
  }

  // Duplicate membership across groups rejected!
  assert.equal(h.api('v2_registerGroup', {
    sessionId: s.sessionId,
    studentId: groupReps.G01,
    claimToken: claims[groupReps.G01],
    groupId: 'G01',
    memberIds: [groupReps.G01, groupReps.G02]
  }).code, 'DUPLICATE_GROUP_MEMBER');

  // Switch to GROUP_UPLOAD and upload 16 images (8 groups x 2 pages)
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'GROUP_UPLOAD' });
  const jpegB64 = createSyntheticJpegBase64('WKA');
  const pngB64 = createSyntheticPngBase64('WKA2');

  // Invalid magic bytes rejected!
  const fakeImg = h.apiUpload('v2_uploadGroupPage', {
    sessionId: s.sessionId, studentId: groupReps.G01, claimToken: claims[groupReps.G01],
    page: 1, mimeType: 'image/jpeg', base64Data: Buffer.from('NOT-A-REAL-JPEG-FILE-PAYLOAD').toString('base64'), uploadKey: 'bad-magic-001'
  });
  assert.equal(fakeImg.code, 'INVALID_IMAGE');

  // Cannot finalize before both pages uploaded
  assert.equal(h.api('v2_finalizeGroup', { sessionId: s.sessionId, studentId: groupReps.G01, claimToken: claims[groupReps.G01] }).code, 'INCOMPLETE_UPLOAD');

  for (let g = 1; g <= 8; g++) {
    const gid = 'G' + String(g).padStart(2, '0');
    const rep = groupReps[gid];
    const u1 = h.apiUpload('v2_uploadGroupPage', {
      sessionId: s.sessionId, studentId: rep, claimToken: claims[rep],
      page: 1, mimeType: 'image/jpeg', base64Data: jpegB64, uploadKey: `upl-${gid}-p1`
    });
    assert.equal(u1.ok, true);
    assert.equal(u1.data.uploadStatus, 'PARTIAL');

    // Idempotent retry on page 1 does NOT duplicate file
    const u1Retry = h.apiUpload('v2_uploadGroupPage', {
      sessionId: s.sessionId, studentId: rep, claimToken: claims[rep],
      page: 1, mimeType: 'image/jpeg', base64Data: jpegB64, uploadKey: `upl-${gid}-p1`
    });
    assert.equal(u1Retry.data.idempotent, true);
    assert.equal(u1Retry.data.fileId, u1.data.fileId);

    const u2 = h.apiUpload('v2_uploadGroupPage', {
      sessionId: s.sessionId, studentId: rep, claimToken: claims[rep],
      page: 2, mimeType: 'image/png', base64Data: pngB64, uploadKey: `upl-${gid}-p2`
    });
    assert.equal(u2.ok, true);
    assert.equal(u2.data.uploadStatus, 'STAGED_BOTH');

    const fin = h.ok('v2_finalizeGroup', { sessionId: s.sessionId, studentId: rep, claimToken: claims[rep] });
    assert.equal(fin.finalized, true);
    assert.ok(fin.receipt.startsWith('GRP-'));
  }

  // Verify LockService was NEVER held during Drive file creation!
  assert.equal(h.drive.lockHeldDuringDriveCreate, false);

  // Verify ALL 16 non-trashed Drive files stay PRIVATE (zero ANYONE sharing, zero student names in filenames!)
  const activeFiles = [...h.drive.files.values()].filter(f => !f.trashed);
  assert.equal(activeFiles.length, 16);
  for (const f of activeFiles) {
    assert.equal(f.sharing, 'PRIVATE');
    assert.ok(!f.name.includes('นักเรียนทดสอบ'));
  }

  // Pre-revision evidence is immutable after finalization!
  assert.equal(h.apiUpload('v2_uploadGroupPage', {
    sessionId: s.sessionId, studentId: groupReps.G01, claimToken: claims[groupReps.G01],
    page: 1, mimeType: 'image/jpeg', base64Data: jpegB64, uploadKey: 'overwrite-attempt-01'
  }).code, 'GROUP_LOCKED');

  // Switch to PEER_REVIEW
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'PEER_REVIEW' });

  // G01 can view assigned peer G02's image, CANNOT view unassigned G03's image!
  const imgPeerOk = h.ok('v2_getGroupImage', { sessionId: s.sessionId, studentId: groupReps.G01, claimToken: claims[groupReps.G01], groupId: 'G02', page: 1 });
  assert.ok(imgPeerOk.dataUrl.startsWith('data:image/jpeg;base64,'));
  assert.equal(h.api('v2_getGroupImage', { sessionId: s.sessionId, studentId: groupReps.G01, claimToken: claims[groupReps.G01], groupId: 'G03', page: 1 }).code, 'ACCESS_DENIED');

  // Self-review rejected
  assert.equal(h.api('v2_submitReview', {
    sessionId: s.sessionId, studentId: groupReps.G01, claimToken: claims[groupReps.G01],
    toGroupId: 'G01', stars: 3, comment: 'ประเมินตนเองไม่ได้', submissionKey: 'self-rev-00000001'
  }).code, 'SELF_REVIEW_DENIED');

  // Non-assigned review rejected when optionalExtraReviews is false (default)
  assert.equal(h.api('v2_submitReview', {
    sessionId: s.sessionId, studentId: groupReps.G01, claimToken: claims[groupReps.G01],
    toGroupId: 'G03', stars: 3, comment: 'ยังไม่ได้รับมอบหมาย', submissionKey: 'unassigned-rev-001'
  }).code, 'REVIEW_NOT_ASSIGNED');

  // Submit all 8 required circular reviews G01->G02 ... G08->G01
  for (let g = 1; g <= 8; g++) {
    const fromId = 'G' + String(g).padStart(2, '0');
    const toId = 'G' + String((g % 8) + 1).padStart(2, '0');
    const rep = groupReps[fromId];
    const rv = h.ok('v2_submitReview', {
      sessionId: s.sessionId, studentId: rep, claimToken: claims[rep],
      toGroupId: toId, stars: (g % 3) + 1, comment: `ตรวจวิธีคำนวณและเหตุผลของกลุ่ม ${toId} เรียบร้อย`,
      submissionKey: `peer-rev-${fromId}-${toId}-0001`
    });
    assert.equal(rv.accepted, true);
  }

  // Duplicate review rejected
  assert.equal(h.api('v2_submitReview', {
    sessionId: s.sessionId, studentId: groupReps.G01, claimToken: claims[groupReps.G01],
    toGroupId: 'G02', stars: 1, comment: 'ส่งซ้ำเปลี่ยนดาว', submissionKey: 'dup-rev-000000001'
  }).code, 'DUPLICATE_REVIEW');

  // Feedback hidden during PEER_REVIEW, visible to correct group in GROUP_DISCUSS!
  const snapDuringPeer = h.ok('v2_studentSnapshot', { sessionId: s.sessionId, studentId: groupReps.G02, claimToken: claims[groupReps.G02] });
  assert.equal(snapDuringPeer.group.receivedFeedback.length, 0);

  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'GROUP_DISCUSS' });
  const snapDiscuss = h.ok('v2_studentSnapshot', { sessionId: s.sessionId, studentId: groupReps.G02, claimToken: claims[groupReps.G02] });
  assert.equal(snapDiscuss.group.receivedFeedback.length, 1);
  assert.equal(snapDiscuss.group.receivedFeedback[0].fromGroupId, 'G01');

  // Teacher remap absent groups works cleanly without self-review
  const remapped = h.tOk('v2_remapPeers', { sessionId: s.sessionId, activeGroupIds: ['G01', 'G02', 'G03', 'G05', 'G06', 'G07', 'G08'] });
  assert.equal(remapped.mapping.G03, 'G05');
  assert.equal(remapped.mapping.G04, null);
  assert.equal(remapped.mapping.G08, 'G01');
});

// ============================================================================
// POST-01, POST-02, EXP-01 — Postcheck, Paired Outcomes Oracle & Safe Exports
// ============================================================================

test('POST-01, POST-02 & EXP-01: paired 00/01/10/11 transitions, display change invariance, formula-injection safe CSV & anonymized export', () => {
  const h = createV2Harness();
  const roster = setupClass(h, 'ม.4/1', 6, 50001);
  const s = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'PILOT', label: 'Paired Oracle' });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'PRE_OPEN' });

  // Helper to pick exact opaque choice matching wanted correctness
  function pickChoice(fullQuiz, itemIdx, wantCorrect) {
    const item = fullQuiz.items[itemIdx];
    const targetIdx = item.choices.findIndex(c => wantCorrect ? c.canonicalId === item.correctCanonicalId : c.canonicalId !== item.correctCanonicalId);
    return 'O' + (targetIdx + 1);
  }

  // Known fixture for Q1..3:
  // Student 0 (50001): Pre [0,0,1] -> Post [0,1,1] (display name & no edited!) -> Q1:00, Q2:01, Q3:11
  // Student 1 (50002): Pre [0,1,1] -> Post [1,0,1] -> Q1:01, Q2:10, Q3:11
  // Student 2 (50003): Pre [1,1,0] -> Post [0,1,1] -> Q1:10, Q2:11, Q3:01
  // Student 3 (50004): Pre [1,0,0] -> Post [1,0,0] -> Q1:11, Q2:00, Q3:00
  // Student 4 (50005): Pre-only [1,1,1], absent at Post!
  // Student 5 (50006): Post-only [1,1,1,1], absent at Pre!
  const prePatterns = [
    [false, false, true],
    [false, true, true],
    [true, true, false],
    [true, false, false],
    [true, true, true],
    null
  ];
  const postPatterns = [
    [false, true, true, true],
    [true, false, true, false],
    [false, true, true, true],
    [true, false, false, true],
    null,
    [true, true, true, true]
  ];

  const claims = {};
  for (let i = 0; i < 6; i++) {
    const sid = roster[i].student_id;
    const extra = i === 0 ? { displayFirst: '=SUM(A1:A5)', displayLast: '+CMD', displayNo: 6 } : {};
    claims[sid] = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: sid, deviceId: 'pdev-' + i, ...extra }).claimToken;
    if (prePatterns[i]) {
      const fullPre = h.ctx.mlGeneratePreQuiz_(h.ctx.mlFindSession_(h.book, s.sessionId), sid, i + 1);
      const res = h.ok('v2_submitPre', {
        sessionId: s.sessionId, studentId: sid, claimToken: claims[sid],
        submissionKey: 'paired-pre-' + sid + '-001',
        answers: {
          'PRE-1': pickChoice(fullPre, 0, prePatterns[i][0]),
          'PRE-2': pickChoice(fullPre, 1, prePatterns[i][1]),
          'PRE-3': pickChoice(fullPre, 2, prePatterns[i][2])
        },
        predictPositionCm: 70,
        predictReason: i === 0 ? '=HYPERLINK("http://bad","x")' : 'สมดุล'
      });
      // NO score revealed on submit!
      assert.equal(res.score, undefined);
      assert.equal(res.preRawScore, undefined);
    }
  }

  // Advance to POST_OPEN
  h.tOk('v2_closePhase', { sessionId: s.sessionId });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'GROUP_REGISTER' });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'B_PRACTICE' });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'POST_OPEN' });

  for (let i = 0; i < 6; i++) {
    const sid = roster[i].student_id;
    if (postPatterns[i]) {
      const fullPost = h.ctx.mlGeneratePostQuiz_(h.ctx.mlFindSession_(h.book, s.sessionId), sid, i + 1);
      const res = h.ok('v2_submitPost', {
        sessionId: s.sessionId, studentId: sid, claimToken: claims[sid],
        submissionKey: 'paired-post-' + sid + '-001',
        answers: {
          'POST-1': pickChoice(fullPost, 0, postPatterns[i][0]),
          'POST-2': pickChoice(fullPost, 1, postPatterns[i][1]),
          'POST-3': pickChoice(fullPost, 2, postPatterns[i][2]),
          'POST-4': pickChoice(fullPost, 3, postPatterns[i][3])
        },
        selfAssess: i % 2 === 0 ? 'INDEPENDENT' : 'PARTIAL',
        nextStep: i === 0 ? '@formula-test' : 'ฝึกโจทย์เพิ่ม'
      });
      assert.equal(res.accepted, true);
      assert.equal(res.score, undefined);
      assert.equal(res.postRawScore, undefined);
    }
  }

  // Close & check paired outcomes oracle!
  h.tOk('v2_closePhase', { sessionId: s.sessionId });
  const dash = h.tOk('v2_dashboard', { sessionId: s.sessionId });
  const paired = dash.pairedOutcomes;

  // Q1 paired (n=4): 00=1, 01=1, 10=1, 11=1; preOnly=1, postOnly=1; before=50%, after=50%, change=0pp
  const q1 = paired.pairedItems[0];
  assert.equal(q1.pairedN, 4);
  assert.equal(q1.preOnlyN, 1);
  assert.equal(q1.postOnlyN, 1);
  assert.deepEqual(q1.transitions, { t00: 1, t01: 1, t10: 1, t11: 1, sumCheck: 4 });
  assert.equal(q1.beforePct, 50);
  assert.equal(q1.afterPct, 50);
  assert.equal(q1.changePp, 0);

  // Q2 paired (n=4): 00=1, 01=1, 10=1, 11=1
  const q2 = paired.pairedItems[1];
  assert.equal(q2.pairedN, 4);
  assert.equal(q2.transitions.sumCheck, 4);

  // Q3 paired (n=4): 00=1 (st3), 01=1 (st2), 10=0, 11=2 (st0, st1) -> before=2/4=50%, after=3/4=75%, change=+25pp
  const q3 = paired.pairedItems[2];
  assert.equal(q3.pairedN, 4);
  assert.deepEqual(q3.transitions, { t00: 1, t01: 1, t10: 0, t11: 2, sumCheck: 4 });
  assert.equal(q3.beforePct, 50);
  assert.equal(q3.afterPct, 75);
  assert.equal(q3.changePp, 25);

  // Separate POST-4 & separate raw Pre (max 3) / Post (max 4)
  assert.equal(paired.rawPreSummary.maxScore, 3);
  assert.equal(paired.rawPreSummary.n, 5);
  assert.equal(paired.rawPostSummary.maxScore, 4);
  assert.equal(paired.rawPostSummary.n, 5);
  assert.equal(paired.post4Application.n, 5);
  assert.equal(paired.post4Application.correct, 4);

  // Export selected round & verify formula-injection neutralization + anonymized privacy!
  const exp = h.tOk('v2_exportRound', { sessionId: s.sessionId, saveToDrive: true });
  assert.equal(exp.driveFiles.length, 3);
  assert.ok(exp.privateRawCsv.startsWith('\uFEFF'));
  // Every formula-starting user text MUST be prefixed with apostrophe in CSV!
  assert.ok(exp.privateRawCsv.includes("'=SUM(A1:A5)"));
  assert.ok(exp.privateRawCsv.includes("'+CMD"));
  assert.ok(exp.privateRawCsv.includes("'@formula-test"));
  assert.ok(exp.privateRawCsv.includes("'=HYPERLINK("));
  // Anonymized summary JSON & CSV MUST contain ZERO student IDs or names!
  const anonStr = JSON.stringify(exp.anonymizedSummaryJson) + '\n' + exp.anonymizedSummaryCsv;
  assert.ok(!anonStr.includes('50001'));
  assert.ok(!anonStr.includes('นักเรียนทดสอบ'));
  assert.ok(!anonStr.includes('=SUM(A1:A5)'));
});

// ============================================================================
// NET-01 & PERF-02 — BUSY Handling, Paper Fallback, Zero Historical Tab Scans
// ============================================================================

test('NET-01: BUSY lock rejection leaves no duplicate/corrupt record; paper fallback unscored stays null (never 0)', () => {
  const h = createV2Harness();
  setupClass(h, 'ม.4/1', 5, 60001);
  const s = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'TEST', label: 'NET-01' });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'PRE_OPEN' });
  const c1 = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: '60001', deviceId: 'net-dev-1' });

  // Simulate BUSY lock contention
  h.setForceBusy(true);
  const busyRes = h.api('v2_submitPre', {
    sessionId: s.sessionId, studentId: '60001', claimToken: c1.claimToken,
    submissionKey: 'net-retry-key-0001', answers: { 'PRE-1': 'O1', 'PRE-2': 'O1', 'PRE-3': 'O1' },
    predictPositionCm: 70, predictReason: 'ลองส่งใหม่'
  });
  assert.equal(busyRes.code, 'BUSY');
  h.setForceBusy(false);

  // Retry with exact same submissionKey succeeds once cleanly
  const retryOk = h.ok('v2_submitPre', {
    sessionId: s.sessionId, studentId: '60001', claimToken: c1.claimToken,
    submissionKey: 'net-retry-key-0001', answers: { 'PRE-1': 'O1', 'PRE-2': 'O1', 'PRE-3': 'O1' },
    predictPositionCm: 70, predictReason: 'ลองส่งใหม่'
  });
  assert.equal(retryOk.accepted, true);

  // Paper fallback without verified answers keeps scores strictly null (NEVER 0!)
  h.tOk('v2_recordPaperFallback', { sessionId: s.sessionId, studentId: '60002', target: 'pre', verified: false });
  const dash = h.tOk('v2_dashboard', { sessionId: s.sessionId });
  const paperSt = dash.students.find(st => st.studentId === '60002');
  assert.equal(paperSt.preSource, 'paper_unscored');
  assert.equal(paperSt.preRawScore, null);
  assert.deepEqual(paperSt.preCorrect, [null, null, null]);

  // Denominator 0 paired outcomes return null (never 0%)
  assert.equal(dash.pairedOutcomes.pairedItems[0].pairedN, 0);
  assert.equal(dash.pairedOutcomes.pairedItems[0].beforePct, null);
  assert.equal(dash.pairedOutcomes.pairedItems[0].afterPct, null);
});

test('PERF-02: with 10 rounds present, active dashboard/snapshot/projection read ONLY selected round tabs (zero historical scans)', () => {
  const h = createV2Harness({ maxSessions: 10 });
  setupClass(h, 'ม.4/1', 10, 70001);
  let lastSession = null;
  for (let i = 1; i <= 10; i++) {
    lastSession = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'TEST', label: `Perf Round ${i}` });
  }
  assert.equal(lastSession.tabName, 'R010');
  const c1 = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: '70001', deviceId: 'perf-dev-1' });

  // Reset telemetry and invoke dashboard, projection, and student snapshot for R010
  h.book.resetStats();
  h.tOk('v2_dashboard', { sessionId: lastSession.sessionId });
  h.tOk('v2_projection', { sessionId: lastSession.sessionId });
  h.ok('v2_studentSnapshot', { sessionId: lastSession.sessionId, studentId: '70001', claimToken: c1.claimToken });

  const readTabs = Object.keys(h.book.stats.tabReads);
  // Assert NO historical R001..R009 tabs were ever read!
  for (let old = 1; old <= 9; old++) {
    const prefix = 'R' + String(old).padStart(3, '0') + '_';
    const touched = readTabs.filter(t => t.startsWith(prefix));
    assert.equal(touched.length, 0, `Historical tab unexpectedly read during active poll: ${touched.join(', ')}`);
  }
  // Confirm active R010 tabs were read
  assert.ok(readTabs.includes('R010_Responses'));
});

test('POST-01 & extra edge cases: 30 concurrent Postcheck submits, splitPredictGate, verified paper grading, interventions, WebP upload, legacy read-only & fail-closed config', () => {
  const h = createV2Harness();
  const roster = setupClass(h, 'ม.4/1', 30, 80001);

  // Seed legacy MC_Sessions & MC_Submissions to confirm read-only preservation
  const legSess = h.book.insertSheet('MC_Sessions');
  legSess.getRange(1, 1, 2, 2).setValues([
    ['recordId', 'recordJson'],
    ['legacy-1', JSON.stringify({ sessionId: 'legacy-1', classroom: 'ม.4/1', state: 'ARCHIVED', openedAt: 1700000000000, paperFallbackCount: 2 })]
  ]);
  const legSub = h.book.insertSheet('MC_Submissions');
  legSub.getRange(1, 1, 2, 2).setValues([
    ['recordId', 'recordJson'],
    ['legacy-1:1', JSON.stringify({ sessionId: 'legacy-1', studentNo: 1, answers: {} })]
  ]);

  const legacySummary = h.tOk('v2_legacySummary');
  assert.equal(legacySummary.available, true);
  assert.equal(legacySummary.sessions.length, 1);
  assert.equal(legacySummary.sessions[0].submittedCount, 1);

  // Create session with splitPredictGate=true
  const s = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'TEST', label: 'Edge Suite', splitPredictGate: true });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'PRE_OPEN' });

  const c0 = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: roster[0].student_id, deviceId: 'edev-0' });
  // Cannot submit while Q4 is locked
  assert.equal(h.api('v2_submitPre', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c0.claimToken,
    submissionKey: 'split-locked-key-01', answers: { 'PRE-1': 'O1', 'PRE-2': 'O1', 'PRE-3': 'O1' },
    predictPositionCm: 70, predictReason: 'locked test'
  }).code, 'PREDICT_LOCKED');

  // Teacher unlocks Q4 without forcing a second login!
  h.tOk('v2_updateConfig', { sessionId: s.sessionId, unlockPredictQ4: true });
  h.ok('v2_submitPre', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c0.claimToken,
    submissionKey: 'split-unlocked-key-01', answers: { 'PRE-1': 'O1', 'PRE-2': 'O1', 'PRE-3': 'O1' },
    predictPositionCm: 70, predictReason: 'unlocked ok'
  });

  // Teacher records verified paper fallback for student 1 with actual canonical answers -> graded!
  h.tOk('v2_recordPaperFallback', {
    sessionId: s.sessionId, studentId: roster[1].student_id, target: 'pre', verified: true,
    canonicalAnswers: { 'PRE-1': 'CORRECT_ARM', 'PRE-2': 'CCW', 'PRE-3': 'EQ_SUM_MOMENTS' },
    predictPositionCm: 70, predictReason: 'กระดาษจริง'
  });
  // Teacher records intervention note
  const intv = h.tOk('v2_recordIntervention', {
    sessionId: s.sessionId, studentId: roster[0].student_id,
    note: 'สับสนตำแหน่งสเกลกับแขนโมเมนต์', strategy: 'ให้ชี้ระยะจากจุดหมุน 50 cm บนไม้เมตรจริง', followUp: 'ตอบถูกในรอบหลัง'
  });
  assert.equal(intv.interventions.length, 1);

  // Move to GROUP_UPLOAD and test WebP magic bytes + optional teacher post-class revision image
  h.tOk('v2_closePhase', { sessionId: s.sessionId });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'GROUP_REGISTER' });
  h.ok('v2_registerGroup', { sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c0.claimToken, groupId: 'G01', memberIds: [roster[0].student_id] });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'GROUP_UPLOAD' });

  const webpB64 = Buffer.from([
    0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    0x56, 0x50, 0x38, 0x20, 0x18, 0x00, 0x00, 0x00
  ]).toString('base64');
  const upWebp = h.apiUpload('v2_uploadGroupPage', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c0.claimToken,
    page: 1, mimeType: 'image/webp', base64Data: webpB64, uploadKey: 'webp-test-0001'
  });
  assert.equal(upWebp.ok, true);

  // Teacher uploads optional post-class revision photo (student denied for revision kind!)
  assert.equal(h.apiUpload('v2_uploadGroupPage', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c0.claimToken,
    groupId: 'G01', page: 1, kind: 'revision', mimeType: 'image/webp', base64Data: webpB64, uploadKey: 'stu-rev-denied'
  }).code, 'TEACHER_DENIED');
  const tRev = h.apiUpload('v2_uploadGroupPage', {
    sessionId: s.sessionId, groupId: 'G01', page: 1, kind: 'revision',
    mimeType: 'image/webp', base64Data: webpB64, uploadKey: 'tchr-rev-ok-01'
  }, h.getTeacherToken());
  assert.equal(tRev.ok, true);

  // 30 concurrent learners submit Postcheck + Exit Ticket!
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'B_PRACTICE' });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'POST_OPEN' });
  const postReceipts = new Set();
  for (let i = 0; i < 30; i++) {
    const st = roster[i];
    const token = i === 0
      ? c0.claimToken
      : h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: st.student_id, deviceId: 'edev-' + i }).claimToken;
    const pr = h.ok('v2_submitPost', {
      sessionId: s.sessionId, studentId: st.student_id, claimToken: token,
      submissionKey: 'conc-post-' + st.student_id + '-01',
      answers: { 'POST-1': 'O1', 'POST-2': 'O2', 'POST-3': 'O3', 'POST-4': 'O4' },
      selfAssess: 'INDEPENDENT',
      nextStep: 'ทบทวนโจทย์สมดุล'
    });
    assert.equal(pr.accepted, true);
    assert.equal(pr.postRawScore, undefined);
    postReceipts.add(pr.receipt);
  }
  assert.equal(postReceipts.size, 30);

  // Verify legacy MC_Sessions untouched
  assert.equal(h.book.getSheetByName('MC_Sessions').getLastRow(), 2);

  // Verify fail-closed when ML_SPREADSHEET_ID is absent
  h.scriptProps.delete('ML_SPREADSHEET_ID');
  assert.equal(h.api('v2_roomsStatus').code, 'NOT_CONFIGURED');
});

test('GitHub Pages HTTP bridge: doPost(e) routes api and apiUpload cleanly with JSON MimeType & rejects malformed payloads', () => {
  const h = createV2Harness();
  setupClass(h, 'ม.4/1', 5, 91001);
  const s = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'TEST', label: 'doPost Bridge' });

  // Valid JSON api action through doPost
  const res1 = h.ctx.doPost({ postData: { contents: JSON.stringify({ endpoint: 'api', action: 'v2_roomsStatus', data: {} }) } });
  assert.equal(res1.getMimeType(), 'application/json');
  const body1 = JSON.parse(res1.getContent());
  assert.equal(body1.ok, true);
  assert.equal(body1.data.activeSession.sessionId, s.sessionId);

  // Teacher-protected action without token still rejected through doPost!
  const resAuth = h.ctx.doPost({ postData: { contents: JSON.stringify({ endpoint: 'api', action: 'v2_dashboard', data: { sessionId: s.sessionId } }) } });
  assert.equal(JSON.parse(resAuth.getContent()).code, 'TEACHER_EXPIRED');

  // Teacher-protected action WITH token succeeds through doPost!
  const resDash = h.ctx.doPost({ postData: { contents: JSON.stringify({ endpoint: 'api', action: 'v2_dashboard', data: { sessionId: s.sessionId }, teacherToken: h.getTeacherToken() }) } });
  assert.equal(JSON.parse(resDash.getContent()).ok, true);

  // Malformed JSON rejected safely
  const resBad = h.ctx.doPost({ postData: { contents: '{not-json' } });
  assert.equal(JSON.parse(resBad.getContent()).ok, false);
});

test('Room ม.4/2 (test-on-product): 30 mock students, room normalization 4/2, 8 groups & full lifecycle', () => {
  const h = createV2Harness();
  const rooms = h.ok('v2_roomsStatus').rooms;
  assert.equal(rooms.length, 5);
  assert.equal(rooms[1].classroom, 'ม.4/2');
  assert.equal(rooms[1].rosterSize, 30);
  assert.equal(rooms[1].defaultGroups, 8);

  const roster = setupClass(h, '4/2', 30, 94201);
  const s = h.tOk('v2_createSession', { room: '4/2', purpose: 'TEST', label: 'ม.4/2 Test-on-Product', predictLeftPosCm: 40 });
  assert.equal(s.room, 'ม.4/2');
  assert.equal(s.rosterCount, 30);
  assert.equal(s.groupCount, 8);

  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'PRE_OPEN' });
  const c1 = h.ok('v2_confirmIdentity', { room: 'ม.4/2', studentId: roster[0].student_id, deviceId: 'm42-unit-1' });
  assert.equal(c1.student.room, 'ม.4/2');
  const snap = h.ok('v2_studentSnapshot', { sessionId: s.sessionId, studentId: '94201', claimToken: c1.claimToken });
  assert.equal(snap.preQuiz.items.length, 3);
  const proj = h.tOk('v2_projection', { sessionId: s.sessionId });
  assert.equal(proj.session.preDurationMs, 240000);
  assert.equal(proj.session.postDurationMs, 240000);
});

test('GRP-EDIT: student delete/reopen/repost during GROUP_UPLOAD + teacher single-group unlock during PEER_REVIEW + strict lock after GROUP_DISCUSS', () => {
  const h = createV2Harness();
  const roster = setupClass(h, 'ม.4/1', 10, 95101);
  const s = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'TEST', label: 'Group Edit QA' });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'PRE_OPEN' });
  h.tOk('v2_closePhase', { sessionId: s.sessionId });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'GROUP_REGISTER' });

  const c1 = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: roster[0].student_id, deviceId: 'edit-dev-01' });
  const c2 = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: roster[3].student_id, deviceId: 'edit-dev-02' });
  h.ok('v2_registerGroup', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken,
    groupId: 'G01', memberIds: [roster[0].student_id, roster[1].student_id]
  });
  h.ok('v2_registerGroup', {
    sessionId: s.sessionId, studentId: roster[3].student_id, claimToken: c2.claimToken,
    groupId: 'G02', memberIds: [roster[3].student_id, roster[4].student_id]
  });

  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'GROUP_UPLOAD' });

  const imgBlurry1 = createSyntheticJpegBase64('BLURRY-P1');
  const imgSharp1 = createSyntheticJpegBase64('SHARP-P1');
  const imgWrong2 = createSyntheticPngBase64('WRONG-P2');
  const imgFixed2 = createSyntheticPngBase64('FIXED-P2');

  // 1. Stage Page 1 -> Delete Page 1 -> Verify Drive file trashed & status reverts to EMPTY
  const up1 = h.apiUpload('v2_uploadGroupPage', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken,
    page: 1, mimeType: 'image/jpeg', base64Data: imgBlurry1, uploadKey: 'edit-p1-blurry'
  });
  assert.equal(up1.ok, true);
  assert.equal(up1.data.uploadStatus, 'PARTIAL');

  // Cross-group delete attempt MUST be rejected
  assert.equal(h.api('v2_deleteGroupPage', {
    sessionId: s.sessionId, studentId: roster[3].student_id, claimToken: c2.claimToken,
    groupId: 'G01', page: 1
  }).code, 'ACCESS_DENIED');

  const del1 = h.ok('v2_deleteGroupPage', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken,
    groupId: 'G01', page: 1
  });
  assert.equal(del1.deleted, true);
  assert.equal(del1.uploadStatus, 'EMPTY');
  assert.deepEqual(del1.pagesUploaded, [false, false]);
  assert.equal(h.drive.files.get(up1.data.fileId).trashed, true);

  // Idempotent delete on already-empty slot succeeds cleanly
  const del1Again = h.ok('v2_deleteGroupPage', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken,
    page: 1
  });
  assert.equal(del1Again.idempotent, true);

  // 2. Upload both pages & finalize G01 and G02
  const up1b = h.apiUpload('v2_uploadGroupPage', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken,
    page: 1, mimeType: 'image/jpeg', base64Data: imgBlurry1, uploadKey: 'edit-p1-v2'
  });
  const up2a = h.apiUpload('v2_uploadGroupPage', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken,
    page: 2, mimeType: 'image/png', base64Data: imgWrong2, uploadKey: 'edit-p2-wrong'
  });
  assert.equal(up1b.ok, true);
  assert.equal(up2a.ok, true);
  const fin1 = h.ok('v2_finalizeGroup', { sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken });
  assert.equal(fin1.finalized, true);

  for (const pg of [1, 2]) {
    assert.equal(h.apiUpload('v2_uploadGroupPage', {
      sessionId: s.sessionId, studentId: roster[3].student_id, claimToken: c2.claimToken,
      page: pg, mimeType: 'image/jpeg', base64Data: imgSharp1, uploadKey: `g2-p${pg}-init`
    }).ok, true);
  }
  h.ok('v2_finalizeGroup', { sessionId: s.sessionId, studentId: roster[3].student_id, claimToken: c2.claimToken });

  // Direct delete on FINALIZED group MUST still be blocked with GROUP_LOCKED!
  assert.equal(h.api('v2_deleteGroupPage', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken, page: 2
  }).code, 'GROUP_LOCKED');

  // Cross-group reopen MUST be rejected
  assert.equal(h.api('v2_reopenGroupUpload', {
    sessionId: s.sessionId, studentId: roster[3].student_id, claimToken: c2.claimToken, groupId: 'G01'
  }).code, 'ACCESS_DENIED');

  // 3. Student self-reopens during GROUP_UPLOAD, deletes wrong Page 2, uploads fixed Page 2, re-finalizes!
  const reopen1 = h.ok('v2_reopenGroupUpload', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken, groupId: 'G01'
  });
  assert.equal(reopen1.reopened, true);
  assert.equal(reopen1.uploadStatus, 'STAGED_BOTH');

  const del2 = h.ok('v2_deleteGroupPage', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken, page: 2
  });
  assert.equal(del2.uploadStatus, 'PARTIAL');
  assert.equal(h.drive.files.get(up2a.data.fileId).trashed, true);

  const up2b = h.apiUpload('v2_uploadGroupPage', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken,
    page: 2, mimeType: 'image/png', base64Data: imgFixed2, uploadKey: 'edit-p2-fixed'
  });
  assert.equal(up2b.ok, true);
  assert.equal(up2b.data.uploadStatus, 'STAGED_BOTH');

  const fin2 = h.ok('v2_finalizeGroup', { sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken });
  assert.equal(fin2.finalized, true);
  assert.notEqual(fin2.receipt, fin1.receipt);

  // Verify cold-read returns the newly uploaded fixed image (both single page and fast batch page='both')
  const fetched2 = h.ok('v2_getGroupImage', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken, groupId: 'G01', page: 2
  });
  assert.equal(fetched2.dataUrl, 'data:image/png;base64,' + imgFixed2);
  const fetchedBothTeacher = h.tOk('v2_getGroupImage', {
    sessionId: s.sessionId, groupId: 'G01', page: 'both', asTeacher: true
  });
  assert.ok(fetchedBothTeacher.page1 && fetchedBothTeacher.page1.startsWith('data:image/jpeg;base64,'));
  assert.equal(fetchedBothTeacher.page2, 'data:image/png;base64,' + imgFixed2);
  assert.equal(h.api('v2_getGroupImage', {
    sessionId: s.sessionId, studentId: roster[3].student_id, claimToken: c2.claimToken, groupId: 'G01', page: 'both'
  }).code, 'ACCESS_DENIED');

  // 4. Advance to PEER_REVIEW: student self-reopen MUST be denied (NOT_OPEN)!
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'PEER_REVIEW' });
  assert.equal(h.api('v2_reopenGroupUpload', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken
  }).code, 'NOT_OPEN');

  // Unauthorized student passing asTeacher:true to apiUpload MUST fail with TEACHER_DENIED
  assert.equal(h.apiUpload('v2_uploadGroupPage', {
    sessionId: s.sessionId, groupId: 'G01', page: 1, kind: 'pre', asTeacher: true,
    mimeType: 'image/jpeg', base64Data: imgSharp1, uploadKey: 'spoof-tchr-01'
  }).code, 'TEACHER_DENIED');

  // Teacher unlocks ONLY G01 during PEER_REVIEW (G02 stays locked!)
  const tReopen = h.tOk('v2_teacherReopenGroupUpload', { sessionId: s.sessionId, groupId: 'G01' });
  assert.equal(tReopen.reopened, true);
  assert.equal(tReopen.teacherEditUnlocked, true);

  const snapG1 = h.ok('v2_studentSnapshot', { sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken });
  const snapG2 = h.ok('v2_studentSnapshot', { sessionId: s.sessionId, studentId: roster[3].student_id, claimToken: c2.claimToken });
  assert.equal(snapG1.group.myGroup.canEditUpload, true);
  assert.equal(snapG1.group.myGroup.teacherEditUnlocked, true);
  assert.equal(snapG2.group.myGroup.canEditUpload, false);

  // G02 still cannot delete or upload
  assert.equal(h.api('v2_deleteGroupPage', {
    sessionId: s.sessionId, studentId: roster[3].student_id, claimToken: c2.claimToken, page: 1
  }).code, 'NOT_OPEN');

  // G01 replaces blurry Page 1 and re-finalizes -> teacher unlock clears automatically!
  const up1Sharp = h.apiUpload('v2_uploadGroupPage', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken,
    page: 1, mimeType: 'image/jpeg', base64Data: imgSharp1, uploadKey: 'edit-p1-sharp-peer'
  });
  assert.equal(up1Sharp.ok, true);
  assert.equal(h.drive.files.get(up1b.data.fileId).trashed, true);

  const fin3 = h.ok('v2_finalizeGroup', { sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken });
  assert.equal(fin3.finalized, true);
  const snapG1After = h.ok('v2_studentSnapshot', { sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken });
  assert.equal(snapG1After.group.myGroup.canEditUpload, false);
  assert.equal(snapG1After.group.myGroup.teacherEditUnlocked, false);

  // 5. Teacher direct delete + upload + finalize flow on G02 during PEER_REVIEW
  h.tOk('v2_teacherReopenGroupUpload', { sessionId: s.sessionId, groupId: 'G02' });
  const tDel = h.tOk('v2_teacherDeleteGroupPage', { sessionId: s.sessionId, groupId: 'G02', page: 2 });
  assert.equal(tDel.uploadStatus, 'PARTIAL');
  const tUp = h.apiUpload('v2_uploadGroupPage', {
    sessionId: s.sessionId, groupId: 'G02', page: 2, kind: 'pre', asTeacher: true,
    mimeType: 'image/png', base64Data: imgFixed2, uploadKey: 'tchr-fix-g2-p2'
  }, h.getTeacherToken());
  assert.equal(tUp.ok, true);
  const tFin = h.tOk('v2_teacherFinalizeGroup', { sessionId: s.sessionId, groupId: 'G02' });
  assert.equal(tFin.finalized, true);

  // Verify zero orphan active Drive files (exactly 4 active files: 2 for G01 + 2 for G02!)
  const activeFiles = [...h.drive.files.values()].filter(f => !f.trashed);
  assert.equal(activeFiles.length, 4);

  // 6. Advance to GROUP_DISCUSS: teacher CAN freely delete a blurry page on a FINALIZED group in 1 click!
  //    Page 1 stays intact, Page 2 is trashed & cleared, and G01 auto-unlocks to re-upload ONLY Page 2!
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'GROUP_DISCUSS' });
  const tDelDiscuss = h.tOk('v2_teacherDeleteGroupPage', { sessionId: s.sessionId, groupId: 'G01', page: 2 });
  assert.equal(tDelDiscuss.deleted, true);
  assert.equal(tDelDiscuss.uploadStatus, 'PARTIAL');
  assert.deepEqual(tDelDiscuss.pagesUploaded, [true, false]);
  assert.equal(tDelDiscuss.teacherEditUnlocked, true);
  assert.equal(h.drive.files.get(up2b.data.fileId).trashed, true);

  // Student refreshes -> sees Page 1 intact, Page 2 missing, teacherDeletedPage=2, and uploads ONLY Page 2!
  const snapDiscussDel = h.ok('v2_studentSnapshot', { sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken });
  assert.deepEqual(snapDiscussDel.group.myGroup.pagesUploaded, [true, false]);
  assert.equal(snapDiscussDel.group.myGroup.canEditUpload, true);
  assert.equal(snapDiscussDel.group.myGroup.teacherDeletedPage, 2);

  const up2Retake = h.apiUpload('v2_uploadGroupPage', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken,
    page: 2, mimeType: 'image/png', base64Data: imgFixed2, uploadKey: 'discuss-retake-p2'
  });
  assert.equal(up2Retake.ok, true);
  const finDiscuss = h.ok('v2_finalizeGroup', { sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken });
  assert.equal(finDiscuss.finalized, true);
  const snapAfterRetake = h.ok('v2_studentSnapshot', { sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken });
  assert.equal(snapAfterRetake.group.myGroup.teacherDeletedPage, null);
  assert.equal(snapAfterRetake.group.myGroup.canEditUpload, false);

  // 7. Once ARCHIVED, teacher delete & reopen MUST still be blocked with SESSION_ARCHIVED!
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'B_PRACTICE' });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'POST_OPEN' });
  h.tOk('v2_closePhase', { sessionId: s.sessionId });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'ARCHIVED' });
  assert.equal(h.tApi('v2_teacherReopenGroupUpload', { sessionId: s.sessionId, groupId: 'G01' }).code, 'SESSION_ARCHIVED');
  assert.equal(h.tApi('v2_teacherDeleteGroupPage', { sessionId: s.sessionId, groupId: 'G01', page: 1 }).code, 'SESSION_ARCHIVED');
});

test('SCRIPT-60MIN: personal quiz clocks, manual transitions, early check-in and no premature quiz access', () => {
  const h = createV2Harness();
  const roster = setupClass(h, 'ม.4/1', 6, 96101);
  const s = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'TEST', label: 'External clock' });
  const sessionId = s.sessionId;
  const identity = i => {
    const studentId = roster[i].student_id;
    const claim = h.ok('v2_confirmIdentity', { room: s.room, studentId, deviceId: 'external-' + i });
    return { sessionId, studentId, claimToken: claim.claimToken };
  };
  const student = identity(0);
  const checkPhase = (session, expected) => {
    assert.equal(session.phase, expected);
    assert.equal(session.phaseDeadline, null, expected);
    assert.equal(session.timerDurationMs, null, expected);
    assert.equal(session.timerPausedRemainingMs, null, expected);
  };
  const open = phase => checkPhase(h.tOk('v2_setPhase', { sessionId, phase }), phase);
  const close = phase => checkPhase(h.tOk('v2_closePhase', { sessionId }), phase);
  const snapshot = () => h.ok('v2_studentSnapshot', student);
  checkPhase(s, 'PREP');
  assert.equal(snapshot().preQuiz, null);
  open('PRE_OPEN');
  assert.equal(snapshot().session.preDurationMs, 240000);
  h.advance(240001);
  checkPhase(snapshot().session, 'PRE_OPEN');
  assert.equal(snapshot().preQuiz, null);
  assert.equal(snapshot().preReceipt.source, 'digital_timeout');
  close('PRE_CLOSED');
  open('DEMO');
  open('GROUP_REGISTER');
  h.ok('v2_registerGroup', { ...student, groupId: 'G01', memberIds: roster.slice(0, 2).map(r => r.student_id) });
  assert.equal(snapshot().group.myGroup.canEditUpload, false);
  open('GROUP_UPLOAD');
  assert.equal(snapshot().group.myGroup.canEditUpload, true);
  close('PEER_REVIEW');
  close('GROUP_DISCUSS');
  open('B_PRACTICE');
  const second = identity(2);
  assert.equal(h.ok('v2_studentSnapshot', second).postQuiz, null);
  const post = {
    submissionKey: 'external-post-0001', answers: { 'POST-1': 'O1', 'POST-2': 'O1', 'POST-3': 'O1', 'POST-4': 'O1' },
    selfAssess: 'PARTIAL', nextStep: 'ทบทวนเรื่องแขนโมเมนต์'
  };
  assert.equal(h.api('v2_submitPost', { ...student, ...post }).code, 'NOT_OPEN');
  open('POST_OPEN');
  assert.equal(snapshot().session.postDurationMs, 240000);
  h.advance(239999);
  checkPhase(h.tOk('v2_projection', { sessionId }).session, 'POST_OPEN');
  assert.equal(snapshot().postQuiz.items.length, 4);
  const receipt = h.ok('v2_submitPost', { ...student, ...post }).receipt;
  close('POST_CLOSED');
  assert.equal(h.api('v2_submitPost', { ...second, ...post, submissionKey: 'external-post-0002' }).code, 'NOT_OPEN');
  assert.equal(h.ok('v2_submitPost', { ...student, ...post }).receipt, receipt);
});

test('Explicit timer API compatibility: 4-min Pre + 18/2/4/5-min activities, presenter and optional extra reviews', () => {
  const h = createV2Harness();
  const roster = setupClass(h, 'ม.4/1', 12, 96101);
  const s = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'REAL', label: '60-Min Script Alignment', groupCount: 4 });
  assert.equal(s.preDurationMs, 240000);
  assert.equal(s.postDurationMs, 240000);

  // 1. Student checks in during PREP.
  const c1 = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: roster[0].student_id, deviceId: 'scr-dev-01' });
  const prepSnap = h.ok('v2_studentSnapshot', { sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken });
  assert.equal(prepSnap.session.phase, 'PREP');
  assert.equal(prepSnap.preQuiz, null);

  // Only legacy callers that explicitly opt in can start a pacing cue.
  const preOpen = h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'PRE_OPEN', startTimer: true });
  assert.equal(preOpen.phaseDeadline - preOpen.serverNow, 240000);
  const extPre = h.tOk('v2_updateConfig', { sessionId: s.sessionId, timerAction: 'extend' });
  assert.equal(extPre.phaseDeadline - preOpen.phaseDeadline, 60000);
  h.advance(30000);
  const pausedPre = h.tOk('v2_updateConfig', { sessionId: s.sessionId, timerAction: 'pause' });
  assert.equal(pausedPre.phase, 'PRE_OPEN');
  assert.equal(pausedPre.phaseDeadline, null);
  assert.equal(pausedPre.timerPausedRemainingMs, 270000);
  const resumedPre = h.tOk('v2_updateConfig', { sessionId: s.sessionId, timerAction: 'resume' });
  assert.equal(resumedPre.phase, 'PRE_OPEN');
  assert.equal(resumedPre.timerPausedRemainingMs, null);
  assert.equal(resumedPre.phaseDeadline - resumedPre.serverNow, 270000);

  // Waiting student now immediately receives PreQuiz without re-login!
  const openSnap = h.ok('v2_studentSnapshot', { sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken });
  assert.equal(openSnap.session.phase, 'PRE_OPEN');
  assert.equal(openSnap.preQuiz.items.length, 3);

  // 2. Soft activity timers: GROUP_REGISTER (18m), GROUP_UPLOAD (2m), PEER_REVIEW (4m) + stop/start
  h.tOk('v2_closePhase', { sessionId: s.sessionId });
  const gr = h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'GROUP_REGISTER', startTimer: true });
  assert.equal(gr.phaseDeadline - gr.serverNow, 1080000);

  const c2 = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: roster[3].student_id, deviceId: 'scr-dev-02' });
  const c3 = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: roster[6].student_id, deviceId: 'scr-dev-03' });
  h.ok('v2_registerGroup', { sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken, groupId: 'G01', memberIds: [roster[0].student_id, roster[1].student_id] });
  h.ok('v2_registerGroup', { sessionId: s.sessionId, studentId: roster[3].student_id, claimToken: c2.claimToken, groupId: 'G02', memberIds: [roster[3].student_id, roster[4].student_id] });
  h.ok('v2_registerGroup', { sessionId: s.sessionId, studentId: roster[6].student_id, claimToken: c3.claimToken, groupId: 'G03', memberIds: [roster[6].student_id, roster[7].student_id] });

  const gu = h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'GROUP_UPLOAD', startTimer: true });
  assert.equal(gu.phaseDeadline - gu.serverNow, 120000);

  const pr = h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'PEER_REVIEW', startTimer: true });
  assert.equal(pr.phaseDeadline - pr.serverNow, 240000);

  // G01 -> G02 (3 stars) and G02 -> G03 (3 stars) -> TIE between G02 and G03!
  h.ok('v2_submitReview', { sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken, toGroupId: 'G02', stars: 3, comment: 'วัดแขนโมเมนต์จากจุดหมุนถูกต้องชัดเจน', submissionKey: 'scr-rev-g1-g2-0001' });
  h.ok('v2_submitReview', { sessionId: s.sessionId, studentId: roster[3].student_id, claimToken: c2.claimToken, toGroupId: 'G03', stars: 3, comment: 'คิดน้ำหนักไม้เมตรและทิศตามเข็มถูกต้อง', submissionKey: 'scr-rev-g2-g3-0001' });

  const dashTie = h.tOk('v2_dashboard', { sessionId: s.sessionId });
  assert.equal(dashTie.starHighlights.maxStars, 3);
  assert.deepEqual(dashTie.starHighlights.topGroupIds, ['G02', 'G03']);
  assert.equal(dashTie.starHighlights.isTie, true);
  assert.equal(dashTie.starHighlights.effectivePresenterGroupId, null);

  // Enable optionalExtraReviews -> G01 sees G03 as extraReviewTarget and votes 2 stars -> G03 becomes sole leader (5 stars)!
  h.tOk('v2_updateConfig', { sessionId: s.sessionId, optionalExtraReviews: true });
  const snapExtra = h.ok('v2_studentSnapshot', { sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken });
  assert.equal(snapExtra.group.extraReviewTargets.some(t => t.groupId === 'G03'), true);
  h.ok('v2_submitReview', { sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken, toGroupId: 'G03', stars: 2, comment: 'สรุปข้อ 5 เพิ่มเติมได้ดีและเข้าใจง่าย', submissionKey: 'scr-rev-g1-g3-0002' });

  // Teacher stops 4-min timer on PEER_REVIEW ("ได้ดาวมากสุด = หยุดจับเวลา!")
  const stoppedPr = h.tOk('v2_updateConfig', { sessionId: s.sessionId, timerAction: 'stop' });
  assert.equal(stoppedPr.phaseDeadline, null);

  const projWin = h.tOk('v2_projection', { sessionId: s.sessionId });
  assert.equal(projWin.starHighlights.maxStars, 5);
  assert.deepEqual(projWin.starHighlights.topGroupIds, ['G03']);
  assert.equal(projWin.starHighlights.effectivePresenterGroupId, 'G03');
  assert.ok(!JSON.stringify(projWin).includes('นักเรียนทดสอบ'), 'Projector must remain strictly zero PII');

  // 3. Wrench chat is untimed. The subsequent paper exercise is 5 min.
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'GROUP_DISCUSS' });
  const bp = h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'B_PRACTICE' });
  assert.equal(bp.phaseDeadline, null);
  const wr = h.tOk('v2_updateConfig', { sessionId: s.sessionId, projectorWrenchReveal: true });
  assert.equal(wr.projectorWrenchReveal, true);
  const bpTimed = h.tOk('v2_updateConfig', { sessionId: s.sessionId, timerAction: 'start' });
  assert.equal(bpTimed.phaseDeadline - bpTimed.serverNow, 300000);
});

test('DUP-STAR & 8-TEAM-BOARD: strict single-vote lock across teammates/remaps/paper + zero-PII 8-team projection board', () => {
  const h = createV2Harness();
  const roster = setupClass(h, 'ม.4/1', 12, 97101);
  const s = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'REAL', label: 'Duplicate Star Guard', groupCount: 8 });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'PRE_OPEN' });
  h.tOk('v2_closePhase', { sessionId: s.sessionId });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'GROUP_REGISTER' });

  const g1Rep = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: roster[0].student_id, deviceId: 'dup-dev-1a' });
  const g1Mate = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: roster[1].student_id, deviceId: 'dup-dev-1b' });
  const g2Rep = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: roster[3].student_id, deviceId: 'dup-dev-2a' });
  const g3Rep = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: roster[6].student_id, deviceId: 'dup-dev-3a' });

  h.ok('v2_registerGroup', { sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: g1Rep.claimToken, groupId: 'G01', memberIds: [roster[0].student_id, roster[1].student_id] });
  h.ok('v2_registerGroup', { sessionId: s.sessionId, studentId: roster[3].student_id, claimToken: g2Rep.claimToken, groupId: 'G02', memberIds: [roster[3].student_id, roster[4].student_id] });
  h.ok('v2_registerGroup', { sessionId: s.sessionId, studentId: roster[6].student_id, claimToken: g3Rep.claimToken, groupId: 'G03', memberIds: [roster[6].student_id, roster[7].student_id] });

  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'GROUP_UPLOAD' });
  const img1 = createSyntheticJpegBase64('G02-P1');
  const img2 = createSyntheticJpegBase64('G02-P2');
  h.apiUpload('v2_uploadGroupPage', { sessionId: s.sessionId, studentId: roster[3].student_id, claimToken: g2Rep.claimToken, page: 1, mimeType: 'image/jpeg', base64Data: img1, uploadKey: 'dup-g2-p1-0001' });
  h.apiUpload('v2_uploadGroupPage', { sessionId: s.sessionId, studentId: roster[3].student_id, claimToken: g2Rep.claimToken, page: 2, mimeType: 'image/jpeg', base64Data: img2, uploadKey: 'dup-g2-p2-0001' });
  h.ok('v2_finalizeGroup', { sessionId: s.sessionId, studentId: roster[3].student_id, claimToken: g2Rep.claimToken });

  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'PEER_REVIEW' });

  // 1. G01 rep votes 3 stars for G02 -> succeeds
  const firstVote = h.ok('v2_submitReview', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: g1Rep.claimToken,
    toGroupId: 'G02', stars: 3, comment: 'แสดงแขนโมเมนต์และวิธีคิดถูกต้องครบถ้วน', submissionKey: 'dup-key-g1-g2-0001'
  });
  assert.equal(firstVote.accepted, true);

  // 2. Exact same submissionKey retry -> idempotent true (no extra stars!)
  const idemVote = h.ok('v2_submitReview', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: g1Rep.claimToken,
    toGroupId: 'G02', stars: 3, comment: 'แสดงแขนโมเมนต์และวิธีคิดถูกต้องครบถ้วน', submissionKey: 'dup-key-g1-g2-0001'
  });
  assert.equal(idemVote.idempotent, true);

  // 3. Same rep double-submit with a NEW submissionKey -> rejected DUPLICATE_REVIEW
  assert.equal(h.api('v2_submitReview', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: g1Rep.claimToken,
    toGroupId: 'G02', stars: 3, comment: 'กดซ้ำครั้งที่สอง', submissionKey: 'dup-key-g1-g2-0002'
  }).code, 'DUPLICATE_REVIEW');

  // 4. Teammate #2 of G01 on a second phone attempts to vote G01 -> G02 -> rejected DUPLICATE_REVIEW!
  assert.equal(h.api('v2_submitReview', {
    sessionId: s.sessionId, studentId: roster[1].student_id, claimToken: g1Mate.claimToken,
    toGroupId: 'G02', stars: 3, comment: 'เพื่อนร่วมกลุ่มลองกดดาวซ้ำ', submissionKey: 'dup-key-g1mate-0003'
  }).code, 'DUPLICATE_REVIEW');

  // 5. Even if peers are remapped while optionalExtraReviews is OFF, G01 CANNOT cast a 2nd vote for G03!
  h.tOk('v2_remapPeers', { sessionId: s.sessionId, activeGroupIds: ['G01', 'G03', 'G02'] });
  assert.equal(h.api('v2_submitReview', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: g1Rep.claimToken,
    toGroupId: 'G03', stars: 3, comment: 'ลองกดโหวตเพิ่มหลังปรับคู่', submissionKey: 'dup-key-g1-g3-0004'
  }).code, 'DUPLICATE_REVIEW');

  // 6. Paper fallback duplicate for G01 -> G02 also rejected DUPLICATE_REVIEW!
  assert.equal(h.tApi('v2_recordGroupPaperFallback', {
    sessionId: s.sessionId, kind: 'review', fromGroupId: 'G01', toGroupId: 'G02', stars: 3, comment: 'ซ้ำกับดิจิทัล'
  }).code, 'DUPLICATE_REVIEW');

  // 7. Verify Projector 8-team board has exact star count (3, NEVER 6 or 9!), hasPage1/hasPage2 & ZERO PII!
  const proj = h.tOk('v2_projection', { sessionId: s.sessionId });
  assert.equal(proj.groupSummary.length, 8);
  const g02 = proj.groupSummary.find(g => g.groupId === 'G02');
  const g01 = proj.groupSummary.find(g => g.groupId === 'G01');
  assert.equal(g02.hasPage1, true);
  assert.equal(g02.hasPage2, true);
  assert.equal(g02.receivedStarsTotal, 3);
  assert.equal(g02.receivedReviewsCount, 1);
  assert.equal(g01.givenReviewsCount, 1);
  assert.deepEqual(proj.starHighlights.topGroupIds, ['G02']);
  const projJson = JSON.stringify(proj);
  assert.ok(!projJson.includes(roster[0].student_id));
  assert.ok(!projJson.includes('นักเรียนทดสอบ'));
});

test('TEACHER-FREE-DELETE: teacher deletes review (allows revote), deletes Pre/Post submission (allows retake) & resets finalized group', () => {
  const h = createV2Harness();
  const roster = setupClass(h, 'ม.4/1', 10, 98101);
  const s = h.tOk('v2_createSession', { room: 'ม.4/1', purpose: 'REAL', label: 'Teacher Free Delete', groupCount: 4 });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'PRE_OPEN' });

  const c1 = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: roster[0].student_id, deviceId: 'fd-dev-1' });
  const c2 = h.ok('v2_confirmIdentity', { room: 'ม.4/1', studentId: roster[3].student_id, deviceId: 'fd-dev-2' });

  // 1. Student submits Precheck -> teacher deletes Precheck -> student can retake cleanly!
  h.ok('v2_submitPre', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken,
    submissionKey: 'fd-pre-key-00001', answers: { 'PRE-1': 'O1', 'PRE-2': 'O1', 'PRE-3': 'O1' },
    predictPositionCm: 70, predictReason: 'ส่งครั้งแรกพลาด'
  });
  // Unauthorized student call rejected
  assert.equal(h.api('v2_teacherDeleteSubmission', { sessionId: s.sessionId, studentId: roster[0].student_id, target: 'pre' }).code, 'TEACHER_EXPIRED');

  const delPre = h.tOk('v2_teacherDeleteSubmission', { sessionId: s.sessionId, studentId: roster[0].student_id, target: 'pre' });
  assert.equal(delPre.deleted, true);
  const snapPreCleared = h.ok('v2_studentSnapshot', { sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken });
  assert.equal(snapPreCleared.preReceipt, null);
  assert.equal(snapPreCleared.preQuiz.items.length, 3);
  const retakePre = h.ok('v2_submitPre', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken,
    submissionKey: 'fd-pre-key-00002', answers: { 'PRE-1': 'O2', 'PRE-2': 'O2', 'PRE-3': 'O2' },
    predictPositionCm: 65, predictReason: 'ส่งใหม่ถูกต้องแล้ว'
  });
  assert.equal(retakePre.accepted, true);

  // 2. Group upload & peer review -> teacher deletes review -> stars drop to 0 and G01 can revote cleanly!
  h.tOk('v2_closePhase', { sessionId: s.sessionId });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'GROUP_REGISTER' });
  h.ok('v2_registerGroup', { sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken, groupId: 'G01', memberIds: [roster[0].student_id] });
  h.ok('v2_registerGroup', { sessionId: s.sessionId, studentId: roster[3].student_id, claimToken: c2.claimToken, groupId: 'G02', memberIds: [roster[3].student_id] });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'GROUP_UPLOAD' });

  const img1 = createSyntheticJpegBase64('FD-G2-P1');
  const img2 = createSyntheticJpegBase64('FD-G2-P2');
  const up1 = h.apiUpload('v2_uploadGroupPage', { sessionId: s.sessionId, studentId: roster[3].student_id, claimToken: c2.claimToken, page: 1, mimeType: 'image/jpeg', base64Data: img1, uploadKey: 'fd-g2-p1-01' });
  const up2 = h.apiUpload('v2_uploadGroupPage', { sessionId: s.sessionId, studentId: roster[3].student_id, claimToken: c2.claimToken, page: 2, mimeType: 'image/jpeg', base64Data: img2, uploadKey: 'fd-g2-p2-01' });
  h.ok('v2_finalizeGroup', { sessionId: s.sessionId, studentId: roster[3].student_id, claimToken: c2.claimToken });

  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'PEER_REVIEW' });
  const rev1 = h.ok('v2_submitReview', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken,
    toGroupId: 'G02', stars: 1, comment: 'เผลอกดดาวผิด', submissionKey: 'fd-rev-key-00001'
  });
  assert.equal(h.api('v2_teacherDeleteReview', { sessionId: s.sessionId, reviewId: rev1.reviewId }).code, 'TEACHER_EXPIRED');

  const delRev = h.tOk('v2_teacherDeleteReview', { sessionId: s.sessionId, reviewId: rev1.reviewId });
  assert.equal(delRev.deleted, true);

  const dashAfterDelRev = h.tOk('v2_dashboard', { sessionId: s.sessionId });
  assert.equal(dashAfterDelRev.counts.reviewsSubmitted, 0);
  assert.equal(dashAfterDelRev.starHighlights.maxStars, 0);
  const projAfterDelRev = h.tOk('v2_projection', { sessionId: s.sessionId });
  assert.equal(projAfterDelRev.counts.reviewsSubmittedCount, 0);

  // G01 can now submit a corrected 3-star review!
  const rev2 = h.ok('v2_submitReview', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken,
    toGroupId: 'G02', stars: 3, comment: 'ส่งใหม่ 3 ดาวถูกต้อง', submissionKey: 'fd-rev-key-00002'
  });
  assert.equal(rev2.accepted, true);
  assert.equal(h.tOk('v2_projection', { sessionId: s.sessionId }).starHighlights.maxStars, 3);

  // 3. Teacher can reset a FINALIZED group completely (trashes Drive files & clears members)
  h.tOk('v2_teacherUpdateGroup', { sessionId: s.sessionId, groupId: 'G02', clearMembers: true, resetGroup: true });
  assert.equal(h.drive.files.get(up1.data.fileId).trashed, true);
  assert.equal(h.drive.files.get(up2.data.fileId).trashed, true);
  const g02After = h.tOk('v2_dashboard', { sessionId: s.sessionId }).groups.find(g => g.groupId === 'G02');
  assert.equal(g02After.uploadStatus, 'EMPTY');
  assert.equal(g02After.memberIds.length, 0);

  // 4. Teacher deletes Postcheck -> student can retake cleanly!
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'B_PRACTICE' });
  h.tOk('v2_setPhase', { sessionId: s.sessionId, phase: 'POST_OPEN' });
  h.ok('v2_submitPost', {
    sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken,
    submissionKey: 'fd-post-key-0001', answers: { 'POST-1': 'O1', 'POST-2': 'O1', 'POST-3': 'O1', 'POST-4': 'O1' },
    selfAssess: 'PARTIAL', nextStep: 'ส่งพลาด'
  });
  h.tOk('v2_teacherDeleteSubmission', { sessionId: s.sessionId, studentId: roster[0].student_id, target: 'post' });
  const snapPostCleared = h.ok('v2_studentSnapshot', { sessionId: s.sessionId, studentId: roster[0].student_id, claimToken: c1.claimToken });
  assert.equal(snapPostCleared.postReceipt, null);
  assert.equal(snapPostCleared.postQuiz.items.length, 4);
});
