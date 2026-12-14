import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSyntheticRoster, createV2Harness } from './mock_gas_v2.mjs';

const duration = 240_000;

function classroom() {
  const h = createV2Harness();
  const room = 'ม.4/1';
  const rows = createSyntheticRoster(room, 3);
  h.tOk('v2_schemaInit', { dryRun: false });
  const { commitHash } = h.tOk('v2_importRosterPreview', { rows, mode: 'merge' });
  h.tOk('v2_importRosterCommit', { rows, mode: 'merge', commitHash });
  const { sessionId, tabName } = h.tOk('v2_createSession', { room, purpose: 'TEST' });
  const teacher = (action, data = {}) => h.tOk(action, { sessionId, ...data });
  const phase = (phase, options) => teacher('v2_setPhase', { phase, ...options });
  const login = i => {
    const studentId = rows[i].student_id;
    const { claimToken } = h.ok('v2_confirmIdentity', { room, studentId });
    return { sessionId, studentId, claimToken };
  };
  const snapshot = (who, menu = 'pre') => h.ok('v2_studentSnapshot', { ...who, menu });
  const saved = (who, kind) => {
    const row = h.ctx.mlReadTab_(h.book, tabName + '_Responses').find(r => r.student_id === who.studentId);
    return JSON.parse(row[kind + '_answers_json']);
  };
  return { h, teacher, phase, login, snapshot, saved };
}

function manualPre(who, quiz) {
  return {
    ...who, attemptId: quiz.attemptId, submissionKey: 'manual-before-deadline',
    answers: { 'PRE-1': 'O1', 'PRE-2': 'O1', 'PRE-3': 'O1' },
    predictPositionCm: 72, predictReason: 'คำตอบที่ส่งเอง'
  };
}

test('Only opening a quiz starts its clock. Closing the gate blocks new starts and honors existing deadlines', () => {
  const { h, teacher, phase, login, snapshot } = classroom();
  const a = login(0), b = login(1), c = login(2);
  assert.equal(snapshot(a).preQuiz, null);
  h.advance(duration);
  phase('PRE_OPEN');
  assert.equal(snapshot(a, 'room').preQuiz, null);
  assert.equal(snapshot(b, 'group').preQuiz, null);
  h.advance(60_000);
  const first = snapshot(a).preQuiz;
  assert.equal(first.deadlineAt, h.now() + duration);
  h.advance(40_000);
  const second = snapshot(b).preQuiz;
  assert.equal(second.deadlineAt, first.deadlineAt + 40_000);
  teacher('v2_closePhase');
  assert.equal(teacher('v2_dashboard').counts.preInProgress, 2);
  assert.equal(snapshot(c).preQuiz, null);
  assert.equal(snapshot(a).preQuiz.deadlineAt, first.deadlineAt);
  h.advance(first.deadlineAt - h.now());
  assert.equal(teacher('v2_projection').counts.preSubmittedCount, 1);
  assert.equal(teacher('v2_dashboard').counts.preInProgress, 1);
  assert.equal(snapshot(a).preReceipt.source, 'digital_timeout');
  assert.equal(snapshot(b).preQuiz.deadlineAt, second.deadlineAt);
  h.advance(second.deadlineAt - h.now() - 1);
  const manual = h.ok('v2_submitPre', manualPre(b, second));
  assert.equal(manual.source, 'digital');
  h.advance(duration);
  const dash = teacher('v2_dashboard');
  assert.equal(dash.counts.preInProgress, 0);
  assert.equal(dash.counts.preDigitalCount, 2);
  assert.equal(dash.counts.preAutoCount, 1);
  assert.equal(snapshot(b).preReceipt.receipt, manual.receipt);
  assert.equal(snapshot(c).preReceipt, null);
});

