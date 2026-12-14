/**
 * Concurrent HTTP clients against the real doPost entry point on loopback.
 * The synthetic GAS VM executes handlers serially. Timings measure this local
 * fixture only and cannot predict Apps Script lock waits, quotas or latency.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createSyntheticRoster, createV2Harness } from './mock_gas_v2.mjs';

async function localEndpoint(t, h) {
  const server = createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const contents = Buffer.concat(chunks).toString('utf8');
      const result = h.ctx.doPost({ postData: { contents } });
      res.writeHead(200, { 'Content-Type': result.getMimeType() });
      res.end(result.getContent());
    } catch (error) {
      res.writeHead(500).end(String(error));
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}/exec`;
  return async (action, data) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, data }),
      signal: AbortSignal.timeout(10000)
    });
    assert.equal(response.status, 200);
    return response.json();
  };
}

test('30 students plus 10 parallel clients sharing one student ID keep one deadline and receipt per student', async t => {
  const h = createV2Harness();
  const room = 'ม.4/1', joinPin = '4321';
  const rows = createSyntheticRoster(room, 30);
  h.tOk('v2_schemaInit', { dryRun: false });
  const { commitHash } = h.tOk('v2_importRosterPreview', { rows, mode: 'merge' });
  h.tOk('v2_importRosterCommit', { rows, mode: 'merge', commitHash });
  const { sessionId } = h.tOk('v2_createSession', { room, purpose: 'TEST', requirePin: true, joinPin });
  h.tOk('v2_setPhase', { sessionId, phase: 'PRE_OPEN' });
  h.advance(25000); // The teacher's phase opening must not consume student time.

  const rpc = await localEndpoint(t, h);
  const ok = async (action, data) => {
    const result = await rpc(action, data);
    assert.equal(result.ok, true, `${action}: ${result.code}`);
    return result.data;
  };
  const wave = async (label, inputs, run) => {
    const ms = [];
    const results = await Promise.all(inputs.map(async input => {
      const start = performance.now();
      const result = await run(input);
      ms.push(Math.round(performance.now() - start));
      return result;
    }));
    ms.sort((a, b) => a - b);
    const pct = p => ms[Math.ceil(ms.length * p) - 1];
    t.diagnostic(`Local mock ${label} (n=${ms.length}) p50=${pct(.50)}ms p95=${pct(.95)}ms max=${pct(1)}ms`);
    return results;
  };

  const ids = rows.map(row => row.student_id);
  const identity = studentId => ({ room, studentId, joinPin, menu: 'pre' });
  for (const action of ['v2_lookupStudent', 'v2_confirmIdentity']) {
    assert.equal((await rpc(action, { ...identity(ids[0]), joinPin: '0000' })).code, 'INVALID_PIN');
  }
  h.book.resetStats();
  const clients = await wave('lookup + confirm', [...ids, ...Array(10).fill(ids[0])], async studentId => {
    const lookup = await ok('v2_lookupStudent', identity(studentId));
    assert.equal(lookup.studentId, studentId);
    const { claimToken, snapshot } = await ok('v2_confirmIdentity', identity(studentId));
    assert.equal(snapshot.student.studentId, studentId);
    assert.equal(snapshot.preQuiz.startedAt, h.now());
    assert.equal(snapshot.preQuiz.deadlineAt, h.now() + 240000);
    return { sessionId, studentId, claimToken, menu: 'pre' };
  });
  t.diagnostic(`Local mock sheet operations for all joins: ${JSON.stringify(h.book.stats)}`);
  assert.equal((await rpc('v2_studentSnapshot', { ...clients[0], studentId: ids[1] })).code, 'CLAIM_INVALID');

  const start = h.now();
  h.advance(15000);
  const rejoin = await ok('v2_confirmIdentity', identity(ids[0]));
  assert.equal(rejoin.snapshot.preQuiz.startedAt, start);
  await wave('snapshot', clients, async client => {
    const { student, preQuiz } = await ok('v2_studentSnapshot', client);
    assert.equal(student.studentId, client.studentId);
    assert.equal(preQuiz.deadlineAt, start + 240000);
  });

  const payload = client => ({
    ...client, submissionKey: `synthetic-submit-${client.studentId}`,
    answers: { 'PRE-1': 'O1', 'PRE-2': 'O2', 'PRE-3': 'O3' },
    predictPositionCm: 70, predictReason: 'ทดสอบพร้อมกัน'
  });
  const submissions = await wave('submit + retries', clients, client => ok('v2_submitPre', payload(client)));
  const receipts = submissions.map(result => {
    assert.equal(result.accepted, true);
    assert.match(result.receipt, /^PRE-/);
    return result.receipt;
  });
  assert.equal(new Set(receipts).size, 30);
  assert.ok(receipts.slice(30).every(receipt => receipt === receipts[0]));
  const changed = { ...payload(clients.at(-1)), submissionKey: 'synthetic-second-entry', predictPositionCm: 20 };
  assert.equal((await rpc('v2_submitPre', changed)).code, 'SUBMISSION_CONFLICT');
  const afterSubmit = await ok('v2_confirmIdentity', identity(ids[0]));
  assert.equal(afterSubmit.snapshot.preReceipt.receipt, receipts[0]);
  assert.equal(afterSubmit.snapshot.preQuiz, null);
  const { counts, students } = h.tOk('v2_dashboard', { sessionId });
  assert.equal(counts.confirmedCount, 30);
  assert.equal(counts.preDigitalCount, 30);
  assert.equal(students.length, 30);
  for (const student of students) {
    assert.equal(student.preReceipt, receipts[ids.indexOf(student.studentId)]);
    assert.equal(student.predictPositionCm, 70);
  }

  // Two devices contribute different answers to one draft. The other 29
  // students leave every item blank. All clients disconnect before timeout.
  h.tOk('v2_setPhase', { sessionId, phase: 'POST_OPEN' });
  h.advance(20000);
  const postClients = clients.map(client => ({ ...client, menu: 'post' }));
  const attempts = await wave('start Postcheck', postClients, async client => {
    const { postQuiz } = await ok('v2_studentSnapshot', client);
    assert.equal(postQuiz.startedAt, h.now());
    assert.equal(postQuiz.deadlineAt, h.now() + 240000);
    return postQuiz.attemptId;
  });
  assert.equal(attempts[0], attempts.at(-1));
  await Promise.all([0, postClients.length - 1].map((index, i) =>
    ok('v2_saveQuizDraft', { ...postClients[index], kind: 'post', attemptId: attempts[index],
      patch: { [`POST-${i + 1}`]: `O${i + 1}` } })
  ));
  h.advance(239999);
  assert.equal(h.tOk('v2_dashboard', { sessionId }).counts.postDigitalCount, 0);
  h.advance(2);
  const timedOut = h.tOk('v2_dashboard', { sessionId });
  assert.equal(timedOut.counts.postDigitalCount, 30);
  assert.equal(timedOut.counts.postAutoCount, 30);
  assert.equal(timedOut.pairedOutcomes.rawPostSummary.n, 0);
  assert.deepEqual(timedOut.postDistribution.map(item => item.denominator), [1, 1, 0, 0]);
  for (const student of timedOut.students) {
    assert.equal(student.postSource, 'digital_timeout');
    assert.equal(student.postRawScore, null);
    assert.deepEqual(student.postAutoFilled, student.studentId === ids[0]
      ? ['POST-3', 'POST-4'] : ['POST-1', 'POST-2', 'POST-3', 'POST-4']);
    assert.equal(student.preReceipt, receipts[ids.indexOf(student.studentId)]);
  }
  const postReceipts = new Map(timedOut.students.map(st => [st.studentId, st.postReceipt]));
  assert.equal(new Set(postReceipts.values()).size, 30);
  await wave('reconnect after timeout', postClients, async client => {
    const { postReceipt, postQuiz } = await ok('v2_studentSnapshot', client);
    assert.equal(postQuiz, null);
    assert.match(postReceipt.receipt, /^POST-/);
    assert.equal(postReceipt.receipt, postReceipts.get(client.studentId));
  });
});

test('39-student (ม.4/4) emergency performance invariants: zero-Sheet warm drafts, instant revocation, single-read roster/images & 10-group upload', async t => {
  const h = createV2Harness();
  const room = 'ม.4/4', joinPin = '9444';
  const rows = createSyntheticRoster(room, 39, 40401);
  h.tOk('v2_schemaInit', { dryRun: false });
  const { commitHash } = h.tOk('v2_importRosterPreview', { rows, mode: 'merge' });

  // Roster commit must read ML_Students only ONCE (not twice).
  h.book.resetStats();
  h.tOk('v2_importRosterCommit', { rows, mode: 'merge', commitHash });
  assert.equal(h.book.stats.tabReads.ML_Students, 1, 'v2_importRosterCommit should read ML_Students only once');

  const { sessionId } = h.tOk('v2_createSession', { room, purpose: 'TEST', requirePin: true, joinPin, groupCount: 10 });
  h.tOk('v2_setPhase', { sessionId, phase: 'PRE_OPEN' });
  h.advance(1000);

  const rpc = await localEndpoint(t, h);
  const ok = async (action, data) => {
    const result = await rpc(action, data);
    assert.equal(result.ok, true, `${action}: ${result.code}`);
    return result.data;
  };
  const wave = async (label, inputs, run) => {
    const ms = [];
    const results = await Promise.all(inputs.map(async input => {
      const start = performance.now();
      const result = await run(input);
      ms.push(Math.round(performance.now() - start));
      return result;
    }));
    ms.sort((a, b) => a - b);
    const pct = p => ms[Math.ceil(ms.length * p) - 1];
    t.diagnostic(`39-student ${label} (n=${ms.length}) p50=${pct(.50)}ms p95=${pct(.95)}ms max=${pct(1)}ms`);
    return results;
  };

  // Warm metadata cache once, then measure 39 concurrent joins.
  await ok('v2_roomsStatus', {});
  h.book.resetStats();
  const clients = await wave('lookup + confirm', rows.map(r => r.student_id), async studentId => {
    await ok('v2_lookupStudent', { room, studentId, joinPin });
    const { claimToken, snapshot } = await ok('v2_confirmIdentity', { room, studentId, joinPin, menu: 'pre' });
    return { sessionId, studentId, claimToken, attemptId: snapshot.preQuiz.attemptId, menu: 'pre' };
  });
  assert.equal(h.book.stats.tabReads.ML_Settings || 0, 0, 'Warm joins should not re-read ML_Settings');
  assert.equal(h.book.stats.tabReads.ML_Sessions || 0, 0, 'Warm joins should not re-read ML_Sessions');
  assert.equal(h.book.stats.tabReads.ML_Audit || 0, 0, 'Audit append should use cached headers');

  // 39 concurrent warm quiz draft writes must perform ZERO Google Sheets reads!
  h.book.resetStats();
  await wave('warm batched drafts', clients, client =>
    ok('v2_saveQuizDraft', {
      sessionId: client.sessionId,
      studentId: client.studentId,
      claimToken: client.claimToken,
      kind: 'pre',
      attemptId: client.attemptId,
      patch: { 'PRE-1': 'O1', 'PRE-2': 'O2', 'PRE-3': 'O3', predictPositionCm: 65, predictReason: 'สมดุลโมเมนต์' }
    })
  );
  assert.deepEqual(h.book.stats.tabReads, {}, 'Warm v2_saveQuizDraft must perform ZERO Google Sheets reads');

  // Teacher claim revocation must IMMEDIATELY invalidate the warm draft cache!
  h.tOk('v2_resetClaim', { sessionId, studentId: clients[0].studentId });
  const revokedRes = await rpc('v2_saveQuizDraft', {
    sessionId: clients[0].sessionId,
    studentId: clients[0].studentId,
    claimToken: clients[0].claimToken,
    kind: 'pre',
    attemptId: clients[0].attemptId,
    patch: { 'PRE-1': 'O2' }
  });
  assert.equal(revokedRes.ok, false);
  assert.equal(revokedRes.code, 'CLAIM_INVALID');

  // Re-confirm student 0 so all 39 can submit Precheck concurrently.
  const re0 = await ok('v2_confirmIdentity', { room, studentId: clients[0].studentId, joinPin, menu: 'pre' });
  clients[0].claimToken = re0.claimToken;
  clients[0].attemptId = re0.snapshot.preQuiz.attemptId;

  const preReceipts = await wave('39 concurrent Precheck submits', clients, client =>
    ok('v2_submitPre', {
      sessionId: client.sessionId,
      studentId: client.studentId,
      claimToken: client.claimToken,
      attemptId: client.attemptId,
      submissionKey: `synthetic-m44-pre-${client.studentId}`,
      answers: { 'PRE-1': 'O1', 'PRE-2': 'O2', 'PRE-3': 'O3' },
      predictPositionCm: 65,
      predictReason: 'สมดุลโมเมนต์'
    })
  );
  assert.equal(new Set(preReceipts.map(r => r.receipt)).size, 39);

  // Move to GROUP_UPLOAD, register 1 group, upload 2 pages, and verify single-read v2_getGroupImage.
  h.tOk('v2_setPhase', { sessionId, phase: 'GROUP_UPLOAD' });
  const g1Members = clients.slice(0, 4).map(c => c.studentId);
  await ok('v2_registerGroup', {
    sessionId, studentId: clients[0].studentId, claimToken: clients[0].claimToken,
    groupId: 'G01', memberIds: g1Members
  });
  const jpeg = Buffer.from([
    0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, ...Buffer.from('PERF-TEST-IMG'), 0xFF, 0xD9
  ]).toString('base64');
  for (const page of [1, 2]) {
    const up = h.apiUpload('v2_uploadGroupPage', {
      sessionId, studentId: clients[0].studentId, claimToken: clients[0].claimToken,
      page, mimeType: 'image/jpeg', base64Data: jpeg, uploadKey: `m44-g01-p${page}-key`
    });
    assert.equal(up.ok, true);
    assert.equal(Array.isArray(up.data.pagesUploaded), true);
  }
  assert.equal(h.drive.lockHeldDuringDriveCreate, false);

  h.book.resetStats();
  const imgRes = await ok('v2_getGroupImage', {
    sessionId, studentId: clients[0].studentId, claimToken: clients[0].claimToken,
    groupId: 'G01', page: 'both'
  });
  assert.ok(imgRes.page1 && imgRes.page2);
  assert.equal(h.book.stats.tabReads.R001_Groups, 1, 'v2_getGroupImage must read Groups tab only ONCE');
  assert.equal(h.book.stats.tabReads.R001_Responses, 1, 'v2_getGroupImage must read only 1 student row');
});
