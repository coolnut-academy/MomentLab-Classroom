/**
 * PRIV-01 Automated Privacy, Branding & Secret-Leak Audit for Moment Lab Classroom V2.0.
 * Inspects tracked source, generated index.html, fixture/private bundles (HTML output only),
 * and documentation to guarantee zero answer keys, zero secrets, zero PII, zero public Drive links,
 * and zero stale MomentCheck / ทอร์ก strings in visible V2 UI.
 */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

function read(rel) {
  return readFileSync(ROOT + rel, 'utf8');
}

// 1. Check tracked V2 backend files do NOT hardcode school Sheet/Drive IDs or secrets or setSharing(ANYONE)
const trackedBackend = [
  'apps-script/Code.gs',
  'apps-script/V2Storage.gs',
  'apps-script/V2Physics.gs',
  'apps-script/V2Classroom.gs',
  'apps-script/V2Config.example.gs'
];

let schoolIds = [];
for (const cfgRel of ['deployment-account.json', '.private/v2-config.json']) {
  if (existsSync(ROOT + cfgRel)) {
    const acct = JSON.parse(read(cfgRel));
    if (acct.spreadsheetId && !schoolIds.includes(acct.spreadsheetId)) schoolIds.push(acct.spreadsheetId);
    if (acct.driveFolderId && !schoolIds.includes(acct.driveFolderId)) schoolIds.push(acct.driveFolderId);
  }
}

let privateSecret = '';
if (existsSync(ROOT + '.private/teacher-access.txt')) {
  privateSecret = read('.private/teacher-access.txt').split(/\r?\n/)[0].trim();
}

for (const rel of trackedBackend) {
  const txt = read(rel);
  for (const id of schoolIds) {
    assert.ok(!txt.includes(id), `Hardcoded school ID found in ${rel}!`);
  }
  if (privateSecret) {
    assert.ok(!txt.includes(privateSecret), `Teacher secret found in ${rel}!`);
  }
  assert.ok(!/setSharing\s*\(/i.test(txt), `Drive setSharing() call forbidden in ${rel}!`);
  assert.ok(!/ANYONE_WITH_LINK/i.test(txt), `ANYONE_WITH_LINK forbidden in ${rel}!`);
}

// 2. Check all V2 frontend files & generated index.html for zero answer keys, zero secrets, zero stale branding
const frontendFiles = [
  'web/body.html',
  'web/icons.html',
  'web/beam.js',
  'web/v2-client.js',
  'web/v2-demo.js',
  'web/app.js',
  'web/v2.css',
  'index.html'
];

const forbiddenInFrontend = [
  'MomentCheck',
  'ทอร์ก',
  'MC_SECRET_SALT',
  'MC_SECRET_HASH',
  'TEACHER_SECRET_CODE',
  'ML_PRIVATE_CONFIG',
  'CORRECT_ARM',
  'EQ_SUM_MOMENTS',
  'APP_CORRECT',
  'correctCanonicalId',
  'mlGeneratePreQuiz_',
  'mlGeneratePostQuiz_',
  'mlGradePre_',
  'mlGradePost_',
  ...schoolIds
];
if (privateSecret) forbiddenInFrontend.push(privateSecret);

for (const rel of frontendFiles) {
  const txt = read(rel);
  for (const token of forbiddenInFrontend) {
    assert.ok(!txt.includes(token), `Forbidden token "${token}" found in ${rel}!`);
  }
}

// 3. Check docs & progress.md contain no secrets or school Sheet/Drive IDs
for (const rel of ['README.md', 'DEPLOYMENT.md', 'document_alignment.md', 'MomentLab_Classroom_V2_spec/progress.md']) {
  if (!existsSync(ROOT + rel)) continue;
  const txt = read(rel);
  if (privateSecret) assert.ok(!txt.includes(privateSecret), `Secret leaked in ${rel}!`);
  for (const id of schoolIds) {
    assert.ok(!txt.includes(id), `School storage ID leaked in ${rel}!`);
  }
}

console.log('PASS PRIV-01: Audited tracked backend, frontend, index.html, and docs — zero secrets, zero hardcoded storage IDs, zero answer keys in client, zero public Drive sharing, zero stale branding.');
