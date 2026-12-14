/**
 * In-memory Google Apps Script runtime harness for Moment Lab Classroom V2.0.
 * Executes the REAL apps-script/*.gs source files using synthetic test fixtures only.
 * Zero dependency on private files, real secrets, or school Google services.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
export const SYNTHETIC_TEACHER_CODE = 'SYNTHETIC-TEACHER-2026';

function clone(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

class MockSheet {
  constructor(name, book) {
    this.name = name;
    this.book = book;
    this.grid = []; // 0-indexed rows of arrays
    this.maxRows = 1000;
    this.maxCols = 60;
    this.frozenRows = 0;
  }
  getName() { return this.name; }
  getDataRange() {
    return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn()));
  }
  appendRow(values) {
    this.getRange(this.getLastRow() + 1, 1, 1, values.length).setValues([values]);
    return this;
  }
  setFrozenRows(n) { this.frozenRows = n; }
  getMaxRows() { return this.maxRows; }
  getMaxColumns() { return this.maxCols; }
  insertRowsAfter(_after, count) { this.maxRows += count; }
  insertColumnsAfter(_after, count) { this.maxCols += count; }
  setColumnWidth() {}
  getLastRow() {
    for (let r = this.grid.length - 1; r >= 0; r--) {
      if (this.grid[r] && this.grid[r].some(v => v !== '' && v !== null && v !== undefined)) {
        return r + 1;
      }
    }
    return 0;
  }
  getLastColumn() {
    let max = 0;
    for (let r = 0; r < this.grid.length; r++) {
      const row = this.grid[r] || [];
      for (let c = row.length - 1; c >= 0; c--) {
        if (row[c] !== '' && row[c] !== null && row[c] !== undefined) {
          if (c + 1 > max) max = c + 1;
          break;
        }
      }
    }
    return max;
  }
  getRange(row, col, numRows = 1, numCols = 1) {
    const sheet = this;
    return {
      getValues() {
        sheet.book.stats.tabReads[sheet.name] = (sheet.book.stats.tabReads[sheet.name] || 0) + 1;
        const out = [];
        for (let r = 0; r < numRows; r++) {
          const line = [];
          const src = sheet.grid[row - 1 + r] || [];
          for (let c = 0; c < numCols; c++) {
            const val = src[col - 1 + c];
            line.push(val === undefined || val === null ? '' : val);
          }
          out.push(line);
        }
        return out;
      },
      setValues(matrix) {
        sheet.book.stats.tabWrites[sheet.name] = (sheet.book.stats.tabWrites[sheet.name] || 0) + 1;
        for (let r = 0; r < matrix.length; r++) {
          const rIdx = row - 1 + r;
          while (sheet.grid.length <= rIdx) sheet.grid.push([]);
          for (let c = 0; c < matrix[r].length; c++) {
            let val = matrix[r][c];
            // Simulate Google Sheets leading apostrophe text-prefix indicator
            if (typeof val === 'string' && val.startsWith("'")) {
              val = val.slice(1);
            }
            sheet.grid[rIdx][col - 1 + c] = val === undefined || val === null ? '' : val;
          }
        }
        return this;
      },
      clearContent() {
        for (let r = 0; r < numRows; r++) {
          const rIdx = row - 1 + r;
          if (!sheet.grid[rIdx]) continue;
          for (let c = 0; c < numCols; c++) {
            sheet.grid[rIdx][col - 1 + c] = '';
          }
        }
        return this;
      },
      setBackground() { return this; },
      setFontColor() { return this; },
      setFontWeight() { return this; },
      setNumberFormat() { return this; }
    };
  }
}

class MockSpreadsheet {
  constructor() {
    this.sheets = new Map();
    this.stats = { tabReads: {}, tabWrites: {} };
    this.failOnInsertTab = null;
  }
  getSheetByName(name) {
    return this.sheets.get(name) || null;
  }
  insertSheet(name) {
    if (this.failOnInsertTab && this.failOnInsertTab(name)) {
      throw new Error('SIMULATED_SHEET_FAILURE');
    }
    if (this.sheets.has(name)) throw new Error('SHEET_ALREADY_EXISTS');
    const sh = new MockSheet(name, this);
    this.sheets.set(name, sh);
    return sh;
  }
  deleteSheet(sheet) {
    this.sheets.delete(sheet.getName());
  }
  sheetNames() {
    return [...this.sheets.keys()];
  }
  resetStats() {
    this.stats.tabReads = {};
    this.stats.tabWrites = {};
  }
}

class MockDriveFile {
  constructor(id, name, bytes, mimeType, folder) {
    this.id = id;
    this.name = name;
    this.bytes = bytes;
    this.mimeType = mimeType;
    this.folder = folder;
    this.trashed = false;
    this.sharing = 'PRIVATE';
  }
  getId() { return this.id; }
  getName() { return this.name; }
  getUrl() { return `https://drive.google.com/file/d/${this.id}/view`; }
  setTrashed(flag) { this.trashed = Boolean(flag); }
  isTrashed() { return this.trashed; }
  setSharing(access) { this.sharing = String(access); }
  getBlob() {
    return {
      getBytes: () => this.bytes,
      getContentType: () => this.mimeType,
      getName: () => this.name
    };
  }
}

class MockDriveFolder {
  constructor(id, name, drive) {
    this.id = id;
    this.name = name;
    this.drive = drive;
    this.children = new Map();
  }
  getId() { return this.id; }
  getName() { return this.name; }
  getFoldersByName(name) {
    const match = this.children.get(name);
    let yielded = false;
    return {
      hasNext: () => Boolean(match && !yielded),
      next: () => { yielded = true; return match; }
    };
  }
  createFolder(name) {
    const id = 'SYNTH-FOLDER-' + randomUUID().slice(0, 8);
    const f = new MockDriveFolder(id, name, this.drive);
    this.children.set(name, f);
    this.drive.folders.set(id, f);
    return f;
  }
  createFile(arg1, arg2, arg3) {
    if (this.drive.onCreateFile) this.drive.onCreateFile();
    const id = 'SYNTH-FILE-' + randomUUID().slice(0, 8);
    let name, bytes, mime;
    if (arg1 && typeof arg1 === 'object' && arg1._isBlob) {
      name = arg1.name;
      bytes = arg1.bytes;
      mime = arg1.mimeType;
    } else {
      name = String(arg1);
      bytes = Array.from(Buffer.from(String(arg2 || ''), 'utf8'), b => b > 127 ? b - 256 : b);
      mime = String(arg3 || 'text/plain');
    }
    const file = new MockDriveFile(id, name, bytes, mime, this);
    this.drive.files.set(id, file);
    return file;
  }
}

export function createSyntheticRoster(room = 'ม.4/1', count = 30, startId = 101) {
  const rows = [];
  for (let i = 1; i <= count; i++) {
    // Include leading zero student IDs (e.g. "00101")!
    const id = String(startId + i - 1).padStart(5, '0');
    rows.push({
      student_id: id,
      first_name: `นักเรียนทดสอบ${i}`,
      last_name: `นามสกุลสมมติ${i}`,
      student_no: i,
      classroom: room,
      active: true
    });
  }
  return rows;
}

export function createSyntheticJpegBase64(tag = 'A') {
  // Minimal valid JPEG magic bytes (FF D8 FF E0 ... FF D9)
  const payload = Buffer.from([
    0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    ...Buffer.from('SYNTHETIC-WORKSHEET-IMAGE-' + tag, 'utf8'),
    0xFF, 0xD9
  ]);
  return payload.toString('base64');
}

export function createSyntheticPngBase64(tag = 'P') {
  const payload = Buffer.from([
    0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
    ...Buffer.from('SYNTHETIC-PNG-' + tag, 'utf8')
  ]);
  return payload.toString('base64');
}

export function createV2Harness(options = {}) {
  let nowMs = options.startTimeMs ?? Date.UTC(2026, 11, 7, 1, 30, 0); // 08:30 Asia/Bangkok
  const book = new MockSpreadsheet();
  const drive = {
    folders: new Map(),
    files: new Map(),
    lockHeldDuringDriveCreate: false,
    onCreateFile: null
  };
  const rootFolder = new MockDriveFolder('SYNTHETIC-DRIVE-01', 'SyntheticRoot', drive);
  drive.folders.set('SYNTHETIC-DRIVE-01', rootFolder);

  const cache = new Map();
  const scriptProps = new Map(Object.entries({
    ML_SPREADSHEET_ID: 'SYNTHETIC-SHEET-01',
    ML_DRIVE_FOLDER_ID: 'SYNTHETIC-DRIVE-01',
    ML_MAX_SESSIONS: String(options.maxSessions ?? 10),
    ML_PIN_REQUIRED: String(Boolean(options.pinRequired))
  }));

  let lockHeld = false;
  let forceBusy = false;
  drive.onCreateFile = () => {
    if (lockHeld) drive.lockHeldDuringDriveCreate = true;
  };

  class ServerDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : [nowMs]));
    }
    static now() { return nowMs; }
  }

  const salt = 'SYNTHETIC-SALT-V2-';
  const hash = createHash('sha256').update(salt + SYNTHETIC_TEACHER_CODE).digest('hex');

  const ctx = vm.createContext({
    Date: ServerDate,
    console,
    MC_SECRET_SALT: salt,
    MC_SECRET_HASH: hash,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperties: () => Object.fromEntries(scriptProps),
        deleteProperty: k => scriptProps.delete(k),
        getProperty: k => scriptProps.has(k) ? scriptProps.get(k) : null,
        setProperty: (k, v) => scriptProps.set(k, String(v))
      })
    },
    Utilities: {
      getUuid: () => randomUUID(),
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (_alg, text) => Array.from(createHash('sha256').update(String(text)).digest(), b => b > 127 ? b - 256 : b),
      computeHmacSha256Signature: (text, key) => Array.from(createHmac('sha256', key).update(text).digest(), b => b > 127 ? b - 256 : b),
      base64Decode: b64 => Array.from(Buffer.from(String(b64), 'base64'), b => b > 127 ? b - 256 : b),
      base64Encode: bytes => Buffer.from(bytes.map(b => (b + 256) % 256)).toString('base64'),
      newBlob: (bytes, mimeType, name) => ({ _isBlob: true, bytes, mimeType, name })
    },
    MimeType: { CSV: 'text/csv', PLAIN_TEXT: 'text/plain' },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: text => {
        let mime = 'text/plain';
        return {
          setMimeType(m) { mime = m; return this; },
          getMimeType: () => mime,
          getContent: () => String(text)
        };
      }
    },
    SpreadsheetApp: {
      openById: id => {
        if (id !== 'SYNTHETIC-SHEET-01') throw new Error('NOT_CONFIGURED');
        return book;
      },
      flush: () => {}
    },
    DriveApp: {
      getFolderById: id => {
        const f = drive.folders.get(id);
        if (!f) throw new Error('NOT_CONFIGURED');
        return f;
      },
      getFileById: id => {
        const f = drive.files.get(id);
        if (!f || f.trashed) throw new Error('IMAGE_NOT_FOUND');
        return f;
      }
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => {
          if (forceBusy || lockHeld) return false;
          lockHeld = true;
          return true;
        },
        waitLock: () => { lockHeld = true; },
        releaseLock: () => { lockHeld = false; }
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: k => {
          const item = cache.get(k);
          if (!item) return null;
          if (item.exp <= nowMs) { cache.delete(k); return null; }
          return item.val;
        },
        put: (k, v, sec = 600) => cache.set(k, { val: String(v), exp: nowMs + sec * 1000 }),
        remove: k => cache.delete(k),
        removeAll: keys => keys.forEach(k => cache.delete(k))
      })
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => 'synthetic-owner@example.test' }),
      getEffectiveUser: () => ({ getEmail: () => 'synthetic-owner@example.test' })
    },
    Logger: { log: () => {} }
  });

  const files = ['V2Storage.gs', 'V2Physics.gs', 'V2Classroom.gs', 'Code.gs'];
  for (const name of files) {
    const src = readFileSync(ROOT + 'apps-script/' + name, 'utf8');
    vm.runInContext(src, ctx, { filename: name });
  }

  let teacherToken = '';

  function api(action, data = {}, tokenOverride) {
    const tok = tokenOverride !== undefined ? tokenOverride : undefined;
    return clone(ctx.api({ action, data, teacherToken: tok }));
  }

  function apiUpload(action, data = {}, tokenOverride) {
    return clone(ctx.apiUpload({ action, data, teacherToken: tokenOverride }));
  }

  function loginTeacher(deviceId = 'synthetic-teacher-device-01') {
    const r = api('login', { code: SYNTHETIC_TEACHER_CODE, deviceId });
    if (!r.ok) throw new Error('Teacher login failed: ' + JSON.stringify(r));
    teacherToken = r.data.teacherToken;
    return teacherToken;
  }

  function tApi(action, data = {}) {
    if (!teacherToken) loginTeacher();
    return api(action, data, teacherToken);
  }

  function tOk(action, data = {}) {
    const r = tApi(action, data);
    if (!r.ok) throw new Error(`Teacher action ${action} failed: ${JSON.stringify(r)}`);
    return r.data;
  }

  function ok(action, data = {}, tok) {
    const r = api(action, data, tok);
    if (!r.ok) throw new Error(`Action ${action} failed: ${JSON.stringify(r)}`);
    return r.data;
  }

  return {
    ctx,
    book,
    drive,
    cache,
    scriptProps,
    api,
    apiUpload,
    tApi,
    tOk,
    ok,
    loginTeacher,
    getTeacherToken: () => teacherToken,
    now: () => nowMs,
    advance: ms => { nowMs += ms; },
    setForceBusy: flag => { forceBusy = Boolean(flag); }
  };
}
