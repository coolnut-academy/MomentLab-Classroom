/**
 * Focused verification & PRIV-01 audit of Code.gs / fixture bundle HTML output.
 * Zero Google calls, zero school writes.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const useFixture = process.argv.includes('--fixture');
const bundlePath = useFixture ? root + '.private/render-review/Code.fixture.gs' : root + 'Code.gs';

const context = vm.createContext({
  Utilities: {
    DigestAlgorithm: { SHA_256: 'sha256' },
    Charset: { UTF_8: 'utf8' },
    computeDigest: (_algorithm, value) => Array.from(createHash('sha256').update(String(value)).digest(), b => b > 127 ? b - 256 : b)
  },
  HtmlService: {
    createHtmlOutput(html) {
      return { getContent: () => html, setTitle() { return this; }, addMetaTag() { return this; }, setFaviconUrl() { return this; } };
    }
  }
});

const bundle = readFileSync(bundlePath, 'utf8');
vm.runInContext(bundle, context, { timeout: 5000 });
const html = context.doGet().getContent();
const folder = root + '.private/render-review/';
mkdirSync(folder, { recursive: true });
writeFileSync(folder + 'actual.html', html, 'utf8');

const expected = readFileSync(root + 'index.html', 'utf8')
  .replace(/const DEPLOYED_URL = [^;]+;/, "const DEPLOYED_URL = '';");
const normalize = value => value.replace(/\r\n/g, '\n').trimEnd();

assert.equal(normalize(html), normalize(expected), 'Bundled HTML must round-trip cleanly to index.html.');

const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
assert.ok(scripts.length > 0, 'Expected inline frontend script.');
for (const [index, script] of scripts.entries()) {
  new vm.Script(script[1], { filename: 'bundled-browser-' + index + '.js' });
  for (const [lineIdx, line] of script[1].split('\n').entries()) {
    if (line.includes('/*') && !line.trimStart().startsWith('/*')) {
      assert.fail(`Inline "/*" at script line ${lineIdx + 1} breaks Apps Script HtmlService sanitizer: ${line.trim().slice(0, 120)}`);
    }
  }
}

// V2 branding, terminology & privacy checks (PRIV-01)
assert.ok(html.includes('Moment Lab Classroom'), 'V2 brand name must appear in HTML.');
assert.ok(html.includes('Precheck + Predict'), 'Menu 1 label must appear.');
assert.ok(html.includes('งานกลุ่ม'), 'Menu 2 label must appear.');
assert.ok(html.includes('Postcheck + Exit Ticket'), 'Menu 3 label must appear.');
assert.ok(html.includes('โมเมนต์ของแรง'), 'Correct Thai physics term must appear.');
assert.ok(!html.includes('MomentCheck'), 'Stale MomentCheck branding must NOT appear in V2 frontend HTML.');
assert.ok(!html.includes('ทอร์ก'), 'Forbidden term ทอร์ก must NOT appear in V2 frontend HTML.');

// Strict secret & answer-key leak checks!
const teacherCode = useFixture
  ? 'SYNTHETIC-FIXTURE-TEACHER-2026'
  : readFileSync(root + '.private/teacher-access.txt', 'utf8').trim().split(/\r?\n/)[0].trim();
assert.ok(teacherCode && !bundle.includes(teacherCode), 'Teacher password must stay out of Code.gs.');
assert.ok(context.digest_(context.MC_SECRET_SALT + teacherCode) === context.MC_SECRET_HASH,
  'Teacher verifier does not match the configured password.');
for (const value of [teacherCode, context.MC_SECRET_SALT, context.MC_SECRET_HASH]) {
  assert.ok(value && !html.includes(value), 'Teacher credentials must stay out of HTML.');
}
for (const forbidden of [
  'MC_SECRET_HASH', 'MC_SECRET_SALT', 'ML_PRIVATE_CONFIG',
  'CORRECT_ARM', 'EQ_SUM_MOMENTS', 'APP_CORRECT', 'correctCanonicalId',
  'mlGeneratePreQuiz_', 'mlGeneratePostQuiz_', 'mlGradePre_', 'mlGradePost_'
]) {
  assert.ok(!html.includes(forbidden), `Server-only token "${forbidden}" must NOT appear in HTML bundle!`);
}
if (context.ML_PRIVATE_CONFIG?.spreadsheetId) {
  assert.ok(!html.includes(context.ML_PRIVATE_CONFIG.spreadsheetId), 'Spreadsheet ID must NOT appear in HTML.');
}
if (context.ML_PRIVATE_CONFIG?.driveFolderId) {
  assert.ok(!html.includes(context.ML_PRIVATE_CONFIG.driveFolderId), 'Drive folder ID must NOT appear in HTML.');
}

console.log(`PASS (${useFixture ? 'fixture' : 'production'} bundle): HTML round-trips, JS parses, V2 Thai copy verified, zero stale branding, zero secret/key/ID leaks.`);
