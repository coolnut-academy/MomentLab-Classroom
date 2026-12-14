/**
 * Real Google Apps Script STAGING 39-Student Concurrent Load Test for Moment Lab Classroom V2.0.
 *
 * SAFETY GUARDRAILS:
 *   - NEVER targets production URL from web/app.js (hard-blocked!).
 *   - Requires explicit --url <staging-exec-url> --teacher-code <staging-code> --confirm-staging.
 *   - Uses synthetic ม.4/4 students (94401..94439) in a TEST-purpose staging round.
 *
 * Usage:
 *   node scripts/staging_load_test.mjs \
 *     --url "https://script.google.com/macros/s/<STAGING_DEPLOYMENT_ID>/exec" \
 *     --teacher-code "<STAGING_TEACHER_CODE>" \
 *     --confirm-staging \
 *     [--students 39] [--room "ม.4/4"] [--stagger-ms 3000]
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

function parseArgs(argv) {
  const args = { students: 39, room: 'ม.4/4', staggerMs: 2500, confirmStaging: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--url') args.url = argv[++i];
    else if (k === '--teacher-code') args.teacherCode = argv[++i];
    else if (k === '--students') args.students = Math.max(1, Math.min(39, Number(argv[++i]) || 39));
    else if (k === '--room') args.room = argv[++i];
    else if (k === '--stagger-ms') args.staggerMs = Math.max(0, Number(argv[++i]) || 0);
    else if (k === '--confirm-staging') args.confirmStaging = true;
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
if (!args.url || !args.teacherCode || !args.confirmStaging) {
  console.error('Refusing to run: provide --url <staging-url> --teacher-code <code> --confirm-staging');
  process.exit(2);
}

// Block running against the production URL embedded in web/app.js!
const appJs = readFileSync(ROOT + 'web/app.js', 'utf8');
const prodMatch = appJs.match(/const DEPLOYED_URL = "([^"]+)"/);
if (prodMatch && prodMatch[1] && args.url.trim().replace(/\/+$/, '') === prodMatch[1].trim().replace(/\/+$/, '')) {
  console.error('BLOCKED: Target URL matches production DEPLOYED_URL in web/app.js. Use a dedicated STAGING deployment.');
  process.exit(3);
}

async function rpc(action, data = {}, teacherToken = '', endpoint = 'api', timeoutMs = 45000) {
  const start = performance.now();
  try {
    const res = await fetch(args.url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ endpoint, action, data, teacherToken }),
      signal: AbortSignal.timeout(timeoutMs)
    });
    const text = await res.text();
    const ms = Math.round(performance.now() - start);
    if (!res.ok) return { ok: false, code: `HTTP_${res.status}`, ms };
    const parsed = JSON.parse(text);
    return { ...parsed, ms };
  } catch (err) {
    return { ok: false, code: err?.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK_ERR', ms: Math.round(performance.now() - start) };
  }
}

function summarize(label, results) {
  const latencies = results.map(r => r.ms).sort((a, b) => a - b);
  const pct = p => latencies[Math.max(0, Math.ceil(latencies.length * p) - 1)] ?? 0;
  const failures = results.filter(r => !r.ok);
  const codes = {};
  failures.forEach(f => { codes[f.code] = (codes[f.code] || 0) + 1; });
  const failRate = ((failures.length / Math.max(1, results.length)) * 100).toFixed(1);
  console.log(
    `[${label}] n=${results.length} ok=${results.length - failures.length} fail=${failures.length} (${failRate}%) ` +
    `p50=${pct(0.5)}ms p95=${pct(0.95)}ms max=${pct(1)}ms` +
    (failures.length ? ` errors=${JSON.stringify(codes)}` : '')
  );
  return { label, n: results.length, fail: failures.length, p50: pct(0.5), p95: pct(0.95), max: pct(1), codes };
}

async function runWave(label, items, fn, staggerMs = args.staggerMs) {
  const results = await Promise.all(items.map(async (item, idx) => {
    if (staggerMs > 0) {
      await new Promise(r => setTimeout(r, Math.floor((idx / Math.max(1, items.length)) * staggerMs + Math.random() * 250)));
    }
    return fn(item, idx);
  }));
  return { summary: summarize(label, results), results };
}

async function main() {
  console.log(`Starting ${args.students}-student STAGING load test (${args.room}, stagger=${args.staggerMs}ms)...`);
  const login = await rpc('login', { code: args.teacherCode, deviceId: 'staging-load-tester-01' });
  if (!login.ok) throw new Error('Staging teacher login failed: ' + JSON.stringify(login));
  const token = login.data.teacherToken;

  const roster = Array.from({ length: args.students }, (_, i) => ({
    student_id: String(94401 + i),
    first_name: `ทดสอบ${i + 1}`,
    last_name: `สเตจจิ้ง${i + 1}`,
    student_no: i + 1,
    classroom: args.room,
    active: true
  }));

  await rpc('v2_schemaInit', { dryRun: false }, token);
  const prev = await rpc('v2_importRosterPreview', { rows: roster, mode: 'replaceRoom', room: args.room }, token);
  if (!prev.ok || !prev.data.valid) throw new Error('Roster preview failed: ' + JSON.stringify(prev));
  const commit = await rpc('v2_importRosterCommit', { rows: roster, mode: 'replaceRoom', room: args.room, commitHash: prev.data.commitHash }, token);
  if (!commit.ok) throw new Error('Roster commit failed: ' + JSON.stringify(commit));
  console.log(`[setup] Roster commit ok in ${commit.ms}ms (${roster.length} students)`);

  const joinPin = '4439';
  const created = await rpc('v2_createSession', {
    room: args.room, purpose: 'TEST', label: `STAGING LOAD ${args.students}P`, requirePin: true, joinPin
  }, token);
  if (!created.ok) throw new Error('Create session failed: ' + JSON.stringify(created));
  const sessionId = created.data.sessionId;
  const opened = await rpc('v2_setPhase', { sessionId, phase: 'PRE_OPEN' }, token);
  if (!opened.ok) throw new Error('Set phase PRE_OPEN failed: ' + JSON.stringify(opened));
  console.log(`[setup] Session ${sessionId} opened in ${created.ms + opened.ms}ms`);

  await runWave('v2_roomsStatus', roster, () => rpc('v2_roomsStatus', {}));

  const { results: lookups } = await runWave('v2_lookupStudent', roster, st =>
    rpc('v2_lookupStudent', { room: args.room, studentId: st.student_id, joinPin })
  );

  const { results: confirms } = await runWave('v2_confirmIdentity', roster, st =>
    rpc('v2_confirmIdentity', { room: args.room, studentId: st.student_id, joinPin, menu: 'pre' })
  );

  const activeClients = confirms
    .map((r, i) => r.ok ? {
      sessionId,
      studentId: roster[i].student_id,
      claimToken: r.data.claimToken,
      attemptId: r.data.snapshot?.preQuiz?.attemptId
    } : null)
    .filter(c => c && c.attemptId);

  await runWave('v2_saveQuizDraft (batched)', activeClients, c =>
    rpc('v2_saveQuizDraft', {
      sessionId: c.sessionId, studentId: c.studentId, claimToken: c.claimToken,
      kind: 'pre', attemptId: c.attemptId,
      patch: { 'PRE-1': 'O1', 'PRE-2': 'O2', 'PRE-3': 'O3', predictPositionCm: 65, predictReason: 'ทดสอบโหลด' }
    })
  );

  // Measure teacher responsiveness DURING student load!
  const teacherCheck = await rpc('v2_dashboard', { sessionId }, token);
  console.log(`[teacher v2_dashboard] ok=${teacherCheck.ok} ms=${teacherCheck.ms}`);

  await runWave('v2_submitPre', activeClients, c =>
    rpc('v2_submitPre', {
      sessionId: c.sessionId, studentId: c.studentId, claimToken: c.claimToken,
      attemptId: c.attemptId, submissionKey: `stg-load-${c.studentId}-${Date.now()}`,
      answers: { 'PRE-1': 'O1', 'PRE-2': 'O2', 'PRE-3': 'O3' },
      predictPositionCm: 65, predictReason: 'ทดสอบโหลด'
    })
  );

  // Cleanly close/archive test round so staging stays tidy
  const archived = await rpc('v2_setPhase', { sessionId, phase: 'ARCHIVED', forceJump: true }, token);
  console.log(`[cleanup] Archived staging round ok=${archived.ok} ms=${archived.ms}`);
  console.log(`Lookup ok=${lookups.filter(x => x.ok).length}/${roster.length}, Confirm ok=${activeClients.length}/${roster.length}`);
}

main().catch(err => {
  console.error('STAGING LOAD TEST ERROR:', err.message);
  process.exit(1);
});