test('A delayed snapshot from a second device cannot restart an already submitted quiz', () => {
  const { h, phase, login, snapshot, teacher } = classroom();
  phase('PRE_OPEN');
  const a = login(0), b = login(0);
  const quiz = snapshot(a).preQuiz;
  const receivedAt = h.now();
  const stale = h.ctx.mlRequireStudentClaim_(h.book, b, true, true);
  h.advance(1500);
  const receipt = h.ok('v2_submitPre', manualPre(a, quiz));
  const concurrent = h.ctx.mlStudentSnapshotFromAuth_(stale, { menu: 'pre' }, receivedAt);
  assert.equal(concurrent.preReceipt.receipt, receipt.receipt);
  assert.equal(concurrent.preQuiz, null);
  assert.equal(teacher('v2_dashboard').counts.preInProgress, 0);
});

test('A delayed snapshot from a revoked login cannot start a quiz after teacher resetClaim', () => {
  const { h, phase, login, teacher } = classroom();
  phase('PRE_OPEN');
  const a = login(0);
  const receivedAt = h.now();
  const stale = h.ctx.mlRequireStudentClaim_(h.book, a, true, true);
  h.advance(500);
  teacher('v2_resetClaim', { studentId: a.studentId });
  assert.throws(
    () => h.ctx.mlStudentSnapshotFromAuth_(stale, { menu: 'pre' }, receivedAt),
    err => err && err.message === 'CLAIM_INVALID'
  );
  assert.equal(teacher('v2_dashboard').counts.preInProgress, 0);
});

test('At the deadline the shared draft wins over late edits and manual submits, preserving zero and written reasons', () => {
  const { h, teacher, phase, login, snapshot, saved } = classroom();
  phase('PRE_OPEN');
  const a = login(0), quiz = snapshot(a).preQuiz;
  const form = { kind: 'pre', attemptId: quiz.attemptId };
  h.ok('v2_saveQuizDraft', { ...a, ...form, patch: { 'PRE-1': 'O3', predictPositionCm: 0 } });
  h.advance(duration - 1);
  const other = login(0), shared = snapshot(other).preQuiz;
  assert.equal(shared.deadlineAt, quiz.deadlineAt);
  assert.equal(shared.draft.answers['PRE-1'], 'O3');
  const edit = { ...other, ...form, patch: { predictReason: 'ปลายคานด้านซ้าย' } };
  h.ok('v2_saveQuizDraft', edit);
  h.advance(1);
  assert.equal(h.api('v2_saveQuizDraft', { ...edit, patch: { 'PRE-1': 'O2' } }).code, 'DEADLINE_PASSED');
  const late = manualPre(a, quiz);
  const receipt = h.ok('v2_submitPre', late);
  assert.equal(receipt.source, 'digital_timeout');
  assert.equal(receipt.submittedAtServer, quiz.deadlineAt);
  assert.deepEqual(receipt.autoFilled, ['PRE-2', 'PRE-3']);
  const answers = saved(a, 'pre');
  assert.equal(answers.opaque['PRE-1'], 'O3');
  for (const id of receipt.autoFilled) assert.match(answers.opaque[id], /^O[1-4]$/);
  h.advance(30_000);
  assert.equal(h.ok('v2_submitPre', late).receipt, receipt.receipt);
  assert.deepEqual(saved(a, 'pre'), answers);
  const dash = teacher('v2_dashboard');
  assert.equal(dash.students[0].predictPositionCm, 0);
  assert.equal(dash.students[0].predictReason, edit.patch.predictReason);
  assert.deepEqual(dash.predictHistogram.bars, [{ positionCm: 0, count: 1, pct: 100 }]);
});

