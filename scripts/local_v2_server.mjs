/**
 * Local full-stack E2E bridge server for Moment Lab Classroom V2.0 browser QA.
 * Serves the ACTUAL bundled HTML from Code.fixture.gs and wires google.script.run
 * directly to the REAL apps-script/*.gs backend in an isolated synthetic in-memory VM.
 * Localhost-only (127.0.0.1); zero cloud calls, zero real student data.
 */
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { createV2Harness, SYNTHETIC_TEACHER_CODE } from './mock_gas_v2.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const bundlePath = ROOT + '.private/render-review/Code.fixture.gs';

// Extract exact HTML emitted by bundled doGet()
const htmlCtx = vm.createContext({
  Utilities: {
    DigestAlgorithm: { SHA_256: 'sha256' },
    Charset: { UTF_8: 'utf8' },
    computeDigest: (_a, v) => Array.from(createHash('sha256').update(String(v)).digest(), b => b > 127 ? b - 256 : b)
  },
  HtmlService: {
    createHtmlOutput(html) {
      return { getContent: () => html, setTitle() { return this; }, addMetaTag() { return this; }, setFaviconUrl() { return this; } };
    }
  }
});
vm.runInContext(readFileSync(bundlePath, 'utf8'), htmlCtx, { timeout: 5000 });
const rawHtml = htmlCtx.doGet().getContent();

const bridgeShim = `<script>
window.__ML_LOCAL_BRIDGE__ = true;
window.__ML_SYNTHETIC_PREVIEW__ = true;
window.google = {
  script: {
    run: {
      withSuccessHandler(fn) { return { ...this, _ok: fn }; },
      withFailureHandler(fn) { return { ...this, _fail: fn }; },
      _send(endpoint, req) {
        const ok = this._ok, fail = this._fail;
        fetch('/rpc/' + endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(req)
        }).then(r => r.json()).then(d => ok && ok(d)).catch(e => fail && fail(e));
      },
      api(req) { this._send('api', req); },
      apiUpload(req) { this._send('apiUpload', req); }
    }
  }
};
</script>`;

const servedHtml = rawHtml.replace('<script>', bridgeShim + '\n<script>');

let harness = createV2Harness();
let lastRequestAt = Date.now();

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/favicon.ico') {
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET' && req.url.startsWith('/demo-assets/')) {
      const relPath = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '');
      const baseDir = resolve(ROOT, 'demo-assets');
      const absPath = resolve(ROOT, relPath);
      if (absPath.startsWith(baseDir) && existsSync(absPath)) {
        const mime = absPath.endsWith('.png') ? 'image/png' : absPath.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
        res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'public, max-age=300' });
        res.end(readFileSync(absPath));
        return;
      }
      res.writeHead(404).end('Not Found');
      return;
    }
    if (req.method === 'GET' && (req.url === '/' || req.url.startsWith('/?'))) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(servedHtml);
      return;
    }
    const now = Date.now();
    harness.advance(now - lastRequestAt);
    lastRequestAt = now;
    if (req.method === 'POST' && req.url === '/__test/advance') {
      const { ms } = JSON.parse(await readBody(req));
      if (!Number.isInteger(ms) || ms < 0) throw new Error('Invalid test clock advance');
      harness.advance(ms);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, now: harness.now() }));
      return;
    }
    if (req.method === 'POST' && req.url === '/rpc/api') {
      const payload = JSON.parse(await readBody(req));
      const out = harness.api(payload.action, payload.data, payload.teacherToken);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(out));
      return;
    }
    if (req.method === 'POST' && req.url === '/rpc/apiUpload') {
      const payload = JSON.parse(await readBody(req));
      const out = harness.apiUpload(payload.action, payload.data, payload.teacherToken);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(out));
      return;
    }
    if (req.method === 'POST' && req.url === '/__test/reset') {
      harness = createV2Harness();
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, teacherCode: SYNTHETIC_TEACHER_CODE }));
      return;
    }
    res.writeHead(404);
    res.end('Not Found');
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, code: 'SERVICE_UNAVAILABLE', error: String(err) }));
  }
});

const port = Number(process.env.PORT || 0);
server.listen(port, '127.0.0.1', () => {
  const addr = server.address();
  console.log(JSON.stringify({ ready: true, url: `http://127.0.0.1:${addr.port}/`, teacherCode: SYNTHETIC_TEACHER_CODE }));
});