test('Reports count auto-receipts once, exclude guesses from learning statistics, and label exported answers', () => {
  const { h, teacher, phase, login, snapshot } = classroom();
  const a = login(0), b = login(1);
  phase('PRE_OPEN');
  h.ok('v2_saveQuizDraft', { ...a, kind: 'pre', attemptId: snapshot(a).preQuiz.attemptId, patch: { 'PRE-1': 'O2' } });
  snapshot(b);
  h.advance(duration + 1);
  phase('POST_OPEN');
  h.ok('v2_saveQuizDraft', { ...a, kind: 'post', attemptId: snapshot(a, 'post').postQuiz.attemptId,
    patch: { 'POST-1': 'O3', 'POST-2': 'O2', selfAssess: 'PARTIAL', nextStep: 'ทบทวนโมเมนต์' } });
  snapshot(b, 'post');
  teacher('v2_updateConfig', { projectorPostAggregate: true });
  teacher('v2_closePhase');
  h.advance(duration + 1);
  const exp = teacher('v2_exportRound');
  const summary = exp.anonymizedSummaryJson;
  const projector = teacher('v2_projection');
  const dash = teacher('v2_dashboard');
  assert.equal(projector.counts.preSubmittedCount, 2);
  assert.equal(projector.counts.postSubmittedCount, 2);
  for (const view of [dash, projector, summary]) {
    assert.equal(view.predictHistogram.n, 0);
    assert.deepEqual(view.preDistribution.map(q => q.denominator), [1, 0, 0]);
    assert.deepEqual(view.postDistribution.map(q => q.denominator), [1, 1, 0, 0]);
  }
  assert.deepEqual(summary.pairedOutcomes.pairedItems.map(p => p.pairedN), [1, 0, 0]);
  assert.equal(summary.pairedOutcomes.post4Application.n, 0);
  assert.equal(summary.pairedOutcomes.exitSelfAssess.n, 1);
  assert.deepEqual(summary.exitReflectionsAnonymized, [{ selfAssess: 'PARTIAL', nextStep: 'ทบทวนโมเมนต์' }]);
  assert.match(exp.privateRawCsv, /PRE-1 PRE-2 PRE-3 PREDICT-4/);
  const blank = exp.privateRawJson.students[1];
  assert.ok(Number.isFinite(blank.predictPositionCm));
  assert.ok(blank.predictPositionCm >= 0 && blank.predictPositionCm <= 100 && Number.isInteger(blank.predictPositionCm * 2));
  assert.deepEqual(blank.postCorrect, [null, null, null, null]);
  assert.equal(blank.predictReason, null);
  assert.equal(blank.nextStep, null);
});

test('Resetting login preserves the clock. A teacher-authorized retake starts clean and archiving finishes it early', () => {
  const { h, teacher, phase, login, snapshot } = classroom();
  phase('PRE_OPEN', { splitPredictGate: true });
  const a = login(0), first = snapshot(a).preQuiz;
  const draft = { kind: 'pre', attemptId: first.attemptId, patch: { 'PRE-1': 'O4' } };
  h.ok('v2_saveQuizDraft', { ...a, ...draft });
  h.advance(35_000);
  teacher('v2_resetClaim', { studentId: a.studentId });
  const renewed = login(0);
  assert.equal(snapshot(renewed).preQuiz.deadlineAt, first.deadlineAt);
  h.advance(duration);
  assert.deepEqual(snapshot(renewed).preReceipt.autoFilled, ['PRE-2', 'PRE-3']);
  teacher('v2_teacherDeleteSubmission', { studentId: a.studentId, target: 'pre' });
  const retake = snapshot(renewed).preQuiz;
  assert.notEqual(retake.attemptId, first.attemptId);
  assert.equal(retake.deadlineAt, h.now() + duration);
  assert.deepEqual(retake.draft.answers, {});
  assert.equal(h.api('v2_saveQuizDraft', { ...renewed, ...draft }).code, 'NOT_OPEN');
  assert.equal(h.api('v2_submitPre', manualPre(renewed, first)).code, 'NOT_OPEN');
  phase('ARCHIVED');
  const closed = snapshot(renewed);
  assert.equal(closed.preQuiz, null);
  assert.equal(closed.preReceipt.source, 'digital_archive');
  assert.equal(closed.preReceipt.submittedAtServer, h.now());
  assert.equal(teacher('v2_dashboard').counts.preAutoCount, 1);
});
