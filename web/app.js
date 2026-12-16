'use strict';
const DEPLOYED_URL = "https://script.google.com/macros/s/AKfycbyGXF_NQF88H9h2pLBNvi2k0eCWQqT6Z7TbALeJsiFyAkatpbP1yro38Z-TS4lxDEDRew/exec"; // Owner-authorized Apps Script web-app URL (never a secret).
const HAS_GAS = typeof google !== 'undefined' && !!google.script?.run;
const IS_PREVIEW = typeof location !== 'undefined' && (location.search.includes('preview') || Boolean(window.__ML_SYNTHETIC_PREVIEW__));
const HAS_HTTP_API = !HAS_GAS && Boolean(DEPLOYED_URL) && !IS_PREVIEW;
const HAS_BACKEND = HAS_GAS || HAS_HTTP_API;

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = id => `<svg fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><use href="#i-${id}"/></svg>`;
const btn = (text, action, kind = '', ico = '', attrs = '') => `<button class="button ${kind}" data-action="${action}" ${attrs}>${ico ? icon(ico) : ''}${text}</button>`;
const uuid = () => crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join('');

// Application state
let view = 'rooms'; // rooms | room | identify | pre | group | post | teacher | projector
let selectedRoom = 'ม.4/1';
let targetMenu = 'pre'; // pre | group | post
let roomsData = null;
let online = false;

let teacherToken = '';

// Student state
let studentClaim = null; // {sessionId, studentId, claimToken, student}
let studentSnap = null;
let lookupPending = null; // {sessionId, room, studentId, displayFirst, displayLast, displayNo, rosterSize, joinPin}
let editDisplayOpen = false;
let preDraft = { answers: {}, predictPositionCm: '', predictReason: '', pending: null };
let postDraft = { answers: {}, selfAssess: '', nextStep: '', pending: null };
let groupUi = {
  selectedGroupId: '',
  members: [], // [{studentId, displayFirst, displayLast, displayNo, isRepresentative}]
  stagedPreviews: [null, null],
  stagedFileIds: [null, null],
  uploadingPage: 0,
  deletingPage: 0,
  editingMembers: false,
  peerImages: [null, null],
  peerImagesLoadedFor: '',
  peerImagesLoading: false,
  peerImagesErrors: [null, null],
  peerSplitOpen: false,
  peerSplitGroupId: '',
  peerSplitScale: 1,
  openAllTab: '',
  reviewStars: 0,
  reviewComment: '',
  pendingReview: null,
  extraTargetGroupId: '',
  extraPeerImages: [null, null],
  extraPeerImagesLoadedFor: '',
  extraPeerImagesLoading: false,
  extraPeerImagesErrors: [null, null],
  extraReviewStars: 0,
  extraReviewComment: '',
  pendingExtraReview: null,
  galleryDrafts: {},
  galleryImages: {}
};
let postIdentityConfirmedFor = '';
let submitting = false;

// Teacher & Projector state
let sessionsMeta = null;
let selectedSessionId = '';
let teacherTab = 'overview'; // overview | groups | outcomes | roster
let lastSyncedPhaseKey = '';
let dashboard = null;
let projection = null;
let teacherAutoPoll = false;
let projectorSplitFull = false;
let projectorSplitGroupId = '';
let projectorLocalView = { mode: '', step: null, maskHeader: null };
let wsZoomState = null; // { title, src, scale, maskHeader }
let simRightPosCm = 70;
let projectorImages = { groupId: '', page1: null, page2: null, loading: false, errors: [null, null] };
let teacherModalImages = { groupId: '', urls: [null, null], errors: [null, null] };
const groupImageCache = new Map();
const groupImageInFlight = new Map();
let activeRefreshPromise = null;
let phaseChangeBusy = false;
let rosterBusy = false;
let rosterPreviewData = null;
let rosterCsvCache = '';
let rosterModeCache = 'merge';
let rosterRoomCache = 'ม.4/1';
let legacySummary = null;
let createPreviewSpec = null;

// Polling & timers
let pollTimer = null;
let polling = false;
let refreshQueued = false;
let toastTimer = null;
let lastRenderedStamp = '';
let drawerOpen = false;
let currentFontIdx = mlGetFontIndex();
mlApplyFontIndex(currentFontIdx);
let currentTheme = mlGetTheme();
mlApplyTheme(currentTheme);

try {
  teacherToken = sessionStorage.getItem('ml-v2-teacher-token') || '';
  localStorage.removeItem('ml-v2-device');
  const savedRoom = mlStoreGet('ml-v2-room');
  if (ML_CLASSROOMS_UI.some(c => c.classroom === savedRoom)) selectedRoom = savedRoom;
} catch {}

function resetGroupUi() {
  groupUi = {
    selectedGroupId: '',
    members: [],
    stagedPreviews: [null, null],
    stagedFileIds: [null, null],
    uploadingPage: 0,
    deletingPage: 0,
    editingMembers: false,
    peerImages: [null, null],
    peerImagesLoadedFor: '',
    peerImagesLoading: false,
    peerImagesErrors: [null, null],
    peerSplitOpen: false,
    peerSplitGroupId: '',
    peerSplitScale: 1,
    openAllTab: '',
    reviewStars: 0,
    reviewComment: '',
    pendingReview: null,
    extraTargetGroupId: '',
    extraPeerImages: [null, null],
    extraPeerImagesLoadedFor: '',
    extraPeerImagesLoading: false,
    extraPeerImagesErrors: [null, null],
    extraReviewStars: 0,
    extraReviewComment: '',
    pendingExtraReview: null,
    galleryDrafts: {},
    galleryImages: {}
  };
}

function syncGroupPreviewCache(myGroup) {
  if (!myGroup) {
    groupUi.stagedPreviews = [null, null];
    groupUi.stagedFileIds = [null, null];
    groupUi.editingMembers = false;
    return;
  }
  if (myGroup.uploadStatus === 'FINALIZED') groupUi.editingMembers = false;
  for (let i = 0; i < 2; i++) {
    const uploaded = Boolean(myGroup.pagesUploaded?.[i]);
    const serverFileId = myGroup.pageMeta?.[i]?.fileId || null;
    if (!uploaded) {
      groupUi.stagedPreviews[i] = null;
      groupUi.stagedFileIds[i] = null;
    } else if (groupUi.stagedFileIds[i] && serverFileId && groupUi.stagedFileIds[i] !== serverFileId) {
      groupUi.stagedPreviews[i] = null;
      groupUi.stagedFileIds[i] = null;
    } else if (groupUi.stagedPreviews[i] && !groupUi.stagedFileIds[i] && serverFileId) {
      groupUi.stagedFileIds[i] = serverFileId;
    }
  }
}

function notify(text, isError = false) {
  clearTimeout(toastTimer);
  const el = $('#toast');
  if (!el) return;
  el.textContent = text;
  el.className = 'toast show' + (isError ? ' error' : '');
  toastTimer = setTimeout(() => el.classList.remove('show'), 5200);
}

function makeErr(code) {
  const err = new Error(ML_ERRORS[code] || ML_ERRORS.SERVICE_UNAVAILABLE);
  err.code = code;
  return err;
}

// Global Progress Bar & Busy Status Pill (gives instant visual feedback during Apps Script calls)
let busyTasks = [];
let busyTickTimer = null;
let busyPct = 0;

function mlRpcBusyLabel(action) {
  const map = {
    v2_setPhase: 'กำลังเปลี่ยนขั้นตอนกิจกรรม...',
    v2_closePhase: 'กำลังปิดรับคำตอบ...',
    v2_updateConfig: 'กำลังบันทึกการตั้งค่าและหน้าจอฉาย...',
    v2_dashboard: 'กำลังอัปเดตข้อมูลห้องเรียน...',
    v2_projection: 'กำลังอัปเดตหน้าจอฉาย...',
    v2_listSessions: 'กำลังโหลดรายการรอบกิจกรรม...',
    v2_getGroupImage: 'กำลังโหลดภาพใบงานจาก Google Drive...',
    v2_uploadGroupPage: 'กำลังอัปโหลดภาพใบงาน...',
    v2_deleteGroupPage: 'กำลังลบภาพใบงาน...',
    v2_teacherDeleteGroupPage: 'กำลังลบภาพใบงานเฉพาะหน้า...',
    v2_teacherDeleteReview: 'กำลังลบผลโหวตดาว...',
    v2_teacherDeleteSubmission: 'กำลังลบคำตอบนักเรียน...',
    v2_teacherReopenGroupUpload: 'กำลังปลดล็อกให้กลุ่มแก้ไขภาพ...',
    v2_teacherFinalizeGroup: 'กำลังยืนยันส่งภาพกลุ่ม...',
    v2_teacherUpdateGroup: 'กำลังอัปเดตสมาชิกกลุ่ม...',
    v2_submitPre: 'กำลังบันทึกคำตอบ Precheck + Predict...',
    v2_submitPost: 'กำลังบันทึกคำตอบ Postcheck + Exit...',
    v2_submitReview: 'กำลังส่งผลโหวตดาว...',
    v2_finalizeGroup: 'กำลังยืนยันส่งใบงาน A ทั้ง 2 หน้า...',
    v2_createSession: 'กำลังสร้างรอบกิจกรรมและชีตใหม่...',
    v2_importRosterPreview: 'กำลังตรวจสอบรายชื่อนักเรียน...',
    v2_importRosterCommit: 'กำลังนำเข้าทะเบียนนักเรียน...',
    v2_exportRound: 'กำลังจัดเตรียมไฟล์ส่งออก...'
  };
  return map[action] || 'กำลังเชื่อมต่อระบบ...';
}

function beginGlobalProgress(label) {
  const token = { id: Math.random(), label: label || 'กำลังประมวลผล...' };
  busyTasks.push(token);
  const bar = $('#globalProgressBar');
  const fill = $('#globalProgressFill');
  const pill = $('#globalBusyPill');
  const txt = $('#globalBusyText');
  if (bar && fill) {
    bar.classList.add('active');
    if (busyTasks.length === 1) {
      busyPct = 18;
      fill.style.width = `${busyPct}%`;
      clearInterval(busyTickTimer);
      busyTickTimer = setInterval(() => {
        busyPct = busyPct < 70 ? busyPct + 9 : (busyPct < 92 ? busyPct + 2.5 : 94);
        const f = $('#globalProgressFill');
        if (f) f.style.width = `${Math.min(94, busyPct).toFixed(1)}%`;
      }, 420);
    }
  }
  if (pill && txt) {
    txt.textContent = busyTasks[busyTasks.length - 1].label;
    pill.classList.remove('hidden');
  }
  return token;
}

function endGlobalProgress(token) {
  if (!token) return;
  busyTasks = busyTasks.filter(t => t.id !== token.id);
  const bar = $('#globalProgressBar');
  const fill = $('#globalProgressFill');
  const pill = $('#globalBusyPill');
  const txt = $('#globalBusyText');
  if (busyTasks.length > 0) {
    if (txt) txt.textContent = busyTasks[busyTasks.length - 1].label;
    return;
  }
  clearInterval(busyTickTimer);
  busyTickTimer = null;
  if (fill) fill.style.width = '100%';
  if (pill) pill.classList.add('hidden');
  setTimeout(() => {
    if (busyTasks.length === 0) {
      const b = $('#globalProgressBar');
      const f = $('#globalProgressFill');
      if (b) b.classList.remove('active');
      if (f) f.style.width = '0%';
    }
  }, 240);
}

/** Clear cached worksheet images for one group/page (e.g. after delete or re-upload). */
function invalidateGroupImageCache(sessionId, groupId, page = null) {
  const prefix = `${sessionId || ''}:${String(groupId || '').toUpperCase()}:`;
  for (const k of Array.from(groupImageCache.keys())) {
    if (k.startsWith(prefix) && (!page || k.includes(`:p${page}:`))) {
      groupImageCache.delete(k);
    }
  }
}

/** Render unmistakable bright yellow star count with explicit parenthesized count: ★★★ (ได้ 3 ดาวเหลือง). */
function renderYellowStarsBadge(totalStars, compact = false) {
  const n = Math.max(0, Number(totalStars) || 0);
  if (n <= 0) {
    return compact
      ? `<span class="ystar-badge zero"><span class="ystar-empty">☆</span> (0 ดาว)</span>`
      : `<span class="ystar-badge zero"><span class="ystar-empty">☆☆☆</span> (0 ดาว)</span>`;
  }
  const icons = '★'.repeat(Math.min(n, 5)) + (n > 5 ? '+' : '');
  return compact
    ? `<span class="ystar-badge lit"><span class="ystar-icons">${icons}</span> (${n} ดาวเหลือง)</span>`
    : `<span class="ystar-badge lit"><span class="ystar-icons">${icons}</span> (ได้ ${n} ดาวเหลือง)</span>`;
}

/** Render a sleek inline progress bar for image loading panels. */
function imgLoadingHtml(text = 'กำลังโหลดภาพใบงานจาก Google Drive...') {
  return `<div class="img-loading-box"><div class="img-loading-bar"><div class="img-loading-bar-fill"></div></div><span class="muted" style="font-size:0.84rem;font-weight:600">${esc(text)}</span></div>`;
}

function rpc(action, data = {}, endpoint = 'api', opts = {}) {
  return new Promise((resolve, reject) => {
    if (!HAS_BACKEND) { reject(makeErr('NO_BACKEND')); return; }
    const heavyActions = ['v2_createSession', 'v2_importRosterCommit', 'v2_exportRound', 'v2_recoverFailedSession', 'v2_getGroupImage'];
    const timeoutMs = (endpoint === 'apiUpload' || heavyActions.includes(action)) ? 60000 : 25000;
    const progressToken = opts?.silent ? null : beginGlobalProgress(opts?.label || mlRpcBusyLabel(action));
    const finishOk = val => { endGlobalProgress(progressToken); resolve(val); };
    const finishErr = err => { endGlobalProgress(progressToken); reject(err); };

    if (HAS_GAS) {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) { settled = true; finishErr(makeErr('TIMEOUT')); }
      }, timeoutMs);
      const done = () => { settled = true; clearTimeout(timer); };
      const runner = google.script.run
        .withSuccessHandler(res => {
          if (settled) return;
          done();
          if (!res?.ok) { finishErr(makeErr(res?.code || 'SERVICE_UNAVAILABLE')); return; }
          finishOk(res.data);
        })
        .withFailureHandler(() => {
          if (settled) return;
          done();
          finishErr(makeErr('SERVICE_UNAVAILABLE'));
        });
      const payload = { action, data, teacherToken };
      if (endpoint === 'apiUpload') runner.apiUpload(payload);
      else runner.api(payload);
      return;
    }

    // GitHub Pages / External HTTPS mode: CORS-simple POST (text/plain) to Apps Script doPost(e)
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => { if (ctrl) ctrl.abort(); }, timeoutMs);
    fetch(DEPLOYED_URL, {
      method: 'POST',
      mode: 'cors',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ endpoint, action, data, teacherToken }),
      signal: ctrl ? ctrl.signal : undefined
    })
      .then(r => {
        if (!r.ok) throw makeErr('GAS_POST_UNAVAILABLE');
        return r.text();
      })
      .then(txt => {
        clearTimeout(timer);
        let res;
        try { res = JSON.parse(txt); } catch { throw makeErr('GAS_POST_UNAVAILABLE'); }
        if (!res?.ok) throw makeErr(res?.code || 'SERVICE_UNAVAILABLE');
        finishOk(res.data);
      })
      .catch(err => {
        clearTimeout(timer);
        if (err?.name === 'AbortError') finishErr(makeErr('TIMEOUT'));
        else if (err?.code) finishErr(err);
        else finishErr(makeErr('GAS_POST_UNAVAILABLE'));
      });
  });
}

/**
 * Fetch both Worksheet A pages in 1 round-trip (page='both') with in-memory caching,
 * backwards-compatible fallback to parallel page=1/page=2, and explicit error tracking.
 */
async function fetchGroupTwoPages({ sessionId, groupId, asTeacher = false, studentId = '', claimToken = '', fileIds = null, forceReload = false }) {
  const sid = sessionId || selectedSessionId || projection?.session?.sessionId || '';
  const gid = String(groupId || '').toUpperCase();
  if (!sid || !gid) return { page1: null, page2: null, errors: ['ไม่พบรอบกิจกรรมหรือรหัสกลุ่ม', null] };

  const k1 = `${sid}:${gid}:p1:${fileIds?.[0] || 'latest'}`;
  const k2 = `${sid}:${gid}:p2:${fileIds?.[1] || 'latest'}`;
  if (!forceReload && groupImageCache.has(k1) && groupImageCache.has(k2)) {
    return { page1: groupImageCache.get(k1), page2: groupImageCache.get(k2), errors: [null, null] };
  }

  const flightKey = `${sid}:${gid}:${asTeacher ? 'T' : 'S'}`;
  if (!forceReload && groupImageInFlight.has(flightKey)) {
    return groupImageInFlight.get(flightKey);
  }

  const basePayload = asTeacher
    ? { sessionId: sid, groupId: gid, asTeacher: true }
    : { sessionId: sid, studentId, claimToken, groupId: gid };

  const task = (async () => {
    // Fast path: single round-trip page='both'
    try {
      const res = await rpc('v2_getGroupImage', { ...basePayload, page: 'both' }, 'api', { label: `กำลังโหลดภาพใบงาน กลุ่ม ${gid} (2 หน้า)...` });
      const p1 = res.page1 || null;
      const p2 = res.page2 || null;
      const errs = Array.isArray(res.errors) ? res.errors : [null, null];
      if (p1) groupImageCache.set(`${sid}:${gid}:p1:${res.fileIds?.[0] || fileIds?.[0] || 'latest'}`, p1);
      if (p2) groupImageCache.set(`${sid}:${gid}:p2:${res.fileIds?.[1] || fileIds?.[1] || 'latest'}`, p2);
      if (p1) groupImageCache.set(`${sid}:${gid}:p1:latest`, p1);
      if (p2) groupImageCache.set(`${sid}:${gid}:p2:latest`, p2);
      if (p1 && !fileIds?.[0]) groupImageCache.set(k1, p1);
      if (p2 && !fileIds?.[1]) groupImageCache.set(k2, p2);
      return { page1: p1, page2: p2, errors: errs };
    } catch (batchErr) {
      // Backwards-compatible fallback if backend deployment predates page='both'
      if (batchErr?.code !== 'INVALID_REQUEST') {
        return { page1: null, page2: null, errors: [batchErr.message || 'โหลดภาพไม่สำเร็จ', batchErr.message || 'โหลดภาพไม่สำเร็จ'] };
      }
    }

    const out = { page1: null, page2: null, errors: [null, null] };
    await Promise.all([1, 2].map(async pg => {
      try {
        const r = await rpc('v2_getGroupImage', { ...basePayload, page: pg }, 'api', { label: `กำลังโหลดภาพ กลุ่ม ${gid} หน้า ${pg}...` });
        out['page' + pg] = r.dataUrl || null;
        if (r.dataUrl) {
          groupImageCache.set(pg === 1 ? k1 : k2, r.dataUrl);
          groupImageCache.set(`${sid}:${gid}:p${pg}:latest`, r.dataUrl);
        }
      } catch (err) {
        if (err?.code !== 'IMAGE_NOT_FOUND') out.errors[pg - 1] = err.message || 'โหลดภาพไม่สำเร็จ';
      }
    }));
    return out;
  })();

  if (!forceReload) {
    groupImageInFlight.set(flightKey, task);
    task.finally(() => {
      if (groupImageInFlight.get(flightKey) === task) groupImageInFlight.delete(flightKey);
    });
  }
  return task;
}

/** Auto-retry helper with exponential backoff & wide jitter (preserves exact idempotency keys). */
async function rpcRetryBusy(action, data = {}, endpoint = 'api', maxRetries = 3) {
  let lastErr = null;
  const safeToRetry = ['v2_lookupStudent', 'v2_confirmIdentity', 'v2_submitPre', 'v2_submitPost', 'v2_uploadGroupPage', 'v2_submitReview'].includes(action);
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await rpc(action, data, endpoint);
    } catch (err) {
      lastErr = err;
      const transient = ['TIMEOUT', 'GAS_POST_UNAVAILABLE', 'SERVICE_UNAVAILABLE'].includes(err?.code);
      if ((err?.code === 'BUSY' || (transient && safeToRetry)) && attempt < maxRetries) {
        const waitMs = 1200 * Math.pow(2, attempt) + Math.floor(Math.random() * 1400);
        await new Promise(r => setTimeout(r, waitMs));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

function activeSessionForRoom(roomName) {
  const r = roomsData?.rooms?.find(x => x.classroom === roomName);
  return r?.activeSession || null;
}

function loadClaimForSession(sessionId) {
  if (!sessionId) return null;
  if (studentClaim?.sessionId === sessionId) return studentClaim;
  try { return JSON.parse(sessionStorage.getItem(mlClaimKey(sessionId))); } catch { return null; }
}

function saveClaimForSession(claimObj) {
  studentClaim = claimObj;
  // A refresh keeps this tab's login. Other tabs/devices can sign in independently.
  try { sessionStorage.setItem(mlClaimKey(claimObj.sessionId), JSON.stringify(claimObj)); } catch {}
  mlStoreDel(mlClaimKey(claimObj.sessionId));
}

function clearStudentLogin() {
  if (studentClaim) {
    try { sessionStorage.removeItem(mlClaimKey(studentClaim.sessionId)); } catch {}
  }
  studentClaim = studentSnap = null;
  postIdentityConfirmedFor = '';
  resetGroupUi();
}

function blankQuizDraft(kind) {
  return kind === 'pre'
    ? { answers: {}, predictPositionCm: '', predictReason: '', pending: null }
    : { answers: {}, selfAssess: '', nextStep: '', pending: null };
}

function loadDrafts() {
  const { sessionId, studentId } = studentClaim;
  preDraft = mlStoreGet(mlDraftKey(sessionId, studentId, 'pre'), blankQuizDraft('pre'));
  postDraft = mlStoreGet(mlDraftKey(sessionId, studentId, 'post'), blankQuizDraft('post'));
}

function quizDraft(kind) {
  return kind === 'pre' ? preDraft : postDraft;
}

function quizCredentials(claim) {
  const { sessionId, studentId, claimToken } = claim;
  return { sessionId, studentId, claimToken };
}

function persistDraft(kind, draft) {
  mlStoreSet(mlDraftKey(studentClaim.sessionId, studentClaim.studentId, kind), draft);
}

function setQuizReceipt(kind, receipt) {
  studentSnap[kind + 'Receipt'] = receipt;
  studentSnap[kind + 'Quiz'] = null;
  studentSnap[kind + 'InProgress'] = false;
  mlStoreDel(mlDraftKey(studentClaim.sessionId, studentClaim.studentId, kind));
  if (kind === 'pre') preDraft = blankQuizDraft(kind);
  else postDraft = blankQuizDraft(kind);
}

const saveTimers = new WeakMap();
const savingDrafts = new WeakSet();
const draftRetryCounts = new WeakMap();

function queueDraftSave(kind, draft, delay) {
  clearTimeout(saveTimers.get(draft));
  saveTimers.set(draft, setTimeout(() => flushDraft(kind, draft), delay));
}

async function flushDraft(kind, draft) {
  if (!studentClaim || draft !== quizDraft(kind) || savingDrafts.has(draft) || !draft.attemptId ||
      !Object.keys(draft.changes || {}).length || Date.now() >= draft.endsLocally) return;
  const claim = studentClaim;
  const patch = { ...draft.changes };
  savingDrafts.add(draft);
  let delay = 0;
  let shouldReschedule = true;
  try {
    const result = await rpc('v2_saveQuizDraft', {
      ...quizCredentials(claim), kind, attemptId: draft.attemptId, patch
    }, 'api', { silent: true });
    if (claim !== studentClaim || draft !== quizDraft(kind)) return;
    draftRetryCounts.set(draft, 0);
    if (result.receipt) {
      setQuizReceipt(kind, result);
      if (view === kind) render();
      return;
    }
    for (const key of Object.keys(patch)) {
      if (draft.changes[key] === patch[key]) delete draft.changes[key];
    }
    persistDraft(kind, draft);
    // Batch any edits made while this request was in flight instead of firing immediately.
    delay = Math.max(800, Math.min(2000, (draft.endsLocally - Date.now()) > 10000 ? 1600 : 800));
  } catch (err) {
    if (['NOT_OPEN', 'CLAIM_INVALID', 'CLAIM_EXPIRED', 'SESSION_CHANGED', 'DEADLINE_PASSED'].includes(err.code)) {
      if (claim === studentClaim && view === kind) refresh(false);
      return;
    }
    const retries = (draftRetryCounts.get(draft) || 0) + 1;
    draftRetryCounts.set(draft, retries);
    if (retries >= 5) {
      shouldReschedule = false;
    } else {
      delay = Math.round(2500 * Math.pow(1.8, Math.min(retries - 1, 4)) + Math.random() * 1800);
    }
  } finally {
    savingDrafts.delete(draft);
  }
  if (shouldReschedule && claim === studentClaim && draft === quizDraft(kind) && Object.keys(draft.changes).length) {
    queueDraftSave(kind, draft, delay);
  }
}

function editQuizDraft(kind, field, value) {
  const d = quizDraft(kind);
  if (d.pending || Date.now() >= d.endsLocally) return;
  if (/^(PRE|POST)-/.test(field)) d.answers[field] = value;
  else d[field] = value;
  d.changes ||= {};
  d.changes[field] = value;
  draftRetryCounts.set(d, 0);
  persistDraft(kind, d);
  const remaining = d.endsLocally - Date.now();
  const delay = remaining < 10000 ? 900 : /Reason|nextStep/.test(field) ? 2800 : 2200;
  queueDraftSave(kind, d, delay);
}

function applyStudentSnapshot(snap) {
  const previous = studentSnap;
  studentSnap = snap;
  const room = roomsData?.rooms.find(r => r.classroom === snap.session.room);
  if (room && !snap.session.isArchived) {
    room.activeSession = snap.session;
    roomsData.activeSession = snap.session;
  }
  for (const kind of ['pre', 'post']) {
    const receipt = snap[kind + 'Receipt'];
    if (receipt) {
      setQuizReceipt(kind, receipt);
      continue;
    }
    const quiz = snap[kind + 'Quiz'];
    if (!quiz?.attemptId) continue;
    const d = quizDraft(kind);
    const same = d.attemptId === quiz.attemptId;
    const endsLocally = Date.now() + (quiz.deadlineAt - snap.session.serverNow);
    // A poll may predate a keystroke or save. Keep the open form and its
    // values together. On re-entry, load the shared draft from the server.
    if (same && previous?.[kind + 'Quiz']?.attemptId === quiz.attemptId) {
      d.endsLocally = endsLocally;
      continue;
    }
    const changes = same ? d.changes || {} : {};
    const pending = same ? d.pending : null;
    // Keep unsent edits on this tab, and restore the server draft on a new device.
    Object.assign(d, blankQuizDraft(kind), quiz.draft, {
      attemptId: quiz.attemptId, changes, pending, endsLocally
    });
    d.answers = { ...d.answers };
    for (const [field, value] of Object.entries(changes)) {
      if (/^(PRE|POST)-/.test(field)) d.answers[field] = value;
      else d[field] = value;
    }
    persistDraft(kind, d);
    if (Object.keys(changes).length) queueDraftSave(kind, d, 0);
  }
  const prevUp = previous?.group?.myGroup?.uploadStatus;
  const nextGrp = snap.group?.myGroup;
  if (snap.session?.phase === 'OPEN_ALL' && nextGrp) {
    if (nextGrp.teacherDeletedPage || (prevUp === 'FINALIZED' && nextGrp.uploadStatus !== 'FINALIZED')) {
      groupUi.openAllTab = 'upload';
    }
  }
  syncGroupPreviewCache(snap.group?.myGroup);
}

let quizTimer = null;
let timeoutRefreshCount = 0;

function updateQuizClock() {
  clearTimeout(quizTimer);
  const clock = $('#quizClock');
  if (!clock || !['pre', 'post'].includes(view)) return;
  const d = quizDraft(view);
  if (!Number.isFinite(d.endsLocally)) return;
  const remaining = d.endsLocally - Date.now();
  clock.textContent = mlQuizClock(remaining);
  clock.classList.toggle('urgent', remaining <= 30000);
  if (remaining > 0) {
    timeoutRefreshCount = 0;
    quizTimer = setTimeout(updateQuizClock, Math.min(1000, remaining % 1000 || 1000));
    return;
  }
  // Never ask the browser to validate required fields at timeout. The server
  // closes all due attempts, preserving the last patches received before zero.
  clearTimeout(saveTimers.get(d));
  const form = $('#' + view + 'QuizForm');
  if (form) for (const input of form.elements) input.disabled = true;
  const notice = $('#quizSaveNotice');
  if (notice) notice.textContent = 'หมดเวลาแล้ว กำลังตรวจสอบการส่งอัตโนมัติ หากเน็ตหลุด ระบบจะลองใหม่เมื่อเชื่อมต่อได้';
  // Stagger 39 concurrent timeout wake-ups so one call finishes the wave without saturating GAS.
  if (timeoutRefreshCount === 0) {
    timeoutRefreshCount = 1;
    quizTimer = setTimeout(updateQuizClock, 1200 + Math.floor(Math.random() * 3500));
    return;
  }
  if (!submitting) refresh(false);
  const backoff = Math.min(12000, 4000 + timeoutRefreshCount * 2000) + Math.floor(Math.random() * 2000);
  timeoutRefreshCount = Math.min(timeoutRefreshCount + 1, 6);
  quizTimer = setTimeout(updateQuizClock, backoff);
}

function quizTimerHtml(quiz) {
  return quiz.attemptId ? '<span id="quizClock" class="quiz-clock" role="timer" aria-label="เวลาที่เหลือ"></span>' : '';
}

function autoSubmissionNote(source, fields) {
  if (!['digital_timeout', 'digital_archive'].includes(source)) return '';
  const label = source === 'digital_timeout' ? 'หมดเวลา' : 'ปิดรอบ';
  return '<div class="muted">' + label + ' · ส่งอัตโนมัติ' +
    (fields?.length ? ' · สุ่มข้อ ' + fields.map(id => esc(id.split('-').pop())).join(', ') + ' (ไม่คิดคะแนน)' : '') + '</div>';
}

async function submitQuiz(kind) {
  const d = quizDraft(kind);
  if (submitting || Date.now() >= d.endsLocally) return;
  clearTimeout(saveTimers.get(d));
  if (!d.pending) {
    const pre = kind === 'pre';
    const complete = studentSnap[kind + 'Quiz'].items.every(q => d.answers[q.questionId]);
    if (!complete || (pre ? d.predictPositionCm === '' || d.predictPositionCm == null || !String(d.predictReason || '').trim() : !d.selfAssess || !String(d.nextStep || '').trim())) {
      notify(ML_ERRORS.INVALID_ANSWERS, true);
      return;
    }
    d.pending = {
      submissionKey: uuid(), attemptId: d.attemptId, answers: { ...d.answers },
      ...(pre ? { predictPositionCm: Number(d.predictPositionCm), predictReason: String(d.predictReason || '').trim() }
        : { selfAssess: d.selfAssess, nextStep: String(d.nextStep || '').trim() })
    };
    persistDraft(kind, d);
  }
  const claim = studentClaim;
  submitting = true;
  render();
  try {
    const result = await rpcRetryBusy(kind === 'pre' ? 'v2_submitPre' : 'v2_submitPost', {
      ...quizCredentials(claim), ...d.pending
    });
    if (!result.accepted || !result.receipt) throw makeErr('STORAGE_UNCONFIRMED');
    if (studentClaim !== claim || d !== quizDraft(kind)) return;
    setQuizReceipt(kind, result);
    notify('เซิร์ฟเวอร์ยืนยันการบันทึกคำตอบแล้ว');
  } catch (err) {
    if (studentClaim !== claim || d !== quizDraft(kind)) return;
    if (['SUBMISSION_CONFLICT', 'NOT_OPEN', 'DEADLINE_PASSED'].includes(err.code)) {
      await refresh(true);
    } else {
      notify(err.message, true);
    }
  } finally {
    submitting = false;
    if (studentClaim === claim && view === kind) render();
    schedulePoll();
  }
}

function effectiveStudentPhase(sess) {
  if (!sess) return null;
  // Individual deadlines never move the whole room to another phase.
  return sess.phase;
}

function purposeBadge(purpose) {
  const p = String(purpose || 'TEST').toUpperCase();
  const cls = p === 'REAL' ? 'real' : (p === 'PILOT' ? 'pilot' : 'test');
  const label = p === 'REAL' ? 'REAL · การสอนจริง' : (p === 'PILOT' ? 'PILOT · ทดลองนำร่อง' : 'TEST · ทดสอบระบบ');
  return `<span class="pill ${cls}">${label}</span>`;
}

function footerHtml() {
  return `<footer class="footnote"><span class="footer-brand"><span class="brand-symbol brand-symbol-xs" aria-hidden="true"></span><span>Moment Lab Classroom V2.0 · โดย <strong>นายสาธิต ศิริวัชน์</strong> โรงเรียนห้องสอนศึกษา ในพระอุปถัมภ์ฯ</span></span><span>แบบจำลองช่วยอธิบาย · ควบคู่การทดลองจริงด้วยไม้เมตร</span></footer>`;
}

function modal(title, body, actions = '') {
  $('#modalBody').innerHTML = `<div class="dialog-header"><h2>${title}</h2><button class="icon-button" data-action="dismiss" aria-label="ปิด">${icon('close')}</button></div><div class="dialog-body">${body}</div>${actions ? `<div class="dialog-footer">${actions}</div>` : ''}`;
  if (!$('#modal').open) $('#modal').showModal();
}

function dismiss() {
  if ($('#modal').open) $('#modal').close();
}

function openZoomModal(title, src, maskHeader = false) {
  if (!src) return;
  modal(title, `
    <div class="zoom-toolbar">
      <button type="button" class="button" data-modal-zoom-step="-0.25" style="min-height:36px">−</button>
      <button type="button" class="button active" data-modal-zoom-scale="1" style="min-height:36px">100%</button>
      <button type="button" class="button" data-modal-zoom-scale="1.5" style="min-height:36px">150%</button>
      <button type="button" class="button" data-modal-zoom-scale="2" style="min-height:36px">200%</button>
      <button type="button" class="button" data-modal-zoom-scale="2.5" style="min-height:36px">250%</button>
      <button type="button" class="button" data-modal-zoom-step="0.25" style="min-height:36px">+</button>
      <span class="zoom-level-badge" id="modalZoomLabel">100%</span>
    </div>
    <div class="zoom-stage-scroll">
      <div class="zoom-img-frame" id="modalZoomFrame" data-scale="1" style="width:100%">
        <img class="zoom-modal-img" src="${src}" alt="${esc(title)}">
        ${maskHeader ? '<div class="privacy-mask-bar">ปิดบังส่วนชื่อสมาชิกกลุ่มบนหัวใบงาน</div>' : ''}
      </div>
    </div>
    <p class="muted" style="font-size:12px;margin-top:8px;text-align:center">แตะปุ่ม 150%–250% เพื่อขยายอ่านลายมือ และเลื่อนภาพซ้าย–ขวาได้</p>
  `, btn('ปิด', 'dismiss'));
}

// ============================================================================
// STUDENT VIEWS
// ============================================================================

function renderRoomsView() {
  const rooms = roomsData?.rooms || ML_CLASSROOMS_UI.map(c => ({ ...c, hasActiveSession: false, activeSession: null }));
  return `
    <section class="v2-hero">
      <div>
        <div class="lesson-label">ฟิสิกส์ 2 · โมเมนต์ของแรงและสมดุลต่อการหมุน</div>
        <h1>เริ่มจากสิ่งที่เราคิด<br>ค้นพบจริงด้วยไม้เมตร</h1>
        <p>เลือกห้องเรียนด้านล่างเพื่อเข้าสู่ 3 กิจกรรมหลักของคาบเรียน: <strong>Precheck + Predict</strong>, <strong>งานกลุ่ม</strong> และ <strong>Postcheck + Exit Ticket</strong></p>
        <div class="owner-credit-card" id="ownerCredit">
          <span class="brand-symbol brand-symbol-md" role="img" aria-label="Moment Lab"></span>
          <div class="owner-credit-text">
            <span class="owner-credit-kicker">ผู้พัฒนาและดูแลเว็บไซต์</span>
            <strong class="owner-credit-name">นายสาธิต ศิริวัชน์</strong>
            <span class="owner-credit-school">โรงเรียนห้องสอนศึกษา ในพระอุปถัมภ์ฯ</span>
          </div>
        </div>
        <div class="entry-connection">
          <span class="connection-dot ${online ? '' : 'off'}"></span>
          <span>${online ? 'เชื่อมต่อห้องเรียนแล้ว' : (HAS_BACKEND ? 'กำลังเชื่อมต่อห้องเรียน...' : 'รอเปิดผ่านลิงก์ห้องเรียน')}</span>
        </div>
      </div>
      <div class="entry-visual">${beam(!mlIsDark())}</div>
    </section>
    <h2 style="margin-bottom:4px">เลือกห้องเรียนของคุณ</h2>
    <p class="muted" style="font-size:13px">แตะที่บัตรห้องเรียนเพื่อเข้าสู่หน้ากิจกรรม 3 เมนู</p>
    <div class="room-grid" id="roomCards">
      ${rooms.map(r => {
        const active = r.hasActiveSession && r.activeSession;
        const pMeta = active ? (ML_PHASE_META[effectiveStudentPhase(r.activeSession)] || {}) : null;
        return `<button class="room-card ${active ? 'active-room' : ''}" data-select-room="${esc(r.classroom)}">
          <div class="room-card-top">
            <h2>${esc(r.classroom)}</h2>
            ${active ? `<span class="pill open">${esc(pMeta.short || 'เปิดอยู่')}</span>` : `<span class="pill locked">ยังไม่เปิดรอบ</span>`}
          </div>
          <div class="room-meta">${active ? `${esc(r.activeSession.label)} · รอบที่ ${r.activeSession.roundNo}` : `จำนวนเป้าหมาย ${r.rosterSize} คน · รอครูเปิดกิจกรรม`}</div>
          ${active && r.activeSession.purpose !== 'REAL' ? `<div>${purposeBadge(r.activeSession.purpose)}</div>` : ''}
        </button>`;
      }).join('')}
    </div>
    <button class="demo-entry-card" data-action="enterDemo" id="enterDemoBtn">
      <div>
        <span class="pill test">สำหรับกรรมการ / ผู้เยี่ยมชม · LocalStorage เท่านั้น</span>
        <h3>ห้องทดสอบเสมือนจริง (กระดาน 8 ทีมดาวออร่าสด · ใบงาน A จริง 2 หน้า · ครบ 1 คาบ)</h3>
        <p>เปิดมาเห็นกระดานงานกลุ่มทั้ง 8 ทีมและกลุ่มดาวสูงสุดเปล่งแสงออร่าสีทองทันที พร้อมใบงาน A จริงที่มีเฉลยแตกต่างกัน 2 หน้าครบทุกกลุ่ม ทดลองโหวตดาวหลายกลุ่ม จอฉาย 2 หน้าเต็มจอแบบปิดบังชื่อ ภาพกิจกรรม 5E+POE และทำแบบทดสอบก่อน–หลังได้โดยไม่กระทบฐานข้อมูลจริง</p>
      </div>
      <span class="button primary" style="pointer-events:none">เข้าสู่โหมดทดสอบ ${icon('arrow')}</span>
    </button>
    ${footerHtml()}
  `;
}

function renderRoomMenuView() {
  const active = activeSessionForRoom(selectedRoom);
  const phase = effectiveStudentPhase(active);
  const savedClaim = active ? loadClaimForSession(active.sessionId) : null;
  const hasSnap = savedClaim && studentSnap && studentSnap.session?.sessionId === active?.sessionId && studentSnap.student?.studentId === savedClaim.studentId;

  const preDone = Boolean(hasSnap && studentSnap.preReceipt);
  const postDone = Boolean(hasSnap && studentSnap.postReceipt);
  const isOpenAll = phase === 'OPEN_ALL';

  const prePrep = Boolean(active && phase === 'PREP');
  const preOpen = phase === 'PRE_OPEN' || isOpenAll || Boolean(hasSnap && studentSnap.preInProgress);
  const preAccessible = preOpen || preDone || prePrep;
  const groupPhases = ['OPEN_ALL', 'GROUP_REGISTER', 'GROUP_UPLOAD', 'PEER_REVIEW', 'GROUP_DISCUSS'];
  const groupOpen = Boolean(active && groupPhases.includes(phase));
  const groupViewable = Boolean(active && ['B_PRACTICE', 'POST_OPEN', 'POST_CLOSED', 'ARCHIVED'].includes(phase) && hasSnap && studentSnap.group?.myGroup);
  const postOpen = phase === 'POST_OPEN' || isOpenAll || Boolean(hasSnap && studentSnap.postInProgress);
  const postPrep = Boolean(active && phase === 'B_PRACTICE');
  const postAccessible = postOpen || postPrep || postDone;

  const prePill = preDone
    ? '<span class="pill done">ส่งแล้ว</span>'
    : preOpen
      ? '<span class="pill open">เปิดอยู่</span>'
      : prePrep
        ? (hasSnap ? '<span class="pill done">เช็กชื่อแล้ว · รอเริ่ม</span>' : '<span class="pill open">เช็กชื่อรอเริ่ม</span>')
        : active && ['PRE_CLOSED', 'DEMO', 'GROUP_REGISTER', 'GROUP_UPLOAD', 'PEER_REVIEW', 'GROUP_DISCUSS', 'B_PRACTICE', 'POST_OPEN', 'POST_CLOSED', 'ARCHIVED'].includes(phase)
          ? '<span class="pill closed">ปิดรับแล้ว</span>'
          : '<span class="pill locked">ยังไม่เปิด</span>';

  const groupSub = !active ? 'ยังไม่เปิด' :
    phase === 'OPEN_ALL' ? 'ลงกลุ่ม · อัปโหลด · โหวตดาว' :
    phase === 'GROUP_REGISTER' ? 'ลงทะเบียนและทำใบงาน A' :
    phase === 'GROUP_UPLOAD' ? 'แนบภาพใบงาน A' :
    phase === 'PEER_REVIEW' ? 'เปิดประเมินเพื่อน & โหวตดาว' :
    phase === 'GROUP_DISCUSS' ? 'ดูข้อเสนอแนะ' :
    groupViewable ? 'ดูย้อนหลัง' : 'ยังไม่เปิด';

  const groupPill = groupOpen
    ? `<span class="pill open">${groupSub}</span>`
    : groupViewable
      ? '<span class="pill done">ดูข้อเสนอแนะ</span>'
      : '<span class="pill locked">ยังไม่เปิด</span>';

  const postPill = postDone
    ? '<span class="pill done">ส่งแล้ว</span>'
    : postOpen
      ? '<span class="pill open">เปิดอยู่</span>'
      : postPrep
        ? '<span class="pill open">ยืนยันตัวตนรอเริ่ม</span>'
        : active && ['POST_CLOSED', 'ARCHIVED'].includes(phase)
          ? '<span class="pill closed">ปิดรับแล้ว</span>'
          : '<span class="pill locked">ยังไม่เปิด</span>';

  return `
    <div class="menu-header">
      <div>
        <button class="button" data-action="goRooms">${icon('back')} เปลี่ยนห้องเรียน</button>
      </div>
      <div class="actions">
        ${active && active.purpose !== 'REAL' ? purposeBadge(active.purpose) : ''}
        <span class="pill ${active ? 'open' : 'locked'}">${esc(selectedRoom)} · ${active ? esc(ML_PHASE_META[phase]?.short || phase) : 'ยังไม่เปิดรอบ'}</span>
        ${btn('อัปเดตสถานะ', 'refresh', '', 'refresh')}
      </div>
    </div>

    <div style="margin-bottom:18px">
      <h1>ห้อง ${esc(selectedRoom)}</h1>
      <p class="muted" style="font-size:13px;margin-top:4px">${active ? `${esc(active.label)} · ${esc(ML_PHASE_META[phase]?.label || '')}` : 'ยังไม่มีรอบกิจกรรมที่เปิดสำหรับห้องนี้ กรุณารอสัญญาณจากครูผู้สอน'}</p>
    </div>

    ${phase === 'PREP' ? `<div class="inline-notice" style="margin-bottom:18px;font-size:13px"><strong>เตรียมเริ่มกิจกรรมที่ 1:</strong> กดเมนู <strong>1. Precheck + Predict</strong> เพื่อพิมพ์รหัส 5 หลักเช็กชื่อรอไว้ก่อนได้เลย เมื่อครูเปิดกิจกรรมแบบทดสอบจะแสดงอัตโนมัติ</div>` : ''}
    ${postPrep ? `<div class="inline-notice" style="margin-bottom:18px"><strong>ใบงาน B บนกระดาษ · ${mlLessonTime('B_PRACTICE')}</strong> เริ่มข้อ 1 ด้วยเลขที่ของตนเอง เสร็จแล้วเริ่มข้อ 2 ได้ ปรึกษาเพื่อนได้ ทำให้ครบ 3 ข้อแล้วส่งคาบหน้า เมื่อครูให้สัญญาณให้ยืนยันรหัสที่เมนู 3</div>` : ''}

    ${hasSnap ? `<div class="inline-notice" style="margin-bottom:18px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <span>ผู้ใช้งานปัจจุบัน: <strong>${esc(studentSnap.student.displayFirst)} ${esc(studentSnap.student.displayLast)}</strong> (เลขที่ ${studentSnap.student.displayNo} · รหัส ${esc(studentSnap.student.studentId)})</span>
      <button class="tiny" data-action="switchStudent" style="font-size:12px">สลับรหัสนักเรียน</button>
    </div>` : ''}

    <div class="menu-grid" id="studentPrimaryMenus">
      <button class="menu-card ${preAccessible ? 'open' : 'locked'}" data-open-menu="pre" aria-disabled="${!preAccessible}">
        <div class="menu-card-head">
          <span class="menu-icon">${icon('book')}</span>
          ${prePill}
        </div>
        <h2>1. Precheck + Predict</h2>
        <p>ก่อนเรียน 3 ข้อและทายข้อ 4 พร้อมเหตุผล ใช้เวลารวม ${mlLessonTime('PRE_OPEN')} แล้วส่งครั้งเดียว</p>
        <span class="menu-cta">${preDone ? 'ดูใบยืนยันการส่ง' : preOpen ? 'เข้าทำ Precheck + Predict' : prePrep ? (hasSnap ? 'เข้าหน้ารอครูเปิดกิจกรรม' : 'ยืนยันรหัส 5 หลัก รอครูเปิด') : 'รอครูเปิดกิจกรรม'} ${preAccessible ? icon('arrow') : icon('lock')}</span>
      </button>

      <button class="menu-card ${groupOpen || groupViewable ? 'open' : 'locked'}" data-open-menu="group" aria-disabled="${!(groupOpen || groupViewable)}">
        <div class="menu-card-head">
          <span class="menu-icon">${icon('users')}</span>
          ${groupPill}
        </div>
        <h2>2. งานกลุ่ม</h2>
        <p>ลงทะเบียนและทำใบงาน A ${mlLessonTime('GROUP_REGISTER')} ส่งภาพ 2 หน้า ${mlLessonTime('GROUP_UPLOAD')} ประเมินเพื่อนและโหวตดาว ${mlLessonTime('PEER_REVIEW')}</p>
        <span class="menu-cta">${groupOpen ? groupSub : groupViewable ? 'ดูข้อเสนอแนะของกลุ่ม' : 'รอครูเปิดงานกลุ่ม'} ${groupOpen || groupViewable ? icon('arrow') : icon('lock')}</span>
      </button>

      <button class="menu-card ${postAccessible ? 'open' : 'locked'}" data-open-menu="post" aria-disabled="${!postAccessible}">
        <div class="menu-card-head">
          <span class="menu-icon">${icon('check')}</span>
          ${postPill}
        </div>
        <h2>3. Postcheck + Exit Ticket</h2>
        <p>หลังเรียน 4 ข้อและสะท้อนการเรียนรู้ 2 ข้อ ทำด้วยตนเอง ใช้เวลารวม ${mlLessonTime('POST_OPEN')}</p>
        <span class="menu-cta">${postDone ? 'ดูใบยืนยันการส่ง' : postOpen ? 'เข้าทำ Postcheck + Exit Ticket' : postPrep ? 'ยืนยันรหัส 5 หลัก รอครูเปิด' : 'รอครูเปิดกิจกรรมที่ 3'} ${postAccessible ? icon('arrow') : icon('lock')}</span>
      </button>
    </div>

    <div class="entry-paper" style="margin-top:22px">${icon('paper')}<p>หากไม่สามารถเข้าใช้งานผ่านอุปกรณ์ได้ ให้แจ้งครูเพื่อใช้ชุดกระดาษสำรองได้ทันที</p></div>
    ${footerHtml()}
  `;
}

function renderIdentifyView() {
  const active = activeSessionForRoom(selectedRoom);
  if (!active) return renderRoomMenuView();
  const menuLabels = { pre: 'Precheck + Predict', group: 'งานกลุ่ม', post: 'Postcheck + Exit Ticket' };

  if (lookupPending) {
    return `
      <div class="card-box">
        <button class="button" data-action="cancelIdentify" style="margin-bottom:14px">${icon('back')} กลับหน้าเมนู</button>
        <h1>ยืนยันข้อมูลนักเรียน</h1>
        <p>ตรวจสอบชื่อ–นามสกุล เลขที่ และห้องเรียน ก่อนเข้าสู่เมนู <strong>${esc(menuLabels[targetMenu])}</strong></p>
        <div class="id-summary-box">
          <div class="id-summary-row"><span>รหัสนักเรียน (คงที่)</span><strong>${esc(lookupPending.studentId)}</strong></div>
          <div class="id-summary-row"><span>ชื่อ–นามสกุล</span><strong>${esc(lookupPending.displayFirst)} ${esc(lookupPending.displayLast)}</strong></div>
          <div class="id-summary-row"><span>เลขที่</span><strong>${lookupPending.displayNo}</strong></div>
          <div class="id-summary-row"><span>ห้องเรียน</span><strong>${esc(lookupPending.room)}</strong></div>
        </div>

        ${editDisplayOpen ? `
          <form id="confirmIdentityForm">
            <div class="inline-notice" style="margin-bottom:14px">การแก้ไขนี้ปรับเฉพาะข้อมูลแสดงผลของรอบนี้ ไม่เปลี่ยนแปลงทะเบียนหลักและยังคงผูกกับรหัสนักเรียน ${esc(lookupPending.studentId)}</div>
            <label class="field-label" for="editFirst">ชื่อ (สำหรับแสดงผล)</label>
            <input class="field" id="editFirst" value="${esc(lookupPending.displayFirst)}" maxlength="80" required>
            <label class="field-label" for="editLast">นามสกุล (สำหรับแสดงผล)</label>
            <input class="field" id="editLast" value="${esc(lookupPending.displayLast)}" maxlength="80" required>
            <label class="field-label" for="editNo">เลขที่ (1–${lookupPending.rosterSize})</label>
            <input class="field" id="editNo" type="number" min="1" max="${lookupPending.rosterSize}" inputmode="numeric" value="${lookupPending.displayNo}" required>
            <div class="btn-row">
              <button class="button primary" type="submit" id="confirmIdBtn">${icon('check')} บันทึกและยืนยันเข้ากิจกรรม</button>
              <button class="button" type="button" data-action="toggleEditDisplay">ยกเลิกการแก้ไข</button>
            </div>
          </form>
        ` : `
          <div class="btn-row">
            <button class="button primary" data-action="confirmIdentityQuick" id="confirmIdBtn">${icon('check')} ยืนยันข้อมูลถูกต้อง</button>
            <button class="button" data-action="toggleEditDisplay">${icon('edit')} แก้ไขชื่อ/เลขที่แสดงผล</button>
            <button class="button" data-action="resetLookup">กรอกรหัสใหม่</button>
          </div>
        `}
      </div>
      ${footerHtml()}
    `;
  }

  return `
    <div class="card-box">
      <button class="button" data-action="goRoom" style="margin-bottom:14px">${icon('back')} กลับหน้าเมนู</button>
      <h1>ยืนยันตัวตนด้วยรหัสนักเรียน</h1>
      <p>เข้าสู่เมนู <strong>${esc(menuLabels[targetMenu])}</strong> · ห้อง ${esc(selectedRoom)}</p>
      <form id="lookupForm" style="margin-top:16px">
        <label class="field-label" for="studentIdInput">รหัสนักเรียน 5 หลัก (รวมเลข 0 นำหน้าถ้ามี)</label>
        <input class="field big" id="studentIdInput" type="text" inputmode="numeric" pattern="\\d{5}" maxlength="5" placeholder="เช่น 00101" autocomplete="off" required>
        ${active.pinRequired ? `
          <label class="field-label" for="joinPinInput">รหัสเข้าคาบ (ดูจากหน้าจอครู)</label>
          <input class="field" id="joinPinInput" type="text" inputmode="numeric" maxlength="8" placeholder="กรอกรหัสเข้าคาบ" required>
        ` : ''}
        <div class="btn-row">
          <button class="button primary" type="submit" id="lookupBtn" style="flex:1">ตรวจสอบข้อมูลนักเรียน ${icon('arrow')}</button>
        </div>
      </form>
      <div class="join-private" style="margin-top:14px">ระบบตรวจสอบรหัสเฉพาะห้องเรียนที่ครูเปิดรับ ไม่มีรายชื่อสาธารณะ</div>
    </div>
    ${footerHtml()}
  `;
}

function renderQuizWaiting(st, isPost) {
  const name = isPost ? 'Postcheck + Exit Ticket' : 'Precheck + Predict';
  const time = mlLessonTime(isPost ? 'POST_OPEN' : 'PRE_OPEN');
  return `
    <section class="stage">
      <div class="ready-orbit">${icon('check')}</div>
      <h1>${isPost ? 'ยืนยันข้อมูลเรียบร้อยแล้ว' : 'เช็กชื่อเรียบร้อยแล้ว'} · รอครูเปิดกิจกรรม</h1>
      <p><strong>${name} รวม ${time}</strong><br>เวลาเริ่มเมื่อเปิดโจทย์ หน้านี้ยังไม่จับเวลา</p>
      <div class="student-tag">${esc(st.displayFirst)} ${esc(st.displayLast)} · เลขที่ ${st.displayNo} · รหัส ${esc(st.studentId)}</div>
      <div class="btn-row" style="justify-content:center">
        <button class="button primary" data-action="refresh">${icon('refresh')} อัปเดตสถานะตอนนี้</button>
        <button class="button" data-action="goRoom">${icon('back')} กลับหน้าเมนู</button>
      </div>
    </section>
    ${footerHtml()}
  `;
}

function renderPreView() {
  if (!studentClaim || !studentSnap) return renderRoomMenuView();
  const s = studentSnap.session;
  const st = studentSnap.student;
  const phase = effectiveStudentPhase(s);

  if (studentSnap.preReceipt) {
    return `
      <section class="stage">
        <div class="ready-orbit">${icon('check')}</div>
        <h1>ส่งคำตอบ Precheck + Predict เรียบร้อยแล้ว</h1>
        <p>บันทึกคำตอบลงเซิร์ฟเวอร์แล้ว · กรุณาเก็บมือถือและรอครูชวนอภิปราย<br>ไม่เฉลยและไม่แสดงผลถูก–ผิดระหว่างกิจกรรม</p>
        <div class="student-tag">${esc(st.displayFirst)} ${esc(st.displayLast)} · เลขที่ ${st.displayNo} · รหัส ${esc(st.studentId)}</div>
        <div class="receipt">
          <strong>หลักฐานยืนยันจากเซิร์ฟเวอร์</strong><br>
          รหัสอ้างอิง: ${esc(studentSnap.preReceipt.receipt)}<br>
          เวลาบันทึก: ${mlFormatTime(studentSnap.preReceipt.submittedAtServer)}
          ${autoSubmissionNote(studentSnap.preReceipt.source, studentSnap.preReceipt.autoFilled)}
        </div>
        <div class="btn-row" style="justify-content:center">
          <button class="button primary" data-action="goRoom">${icon('back')} กลับหน้าเมนู 3 กิจกรรม</button>
        </div>
      </section>
      ${footerHtml()}
    `;
  }

  if (phase === 'PREP' && !studentSnap.preQuiz) return renderQuizWaiting(st, false);

  if (!studentSnap.preQuiz && phase !== 'PRE_OPEN' && phase !== 'OPEN_ALL' && !preDraft.pending) {
    return `
      <section class="stage">
        <div class="ready-orbit">${icon('clock')}</div>
        <h1>ปิดรับคำตอบ Precheck + Predict แล้ว</h1>
        <p>หากส่งไม่ทันเวลาให้แจ้งครูเพื่อบันทึกด้วยบัตรกระดาษสำรอง</p>
        <div class="btn-row" style="justify-content:center">
          <button class="button primary" data-action="goRoom">${icon('back')} กลับหน้าเมนู</button>
        </div>
      </section>
      ${footerHtml()}
    `;
  }

  const quiz = studentSnap.preQuiz;
  if (!quiz) return '<div class="loading"><span class="spinner"></span><p>กำลังเตรียมชุดคำถาม...</p></div>';
  const answeredCount = ['PRE-1', 'PRE-2', 'PRE-3'].filter(id => preDraft.answers?.[id]).length;
  const lockedInputs = Boolean(preDraft.pending);

  return `
    <div class="student-quiz">
      <div style="margin-bottom:12px">
        <button class="button" data-action="goRoom">${icon('back')} กลับหน้าเมนู (คำตอบร่างยังคงอยู่)</button>
      </div>
      <div class="quiz-sticky">
        <div>
          <h2>Precheck + Predict</h2>
          <p>${esc(st.displayFirst)} ${esc(st.displayLast)} · เลขที่ ${st.displayNo} · <span id="preProgress">Precheck ${answeredCount}/3 ข้อ</span></p>
        </div>
        <div style="text-align:right">
          ${quizTimerHtml(quiz)}
          <span class="pill open">4 ข้อ รวม ${mlLessonTime('PRE_OPEN')}</span>
        </div>
      </div>

      ${preDraft.pending ? `<div class="unknown">ส่งคำตอบแล้วแต่ยังไม่ได้รับการยืนยันจากเซิร์ฟเวอร์ สามารถกดปุ่มด้านล่างเพื่อตรวจสอบการส่งซ้ำด้วยรหัสอ้างอิงเดิมได้โดยไม่บันทึกซ้ำ</div>` : ''}

      <p id="quizSaveNotice" class="muted" role="status">ครบ 4 นาที ระบบจะส่งให้อัตโนมัติและสุ่มเฉพาะข้อตัวเลือกหรือตำแหน่งที่เว้นไว้ ข้อที่สุ่มจะไม่คิดคะแนน</p>
      <form id="preQuizForm">
        <div class="section-divider"><span>ส่วนที่ 1 · Precheck ตรวจสอบความรู้เดิม (ข้อ 1–3)</span><span>เลือกคำตอบที่ตรงกับความคิดของตนเอง</span></div>
        ${quiz.items.map((q, i) => `
          <section class="quiz-card">
            <div class="question-index"><span>ข้อที่ ${i + 1} จาก 4</span><span>${esc(q.questionId)}</span></div>
            <h3>${esc(q.stem)}</h3>
            <div class="options">
              ${q.choices.map(c => `
                <label class="option">
                  <input type="radio" name="${esc(q.questionId)}" value="${esc(c.choiceId)}" ${preDraft.answers?.[q.questionId] === c.choiceId ? 'checked' : ''} ${lockedInputs ? 'disabled' : ''} required>
                  <span class="letter">${esc(c.displayLetter)}</span>
                  <span class="option-text">${esc(c.text)}</span>
                </label>
              `).join('')}
            </div>
          </section>
        `).join('')}

        <div class="section-divider"><span>ส่วนที่ 2 · Predict คาดการณ์ก่อนทดลอง (ข้อ 4 · โจทย์เดียวกันทั้งห้อง)</span><span>ไม่คิดคะแนนเก็บ</span></div>
        ${quiz.predictUnlocked ? `
          <section class="quiz-card">
            <div class="question-index"><span>ข้อที่ 4 จาก 4 · Predict</span><span>${esc(quiz.predict.specId)}</span></div>
            <h3>${esc(quiz.predict.stem)}</h3>
            ${renderPredictDiagram(quiz.predict, { dark: mlIsDark() })}
            <div class="predict-inputs">
              <div>
                <label class="field-label" for="predictPosCm" style="margin-top:0">ตำแหน่งที่คาดการณ์ (cm)</label>
                <input class="field" id="predictPosCm" type="number" step="0.5" min="0" max="100" inputmode="decimal" placeholder="เช่น 70" value="${esc(preDraft.predictPositionCm)}" ${lockedInputs ? 'disabled' : ''} required>
              </div>
              <div>
                <label class="field-label" for="predictReason" style="margin-top:0">เหตุผลสั้น ๆ ที่คาดการณ์ตำแหน่งนี้</label>
                <textarea class="field" id="predictReason" rows="2" maxlength="300" placeholder="อธิบายแนวคิดของตนเองสั้น ๆ" ${lockedInputs ? 'disabled' : ''} required>${esc(preDraft.predictReason)}</textarea>
              </div>
            </div>
          </section>
        ` : `
          <section class="quiz-card">
            <div class="inline-notice"><strong>รอครูปลดล็อกข้อ 4 (Predict):</strong> ทำข้อ 1–3 ให้เรียบร้อยก่อน เมื่อครูปลดล็อกแล้วข้อ 4 จะปรากฏที่นี่อัตโนมัติโดยไม่ต้องล็อกอินซ้ำ</div>
          </section>
        `}

        <div class="submit-bar">
          <p>${preDraft.pending ? 'กดยืนยันการส่งซ้ำด้วยคำตอบเดิม (ไม่บันทึกซ้ำ)' : 'ส่งคำตอบทั้ง 4 ข้อพร้อมกันครั้งเดียว'}</p>
          <button class="button primary" type="submit" id="submitPreBtn" ${submitting || (!quiz.predictUnlocked && !preDraft.pending) ? 'disabled' : ''}>
            ${preDraft.pending ? 'ตรวจสอบการส่งอีกครั้ง' : 'ส่งคำตอบทั้ง 4 ข้อ'} ${icon('send')}
          </button>
        </div>
      </form>
    </div>
    ${footerHtml()}
  `;
}

function renderGroupView() {
  if (!studentClaim || !studentSnap) return renderRoomMenuView();
  const s = studentSnap.session;
  const st = studentSnap.student;
  const phase = effectiveStudentPhase(s);
  const gCtx = studentSnap.group;
  if (!gCtx) {
    return `<section class="stage"><h1>กิจกรรมกลุ่มยังไม่เปิดในขณะนี้</h1><div class="btn-row" style="justify-content:center"><button class="button primary" data-action="goRoom">${icon('back')} กลับหน้าเมนู</button></div></section>${footerHtml()}`;
  }

  const myGroup = gCtx.myGroup;
  const isOpenAll = phase === 'OPEN_ALL';
  const openAllTab = isOpenAll && myGroup
    ? (myGroup.teacherDeletedPage ? 'upload' : (groupUi.openAllTab || (myGroup.uploadStatus === 'FINALIZED' ? 'review' : 'upload')))
    : '';
  const canRegister = ['OPEN_ALL', 'GROUP_REGISTER', 'GROUP_UPLOAD'].includes(phase) && (!myGroup || myGroup.uploadStatus !== 'FINALIZED');
  const teacherUnlockedEdit = phase !== 'GROUP_UPLOAD' && phase !== 'OPEN_ALL' && phase !== 'ARCHIVED' && Boolean(myGroup?.canEditUpload) && myGroup?.uploadStatus !== 'FINALIZED';
  const canUpload = ((phase === 'GROUP_UPLOAD' || (isOpenAll && openAllTab === 'upload')) && Boolean(myGroup)) || teacherUnlockedEdit;
  const canReview = (phase === 'PEER_REVIEW' || (isOpenAll && openAllTab === 'review')) && Boolean(myGroup) && !teacherUnlockedEdit;
  const canSeeFeedback = ['GROUP_DISCUSS', 'B_PRACTICE', 'POST_OPEN', 'POST_CLOSED', 'ARCHIVED'].includes(phase) && Boolean(myGroup) && !teacherUnlockedEdit;

  // Initialize member list with self if empty
  if (!groupUi.members.length) {
    if (myGroup?.members?.length) {
      groupUi.members = myGroup.members.map(m => ({ ...m }));
      groupUi.selectedGroupId = myGroup.groupId;
    } else {
      groupUi.members = [{
        studentId: st.studentId,
        displayFirst: st.displayFirst,
        displayLast: st.displayLast,
        displayNo: st.displayNo,
        isRepresentative: true
      }];
    }
  }

  let bodyHtml = '';

  // Section 1: Registration (shown during GROUP_REGISTER, if not yet registered, or when editing members in GROUP_UPLOAD / OPEN_ALL)
  const showMemberEditor = phase === 'GROUP_REGISTER'
    || ((phase === 'GROUP_UPLOAD' || isOpenAll) && !myGroup)
    || ((phase === 'GROUP_UPLOAD' || isOpenAll) && Boolean(myGroup) && myGroup.uploadStatus !== 'FINALIZED' && myGroup.isRepresentative && groupUi.editingMembers);
  if (showMemberEditor) {
    if (myGroup && !myGroup.isRepresentative) {
      bodyHtml = `
        <div class="card-box" style="max-width:780px">
          <h1>ลงทะเบียนกลุ่มเรียบร้อยแล้ว (กลุ่ม ${esc(myGroup.groupId)})</h1>
          <p>ตัวแทนกลุ่มได้เพิ่มชื่อของคุณเข้ากลุ่ม <strong>${esc(myGroup.groupId)}</strong> เรียบร้อยแล้ว กรุณาตรวจสอบรายชื่อสมาชิกด้านล่างและรอครูเปิดช่วงแนบภาพใบงาน A</p>
          <div class="member-chip-list" style="margin-top:16px">
            ${myGroup.members.map(m => `
              <div class="member-chip">
                <div>
                  <strong>${esc(m.displayFirst)} ${esc(m.displayLast)}</strong>
                  <span class="muted"> · เลขที่ ${m.displayNo} · รหัส ${esc(m.studentId)} ${m.isRepresentative ? '(ตัวแทนกลุ่ม)' : ''}</span>
                </div>
              </div>
            `).join('')}
          </div>
          <div class="inline-notice" style="margin-top:14px">หากต้องการแก้ไขรายชื่อสมาชิก ให้แจ้งตัวแทนกลุ่มหรือแจ้งครูผู้สอน</div>
        </div>
      `;
    } else {
      const lockedToOwnGroup = Boolean(myGroup && groupUi.editingMembers);
      if (lockedToOwnGroup) groupUi.selectedGroupId = myGroup.groupId;
      bodyHtml = `
      <div class="card-box" style="max-width:820px">
        <h1>${lockedToOwnGroup ? `แก้ไขสมาชิกกลุ่ม ${esc(myGroup.groupId)}` : 'ลงทะเบียนกลุ่ม (ทำระหว่างเตรียมอุปกรณ์ใบงาน A)'}</h1>
        <p>ตัวแทนกลุ่ม <strong>${esc(st.displayFirst)} ${esc(st.displayLast)}</strong> (รหัส ${esc(st.studentId)}) ${lockedToOwnGroup ? 'สามารถเพิ่มหรือนำสมาชิกออกก่อนกดยืนยันส่งใบงาน A ได้' : `เลือกหมายเลขกลุ่มแล้วพิมพ์รหัส 5 หลักของสมาชิกทีละคน (แนะนำ ${gCtx.minGroupSize}–${gCtx.maxGroupSize} คน)`}</p>

        ${lockedToOwnGroup ? '' : `
          <h3 style="margin-top:18px">1. เลือกหมายเลขกลุ่ม</h3>
          <div class="group-slot-grid">
            ${gCtx.slots.map(sl => {
              const isSel = groupUi.selectedGroupId === sl.groupId;
              const takenByOther = (sl.registrationStatus !== 'OPEN' && !sl.isMine) || (Boolean(myGroup) && !sl.isMine);
              return `<button type="button" class="group-slot ${isSel ? 'selected' : ''} ${takenByOther ? 'taken' : ''}" data-pick-group="${esc(sl.groupId)}" ${takenByOther ? 'disabled' : ''}>
                <strong>${esc(sl.groupId)}</strong>
                <small>${sl.isMine ? 'กลุ่มของคุณ' : sl.registrationStatus !== 'OPEN' ? `ลงทะเบียนแล้ว (${sl.memberCount} คน)` : 'ว่าง'}</small>
              </button>`;
            }).join('')}
          </div>
        `}

        <h3 style="margin-top:18px">${lockedToOwnGroup ? 'เพิ่ม/นำออกสมาชิกด้วยรหัสนักเรียน 5 หลัก' : '2. เพิ่มสมาชิกด้วยรหัสนักเรียน 5 หลัก'}</h3>
        <form id="addMemberForm" style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px">
          <input class="field" id="peerMemberId" type="text" inputmode="numeric" pattern="\\d{5}" maxlength="5" placeholder="รหัสเพื่อน 5 หลัก เช่น 00102" style="flex:1;min-width:180px" required>
          <button class="button" type="submit" id="addMemberBtn">${icon('plus')} ดึงชื่อจากทะเบียน</button>
        </form>

        <div class="member-chip-list">
          ${groupUi.members.map(m => `
            <div class="member-chip">
              <div>
                <strong>${esc(m.displayFirst)} ${esc(m.displayLast)}</strong>
                <span class="muted"> · เลขที่ ${m.displayNo} · รหัส ${esc(m.studentId)} ${m.isRepresentative ? '(ตัวแทนกลุ่ม)' : ''}</span>
              </div>
              ${!m.isRepresentative ? `<button type="button" class="tiny" data-remove-member="${esc(m.studentId)}">นำออก</button>` : ''}
            </div>
          `).join('')}
        </div>

        <div class="btn-row">
          <button class="button primary" data-action="saveGroupRegister" ${!groupUi.selectedGroupId || !canRegister ? 'disabled' : ''}>${icon('check')} ${lockedToOwnGroup ? `บันทึกรายชื่อกลุ่ม ${esc(myGroup.groupId)}` : `ยืนยันลงทะเบียนกลุ่ม ${groupUi.selectedGroupId ? esc(groupUi.selectedGroupId) : ''}`}</button>
          ${lockedToOwnGroup ? `<button class="button" type="button" data-action="toggleEditGroupMembers">${icon('back')} กลับไปหน้าแนบภาพ</button>` : ''}
        </div>
        ${myGroup && !lockedToOwnGroup ? `<div class="inline-notice" style="margin-top:14px">ลงทะเบียนกลุ่ม <strong>${esc(myGroup.groupId)}</strong> แล้ว (${myGroup.members.length} คน) · รอครูเปิดช่วงแนบภาพใบงาน A</div>` : ''}
      </div>
    `;
    }
  } else if (canUpload) {
    // Section 2: Upload 2 pages of Worksheet A (supports delete, replace, rotate, zoom, and reopen while GROUP_UPLOAD or teacher-unlocked)
    const finalized = myGroup.uploadStatus === 'FINALIZED';
    const p1Done = myGroup.pagesUploaded[0];
    const p2Done = myGroup.pagesUploaded[1];
    const memberSummary = (myGroup.members || []).map(m => `${esc(m.displayFirst)} (${m.displayNo})`).join(' · ');
    bodyHtml = `
      <div class="card-box" style="max-width:860px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <div>
            <h1>แนบภาพใบงาน A (กลุ่ม ${esc(myGroup.groupId)})</h1>
            <p>ถ่ายภาพใบงาน A หน้า 1 และหน้า 2 ให้เห็นวิธีคิดชัดเจน (แนะนำปิดบังส่วนชื่อบนหัวกระดาษก่อนถ่าย)</p>
          </div>
          <span class="pill ${finalized ? 'done' : 'open'}">${finalized ? 'ยืนยันส่งแล้ว' : (p1Done && p2Done ? 'ครบ 2 หน้า · รอยืนยัน' : 'กำลังแนบภาพ')}</span>
        </div>

        <div class="group-member-strip">
          <div><strong>สมาชิกกลุ่ม (${(myGroup.members || []).length} คน):</strong> ${memberSummary || '—'}</div>
          ${(phase === 'GROUP_UPLOAD' || isOpenAll) && !finalized && myGroup.isRepresentative ? `<button type="button" class="tiny" data-action="toggleEditGroupMembers">${icon('edit')} แก้ไขสมาชิกกลุ่ม</button>` : ''}
        </div>

        ${myGroup.teacherDeletedPage ? `
          <div class="inline-notice warning" style="margin-top:14px">
            <strong>ครูได้ลบภาพใบงาน A หน้า ${myGroup.teacherDeletedPage} ของกลุ่ม ${esc(myGroup.groupId)} เพื่อให้ถ่ายส่งใหม่</strong> — ภาพหน้า ${myGroup.teacherDeletedPage === 1 ? 2 : 1} ${myGroup.pagesUploaded[myGroup.teacherDeletedPage === 1 ? 1 : 0] ? 'ยังอยู่ครบตามเดิม' : 'ยังไม่ได้แนบ'} กรุณาถ่าย/เลือกภาพใหม่เฉพาะ <strong>หน้า ${myGroup.teacherDeletedPage}</strong> แล้วกดปุ่ม <strong>"ยืนยันส่งใบงาน A ทั้ง 2 หน้า"</strong> อีกครั้ง
          </div>
        ` : teacherUnlockedEdit ? `
          <div class="inline-notice warning" style="margin-top:14px">
            <strong>ครูปลดล็อกให้กลุ่ม ${esc(myGroup.groupId)} แก้ไขภาพใบงาน A ใหม่</strong> — สามารถลบภาพที่ไม่ชัดหรือส่งผิดหน้า แล้วอัปโหลดภาพใหม่ จากนั้นกดปุ่ม <strong>"ยืนยันส่งใบงาน A ทั้ง 2 หน้า"</strong> อีกครั้งเพื่อกลับเข้าสู่การประเมินเพื่อน
          </div>
        ` : ''}

        ${finalized ? `
          <div class="receipt" style="margin:18px 0 12px;max-width:none">
            <strong>ยืนยันส่งใบงาน A เรียบร้อยแล้ว</strong><br>
            รหัสอ้างอิง: ${esc(myGroup.receipt)} · เวลา: ${mlFormatTime(myGroup.uploadedAt)}
          </div>
          <div class="inline-notice" style="margin-bottom:14px">
            ${isOpenAll
              ? 'ตรวจสอบภาพที่ส่งด้านล่างอีกครั้ง หากภาพไม่ชัดหรือส่งผิดหน้า สามารถกดปุ่ม <strong>แก้ไข / ลบภาพแล้วโพสใหม่</strong> หรือกด <strong>ไปประเมินกลุ่มเพื่อน & โหวตดาว</strong> ได้ทันที'
              : 'ตรวจสอบภาพที่ส่งด้านล่างอีกครั้ง หากภาพไม่ชัดหรือส่งผิดหน้า สามารถกดปุ่ม <strong>แก้ไข / ลบภาพแล้วโพสใหม่</strong> ได้จนกว่าครูจะเปิดช่วงประเมินกลุ่มเพื่อน'}
          </div>
          <div class="upload-grid">
            ${[1, 2].map(page => {
              const meta = myGroup.pageMeta?.[page - 1];
              const prevUrl = groupUi.stagedPreviews[page - 1];
              return `<div class="upload-slot uploaded">
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <strong>ใบงาน A · หน้า ${page}</strong>
                  <span class="pill done">ส่งแล้ว</span>
                </div>
                <div class="upload-preview-wrap">
                  ${prevUrl
                    ? `<img src="${prevUrl}" alt="ภาพใบงานที่ส่งหน้า ${page}" data-zoom-preview="${page}" title="แตะเพื่อขยายดูความชัด">`
                    : `<div style="text-align:center;padding:12px"><span class="muted" style="font-size:12px;display:block;margin-bottom:8px">บันทึกภาพลงเซิร์ฟเวอร์แล้ว</span><button type="button" class="button" data-load-own-page="${page}">${icon('eye')} โหลดดูภาพ</button></div>`}
                </div>
                <div class="upload-meta-row">
                  ${meta ? `<small class="muted">ขนาดไฟล์ ${Math.round((meta.sizeBytes || 0) / 1024)} KB</small>` : '<span></span>'}
                  ${prevUrl ? `<button type="button" class="tiny" data-zoom-preview="${page}">ขยายดูความชัด</button>` : ''}
                </div>
              </div>`;
            }).join('')}
          </div>
          <div class="btn-row">
            ${isOpenAll ? `<button type="button" class="button primary" data-group-tab="review">${icon('star')} ไปประเมินผลงานเพื่อน (${esc(gCtx.assignedPeer?.targetGroupId || '—')}) ${icon('arrow')}</button>` : ''}
            <button class="button" data-action="reopenGroupUpload" ${submitting ? 'disabled' : ''}>${icon('edit')} แก้ไข / ลบภาพแล้วโพสใหม่</button>
            <button class="button ${isOpenAll ? '' : 'primary'}" data-action="goRoom">${icon('back')} กลับหน้าเมนู</button>
          </div>
        ` : `
          <div class="upload-grid">
            ${[1, 2].map(page => {
              const done = myGroup.pagesUploaded[page - 1];
              const meta = myGroup.pageMeta?.[page - 1];
              const prevUrl = groupUi.stagedPreviews[page - 1];
              const isUp = groupUi.uploadingPage === page;
              const isDel = groupUi.deletingPage === page;
              const isBusy = isUp || isDel || groupUi.uploadingPage > 0 || groupUi.deletingPage > 0;
              return `<div class="upload-slot ${done ? 'uploaded' : ''}">
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <strong>ใบงาน A · หน้า ${page}</strong>
                  <span class="pill ${done ? 'done' : 'locked'}">${done ? 'อัปโหลดแล้ว' : 'ยังไม่อัปโหลด'}</span>
                </div>
                <div class="upload-preview-wrap">
                  ${prevUrl
                    ? `<img src="${prevUrl}" alt="ตัวอย่างใบงานหน้า ${page}" data-zoom-preview="${page}" title="แตะเพื่อขยายดูความชัด">`
                    : done
                      ? `<div style="text-align:center;padding:12px"><span class="muted" style="font-size:12px;display:block;margin-bottom:8px">บันทึกภาพลงเซิร์ฟเวอร์แล้ว</span><button type="button" class="button" data-load-own-page="${page}">${icon('eye')} โหลดดูภาพ</button></div>`
                      : `<span class="muted" style="font-size:12px">ยังไม่ได้เลือกภาพ</span>`}
                </div>
                <div class="upload-meta-row">
                  ${meta ? `<small class="muted">ไฟล์ยืนยันแล้ว (${Math.round((meta.sizeBytes || 0) / 1024)} KB)</small>` : '<span></span>'}
                  ${prevUrl ? `<button type="button" class="tiny" data-zoom-preview="${page}">ขยายดูความชัด</button>` : ''}
                </div>
                ${(done || prevUrl) ? `
                  <div class="rotate-bar">
                    <button type="button" class="button" data-rotate-page="${page}" data-rotate-dir="-1" ${isBusy ? 'disabled' : ''}>${icon('rotate-left')} หมุนซ้าย 90°</button>
                    <button type="button" class="button" data-rotate-page="${page}" data-rotate-dir="1" ${isBusy ? 'disabled' : ''}>${icon('rotate-right')} หมุนขวา 90°</button>
                  </div>
                ` : ''}
                <div class="upload-actions-row">
                  <label class="button ${done ? '' : 'primary'}" style="cursor:pointer">
                    ${icon('camera')} ${isUp ? 'กำลังอัปโหลด...' : (done ? 'เปลี่ยนภาพ' : `ถ่ายภาพ / เลือกรูปหน้า ${page}`)}
                    <input type="file" accept="${ML_ACCEPT_IMAGE}" data-upload-page="${page}" style="display:none" ${isBusy ? 'disabled' : ''}>
                  </label>
                  ${done ? `<button type="button" class="button danger" data-delete-page="${page}" ${isBusy ? 'disabled' : ''}>${icon('trash')} ${isDel ? 'กำลังลบ...' : 'ลบภาพ'}</button>` : ''}
                </div>
              </div>`;
            }).join('')}
          </div>
          <div class="btn-row" style="margin-top:20px">
            <button class="button primary" data-action="finalizeGroupUpload" ${!(p1Done && p2Done) || submitting || groupUi.uploadingPage > 0 || groupUi.deletingPage > 0 ? 'disabled' : ''}>${icon('send')} ยืนยันส่งใบงาน A ทั้ง 2 หน้า</button>
          </div>
        `}
      </div>
    `;
  } else if (canReview) {
    // Section 3: Peer Assessment — All-groups 1-page Gallery (in OPEN_ALL or optionalExtraReviews) OR legacy single-peer view
    const peer = gCtx.assignedPeer;
    const submittedRev = gCtx.mySubmittedReview;
    const allGallery = Array.isArray(gCtx.allPeerGroups) ? gCtx.allPeerGroups : [];
    const extraTargets = gCtx.extraReviewTargets || [];
    const extraSelected = extraTargets.find(t => t.groupId === groupUi.extraTargetGroupId) || null;
    const extraSubmittedList = (gCtx.mySubmittedReviews || []).filter(r => !peer || r.toGroupId !== peer.targetGroupId);
    if (allGallery.length > 0) {
      const peerEntries = allGallery.filter(g => !g.isMine);
      const votedCount = peerEntries.filter(g => Boolean(g.myReview)).length;
      bodyHtml = `
        <div class="card-box" style="max-width:1080px">
          <div class="peer-gallery-head">
            <div>
              <h1>ประเมินผลงานทุกกลุ่ม & ให้ดาว (${esc(myGroup.groupId)})</h1>
              <p>ดูผลงานใบงาน A ของทุกกลุ่มได้ในหน้าเดียว กด <strong>ดู 2 ใบงานเต็มจอ & ซูม</strong> แล้วกดให้ 1–3 ดาวพร้อมเหตุผลทางฟิสิกส์ส่งทีละกลุ่มได้เลย (กลุ่มละ 1 ครั้ง ไม่นับซ้ำ)</p>
            </div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <span class="pill ${votedCount === peerEntries.length && peerEntries.length > 0 ? 'done' : 'open'}">โหวตแล้ว ${votedCount} / ${peerEntries.length} กลุ่ม</span>
              <button type="button" class="button" data-action="refresh">${icon('refresh')} รีเฟรชผลงานเพื่อน</button>
            </div>
          </div>

          <div class="peer-gallery-grid" id="peerGalleryGrid">
            ${allGallery.map(g => {
              const gid = g.groupId;
              const draft = (groupUi.galleryDrafts || {})[gid] || { stars: 0, comment: '', submitting: false };
              const gImg = (groupUi.galleryImages || {})[gid] || null;
              const hasImgs = Boolean(g.hasPage1 || g.hasPage2);
              const statusPill = g.isMine
                ? '<span class="pill open">กลุ่มของคุณ</span>'
                : g.myReview
                  ? `<span class="pill done">✓ โหวตแล้ว ${'★'.repeat(g.myReview.stars)}</span>`
                  : g.uploadStatus === 'FINALIZED'
                    ? '<span class="pill open">ส่งครบ 2 หน้า</span>'
                    : hasImgs
                      ? '<span class="pill warn">กำลังแนบภาพ</span>'
                      : g.source === 'paper'
                        ? '<span class="pill test">ใบงานกระดาษ</span>'
                        : '<span class="pill locked">รอส่งภาพ</span>';
              return `
                <article class="peer-gallery-card ${g.isMine ? 'is-mine' : ''} ${g.myReview ? 'is-voted' : ''}" data-gallery-card="${esc(gid)}">
                  <div class="peer-gallery-card-head">
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                      <strong>กลุ่ม ${esc(gid)}</strong>
                      ${g.isAssigned && !g.isMine ? '<span class="pill test">คู่หลัก</span>' : ''}
                    </div>
                    ${statusPill}
                  </div>
                  ${g.isMine ? `
                    <p class="muted" style="font-size:0.86rem;margin:2px 0">นี่คือกลุ่มของคุณ (${g.uploadStatus === 'FINALIZED' ? 'ยืนยันส่งครบ 2 หน้าแล้ว' : 'ยังไม่ยืนยันส่งครบ 2 หน้า'}) · ไม่สามารถโหวตให้กลุ่มตนเองได้</p>
                  ` : `
                    <div style="display:flex;gap:8px;flex-wrap:wrap">
                      ${hasImgs ? `
                        <button type="button" class="button primary" data-gallery-split="${esc(gid)}" style="min-height:40px;padding:6px 12px;font-size:0.84rem">${icon('screen')} ดู 2 ใบงานเต็มจอ & ซูม</button>
                        <button type="button" class="button" data-gallery-preview="${esc(gid)}" style="min-height:40px;padding:6px 10px;font-size:0.84rem">${icon('eye')} ${gImg?.openInline ? 'ซ่อนภาพ' : 'ดูภาพในการ์ด'}</button>
                      ` : `<span class="muted" style="font-size:0.82rem">${g.source === 'paper' ? 'ใบงานกระดาษจริง — ให้ดาวและคอมเมนต์ด้านล่างได้เลย' : 'ยังไม่มีภาพออนไลน์ — ให้ดาวจากใบงานกระดาษด้านล่างได้'}</span>`}
                    </div>
                    ${hasImgs && gImg?.openInline ? `
                      <div class="peer-gallery-inline-imgs">
                        ${[0, 1].map(idx => `
                          <div class="peer-gallery-thumb">
                            <small class="muted">หน้า ${idx + 1}</small>
                            ${gImg.urls?.[idx]
                              ? `<img src="${gImg.urls[idx]}" alt="ผลงานกลุ่ม ${esc(gid)} หน้า ${idx + 1}" data-gallery-zoom="${esc(gid)}" data-gallery-zoom-page="${idx + 1}" title="แตะเพื่อซูมขยาย">`
                              : gImg.loading
                                ? '<span class="spinner"></span>'
                                : `<span class="muted" style="font-size:0.75rem">${esc(gImg.errors?.[idx] || 'ไม่มีภาพ')}</span>`}
                          </div>
                        `).join('')}
                      </div>
                    ` : ''}
                    ${g.myReview ? `
                      <div class="receipt" style="margin:4px 0 0;padding:10px 12px;max-width:none;font-size:0.86rem">
                        <strong>✓ ส่งดาวให้กลุ่ม ${esc(gid)} แล้ว</strong> · ${'★'.repeat(g.myReview.stars)}${'☆'.repeat(3 - g.myReview.stars)} (${g.myReview.stars} ดาว)<br>
                        เหตุผล: ${esc(g.myReview.comment)}<br>
                        <small class="muted">รหัสอ้างอิง: ${esc(g.myReview.receipt)}</small>
                      </div>
                    ` : `
                      <form class="gallery-vote-form" data-gallery-vote-form="${esc(gid)}">
                        <div class="gallery-star-row">
                          ${[1, 2, 3].map(st => `
                            <button type="button" class="gallery-star-btn ${draft.stars === st ? 'active' : ''}" data-gallery-star-group="${esc(gid)}" data-gallery-stars="${st}" ${draft.submitting ? 'disabled' : ''}>
                              <span class="g-stars">${'★'.repeat(st)}</span>
                              <span>${st} ดาว</span>
                            </button>
                          `).join('')}
                        </div>
                        <textarea class="field gallery-comment-input" data-gallery-comment="${esc(gid)}" rows="2" maxlength="300" placeholder="คอมเมนต์/เหตุผลทางฟิสิกส์ให้กลุ่ม ${esc(gid)}" ${draft.submitting ? 'disabled' : ''} required>${esc(draft.comment || '')}</textarea>
                        <button type="submit" class="button primary" style="min-height:42px" ${draft.submitting ? 'disabled' : ''}>${icon('send')} ${draft.submitting ? 'กำลังส่ง...' : `ส่งดาวให้กลุ่ม ${esc(gid)}`}</button>
                      </form>
                    `}
                  `}
                </article>
              `;
            }).join('')}
          </div>

          ${isOpenAll && gCtx.receivedFeedback && votedCount > 0 ? `
            <div style="margin-top:20px;padding-top:14px;border-top:1px dashed var(--border-color)">
              <h3>ข้อเสนอแนะที่กลุ่ม ${esc(myGroup.groupId)} ได้รับจากเพื่อน (${gCtx.receivedFeedback.length} รายการ)</h3>
              <p class="muted" style="font-size:0.85rem;margin:4px 0 10px">อ่านข้อเสนอแนะแล้วปรับปรุงใบงาน A บนกระดาษด้วยปากกาต่างสี (กด “รีเฟรชผลงานเพื่อน” หากเพื่อนเพิ่งส่ง)</p>
              ${gCtx.receivedFeedback.length ? gCtx.receivedFeedback.map(item => `
                <div class="feedback-card">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                    <strong>จากกลุ่ม ${esc(item.fromGroupId)}</strong>
                    <span style="color:#b77b21;font-size:16px">${'★'.repeat(item.stars)}${'☆'.repeat(3 - item.stars)} (${item.stars} ดาว)</span>
                  </div>
                  <p style="margin-top:8px;color:var(--ink);font-size:14px">${esc(item.comment)}</p>
                </div>
              `).join('') : `<div class="inline-notice">ยังไม่มีกลุ่มเพื่อนส่งข้อเสนอแนะให้กลุ่ม ${esc(myGroup.groupId)} ในขณะนี้</div>`}
            </div>
          ` : ''}

          <div class="btn-row" style="margin-top:18px"><button class="button" data-action="goRoom">${icon('back')} กลับหน้าเมนู</button></div>
        </div>
      `;
    } else {
    bodyHtml = `
      <div class="card-box" style="max-width:860px">
        <h1>ประเมินผลงานกลุ่มเพื่อน (${esc(myGroup.groupId)} → ${esc(peer?.targetGroupId || '—')})</h1>
        <p>ดูผลงานใบงาน A ของกลุ่ม <strong>${esc(peer?.targetGroupId || '—')}</strong> ลงคะแนนจริงบนใบกระดาษ (12 คะแนน) ควบคู่กับกดให้ 1–3 ดาวและเหตุผลทางฟิสิกส์ 1 ข้อในเว็บ</p>

        ${!peer ? `<div class="inline-notice warning">ยังไม่ได้รับมอบหมายกลุ่มเป้าหมาย กรุณาแจ้งครูผู้สอน</div>` : submittedRev ? `
          <div class="receipt" style="margin:18px 0;max-width:none">
            <strong>ส่งผลการประเมินคู่หลัก (กลุ่ม ${esc(submittedRev.toGroupId)}) เรียบร้อยแล้ว</strong><br>
            ดาวที่ให้: ${'★'.repeat(submittedRev.stars)}${'☆'.repeat(3 - submittedRev.stars)} (${submittedRev.stars} ดาว)<br>
            เหตุผล: ${esc(submittedRev.comment)}<br>
            รหัสอ้างอิง: ${esc(submittedRev.receipt)}
          </div>
          ${extraSubmittedList.length ? `
            <div class="inline-notice" style="margin-bottom:14px">
              <strong>โหวตดาวเพิ่มเติมที่ส่งแล้ว (${extraSubmittedList.length} กลุ่ม):</strong>
              ${extraSubmittedList.map(r => `<div style="margin-top:4px">กลุ่ม ${esc(r.toGroupId)}: ${'★'.repeat(r.stars)} — "${esc(r.comment)}"</div>`).join('')}
            </div>
          ` : ''}
          ${gCtx.optionalExtraReviews && extraTargets.length ? `
            <div class="extra-review-box">
              <h3>โหวตให้ดาวกลุ่มอื่นเพิ่มเติม (ครูเปิดใช้งาน)</h3>
              <p class="muted" style="font-size:0.84rem;margin:4px 0 10px">เลือกดูผลงานกลุ่มอื่นที่ยังไม่ได้ประเมิน เพื่อมอบ 1–3 ดาวและเหตุผลทางฟิสิกส์เพิ่มเติม</p>
              <div class="group-slot-grid">
                ${extraTargets.map(t => `<button type="button" class="group-slot ${groupUi.extraTargetGroupId === t.groupId ? 'selected' : ''}" data-pick-extra-peer="${esc(t.groupId)}">
                  <strong>${esc(t.groupId)}</strong>
                  <small>${t.hasPage1 || t.hasPage2 ? 'มีภาพ 2 หน้า' : 'ใบงานกระดาษ'}</small>
                </button>`).join('')}
              </div>
              ${extraSelected ? `
                <div style="margin-top:14px">
                  ${extraSelected.hasPage1 || extraSelected.hasPage2 ? `
                    <div class="btn-row" style="margin-top:0;margin-bottom:12px">
                      <button type="button" class="button primary" data-action="openExtraPeerSplit">${icon('screen')} ดู 2 ใบงานเต็มจอ & ซูม</button>
                      <button type="button" class="button" data-action="loadExtraPeerImages">${icon('refresh')} ${groupUi.extraPeerImages[0] || groupUi.extraPeerImages[1] ? `รีเฟรชภาพกลุ่ม ${esc(extraSelected.groupId)}` : `โหลดภาพใบงานของกลุ่ม ${esc(extraSelected.groupId)}`}</button>
                    </div>
                    <div class="upload-grid">
                      ${[0, 1].map(idx => `<div class="upload-slot">
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                          <strong>ผลงานกลุ่ม ${esc(extraSelected.groupId)} · หน้า ${idx + 1}</strong>
                          ${groupUi.extraPeerImages[idx] ? `<button type="button" class="tiny" data-zoom-extra-peer="${idx + 1}">🔍 ซูมดูภาพ</button>` : ''}
                        </div>
                        <div class="upload-preview-wrap">
                          ${groupUi.extraPeerImages[idx]
                            ? `<img src="${groupUi.extraPeerImages[idx]}" alt="ผลงานกลุ่มเพื่อนหน้า ${idx + 1}" data-zoom-extra-peer="${idx + 1}" title="แตะเพื่อขยายดูภาพ">`
                            : groupUi.extraPeerImagesLoading
                              ? imgLoadingHtml(`กำลังโหลดหน้า ${idx + 1}...`)
                              : `<span class="muted" style="font-size:12px">${groupUi.extraPeerImagesErrors[idx] ? esc(groupUi.extraPeerImagesErrors[idx]) : 'กดปุ่มด้านบนเพื่อเปิดดูภาพ'}</span>`}
                        </div>
                      </div>`).join('')}
                    </div>
                  ` : ''}
                  <form id="extraPeerReviewForm" style="margin-top:14px">
                    <div class="inline-notice" style="margin-bottom:10px">🔒 <strong>ป้องกันการกดดาวซ้ำ:</strong> 1 กลุ่มโหวตให้กลุ่มเป้าหมายแต่ละกลุ่มได้เพียง 1 ครั้งเท่านั้น</div>
                    <label class="field-label">ให้ดาวกลุ่ม ${esc(extraSelected.groupId)} (1–3 ดาว)</label>
                    <div class="star-picker">
                      ${ML_STAR_RUBRIC.map(r => `
                        <button type="button" class="star-btn ${groupUi.extraReviewStars === r.stars ? 'active' : ''}" data-pick-extra-stars="${r.stars}" ${submitting ? 'disabled' : ''}>
                          <span class="star-icons">${'★'.repeat(r.stars)}</span>
                          <strong>${r.title}</strong>
                          <small style="text-align:center">${r.desc}</small>
                        </button>
                      `).join('')}
                    </div>
                    <label class="field-label" for="extraReviewComment">เหตุผลทางฟิสิกส์ 1 ข้อ</label>
                    <textarea class="field" id="extraReviewComment" rows="2" maxlength="300" placeholder="ระบุเหตุผลทางฟิสิกส์สั้น ๆ" required>${esc(groupUi.extraReviewComment)}</textarea>
                    <div class="btn-row">
                      <button class="button primary" type="submit" id="submitExtraReviewBtn" ${submitting ? 'disabled' : ''}>${icon('send')} ส่งโหวตดาวให้กลุ่ม ${esc(extraSelected.groupId)}</button>
                    </div>
                  </form>
                </div>
              ` : ''}
            </div>
          ` : ''}
          ${isOpenAll && gCtx.receivedFeedback ? `
            <div style="margin-top:18px;padding-top:14px;border-top:1px dashed var(--border-color)">
              <h3>ข้อเสนอแนะที่กลุ่ม ${esc(myGroup.groupId)} ได้รับจากเพื่อน</h3>
              <p class="muted" style="font-size:0.85rem;margin:4px 0 10px">อ่านข้อเสนอแนะแล้วปรับปรุงใบงาน A บนกระดาษด้วยปากกาต่างสี (กด “รีเฟรช” ด้านบนหากเพื่อนเพิ่งส่ง)</p>
              ${gCtx.receivedFeedback.length ? gCtx.receivedFeedback.map(item => `
                <div class="feedback-card">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                    <strong>จากกลุ่ม ${esc(item.fromGroupId)}</strong>
                    <span style="color:#b77b21;font-size:16px">${'★'.repeat(item.stars)}${'☆'.repeat(3 - item.stars)} (${item.stars} ดาว)</span>
                  </div>
                  <p style="margin-top:8px;color:var(--ink);font-size:14px">${esc(item.comment)}</p>
                </div>
              `).join('') : `<div class="inline-notice">ยังไม่มีกลุ่มเพื่อนส่งข้อเสนอแนะให้กลุ่ม ${esc(myGroup.groupId)} ในขณะนี้</div>`}
            </div>
          ` : ''}
          <div class="btn-row"><button class="button primary" data-action="goRoom">${icon('back')} กลับหน้าเมนู</button></div>
        ` : `
          <div style="margin:16px 0">
            ${peer.uploadStatus !== 'FINALIZED' && peer.source !== 'paper' ? `<div class="inline-notice warning" style="margin-bottom:12px">กลุ่ม ${esc(peer.targetGroupId)} กำลังแก้ไขหรืออัปโหลดภาพใบงาน A อยู่ สามารถกดปุ่มด้านล่างเพื่อโหลดภาพล่าสุดอีกครั้ง</div>` : ''}
            ${peer.hasPage1 || peer.hasPage2 ? `
              <div class="btn-row" style="margin-top:0;margin-bottom:12px">
                <button type="button" class="button primary" data-action="openPeerSplit">${icon('screen')} ดู 2 ใบงานเต็มจอ & ซูม</button>
                <button type="button" class="button" data-action="loadPeerImages">${icon('refresh')} ${groupUi.peerImages[0] || groupUi.peerImages[1] ? `รีเฟรชภาพกลุ่ม ${esc(peer.targetGroupId)}` : `โหลดภาพใบงานของกลุ่ม ${esc(peer.targetGroupId)}`}</button>
              </div>
              <div class="upload-grid">
                ${[0, 1].map(idx => `<div class="upload-slot">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                    <strong>ผลงานกลุ่ม ${esc(peer.targetGroupId)} · หน้า ${idx + 1}</strong>
                    ${groupUi.peerImages[idx] ? `<button type="button" class="tiny" data-zoom-peer="${idx + 1}">🔍 ซูมดูภาพ</button>` : ''}
                  </div>
                  <div class="upload-preview-wrap">
                    ${groupUi.peerImages[idx]
                      ? `<img src="${groupUi.peerImages[idx]}" alt="ผลงานกลุ่มเพื่อนหน้า ${idx + 1}" data-zoom-peer="${idx + 1}" title="แตะเพื่อขยายดูภาพ">`
                      : groupUi.peerImagesLoading
                        ? imgLoadingHtml(`กำลังโหลดผลงานกลุ่ม ${peer.targetGroupId} หน้า ${idx + 1}...`)
                        : `<span class="muted" style="font-size:12px">${groupUi.peerImagesErrors[idx] ? esc(groupUi.peerImagesErrors[idx]) : 'กำลังเตรียมภาพใบงาน...'}</span>`}
                  </div>
                </div>`).join('')}
              </div>
            ` : `<div class="inline-notice warning">กลุ่ม ${esc(peer.targetGroupId)} ใช้ใบงานกระดาษจริง (ยังไม่มีภาพดิจิทัล) ให้ตรวจจากใบงานกระดาษจริงแล้วบันทึกดาวและเหตุผลเดียวกันด้านล่าง</div>`}
          </div>

          <form id="peerReviewForm">
            <div class="inline-notice" style="margin-bottom:10px">🔒 <strong>ป้องกันการกดดาวซ้ำ:</strong> แต่ละกลุ่มส่งผลโหวตดาวได้เพียง <strong>1 ครั้ง</strong> (หากเพื่อนร่วมกลุ่มกดส่งแล้ว ระบบจะไม่นับซ้ำ)</div>
            <label class="field-label">โหวตมอบ 1–3 ดาว (กลุ่มดาวสูงสุดได้เป็นตัวแทนพรีเซนต์ · คะแนนจริงลงใบกระดาษ 12 คะแนน)</label>
            <div class="star-picker">
              ${ML_STAR_RUBRIC.map(r => `
                <button type="button" class="star-btn ${groupUi.reviewStars === r.stars ? 'active' : ''}" data-pick-stars="${r.stars}" ${submitting ? 'disabled' : ''}>
                  <span class="star-icons">${'★'.repeat(r.stars)}</span>
                  <strong>${r.title}</strong>
                  <small style="text-align:center">${r.desc}</small>
                </button>
              `).join('')}
            </div>
            <label class="field-label" for="reviewComment">เหตุผลทางฟิสิกส์ประกอบการให้ดาว 1 ข้อ (คัดข้อความเดียวกับใบประเมินกระดาษ)</label>
            <textarea class="field" id="reviewComment" rows="3" maxlength="300" placeholder="เช่น คำนวณแขนโมเมนต์ถูกต้อง แต่อยากให้ระบุทิศการหมุนของน้ำหนักไม้เมตรให้ชัดขึ้น" required>${esc(groupUi.reviewComment)}</textarea>
            <div class="btn-row">
              <button class="button primary" type="submit" id="submitReviewBtn" ${submitting ? 'disabled' : ''}>${icon('send')} ส่งผลการประเมินกลุ่ม ${esc(peer.targetGroupId)}</button>
            </div>
          </form>
        `}
      </div>
    `;
    }
  } else if (canSeeFeedback) {
    // Section 4: Feedback received + Paper A revision instructions
    const fb = gCtx.receivedFeedback || [];
    bodyHtml = `
      <div class="card-box" style="max-width:780px">
        <h1>ข้อเสนอแนะที่กลุ่ม ${esc(myGroup.groupId)} ได้รับ</h1>
        <p>อ่านข้อเสนอแนะจากเพื่อน แล้วปรับปรุงใบงาน A บนกระดาษจริงด้วย <strong>ปากกาต่างสี โดยไม่ลบคำตอบเดิม</strong></p>
        ${myGroup.receipt ? `<div class="receipt" style="margin:14px 0 0;max-width:none"><strong>✓ ส่งใบงาน A ครบ 2 หน้าแล้ว</strong> · รหัสอ้างอิง: ${esc(myGroup.receipt)}</div>` : ''}
        ${fb.length ? fb.map(item => `
          <div class="feedback-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <strong>จากกลุ่ม ${esc(item.fromGroupId)}</strong>
              <span style="color:#b77b21;font-size:16px">${'★'.repeat(item.stars)}${'☆'.repeat(3 - item.stars)} (${item.stars} ดาว)</span>
            </div>
            <p style="margin-top:8px;color:var(--ink);font-size:14px">${esc(item.comment)}</p>
          </div>
        `).join('') : `<div class="inline-notice" style="margin-top:16px">ยังไม่มีข้อเสนอแนะออนไลน์สำหรับกลุ่มนี้ สามารถดูข้อเสนอแนะจากใบประเมินกระดาษจริงได้</div>`}
        <div class="btn-row"><button class="button primary" data-action="goRoom">${icon('back')} กลับหน้าเมนู</button></div>
      </div>
    `;
  } else {
    bodyHtml = `<div class="card-box"><h1>ยังไม่ได้ลงทะเบียนกลุ่มในรอบนี้</h1><p>กรุณาแจ้งครูผู้สอนหากต้องการบันทึกกลุ่มย้อนหลัง</p><div class="btn-row"><button class="button primary" data-action="goRoom">${icon('back')} กลับหน้าเมนู</button></div></div>`;
  }

  let peerSplitOverlayHtml = '';
  if (canReview && groupUi.peerSplitOpen) {
    const assigned = gCtx.assignedPeer;
    const allGallery = Array.isArray(gCtx.allPeerGroups) ? gCtx.allPeerGroups : [];
    const extraList = gCtx.optionalExtraReviews ? (gCtx.extraReviewTargets || []) : [];
    const splitGid = String(groupUi.peerSplitGroupId || assigned?.targetGroupId || '').toUpperCase();
    const isAssignedSplit = Boolean(assigned && splitGid === assigned.targetGroupId);
    const sid = studentClaim?.sessionId || '';
    const gEntry = (groupUi.galleryImages || {})[splitGid] || null;
    const imgs = gEntry?.urls
      ? gEntry.urls
      : isAssignedSplit
        ? groupUi.peerImages
        : (splitGid === groupUi.extraTargetGroupId
            ? groupUi.extraPeerImages
            : [groupImageCache.get(`${sid}:${splitGid}:p1:latest`) || null, groupImageCache.get(`${sid}:${splitGid}:p2:latest`) || null]);
    const isLoadingSplit = gEntry ? Boolean(gEntry.loading) : (isAssignedSplit ? groupUi.peerImagesLoading : groupUi.extraPeerImagesLoading);
    const errsSplit = gEntry ? (gEntry.errors || [null, null]) : (isAssignedSplit ? groupUi.peerImagesErrors : groupUi.extraPeerImagesErrors);
    const scale = Math.max(1, Math.min(2.5, Number(groupUi.peerSplitScale) || 1));
    const switcherGroups = [];
    if (allGallery.length > 0) {
      allGallery.forEach(g => {
        if (g.isMine) return;
        switcherGroups.push({ groupId: g.groupId, hasAny: Boolean(g.hasPage1 || g.hasPage2), primary: Boolean(g.isAssigned), voted: Boolean(g.myReview) });
      });
    } else {
      if (assigned) switcherGroups.push({ groupId: assigned.targetGroupId, hasAny: Boolean(assigned.hasPage1 || assigned.hasPage2), primary: true, voted: false });
      extraList.forEach(t => {
        if (!switcherGroups.some(x => x.groupId === t.groupId)) {
          switcherGroups.push({ groupId: t.groupId, hasAny: Boolean(t.hasPage1 || t.hasPage2), primary: false, voted: false });
        }
      });
    }
    peerSplitOverlayHtml = `
      <div class="ws-fullscreen-overlay" id="peerSplitOverlay">
        <div class="ws-fs-bar">
          <div class="ws-fs-title">
            <span class="pill open" style="font-size:0.9rem;padding:5px 12px">ผลงานกลุ่ม ${esc(splitGid)} (2 หน้าเต็มจอ)</span>
            ${switcherGroups.length > 1 ? `
              <div class="ws-fs-switcher">
                ${switcherGroups.map(g => `<button type="button" class="ws-switch-chip ${splitGid === g.groupId ? 'active' : ''}" data-peer-split-switch="${esc(g.groupId)}" ${!g.hasAny ? 'disabled' : ''}>${esc(g.groupId)}${g.voted ? ' ✓' : g.primary ? ' ★' : ''}</button>`).join('')}
              </div>
            ` : ''}
          </div>
          <div class="ws-fs-actions">
            <div class="zoom-toolbar" style="margin-bottom:0">
              <button type="button" class="button" data-peer-split-step="-0.25" style="min-height:34px;padding:4px 10px">−</button>
              ${[1, 1.5, 2, 2.5].map(sc => `<button type="button" class="button ${Math.abs(scale - sc) < 0.05 ? 'primary' : 'ghost'}" data-peer-split-scale="${sc}" style="min-height:34px;padding:4px 9px;font-size:0.8rem">${Math.round(sc * 100)}%</button>`).join('')}
              <button type="button" class="button" data-peer-split-step="0.25" style="min-height:34px;padding:4px 10px">+</button>
            </div>
            <button type="button" class="button" data-action="refreshPeerSplit" style="min-height:36px;padding:4px 12px">${icon('refresh')} รีเฟรช</button>
            <button type="button" class="button primary" data-action="closePeerSplit" style="min-height:36px;padding:4px 12px">${icon('close')} ปิดเต็มจอ (Esc)</button>
          </div>
        </div>
        <div class="ws-split-stage">
          ${[1, 2].map(pg => {
            const imgUrl = imgs[pg - 1];
            const errMsg = errsSplit?.[pg - 1];
            return `
              <section class="ws-split-pane">
                <div class="ws-pane-head">
                  <strong>ใบงาน A · หน้า ${pg} (${pg === 1 ? 'แผ่นที่ 1' : 'แผ่นที่ 2'})</strong>
                  ${imgUrl ? `<button type="button" class="button" data-peer-split-zoom="${pg}" style="min-height:32px;padding:4px 10px;font-size:0.8rem">🔍 ซูมเฉพาะหน้า ${pg}</button>` : ''}
                </div>
                <div class="ws-pane-body ${scale > 1.01 ? 'is-zoomed' : ''}">
                  ${imgUrl
                    ? (scale > 1.01
                        ? `<div class="ws-pane-zoom-canvas" style="width:${Math.round(scale * 100)}%"><img src="${imgUrl}" alt="ผลงานกลุ่ม ${esc(splitGid)} หน้า ${pg}" data-peer-split-zoom="${pg}" title="แตะเพื่อซูมเฉพาะหน้านี้"></div>`
                        : `<div class="ws-pane-img-wrap"><img src="${imgUrl}" alt="ผลงานกลุ่ม ${esc(splitGid)} หน้า ${pg}" data-peer-split-zoom="${pg}" title="แตะเพื่อซูมเฉพาะหน้านี้"></div>`)
                    : isLoadingSplit
                      ? imgLoadingHtml(`กำลังโหลดภาพกลุ่ม ${splitGid} หน้า ${pg}...`)
                      : `<div class="img-error-box"><p class="muted" style="margin-bottom:8px">${errMsg ? esc(errMsg) : `ยังไม่มีภาพหน้า ${pg}`}</p><button type="button" class="button primary" data-action="refreshPeerSplit">${icon('refresh')} ลองโหลดภาพใหม่</button></div>`}
                </div>
              </section>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }
  const studentZoomOverlayHtml = wsZoomState ? `
    <div class="ws-zoom-overlay" id="wsZoomOverlay">
      <div class="ws-zoom-bar">
        <strong class="ws-zoom-title">${esc(wsZoomState.title)}</strong>
        <div class="zoom-toolbar">
          <button type="button" class="button ghost" data-ws-zoom-step="-0.25" style="min-height:36px">−</button>
          ${[1, 1.5, 2, 2.5].map(sc => `<button type="button" class="button ${Math.abs(wsZoomState.scale - sc) < 0.05 ? 'primary' : 'ghost'}" data-ws-zoom-scale="${sc}" style="min-height:36px">${Math.round(sc * 100)}%</button>`).join('')}
          <button type="button" class="button ghost" data-ws-zoom-step="0.25" style="min-height:36px">+</button>
          <button type="button" class="button lime" data-action="closeWsZoom" style="min-height:36px">${icon('close')} ปิดซูม (Esc)</button>
        </div>
      </div>
      <div class="ws-zoom-stage">
        <div class="ws-zoom-canvas" style="width:${Math.round(wsZoomState.scale * 100)}%">
          <img src="${wsZoomState.src}" alt="${esc(wsZoomState.title)}">
        </div>
      </div>
    </div>
  ` : '';

  const openAllSwitcherHtml = (isOpenAll && myGroup && !showMemberEditor) ? `
    <div class="btn-row" style="margin:0 0 14px;gap:8px">
      <button type="button" class="button ${openAllTab === 'upload' ? 'primary' : ''}" data-group-tab="upload">${icon('upload')} 1. ใบงาน A ของกลุ่ม ${esc(myGroup.groupId)}${myGroup.uploadStatus === 'FINALIZED' ? ' ✓' : ''}</button>
      <button type="button" class="button ${openAllTab === 'review' ? 'primary' : ''}" data-group-tab="review">${icon('star')} 2. ประเมินเพื่อน (${esc(gCtx.assignedPeer?.targetGroupId || '—')}) & ฟีดแบ็ก${gCtx.mySubmittedReview ? ' ✓' : ''}</button>
    </div>
  ` : '';

  return `
    <div style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <button class="button" data-action="goRoom">${icon('back')} กลับหน้าเมนู</button>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <button class="button" data-action="refresh" style="min-height:38px;padding:6px 12px">${icon('refresh')} รีเฟรช</button>
        <span class="pill open">${esc(ML_PHASE_META[phase]?.short || phase)}${['GROUP_REGISTER', 'GROUP_UPLOAD', 'PEER_REVIEW'].includes(phase) ? ' · ' + mlLessonTime(phase) : ''}</span>
      </div>
    </div>
    ${openAllSwitcherHtml}
    ${bodyHtml}
    ${peerSplitOverlayHtml}
    ${studentZoomOverlayHtml}
    ${footerHtml()}
  `;
}

function renderPostView() {
  if (!studentClaim || !studentSnap) return renderRoomMenuView();
  const s = studentSnap.session;
  const st = studentSnap.student;
  const phase = effectiveStudentPhase(s);

  if (studentSnap.postReceipt) {
    return `
      <section class="stage">
        <div class="ready-orbit">${icon('check')}</div>
        <h1>ส่ง Postcheck + Exit Ticket เรียบร้อยแล้ว</h1>
        <p>เก็บมือถือและร่วมสรุปบทเรียนกับครู<br>ทำใบงาน B ให้ครบทั้ง 3 ข้อแล้วส่งคาบหน้า</p>
        <div class="student-tag">${esc(st.displayFirst)} ${esc(st.displayLast)} · เลขที่ ${st.displayNo} · รหัส ${esc(st.studentId)}</div>
        <div class="receipt">
          <strong>หลักฐานยืนยันจากเซิร์ฟเวอร์</strong><br>
          รหัสอ้างอิง: ${esc(studentSnap.postReceipt.receipt)}<br>
          เวลาบันทึก: ${mlFormatTime(studentSnap.postReceipt.submittedAtServer)}
          ${autoSubmissionNote(studentSnap.postReceipt.source, studentSnap.postReceipt.autoFilled)}
        </div>
        <div class="btn-row" style="justify-content:center">
          <button class="button primary" data-action="goRoom">${icon('back')} กลับหน้าเมนู 3 กิจกรรม</button>
        </div>
      </section>
      ${footerHtml()}
    `;
  }

  // Identity confirmation prevents starting the 4-minute Postcheck timer prematurely.
  if (postIdentityConfirmedFor !== `${s.sessionId}:${st.studentId}` && ['B_PRACTICE', 'POST_OPEN', 'OPEN_ALL'].includes(phase)) {
    return `
      <div class="card-box">
        <button class="button" data-action="goRoom" style="margin-bottom:14px">${icon('back')} กลับหน้าเมนู</button>
        <h1>ยืนยันข้อมูลก่อนทำ Postcheck + Exit Ticket</h1>
        <p>ตรวจสอบรหัส 5 หลักและชื่อของตนเอง ทำข้อสอบ 4 ข้อและสะท้อนผล 2 ข้อ รวม ${mlLessonTime('POST_OPEN')} (นาฬิกาจะเริ่มนับเมื่อกดปุ่มด้านล่าง)</p>
        <div class="id-summary-box">
          <div class="id-summary-row"><span>รหัสนักเรียน</span><strong>${esc(st.studentId)}</strong></div>
          <div class="id-summary-row"><span>ชื่อ–นามสกุล</span><strong>${esc(st.displayFirst)} ${esc(st.displayLast)}</strong></div>
          <div class="id-summary-row"><span>เลขที่ / ห้อง</span><strong>เลขที่ ${st.displayNo} · ${esc(st.room)}</strong></div>
        </div>
        <div class="btn-row">
          <button class="button primary" data-action="confirmPostIdentity">${icon('check')} ใช่ ข้อมูลของฉัน · ${phase === 'B_PRACTICE' ? 'รอครูเปิดกิจกรรม' : 'เริ่มทำ Postcheck (จับเวลา 4 นาที)'}</button>
          <button class="button" data-action="switchStudent">เปลี่ยนรหัสนักเรียน</button>
        </div>
      </div>
      ${footerHtml()}
    `;
  }

  if (phase === 'B_PRACTICE' && !studentSnap.postQuiz) return renderQuizWaiting(st, true);

  if (!studentSnap.postQuiz && phase !== 'POST_OPEN' && phase !== 'OPEN_ALL' && !postDraft.pending) {
    return `
      <section class="stage">
        <div class="ready-orbit">${icon('clock')}</div>
        <h1>ปิดรับ Postcheck + Exit Ticket แล้ว</h1>
        <p>หากส่งไม่ทันเวลาให้แจ้งครูผู้สอน</p>
        <div class="btn-row" style="justify-content:center">
          <button class="button primary" data-action="goRoom">${icon('back')} กลับหน้าเมนู</button>
        </div>
      </section>
      ${footerHtml()}
    `;
  }

  const quiz = studentSnap.postQuiz;
  if (!quiz) return '<div class="loading"><span class="spinner"></span><p>กำลังเตรียมแบบทดสอบหลังเรียน...</p></div>';
  const locked = Boolean(postDraft.pending);
  const ansCount = ['POST-1', 'POST-2', 'POST-3', 'POST-4'].filter(id => postDraft.answers?.[id]).length;

  return `
    <div class="student-quiz">
      <div style="margin-bottom:12px">
        <button class="button" data-action="goRoom">${icon('back')} กลับหน้าเมนู</button>
      </div>
      <div class="quiz-sticky">
        <div>
          <h2>Postcheck + Exit Ticket</h2>
          <p>${esc(st.displayFirst)} ${esc(st.displayLast)} · เลขที่ ${st.displayNo} · <span id="postProgress">ตอบแล้ว ${ansCount}/4 ข้อ</span></p>
        </div>
        <div style="text-align:right">
          ${quizTimerHtml(quiz)}
          <span class="pill open">6 ข้อ รวม ${mlLessonTime('POST_OPEN')}</span>
        </div>
      </div>

      ${postDraft.pending ? `<div class="unknown">ส่งแล้วแต่ยังไม่ได้รับการยืนยัน กดส่งซ้ำด้วยคำตอบเดิมได้โดยไม่บันทึกซ้ำ</div>` : ''}

      <p id="quizSaveNotice" class="muted" role="status">ครบ 4 นาที ระบบจะส่งให้อัตโนมัติและสุ่มเฉพาะข้อตัวเลือก 1–4 ที่เว้นไว้ ข้อที่สุ่มจะไม่คิดคะแนน</p>
      <form id="postQuizForm">
        <div class="section-divider"><span>ส่วนที่ 1 · Postcheck ตรวจสอบความเข้าใจ (4 ข้อสั้น)</span><span>ตอบด้วยตนเอง</span></div>
        ${quiz.items.map((q, i) => `
          <section class="quiz-card">
            <div class="question-index"><span>ข้อที่ ${i + 1} จาก 4</span><span>${esc(q.questionId)}</span></div>
            <h3>${esc(q.stem)}</h3>
            <div class="options">
              ${q.choices.map(c => `
                <label class="option">
                  <input type="radio" name="${esc(q.questionId)}" value="${esc(c.choiceId)}" ${postDraft.answers?.[q.questionId] === c.choiceId ? 'checked' : ''} ${locked ? 'disabled' : ''} required>
                  <span class="letter">${esc(c.displayLetter)}</span>
                  <span class="option-text">${esc(c.text)}</span>
                </label>
              `).join('')}
            </div>
          </section>
        `).join('')}

        <div class="section-divider"><span>ส่วนที่ 2 · Exit Ticket สะท้อนการเรียนรู้ (2 ข้อ · ไม่คิดคะแนน)</span></div>
        <section class="quiz-card">
          <div class="question-index"><span>ข้อที่ 5 · ประเมินความมั่นใจของตนเอง</span><span>EXIT-5</span></div>
          <h3>หลังจากเรียนเรื่องโมเมนต์ของแรงในคาบนี้ ฉันรู้สึกว่าตนเองสามารถแก้โจทย์เรื่องสมดุลต่อการหมุนได้ในระดับใด</h3>
          <div class="options">
            ${quiz.exitTicket.selfAssessOptions.map(opt => `
              <label class="option">
                <input type="radio" name="EXIT-5" value="${esc(opt.id)}" ${postDraft.selfAssess === opt.id ? 'checked' : ''} ${locked ? 'disabled' : ''} required>
                <span class="option-text">${esc(opt.label)}</span>
              </label>
            `).join('')}
          </div>
        </section>

        <section class="quiz-card">
          <div class="question-index"><span>ข้อที่ 6 · สะท้อนสั้น ๆ</span><span>EXIT-6</span></div>
          <h3>เรื่องที่ยังไม่เข้าใจ หรือสิ่งที่จะนำไปฝึกต่อ (หากไม่มีข้อสงสัย ให้ระบุสิ่งที่จะฝึกต่อ)</h3>
          <textarea class="field" id="exitNextStep" rows="3" maxlength="140" placeholder="เขียนสั้น ๆ ไม่เกิน 140 ตัวอักษร" ${locked ? 'disabled' : ''} required>${esc(postDraft.nextStep)}</textarea>
          <div class="char-count" id="exitCharCount">${(postDraft.nextStep || '').length} / 140 ตัวอักษร</div>
        </section>

        <div class="submit-bar">
          <p>${postDraft.pending ? 'กดตรวจสอบการส่งอีกครั้ง (ไม่บันทึกซ้ำ)' : 'ตรวจคำตอบให้ครบแล้วส่งครั้งเดียว'}</p>
          <button class="button primary" type="submit" id="submitPostBtn" ${submitting ? 'disabled' : ''}>
            ${postDraft.pending ? 'ตรวจสอบการส่งอีกครั้ง' : 'ส่ง Postcheck + Exit Ticket'} ${icon('send')}
          </button>
        </div>
      </form>
    </div>
    ${footerHtml()}
  `;
}

// ============================================================================
// TEACHER CONTROL CENTER & SANITIZED PROJECTOR
// ============================================================================

function buildTeacherLiveProgressText(d) {
  const s = d.session;
  const c = d.counts;
  const sh = d.starHighlights;
  const ph = s.phase;
  if (ph === 'OPEN_ALL') return `Pre ${c.preDigitalCount + c.prePaperCount}/${c.rosterCount} · กลุ่มส่ง ${c.groupsFinalized}/${s.groupCount} · โหวต ${c.reviewsSubmitted}/${s.groupCount} · Post ${c.postDigitalCount + c.postPaperCount}/${c.rosterCount}`;
  if (ph === 'PREP') return `เช็กชื่อพร้อมแล้ว ${c.confirmedCount}/${c.rosterCount} คน`;
  if (ph === 'PRE_OPEN' || ph === 'PRE_CLOSED' || ph === 'DEMO') return `ส่ง Precheck + ข้อ 4 แล้ว ${c.preDigitalCount + c.prePaperCount}/${c.rosterCount} คน`;
  if (ph === 'GROUP_REGISTER' || ph === 'GROUP_UPLOAD') return `ลงทะเบียน ${c.groupsRegistered}/${s.groupCount} กลุ่ม · ส่งครบ 2 หน้า ${c.groupsFinalized}/${s.groupCount} กลุ่ม`;
  if (ph === 'PEER_REVIEW' || ph === 'GROUP_DISCUSS') {
    let txt = `โหวตดาวแล้ว ${c.reviewsSubmitted}/${s.groupCount} คู่`;
    if (sh?.effectivePresenterGroupId) txt += ` · 👑 พรีเซนต์: ${sh.effectivePresenterGroupId}`;
    else if (sh?.topGroupIds?.length) txt += ` · 👑 ดาวสูงสุด (${sh.maxStars} ดาวเหลือง): ${sh.topGroupIds.join(', ')}`;
    return txt;
  }
  if (ph === 'B_PRACTICE') return 'ช่วงเชื่อมโยงประแจ & ใบงาน B รายบุคคล';
  if (ph === 'POST_OPEN' || ph === 'POST_CLOSED' || ph === 'ARCHIVED') return `ส่ง Postcheck + สะท้อนผลแล้ว ${c.postDigitalCount + c.postPaperCount}/${c.rosterCount} คน`;
  return `ยืนยันตัวตนแล้ว ${c.confirmedCount}/${c.rosterCount} คน`;
}

function renderTeacherView() {
  const allSess = sessionsMeta?.sessions || [];
  const readyCount = sessionsMeta?.readyCount || 0;
  const maxSess = sessionsMeta?.maxSessions || 10;
  const s = dashboard?.session || null;
  const isArch = s ? (s.isArchived || !allSess.find(x => x.sessionId === s.sessionId)?.isActive) : false;
  const pMeta = s ? (ML_PHASE_META[s.phase] || {}) : null;
  const activeActivityTab = (s && !isArch) ? (pMeta.tab || 'overview') : '';
  const preActive = dashboard?.counts?.preInProgress || 0;
  const postActive = dashboard?.counts?.postInProgress || 0;

  const headerControls = `
    <div class="page-heading">
      <div>
        <h1>ศูนย์ควบคุมครู · Moment Lab Classroom</h1>
        <p>แบบทดสอบจับเวลา 4 นาทีแยกรายคน ครูเปิด–ปิดรับผู้เริ่มใหม่และกดรีเฟรชเพื่อดูยอดล่าสุด</p>
      </div>
      <div class="actions">
        ${dashboard ? `<button class="button primary" data-action="refresh">${icon('refresh')} รีเฟรชข้อมูลล่าสุด</button>` : ''}
        ${dashboard ? btn('จอฉาย (Projector)', 'openProjector', '', 'screen') : ''}
        ${btn('สร้างรอบใหม่', 'openCreateSession', dashboard ? '' : 'primary', 'plus')}
        ${btn('ออกจากระบบครู', 'teacherLogout', '', 'shield')}
      </div>
    </div>

    <div class="teacher-session-bar">
      <label class="classroom-picker" style="margin:0">รอบกิจกรรม (${readyCount}/${maxSess})
        <select class="field" id="sessionPicker" style="width:auto;min-width:240px">
          ${allSess.length ? allSess.map(item => `<option value="${esc(item.sessionId)}" ${item.sessionId === selectedSessionId ? 'selected' : ''}>[${esc(item.tabName)}] ${esc(item.room)} · ${esc(item.label)}${item.purpose && item.purpose !== 'REAL' ? ' (' + esc(item.purpose) + ')' : ''} ${item.isActive && !item.isArchived ? '★ ACTIVE' : '· ARCHIVED'}</option>`).join('') : '<option value="">ยังไม่มีรอบกิจกรรม</option>'}
        </select>
      </label>
      ${s ? `
        <div class="teacher-session-pills">
          <span class="pill ${isArch ? 'archived' : 'live'}">${isArch ? 'ARCHIVED · เก็บถาวรแล้ว' : esc(pMeta.short || s.phase)}</span>
          ${s.purpose && s.purpose !== 'REAL' ? purposeBadge(s.purpose) : ''}
          ${s.joinPin ? `<span class="pill warn">PIN: ${esc(s.joinPin)}</span>` : ''}
          <span class="teacher-live-stat">${esc(buildTeacherLiveProgressText(dashboard))}</span>
          ${!isArch ? `<button class="tiny" data-action="openPresentModal">มาเรียนจริง: ${s.presentCount ?? 'ระบุ'}</button>` : ''}
        </div>
      ` : ''}
    </div>

    ${!isArch && s?.phase === 'OPEN_ALL' ? `
      <div class="inline-notice" style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
        <span><strong>🟢 เปิดพร้อมทุกกิจกรรมแล้ว</strong> — นักเรียนเข้าทำ Precheck, งานกลุ่ม (ลงกลุ่ม+ส่งภาพ+โหวตดาว), และ Postcheck ได้เลยไม่ต้องรอครูกดเปิดทีละขั้น (ข้อมูลแยกชีตและโฟลเดอร์ Drive ตามรอบนี้อัตโนมัติ)</span>
        <button type="button" class="button danger" data-jump-phase="ARCHIVED" style="min-height:36px;padding:6px 12px">${icon('lock')} ปิดรอบ & เก็บถาวร</button>
      </div>` : ''}

    ${!isArch && (preActive || postActive) ? `
      <div class="inline-notice" role="status">
        <strong>ยังทำอยู่ ${[preActive && 'Precheck ' + preActive + ' คน', postActive && 'Postcheck ' + postActive + ' คน'].filter(Boolean).join(' · ')}</strong>
        ปิดรับแล้วผู้ที่เริ่มทำยังมีเวลาจนครบ 4 นาที รีเฟรชยอดก่อนฉายเฉลยหรือเก็บรอบ
      </div>` : ''}

    <nav class="activity-tab-bar" aria-label="แถบกิจกรรมของครู">
      <div class="activity-tabs-main">
        ${[
          ['overview', '1', 'กิจกรรมที่ 1 · Precheck + ข้อ 4'],
          ['groups', '2', 'กิจกรรมที่ 2 · งานกลุ่ม & โหวตดาว'],
          ['outcomes', '3', 'กิจกรรมที่ 3 · Postcheck & สรุปผล']
        ].map(([id, num, lbl]) => {
          const isCurAct = s?.phase === 'OPEN_ALL' ? !isArch : (activeActivityTab === id);
          return `<button type="button" class="subtab activity-tab ${teacherTab === id ? 'active' : ''} ${isCurAct ? 'recommended' : ''}" data-teacher-tab="${id}">
            <span class="act-tab-head"><span class="act-tab-num">${num}</span><span>${lbl}</span></span>
            ${isCurAct ? '<span class="subtab-now-tag">● กำลังเปิด</span>' : ''}
          </button>`;
        }).join('')}
      </div>
      <button type="button" class="subtab utility-tab ${teacherTab === 'roster' ? 'active' : ''}" data-teacher-tab="roster">${icon('users')} ทะเบียน & ส่งออก</button>
    </nav>
  `;

  if (!dashboard && teacherTab !== 'roster') {
    return `${headerControls}
      <div class="card-box" style="text-align:center">
        <h2>ยังไม่ได้เลือกรอบกิจกรรม</h2>
        <p style="margin:10px 0 18px">นำเข้าทะเบียนนักเรียนที่แท็บ "ทะเบียน & ส่งออก" จากนั้นกด "สร้างรอบใหม่" เพื่อเริ่มกิจกรรม</p>
        <div class="btn-row" style="justify-content:center">
          <button class="button" data-teacher-tab="roster">${icon('users')} จัดการทะเบียนนักเรียน</button>
          <button class="button primary" data-action="openCreateSession">${icon('plus')} สร้างรอบใหม่</button>
        </div>
      </div>${footerHtml()}`;
  }

  const archivedNotice = (s && isArch && teacherTab !== 'roster')
    ? `<div class="inline-notice" style="margin-bottom:16px"><strong>รอบนี้ถูกปิดและเก็บผลงานถาวรแล้ว (อ่านอย่างเดียว)</strong> — ครูสามารถดูผลย้อนหลังและดาวน์โหลดหลักฐานได้ตลอดเวลาโดยไม่กระทบข้อมูลเดิม</div>`
    : '';

  let tabBody = '';
  if (teacherTab === 'overview' && dashboard) tabBody = renderTeacherOverviewTab(isArch);
  else if (teacherTab === 'groups' && dashboard) tabBody = renderTeacherGroupsTab(isArch);
  else if (teacherTab === 'outcomes' && dashboard) tabBody = renderTeacherOutcomesTab(isArch);
  else tabBody = renderTeacherRosterTab();

  return `${headerControls}${archivedNotice}${tabBody}${footerHtml()}`;
}

function renderTeachingCue(phase) {
  const cue = ML_TEACHER_CUES[phase];
  return cue && ML_PHASE_META[phase].tab === teacherTab
    ? `<p class="teaching-cue">${esc(cue)}</p>` : '';
}

function renderTeacherOverviewTab(isArch = false) {
  const d = dashboard;
  const s = d.session;
  const c = d.counts;
  const spec = s.predictSpec;
  const simInfo = spec ? computeBeamSim(spec, simRightPosCm) : null;
  const totalPreDone = c.preDigitalCount + c.prePaperCount;

  return `
    <section class="activity-control-card" id="activity1Control">
      <div class="activity-control-head">
        <div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <span class="pill open">กิจกรรมที่ 1</span>
            <strong>ตรวจความรู้เดิม (ข้อ 1–3) + คาดการณ์ (ข้อ 4)</strong>
          </div>
          <p class="muted" style="margin:4px 0 0;font-size:0.86rem">สถานะตอนนี้: <strong>${esc(ML_PHASE_META[s.phase]?.label || s.phase)}</strong> · ส่งแล้ว ${totalPreDone}/${c.rosterCount} คน</p>
        </div>
        <div class="actions">
          <button type="button" class="button" data-action="refresh">${icon('refresh')} รีเฟรชยอดส่ง</button>
          <button type="button" class="button lime" data-teacher-tab="groups">ไปแถบที่ 2 (งานกลุ่ม) ${icon('arrow')}</button>
        </div>
      </div>
      ${!isArch ? `
        ${renderTeachingCue(s.phase)}
        <div class="activity-stage-btns">
          ${s.phase !== 'OPEN_ALL' ? `
            <button type="button" class="button ${s.phase === 'PRE_OPEN' ? 'primary' : ''}" data-jump-phase="PRE_OPEN">${icon('play')} ${s.phase === 'PRE_OPEN' ? '✓ กำลังรับ' : '1. เปิดรับ'} Precheck + Predict · ${mlLessonTime('PRE_OPEN')}</button>
            <button type="button" class="button ${s.phase === 'PRE_CLOSED' || s.phase === 'DEMO' ? 'primary' : ''}" data-jump-phase="PRE_CLOSED">${icon('check')} ${s.phase === 'PRE_CLOSED' || s.phase === 'DEMO' ? '✓ ปิดรับแล้ว (ดูแนวคิด & ผลทาย)' : '2. ปิดรับ & ดูแนวคิด/ผลทาย'}</button>
          ` : ''}
          <button type="button" class="button primary" data-quick-projector="PRE_DIST">${icon('screen')} ฉายกราฟ Precheck (ไม่โชว์ชื่อ)</button>
          <button type="button" class="button" data-action="projectPredict">${icon('screen')} ฉายข้อ 4 + แบบจำลองคาน</button>
          ${(s.phase === 'PRE_OPEN' || s.phase === 'OPEN_ALL') && s.splitPredictGate && !s.predictUnlocked ? `<button type="button" class="button lime" data-action="unlockPredictQ4">${icon('lock')} ปลดล็อกข้อ 4 (Predict)</button>` : ''}
        </div>
      ` : ''}
    </section>

    <div class="metrics" style="grid-template-columns:repeat(auto-fit,minmax(210px,1fr))">
      <article class="metric"><div class="metric-top">ยืนยันตัวตนแล้ว<span class="metric-icon">${icon('users')}</span></div><div class="metric-number">${c.confirmedCount}<span>/ ${c.rosterCount}</span></div><p class="metric-note">มาเรียนจริงที่ครูยืนยัน: ${c.presentCount ?? '—'}</p></article>
      <article class="metric"><div class="metric-top">ส่ง Precheck + ข้อ 4<span class="metric-icon">${icon('check')}</span></div><div class="metric-number">${c.preDigitalCount}<span>+ ${c.prePaperCount} กระดาษ</span></div><p class="metric-note">ส่งอัตโนมัติ ${c.preAutoCount || 0} คน · ยังไม่ส่ง ${Math.max(0, c.rosterCount - totalPreDone)} คน</p></article>
      <article class="metric"><div class="metric-top">คำตอบคาดการณ์ข้อ 4<span class="metric-icon">${icon('book')}</span></div><div class="metric-number">${d.predictHistogram.n}<span>คน</span></div><p class="metric-note">ค่าสมดุลทฤษฎี: ${spec?.expectedPosCm ?? '—'} cm (เฉพาะครูเห็น)</p></article>
    </div>

    <div class="main-grid">
      <div style="display:grid;gap:18px">
        <section class="panel">
          <div class="panel-header">
            <div><h2>การกระจายคำตอบ Precheck (ข้อ 1–3 · แยกตามแนวคิดคลาดเคลื่อน)</h2><p>รวมตาม canonical misconception ไม่นำตัวเลขดิบต่างเลขที่มาปนกัน</p></div>
            <span class="panel-tag">${d.canRevealPreAnswers ? 'ปิดรับแล้ว' : 'ยังไม่เฉลย (รอปิดรับ)'}</span>
          </div>
          <div class="panel-body">
            <div class="dist-list">
              ${d.preDistribution.map(item => `
                <div class="dist-card">
                  <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
                    <strong>${esc(item.questionId)}</strong>
                    <small class="muted">ตัวหาร n = ${item.denominator} ${d.canRevealPreAnswers && item.correctPct !== null ? `· ตอบถูก ${item.correctCount}/${item.denominator} (${item.correctPct}%)` : ''}</small>
                  </div>
                  ${item.categories.map(cat => `
                    <div class="dist-bar-row">
                      <span>${esc(cat.label)}</span>
                      <div class="dist-track"><div class="dist-fill" style="width:${cat.pct ?? 0}%"></div></div>
                      <span style="text-align:right">${cat.count} (${cat.pct !== null ? cat.pct + '%' : 'N/A'})</span>
                    </div>
                  `).join('')}
                </div>
              `).join('')}
            </div>
          </div>
        </section>

        <section class="panel">
          <div class="panel-header">
            <div><h2>Predict ข้อ 4 · การกระจายตำแหน่งที่คาดการณ์ + แบบจำลองคาน</h2><p>โจทย์ล็อกประจำรอบ: 100 g ที่ ${spec?.leftPosCm} cm (คำตอบทางทฤษฎี ${spec?.expectedPosCm} cm · เฉพาะครูเห็น)</p></div>
            <button class="button" data-action="projectPredict">${icon('screen')} ฉายข้อ 4 เต็มจอ</button>
          </div>
          <div class="panel-body">
            ${d.predictHistogram.bars.length ? `
              <div style="margin-bottom:16px">
                <strong style="font-size:13px">ฮิสโทแกรมคำตอบที่นักเรียนคาดการณ์ (n = ${d.predictHistogram.n})</strong>
                ${d.predictHistogram.bars.map(b => `
                  <div class="dist-bar-row">
                    <span>${b.positionCm} cm</span>
                    <div class="dist-track"><div class="dist-fill" style="width:${b.pct ?? 0}%"></div></div>
                    <span style="text-align:right">${b.count} คน (${b.pct}%)</span>
                  </div>
                `).join('')}
              </div>
            ` : '<p class="muted" style="font-size:12px;margin-bottom:14px">ยังไม่มีคำตอบ Predict ข้อ 4</p>'}

            ${renderPredictDiagram(spec, { dark: mlIsDark(), revealPosCm: simRightPosCm, simulate: true })}
            <div class="sim-controls">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
                <strong>แบบจำลองคานทางทฤษฎี · เลื่อนตำแหน่งตุ้ม 50 g: <span id="simValText">${simRightPosCm} cm</span></strong>
                <div style="display:flex;gap:8px;flex-wrap:wrap">
                  <button type="button" class="button ghost" data-sim-preset="${Math.max(55, (spec?.expectedPosCm || 70) - 5)}" style="min-height:36px">ลองวาง ${Math.max(55, (spec?.expectedPosCm || 70) - 5)} cm (เอียง)</button>
                  <button class="button" data-action="resetSim" style="min-height:36px">วางค่าสมดุล (${spec?.expectedPosCm} cm)</button>
                </div>
              </div>
              <div class="sim-slider-row">
                <button type="button" class="button sim-step-btn" data-sim-step="-1" aria-label="ลดตำแหน่ง 1 เซนติเมตร">−1</button>
                <input class="sim-range" id="teacherSimSlider" type="range" min="55" max="95" step="1" value="${simRightPosCm}">
                <button type="button" class="button sim-step-btn" data-sim-step="1" aria-label="เพิ่มตำแหน่ง 1 เซนติเมตร">+1</button>
              </div>
              <div class="sim-readout">
                <div><small class="muted">M ทวนเข็ม (100 g)</small><br><strong>${simInfo.mCcwNm.toFixed(3)} N·m</strong></div>
                <div><small class="muted">M ตามเข็ม (50 g)</small><br><strong>${simInfo.mCwNm.toFixed(3)} N·m</strong></div>
                <div><small class="muted">แนวโน้ม</small><br><strong style="color:${simInfo.balanced ? 'var(--green)' : 'var(--amber)'}">${simInfo.balanced ? 'สมดุล' : (simInfo.netNm > 0 ? 'ทวนเข็ม' : 'ตามเข็ม')}</strong></div>
              </div>
            </div>
          </div>
        </section>
      </div>

      <aside>
        <section class="panel">
          <div class="panel-header">
            <div><h2>รายชื่อนักเรียน (เฉพาะครู)</h2><p>ไม่แสดงบนจอฉาย · บันทึกการช่วยเหลือและบัตรกระดาษ</p></div>
            <span class="panel-tag">${d.students.length} คน</span>
          </div>
          <div class="panel-body">
            <div class="data-table-wrap">
              <table class="data-table" style="min-width:340px">
                <thead><tr><th>เลขที่ / ชื่อ</th><th>Pre / Predict</th><th>จัดการ</th></tr></thead>
                <tbody>
                  ${d.students.map(st => `
                    <tr>
                      <td>
                        <strong>${String(st.rosterNo).padStart(2, '0')}</strong> ${esc(st.displayFirst)} ${esc(st.displayLast)}
                        <div class="muted" style="font-size:10px">รหัส ${esc(st.studentId)} ${st.discrepancy ? `<span style="color:var(--red)">· แก้แสดงผล${st.discrepancy.duplicateDisplayNo ? ' (เลขที่ซ้ำ)' : ''}</span>` : ''}</div>
                        ${st.predictReason ? `<div class="student-reason-note">เหตุผล Q4: ${esc(st.predictReason)}</div>` : ''}
                      </td>
                      <td>
                        <span class="badge ${st.preReceipt ? 'done' : ''}">${st.preReceipt ? (st.preSource?.startsWith('paper') ? 'กระดาษ' : 'ส่งแล้ว') : (st.attendanceStatus === 'PRESENT' ? 'พร้อมแล้ว' : 'ยังไม่เข้า')}</span>
                        ${d.canRevealPreAnswers && st.preRawScore !== null ? `<div style="font-size:11px;margin-top:3px">Pre: <strong>${st.preRawScore}/3</strong>${st.postRawScore !== null ? ` · Post: <strong>${st.postRawScore}/4</strong>` : ''}</div>` : ''}
                        ${autoSubmissionNote(st.preSource, st.preAutoFilled)}
                        ${st.predictPositionCm !== null ? `<div style="font-size:11px;margin-top:3px">Q4: <strong>${st.predictPositionCm} cm</strong></div>` : ''}
                        ${st.interventions?.length ? `<div style="font-size:10px;color:var(--green)">ช่วยแล้ว ${st.interventions.length} ครั้ง</div>` : ''}
                      </td>
                      <td style="white-space:nowrap">
                        ${!isArch ? `
                          <button class="tiny" data-reset-claim="${esc(st.studentId)}">ยกเลิกสิทธิ์ทุกเครื่อง</button><br>
                          <button class="tiny" data-paper-student="${esc(st.studentId)}">บันทึกกระดาษ</button><br>
                          ${st.preReceipt ? `<button class="tiny danger-link" data-delete-submission="${esc(st.studentId)}" data-delete-target="pre">ลบคำตอบ Pre</button><br>` : ''}
                        ` : ''}
                        <button class="tiny" data-intervene-student="${esc(st.studentId)}">บันทึกช่วยเหลือ</button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </aside>
    </div>
  `;
}

function renderTeacherGroupsTab(isArch = false) {
  const d = dashboard;
  const s = d.session;
  const sh = d.starHighlights || { maxStars: 0, topGroupIds: [], isTie: false, presenterGroupId: null, effectivePresenterGroupId: null, totalReviewsSubmitted: 0, byGroup: [] };
  const uploadStatusLabels = {
    FINALIZED: 'ส่งครบ 2 หน้าแล้ว',
    STAGED_BOTH: 'แนบครบ รอยืนยัน',
    PARTIAL: 'แนบแล้วบางส่วน',
    PAPER_FALLBACK: 'ส่งกระดาษจริง',
    EMPTY: 'ยังไม่แนบภาพ'
  };
  const activePresenter = sh.effectivePresenterGroupId;
  return `
    <section class="activity-control-card" id="activity2Control">
      <div class="activity-control-head">
        <div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <span class="pill open">กิจกรรมที่ 2</span>
            <strong>งานกลุ่ม (ใบงาน A) · อัปโหลด 2 หน้า & โหวตดาวเพื่อน</strong>
          </div>
          <p class="muted" style="margin:4px 0 0;font-size:0.86rem">สถานะตอนนี้: <strong>${esc(ML_PHASE_META[s.phase]?.label || s.phase)}</strong> · ส่งภาพครบ ${d.counts.groupsFinalized}/${s.groupCount} กลุ่ม · โหวตดาว ${sh.totalReviewsSubmitted}/${s.groupCount} คู่</p>
        </div>
        <div class="actions">
          <button type="button" class="button primary" data-action="refreshBoard">${icon('refresh')} รีเฟรชยอดอัปโหลด & ดาว</button>
          <button type="button" class="button" data-action="openProjectorBoard">${icon('screen')} ฉายบอร์ด ${s.groupCount} ทีมขึ้นจอ</button>
        </div>
      </div>
      ${!isArch ? `
        ${renderTeachingCue(s.phase)}
        <div class="activity-stage-btns">
          ${s.phase !== 'OPEN_ALL' ? `
            <button type="button" class="button ${s.phase === 'GROUP_REGISTER' ? 'primary' : ''}" data-jump-phase="GROUP_REGISTER">${icon('users')} ${s.phase === 'GROUP_REGISTER' ? '✓' : '1.'} ลงทะเบียนและทำใบงาน A · ${mlLessonTime('GROUP_REGISTER')}</button>
            <button type="button" class="button ${s.phase === 'GROUP_UPLOAD' ? 'primary' : ''}" data-jump-phase="GROUP_UPLOAD">${icon('upload')} ${s.phase === 'GROUP_UPLOAD' ? '✓ กำลังรับ' : '2. เปิดรับ'} ภาพ 2 หน้า · ${mlLessonTime('GROUP_UPLOAD')}</button>
            <button type="button" class="button ${s.phase === 'PEER_REVIEW' ? 'primary' : ''}" data-jump-phase="PEER_REVIEW">${icon('star')} ${s.phase === 'PEER_REVIEW' ? '✓' : '3.'} ประเมินเพื่อนและโหวตดาว · ${mlLessonTime('PEER_REVIEW')}</button>
            <button type="button" class="button ${s.phase === 'GROUP_DISCUSS' ? 'primary' : ''}" data-jump-phase="GROUP_DISCUSS">${icon('screen')} ${s.phase === 'GROUP_DISCUSS' ? '✓ ปิดโหวตแล้ว' : '4. ปิดโหวต'} · นำเสนอและแก้ใบงาน</button>
          ` : ''}
          ${activePresenter ? `<button type="button" class="button lime" data-present-group="${esc(activePresenter)}">${icon('screen')} 👑 แสดง 2 ใบงานเต็มจอ (${esc(activePresenter)})</button>` : ''}
        </div>
      ` : ''}
    </section>

    <section class="panel presenter-panel" style="margin-bottom:18px" id="presenterSummaryPanel">
      <div class="panel-header">
        <div>
          <h2>🏆 กระดานงานกลุ่มทั้ง ${s.groupCount} ทีม & ดาวออร่าสด</h2>
          <p>ส่งภาพครบ ${d.counts.groupsFinalized}/${s.groupCount} กลุ่ม · โหวตดาวแล้ว ${sh.totalReviewsSubmitted}/${s.groupCount} คู่ · ล็อกห้ามกดดาวซ้ำ · กดปุ่มแสดง 2 ใบงานเต็มจอได้ทันที</p>
        </div>
        <div class="actions">
          <button class="button primary" data-action="refreshBoard">${icon('refresh')} รีเฟรชยอด ${s.groupCount} ทีม</button>
          <button class="button" data-action="openProjectorBoard">${icon('screen')} ฉายบอร์ด ${s.groupCount} ทีมขึ้นจอ</button>
          ${!isArch && sh.topGroupIds.length > 1 ? `<button class="button" data-action="pickRandomTopGroup">🎲 สุ่มจากกลุ่มดาวสูงสุด</button>` : ''}
          ${activePresenter ? `<button class="button lime" data-present-group="${esc(activePresenter)}">${icon('screen')} ฉาย 2 ใบงานเต็มจอ (${esc(activePresenter)})</button>` : ''}
        </div>
      </div>
      <div class="panel-body">
        ${sh.maxStars > 0 ? `
          <div class="inline-notice aura-banner" style="margin-bottom:14px">
            ${sh.presenterGroupId
              ? `<strong>👑 ตัวแทนพรีเซนต์ที่ครูเลือกไว้: กลุ่ม ${esc(sh.presenterGroupId)}</strong> ${sh.topGroupIds.length ? `(กลุ่มดาวออร่าสูงสุด ${renderYellowStarsBadge(sh.maxStars, true)}: ${esc(sh.topGroupIds.join(', '))})` : ''}`
              : sh.isTie
                ? `<strong>👑 ดาวออร่าสูงสุด ${renderYellowStarsBadge(sh.maxStars, true)} เสมอกัน ${sh.topGroupIds.length} กลุ่ม: ${esc(sh.topGroupIds.join(', '))}</strong> — กดปุ่ม “แสดง 2 ใบงานเต็มจอ” บนการ์ดกลุ่ม หรือกด “สุ่มจากกลุ่มดาวสูงสุด” ได้เลย`
                : `<strong>👑 กลุ่มดาวออร่าสูงสุดตอนนี้: กลุ่ม ${esc(sh.topGroupIds[0])} ${renderYellowStarsBadge(sh.maxStars)}</strong> — พร้อมกด “แสดง 2 ใบงานเต็มจอ (ซ้าย–ขวา)” ได้ทันที!`}
          </div>
        ` : `<div class="inline-notice" style="margin-bottom:14px">กดปุ่ม <strong>“รีเฟรชยอด ${s.groupCount} ทีม”</strong> เพื่อดูการอัปโหลดและจำนวนดาวเหลืองแบบเรียลไทม์ · กลุ่มที่ได้ดาวสูงสุด ณ ตอนนั้นจะเปล่ง <strong>แสงออร่าสีทอง 👑</strong> รอบการ์ดอัตโนมัติ (1 กลุ่มกดดาวได้ 1 ครั้ง ห้ามกดซ้ำ)</div>`}

        <div class="team-board-grid">
          ${d.groups.map(g => {
            const isTop = sh.maxStars > 0 && g.receivedStarsTotal === sh.maxStars && g.receivedReviewsCount > 0;
            const isChosen = activePresenter === g.groupId;
            const hasAnyPage = Boolean(g.pagesUploaded[0] || g.pagesUploaded[1]);
            const upLabel = uploadStatusLabels[g.uploadStatus] || g.uploadStatus;
            const upPillCls = g.uploadStatus === 'FINALIZED' ? 'done' : g.uploadStatus === 'PAPER_FALLBACK' ? 'test' : (hasAnyPage ? 'warn' : 'locked');
            return `<article class="team-card ${isTop ? 'aura-leader' : ''} ${isChosen ? 'is-chosen' : ''} ${hasAnyPage ? 'has-work' : ''}">
              ${isTop ? `<div class="aura-crown-ribbon">👑 ดาวสูงสุดตอนนี้!</div>` : ''}
              <div class="team-card-head">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                  <strong class="team-card-id">${esc(g.groupId)}</strong>
                  ${isChosen ? `<span class="pill open">⭐ พรีเซนต์</span>` : ''}
                </div>
              </div>
              <div class="team-star-row">${renderYellowStarsBadge(g.receivedStarsTotal || 0)}</div>
              <div class="team-card-meta">
                <span class="pill ${upPillCls}">${esc(upLabel)}</span>
                <div class="team-page-chips">
                  ${[1, 2].map(pg => g.pagesUploaded[pg - 1]
                    ? `<span class="page-chip ok">หน้า ${pg} ✓ ${!isArch ? `<button type="button" class="page-del-x" data-quick-delete-group="${esc(g.groupId)}" data-quick-delete-page="${pg}" title="ลบภาพหน้า ${pg} ให้กลุ่ม ${esc(g.groupId)} ส่งใหม่">ลบ</button>` : ''}</span>`
                    : `<span class="page-chip">หน้า ${pg} —</span>`).join('')}
                </div>
              </div>
              <div class="team-card-stats">
                <span>ได้รับ <strong>${g.receivedReviewsCount}</strong> รีวิว</span>
                <span class="${g.givenReviewsCount > 0 ? 'vote-done-tag' : 'muted'}">${g.givenReviewsCount > 0 ? 'โหวตแล้ว ✓' : 'รอโหวต'}</span>
              </div>
              <div class="team-card-actions">
                ${hasAnyPage
                  ? `<button type="button" class="button primary team-split-btn" data-present-split="${esc(g.groupId)}">${icon('screen')} แสดง 2 ใบงานเต็มจอ</button>
                     <button type="button" class="button team-preview-btn" data-board-view-img="${esc(g.groupId)}">${icon('eye')} ${isArch ? 'ดู / ซูมภาพ' : 'ดู / ซูม / ลบภาพ'}</button>`
                  : `<span class="team-wait-tag">รออัปโหลดใบงาน A</span>`}
                ${!isArch ? `<button type="button" class="tiny team-pres-btn" data-set-presenter="${esc(g.groupId)}">${isChosen ? '✓ เลือกพรีเซนต์แล้ว' : '⭐ ตั้งพรีเซนต์'}</button>` : ''}
              </div>
            </article>`;
          }).join('')}
        </div>
      </div>
    </section>

    <section class="panel" style="margin-bottom:18px">
      <div class="panel-header">
        <div><h2>บริหารงานกลุ่มใบงาน A และการประเมินเพื่อน</h2><p>กลุ่มเป้าหมาย ${s.groupCount} กลุ่ม · วงรอบประเมินเริ่มต้น G01→G02 ... G${String(s.groupCount).padStart(2, '0')}→G01</p></div>
        <div class="actions">
          ${!isArch ? `
            <button class="button" data-action="openRemapPeers">${icon('sliders')} ปรับคู่กลุ่มที่ขาด</button>
            <button class="button ${s.optionalExtraReviews ? 'lime' : ''}" data-action="toggleOptionalReviews">${s.optionalExtraReviews ? 'โหวตเพิ่มเติม: เปิด' : 'โหวตเพิ่มเติม: ปิด (ค่าเริ่มต้น)'}</button>
          ` : ''}
        </div>
      </div>
      <div class="panel-body">
        <div class="data-table-wrap">
          <table class="data-table">
            <thead><tr><th>กลุ่ม</th><th>สมาชิก</th><th>อัปโหลดใบงาน A</th><th>คู่ประเมิน / ดาวที่ได้รับ</th><th>จัดการ</th></tr></thead>
            <tbody>
              ${d.groups.map(g => `
                <tr>
                  <td>
                    <strong>${esc(g.groupId)}</strong>
                    ${activePresenter === g.groupId ? `<div style="margin-top:4px"><span class="pill open">⭐ พรีเซนต์</span></div>` : ''}
                  </td>
                  <td>
                    ${g.members.length ? g.members.map(m => `${esc(m.displayFirst)} (${m.displayNo})${m.isRepresentative ? ' ★' : ''}`).join('<br>') : '<span class="muted">ยังไม่ลงทะเบียน</span>'}
                  </td>
                  <td>
                    <span class="pill ${g.uploadStatus === 'FINALIZED' ? 'done' : g.uploadStatus === 'PAPER_FALLBACK' ? 'test' : 'locked'}">${esc(uploadStatusLabels[g.uploadStatus] || g.uploadStatus)}</span>
                    <div class="muted" style="font-size:11px;margin-top:4px">หน้า 1: ${g.pagesUploaded[0] ? '✓' : '—'} · หน้า 2: ${g.pagesUploaded[1] ? '✓' : '—'}</div>
                    ${g.teacherEditUnlocked ? `<div style="font-size:11px;color:var(--green);font-weight:700;margin-top:3px">ปลดล็อกแก้ไขภาพแล้ว</div>` : ''}
                    ${g.revisionCount ? `<div style="font-size:11px;color:var(--green)">ภาพหลังแก้ (ครู): ${g.revisionCount}</div>` : ''}
                  </td>
                  <td>
                    <div>ประเมิน → <strong>${esc(g.targetGroupId || 'ไม่ระบุ')}</strong></div>
                    <div style="margin:4px 0">${renderYellowStarsBadge(g.receivedStarsTotal || 0, true)} <span class="muted" style="font-size:11px">· ${g.receivedReviewsCount} รีวิว · ส่งรีวิว: ${g.givenReviewsCount}</span></div>
                    ${g.receivedReviews.map(r => `<div style="font-size:11px;margin-top:3px">จาก ${esc(r.fromGroupId)}: <span class="ystar-inline">${'★'.repeat(r.stars)}</span> (${r.stars} ดาวเหลือง) "${esc(r.comment)}" ${!isArch ? `<button type="button" class="tiny danger-link" data-delete-review="${esc(r.reviewId)}" style="margin-left:4px">ลบดาว</button>` : ''}</div>`).join('')}
                  </td>
                  <td>
                    <div style="display:flex;flex-direction:column;gap:5px;align-items:flex-start">
                      ${!isArch ? `<button class="tiny" data-edit-group-members="${esc(g.groupId)}">แก้ไขสมาชิกกลุ่ม</button>` : ''}
                      ${(g.pagesUploaded[0] || g.pagesUploaded[1] || (!isArch && g.members.length)) ? `<button class="tiny" data-view-group-img="${esc(g.groupId)}">${!isArch ? 'ดู / ลบ / แก้ไขภาพใบงาน' : 'ดูภาพใบงาน'}</button>` : ''}
                      ${(g.pagesUploaded[0] || g.pagesUploaded[1]) ? `<button class="tiny" data-project-group="${esc(g.groupId)}">เลือกฉายบน Projector</button>` : ''}
                      ${!isArch && (g.uploadStatus === 'FINALIZED' || g.uploadStatus === 'PAPER_FALLBACK') ? `<button class="tiny" data-teacher-reopen-group="${esc(g.groupId)}">ปลดล็อกให้แก้ไขภาพ</button>` : ''}
                      ${!isArch ? `
                        <button class="tiny" data-group-paper="${esc(g.groupId)}">บันทึกส่งกระดาษ</button>
                        <button class="tiny" data-paper-review="${esc(g.groupId)}">บันทึกการประเมินกระดาษ</button>
                        <label class="tiny" style="cursor:pointer">แนบภาพหลังแก้ (ครู)<input type="file" accept="${ML_ACCEPT_IMAGE}" data-revision-group="${esc(g.groupId)}" style="display:none"></label>
                      ` : ''}
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="evidence-archive-card">
      <div>
        <h3>จบกิจกรรมที่ 2 แล้ว — ไปต่อกิจกรรมที่ 3 หรือบันทึกหลักฐานและปิดรอบเก็บถาวร</h3>
        <p class="muted" style="margin:4px 0 0;font-size:0.85rem">เลือกไปแถบที่ 3 เพื่อสอบหลังเรียนและเทียบคะแนนก่อน–หลัง (ครบตามสคริปต์ 3 ช่วง) หรือบันทึกหลักฐานและปิดรอบได้ทันที</p>
      </div>
      <div class="btn-row" style="margin-top:0">
        <button type="button" class="button primary" data-teacher-tab="outcomes">ไปแถบที่ 3 · Postcheck & เทียบก่อน–หลัง ${icon('arrow')}</button>
        <button type="button" class="button" data-action="exportDownloadLocal">${icon('download')} บันทึกหลักฐาน (CSV/JSON)</button>
        <button type="button" class="button" data-action="exportSaveDrive">${icon('folder')} บันทึกลง Drive</button>
        ${!isArch ? `<button type="button" class="button danger" data-jump-phase="ARCHIVED">${icon('lock')} ปิดรอบ & เก็บผลงานถาวร</button>` : ''}
      </div>
    </section>
  `;
}

function renderTeacherOutcomesTab(isArch = false) {
  const d = dashboard;
  const s = d.session;
  const po = d.pairedOutcomes;
  const totalPostDone = d.counts.postDigitalCount + d.counts.postPaperCount;
  return `
    <div style="display:grid;gap:18px">
      <section class="activity-control-card" id="activity3Control">
        <div class="activity-control-head">
          <div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <span class="pill open">กิจกรรมที่ 3</span>
              <strong>Postcheck (4 ข้อ) + สะท้อนผล (2 ข้อ) & จับคู่เทียบก่อน–หลัง</strong>
            </div>
            <p class="muted" style="margin:4px 0 0;font-size:0.86rem">สถานะตอนนี้: <strong>${esc(ML_PHASE_META[s.phase]?.label || s.phase)}</strong> · ส่งแล้ว ${totalPostDone}/${d.counts.rosterCount} คน · ส่งอัตโนมัติ ${d.counts.postAutoCount || 0} คน</p>
          </div>
          <div class="actions">
            <button type="button" class="button primary" data-action="refresh">${icon('refresh')} รีเฟรชยอดส่ง & ผลเทียบ</button>
          </div>
        </div>
        ${!isArch ? `
          ${renderTeachingCue(s.phase)}
          <div class="activity-stage-btns">
            <button type="button" class="button ${s.phase === 'B_PRACTICE' ? 'primary' : ''}" data-action="openWrenchProjector">${icon('screen')} ฉายประแจ (ใบงาน B ${mlLessonTime('B_PRACTICE')})</button>
            ${s.phase !== 'OPEN_ALL' ? `
              <button type="button" class="button ${s.phase === 'POST_OPEN' ? 'primary' : ''}" data-jump-phase="POST_OPEN">${icon('play')} ${s.phase === 'POST_OPEN' ? '✓ กำลังรับ' : '2. เปิดรับ'} Postcheck + Exit Ticket · ${mlLessonTime('POST_OPEN')}</button>
              <button type="button" class="button ${s.phase === 'POST_CLOSED' ? 'primary' : ''}" data-jump-phase="POST_CLOSED">${icon('check')} ${s.phase === 'POST_CLOSED' ? '✓ ปิดรับแล้ว' : '3. ปิดรับ'} · ดูผลเทียบก่อน–หลัง</button>
            ` : ''}
          </div>
        ` : ''}
      </section>

      <section class="panel">
        <div class="panel-header">
          <div><h2>ผลเปรียบเทียบรายข้อแบบจับคู่ (Paired Pre ↔ Post ตามรหัสนักเรียน)</h2><p>เทียบเฉพาะคู่ PRE-1↔POST-1, 2↔2, 3↔3 ด้วยตัวหารเดียวกัน (ไม่นำคะแนนรวม Pre/3 เทียบ Post/4 หรือใบงาน B)</p></div>
          ${!isArch ? `<button class="button ${s.projectorPostAggregate ? 'lime' : ''}" data-action="toggleProjectorPost">${s.projectorPostAggregate ? 'ฉายสรุป Post บนจอ: เปิด' : 'ฉายสรุป Post บนจอ: ปิด (ค่าเริ่มต้น)'}</button>` : ''}
        </div>
        <div class="panel-body">
          <div class="data-table-wrap">
            <table class="data-table">
              <thead>
                <tr><th>คู่ข้อสอบ</th><th>จับคู่ได้ (n)</th><th>ก่อน (%)</th><th>หลัง (%)</th><th>เปลี่ยน (จุดร้อยละ)</th><th>00</th><th>01 (ดีขึ้น)</th><th>10</th><th>11 (คงเดิมถูก)</th><th>ขาดคู่ (Pre/Post/ขาดทั้งคู่)</th></tr>
              </thead>
              <tbody>
                ${po.pairedItems.map(item => `
                  <tr>
                    <td><strong>${esc(item.preId)} ↔ ${esc(item.postId)}</strong></td>
                    <td><strong>${item.pairedN}</strong></td>
                    <td>${item.beforePct !== null ? item.beforePct + '%' : 'N/A'}</td>
                    <td>${item.afterPct !== null ? item.afterPct + '%' : 'N/A'}</td>
                    <td><strong>${item.changePp !== null ? (item.changePp >= 0 ? '+' : '') + item.changePp + ' pp' : 'N/A'}</strong></td>
                    <td>${item.transitions.t00}</td>
                    <td style="color:var(--green);font-weight:700">${item.transitions.t01}</td>
                    <td>${item.transitions.t10}</td>
                    <td>${item.transitions.t11}</td>
                    <td class="muted">${item.preOnlyN} / ${item.postOnlyN} / ${item.missingBothN}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
          <div class="metrics" style="margin-bottom:0">
            <article class="metric"><div class="metric-top">คะแนนดิบ Precheck (0–3)</div><div class="metric-number">${po.rawPreSummary.mean ?? 'N/A'}<span>/ 3</span></div><p class="metric-note">n = ${po.rawPreSummary.n} · รายงานแยก</p></article>
            <article class="metric"><div class="metric-top">คะแนนดิบ Postcheck (0–4)</div><div class="metric-number">${po.rawPostSummary.mean ?? 'N/A'}<span>/ 4</span></div><p class="metric-note">n = ${po.rawPostSummary.n} · รายงานแยก</p></article>
            <article class="metric"><div class="metric-top">POST-4 ประยุกต์อิสระ</div><div class="metric-number">${po.post4Application.correctPct !== null ? po.post4Application.correctPct + '%' : 'N/A'}</div><p class="metric-note">ถูก ${po.post4Application.correct}/${po.post4Application.n} · ไม่รวม gain คู่ 1–3</p></article>
            <article class="metric"><div class="metric-top">Exit Ticket ประเมินตนเอง</div><div class="metric-number">${po.exitSelfAssess.n}<span>คน</span></div><p class="metric-note">ทำเองได้ ${po.exitSelfAssess.counts.INDEPENDENT} · บางส่วน ${po.exitSelfAssess.counts.PARTIAL} · ต้องการช่วย ${po.exitSelfAssess.counts.NEED_HELP}</p></article>
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="panel-header"><div><h2>การกระจายคำตอบ Postcheck (ข้อ 1–4) และสะท้อนผล Exit-6</h2><p>สำหรับครูปรับการสอนและสรุปผลหลังคาบ (ไม่ตีความผ่านเกณฑ์ คศ.3 โดยอัตโนมัติ)</p></div></div>
        <div class="panel-body">
          <div class="dist-list">
            ${d.postDistribution.map(item => `
              <div class="dist-card">
                <div style="display:flex;justify-content:space-between"><strong>${esc(item.questionId)}</strong><small class="muted">n = ${item.denominator} · ตอบถูก ${item.correctCount} (${item.correctPct !== null ? item.correctPct + '%' : 'N/A'})</small></div>
                ${item.categories.map(cat => `
                  <div class="dist-bar-row">
                    <span>${esc(cat.label)}</span>
                    <div class="dist-track"><div class="dist-fill" style="width:${cat.pct ?? 0}%"></div></div>
                    <span style="text-align:right">${cat.count} (${cat.pct !== null ? cat.pct + '%' : 'N/A'})</span>
                  </div>
                `).join('')}
              </div>
            `).join('')}
          </div>
          <h3 style="margin-top:20px">ข้อความสะท้อนการเรียนรู้ (EXIT-6)</h3>
          <div style="display:grid;gap:8px;margin-top:10px">
            ${d.students.filter(st => st.nextStep).map(st => {
              const saLabel = { INDEPENDENT: 'ทำได้ด้วยตนเอง', PARTIAL: 'เข้าใจบางส่วน', NEED_HELP: 'ต้องการคำแนะนำเพิ่มเติม' }[st.selfAssess] || st.selfAssess || '';
              return `<div class="member-chip"><span><strong>${esc(st.displayFirst)} (${st.rosterNo}):</strong> ${esc(st.nextStep)}</span><div style="display:flex;align-items:center;gap:8px;flex-shrink:0"><small class="muted" style="white-space:nowrap">${esc(saLabel)}</small>${!isArch && st.postReceipt ? `<button type="button" class="tiny danger-link" data-delete-submission="${esc(st.studentId)}" data-delete-target="post">ลบ Post</button>` : ''}</div></div>`;
            }).join('') || '<p class="muted" style="font-size:12px">ยังไม่มีข้อความสะท้อนผล</p>'}
          </div>
        </div>
      </section>

      <section class="panel" id="studentScoresArchivePanel">
        <div class="panel-header">
          <div><h2>ตารางคะแนนและคำตอบรายบุคคล (เฉพาะครู · เก็บถาวรย้อนหลังได้)</h2><p>ยอดส่งรวมงานที่ส่งอัตโนมัติ ข้อที่ระบบสุ่มจะไม่รวมในคะแนน กราฟ และการเปรียบเทียบรายข้อ</p></div>
          <span class="panel-tag">${d.students.length} คน</span>
        </div>
        <div class="panel-body">
          <div class="data-table-wrap">
            <table class="data-table">
              <thead><tr><th>เลขที่</th><th>ชื่อ–นามสกุล</th><th>Pre (0–3)</th><th>ทายข้อ 4</th><th>Post (0–4)</th><th>ประเมินตนเอง (Exit-5)</th></tr></thead>
              <tbody>
                ${d.students.map(st => {
                  const saLabel = { INDEPENDENT: 'ทำเองได้', PARTIAL: 'เข้าใจบางส่วน', NEED_HELP: 'ต้องการช่วย' }[st.selfAssess] || '—';
                  return `<tr>
                    <td><strong>${String(st.rosterNo).padStart(2, '0')}</strong></td>
                    <td>${esc(st.displayFirst)} ${esc(st.displayLast)} <small class="muted">(${esc(st.studentId)})</small></td>
                    <td>${st.preRawScore !== null ? `<strong>${st.preRawScore} / 3</strong>` : (st.preSource?.startsWith('paper') ? 'กระดาษ' : '<span class="muted">—</span>')}${autoSubmissionNote(st.preSource, st.preAutoFilled)}</td>
                    <td>${st.predictPositionCm !== null ? `${st.predictPositionCm} cm` : '<span class="muted">—</span>'}</td>
                    <td>${st.postRawScore !== null ? `<strong>${st.postRawScore} / 4</strong>` : (st.postSource?.startsWith('paper') ? 'กระดาษ' : '<span class="muted">—</span>')}${autoSubmissionNote(st.postSource, st.postAutoFilled)}</td>
                    <td><small>${esc(saLabel)}</small></td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section class="evidence-archive-card" id="saveArchivePanel">
        <div>
          <h3>📦 บันทึกหลักฐาน ปิดรอบ และเก็บผลงานถาวร</h3>
          <p class="muted" style="margin:4px 0 0;font-size:0.85rem">ดาวน์โหลดไฟล์ Raw (เฉพาะครู) + Anonymized (จับคู่ก่อน–หลัง) หรือบันทึกลง Google Drive ส่วนตัว แล้วกดปิดรอบเก็บถาวร</p>
        </div>
        <div class="btn-row" style="margin-top:0">
          <button type="button" class="button primary" data-action="exportDownloadLocal">${icon('download')} ดาวน์โหลดหลักฐาน (CSV + JSON)</button>
          <button type="button" class="button" data-action="exportSaveDrive">${icon('folder')} บันทึกหลักฐานลง Drive</button>
          ${!isArch
            ? `<button type="button" class="button danger" data-jump-phase="ARCHIVED">${icon('lock')} ปิดรอบและเก็บผลงานถาวร (Archived)</button>`
            : `<span class="pill archived">✓ เก็บผลงานถาวรแล้ว (อ่านอย่างเดียว)</span>`}
        </div>
      </section>
    </div>
  `;
}

function renderTeacherRosterTab() {
  const counts = sessionsMeta?.rosterCountsByRoom || {};
  return `
    <div style="display:grid;gap:18px">
      <section class="panel">
        <div class="panel-header"><div><h2>ทะเบียนนักเรียนกลาง (ML_Students)</h2><p>นำเข้า CSV/TSV ด้วย Dry-Run Preview ก่อนบันทึกจริง · รักษารหัสนักเรียน 5 หลักรวมเลข 0 นำหน้า</p></div></div>
        <div class="panel-body">
          <div class="metrics" style="margin-top:0;grid-template-columns:repeat(auto-fit,minmax(160px,1fr))">
            ${ML_CLASSROOMS_UI.map(c => `<article class="metric"><div class="metric-top">${esc(c.classroom)}</div><div class="metric-number">${counts[c.classroom] || 0}<span>/ ${c.rosterSize}</span></div><p class="metric-note">รายชื่อ active ในทะเบียนกลาง</p></article>`).join('')}
          </div>
          <div class="field-grid" style="margin-bottom:12px">
            <div>
              <label class="field-label" for="rosterMode" style="margin-top:0">รูปแบบการนำเข้า</label>
              <select class="field" id="rosterMode">
                <option value="merge" ${rosterModeCache === 'merge' ? 'selected' : ''}>ผสาน/อัปเดตตาม student_id (Merge)</option>
                <option value="replaceRoom" ${rosterModeCache === 'replaceRoom' ? 'selected' : ''}>แทนที่รายชื่อทั้งห้องที่เลือก</option>
              </select>
            </div>
            <div>
              <label class="field-label" for="rosterRoom" style="margin-top:0">ห้อง (กรณีแทนที่ทั้งห้อง)</label>
              <select class="field" id="rosterRoom">
                ${ML_CLASSROOMS_UI.map(c => `<option value="${esc(c.classroom)}" ${rosterRoomCache === c.classroom ? 'selected' : ''}>${esc(c.classroom)}</option>`).join('')}
              </select>
            </div>
          </div>
          <label class="field-label" for="rosterCsvInput" style="margin-top:0">เลือกไฟล์ CSV หรือวางข้อมูล CSV/TSV (คอลัมน์: student_id,first_name,last_name,student_no,classroom,active)</label>
          <div class="btn-row" style="margin-top:0;margin-bottom:10px">
            <label class="button" style="cursor:pointer">${icon('upload')} เลือกไฟล์ CSV จากเครื่อง<input type="file" id="rosterCsvFile" accept=".csv,.tsv,text/csv,text/plain" style="display:none"></label>
          </div>
          <textarea class="field" id="rosterCsvInput" rows="6" placeholder="student_id,first_name,last_name,student_no,classroom,active&#10;00101,สมชาย,ใจดี,1,ม.4/1,true">${esc(rosterCsvCache)}</textarea>
          <div class="btn-row">
            <button class="button" data-action="previewRoster">${icon('eye')} ตรวจสอบตัวอย่าง (Dry-Run)</button>
            ${rosterPreviewData?.valid ? `<button class="button primary" data-action="commitRoster">${icon('check')} ยืนยันบันทึกลง ML_Students (${rosterPreviewData.validCount} คน)</button>` : ''}
          </div>
          ${rosterPreviewData ? `
            <div class="inline-notice ${rosterPreviewData.valid ? '' : 'warning'}" style="margin-top:14px">
              <strong>ผลตรวจสอบตัวอย่าง:</strong> ทั้งหมด ${rosterPreviewData.totalRows} แถว · ผ่าน ${rosterPreviewData.validCount} · ผิดพลาด ${rosterPreviewData.errorCount}
              ${rosterPreviewData.errors?.length ? `<ul style="margin:6px 0 0 18px">${rosterPreviewData.errors.map(e => `<li>แถว ${e.row} (${esc(e.studentId)}): ${esc(e.reasons.join(', '))}</li>`).join('')}</ul>` : ''}
            </div>
          ` : ''}
        </div>
      </section>

      ${dashboard ? `
        <section class="panel">
          <div class="panel-header"><div><h2>ส่งออกข้อมูลรอบที่เลือก (${esc(dashboard.session.tabName)} · ${esc(dashboard.session.label)})</h2><p>แยกไฟล์ Raw ส่วนตัวของครู และไฟล์สรุปแบบไม่ระบุตัวตน (UTF-8 ป้องกันสูตร CSV Injection)</p></div></div>
          <div class="panel-body">
            <div class="btn-row" style="margin-top:0">
              <button class="button primary" data-action="exportDownloadLocal">${icon('download')} ดาวน์โหลด Raw + Anonymized (CSV/JSON)</button>
              <button class="button" data-action="exportSaveDrive">${icon('folder')} บันทึกลงโฟลเดอร์ Drive ส่วนตัวของโรงเรียน</button>
            </div>
          </div>
        </section>
      ` : ''}

      <section class="panel">
        <div class="panel-header"><div><h2>ข้อมูลรุ่นเดิม (Legacy MC_* · อ่านอย่างเดียว)</h2><p>สงวนข้อมูลเดิมไว้ครบถ้วน ไม่ลบและไม่เขียนทับ</p></div><button class="button" data-action="loadLegacySummary">ตรวจสอบรอบรุ่นเดิม</button></div>
        <div class="panel-body">
          ${legacySummary ? (legacySummary.available ? `<p style="font-size:12px">พบ ${legacySummary.sessions.length} รอบเดิม (อ่านอย่างเดียว)</p>` : '<p class="muted" style="font-size:12px">ไม่พบแท็บ MC_Sessions รุ่นเดิมในชีตนี้</p>') : '<p class="muted" style="font-size:12px">กดปุ่มด้านบนเพื่อตรวจสอบประวัติรุ่นเดิมแบบอ่านอย่างเดียว</p>'}
        </div>
      </section>
    </div>
  `;
}

function buildProjectionFallbackFromDashboard() {
  if (!dashboard) return null;
  const s = dashboard.session;
  const sh = dashboard.starHighlights || {};
  const groupSummary = (dashboard.groups || []).map(g => ({
    groupId: g.groupId,
    memberCount: (g.memberIds || []).length,
    targetGroupId: g.targetGroupId,
    registrationStatus: g.registrationStatus,
    uploadStatus: g.uploadStatus,
    hasPage1: Boolean(g.pagesUploaded?.[0]),
    hasPage2: Boolean(g.pagesUploaded?.[1]),
    givenReviewsCount: g.givenReviewsCount || 0,
    receivedReviewsCount: g.receivedReviewsCount || 0,
    receivedStarsTotal: g.receivedStarsTotal || 0
  }));
  const selId = projectorSplitGroupId || s.projectorGroupId || '';
  const selectedGroup = selId ? (groupSummary.find(g => g.groupId === selId) || null) : null;
  return {
    session: { ...s, projectorMode: projectorSplitFull ? 'GROUP' : (s.projectorMode || 'GROUP'), projectorMaskHeader: s.projectorMaskHeader !== false },
    counts: {
      confirmedCount: dashboard.counts?.confirmedCount || 0,
      preSubmittedCount: (dashboard.counts?.preDigitalCount || 0) + (dashboard.counts?.prePaperCount || 0),
      postSubmittedCount: (dashboard.counts?.postDigitalCount || 0) + (dashboard.counts?.postPaperCount || 0),
      groupsRegisteredCount: dashboard.counts?.groupsRegistered || 0,
      groupsUploadedCount: dashboard.counts?.groupsFinalized || 0,
      groupCount: groupSummary.length,
      reviewsSubmittedCount: dashboard.counts?.reviewsSubmitted || 0
    },
    predictSpecPublic: s.predictSpec || null,
    predictExpectedPosCm: null,
    predictSolutionSteps: [],
    predictHistogram: null,
    preDistribution: null,
    postDistribution: null,
    starHighlights: sh,
    groupSummary,
    selectedGroup
  };
}

function isCurrentSessionArchived() {
  const s = (view === 'projector' ? projection?.session : dashboard?.session) || dashboard?.session || projection?.session;
  return Boolean(s?.isArchived);
}

function renderProjectorView() {
  const p = projection || buildProjectionFallbackFromDashboard();
  if (!p) return `<div class="loading">${imgLoadingHtml('กำลังเปิดหน้าจอฉายแบบปิดบังข้อมูลส่วนบุคคล...')}</div>`;
  const s = {
    ...p.session,
    projectorMode: projectorLocalView.mode || p.session.projectorMode || 'STATUS',
    projectorRevealStep: projectorLocalView.step !== null ? projectorLocalView.step : (p.session.projectorRevealStep || 0),
    projectorMaskHeader: projectorLocalView.maskHeader !== null ? projectorLocalView.maskHeader : (p.session.projectorMaskHeader !== false)
  };
  const mode = (projectorSplitFull && projectorSplitGroupId) ? 'GROUP' : (s.projectorMode || 'STATUS');
  const darkProj = mlIsDark();
  const simInfo = p.predictSpecPublic ? computeBeamSim(p.predictSpecPublic, simRightPosCm) : null;

  let stageHtml = '';
  if (mode === 'PREDICT') {
    const canReveal = !['PREP', 'PRE_OPEN'].includes(s.phase);
    stageHtml = `
      <div class="projection-predict-grid">
        <div>
          <h2 class="proj-accent-title" style="margin-bottom:8px">Predict ข้อ 4 · คาดการณ์ก่อนทดลอง (โจทย์ประจำรอบ)</h2>
          <p class="proj-stem">${esc(p.predictSpecPublic?.stem || '')}</p>
          ${renderPredictDiagram(p.predictSpecPublic, {
            dark: darkProj,
            revealPosCm: canReveal && s.projectorRevealStep >= 4 ? simRightPosCm : null,
            simulate: canReveal && s.projectorRevealStep >= 4
          })}
          ${canReveal && s.projectorRevealStep >= 4 ? `
            <div class="sim-controls proj-sim-box">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
                <strong>แบบจำลองคานทางทฤษฎี · ตำแหน่งตุ้ม 50 g: ${simRightPosCm} cm</strong>
                <div style="display:flex;gap:8px;flex-wrap:wrap">
                  <button type="button" class="button ghost" data-sim-preset="${Math.max(55, (p.predictExpectedPosCm || 70) - 5)}" style="min-height:36px">ลองวาง ${Math.max(55, (p.predictExpectedPosCm || 70) - 5)} cm (เอียง)</button>
                  <button class="button ghost" data-action="resetSim" style="min-height:36px">วางค่าสมดุล (${p.predictExpectedPosCm} cm)</button>
                </div>
              </div>
              <div class="sim-slider-row">
                <button type="button" class="button ghost sim-step-btn" data-sim-step="-1" aria-label="ลดตำแหน่ง 1 เซนติเมตร">−1</button>
                <input class="sim-range" id="projSimSlider" type="range" min="55" max="95" step="1" value="${simRightPosCm}">
                <button type="button" class="button ghost sim-step-btn" data-sim-step="1" aria-label="เพิ่มตำแหน่ง 1 เซนติเมตร">+1</button>
              </div>
              <div class="sim-readout">
                <div><small>M ทวนเข็ม</small><br><strong>${simInfo.mCcwNm.toFixed(3)} N·m</strong></div>
                <div><small>M ตามเข็ม</small><br><strong>${simInfo.mCwNm.toFixed(3)} N·m</strong></div>
                <div><small>สถานะแบบจำลอง</small><br><strong class="proj-accent-text">${simInfo.balanced ? 'สมดุล' : (simInfo.netNm > 0 ? 'ทวนเข็ม' : 'ตามเข็ม')}</strong></div>
              </div>
            </div>
          ` : ''}
        </div>
        <div>
          <h3 class="proj-accent-title">การเปิดเฉลยทางทฤษฎีทีละขั้น (ครูควบคุม)</h3>
          ${!canReveal ? `<div class="step-box"><p>กำลังเปิดรับคำตอบอยู่ ปิดรับคำตอบก่อนจึงจะเปิดเฉลยทีละขั้นและฮิสโทแกรมได้</p></div>` : `
            <div class="btn-row" style="margin-top:10px">
              ${[0, 1, 2, 3, 4].map(st => `<button class="button ${s.projectorRevealStep === st ? 'lime' : 'ghost'}" data-proj-step="${st}" style="min-height:38px">${st === 0 ? 'ซ่อนเฉลย' : 'ขั้นที่ ' + st}</button>`).join('')}
            </div>
            ${p.predictSolutionSteps.map(st => `<div class="step-box"><strong>ขั้นที่ ${st.step}: ${esc(st.title)}</strong><p>${esc(st.detail)}</p></div>`).join('')}
            ${p.predictHistogram?.bars?.length ? `
              <div class="step-box" style="margin-top:14px">
                <strong>การกระจายคำตอบที่คาดการณ์ (n = ${p.predictHistogram.n} · ไม่ระบุชื่อ)</strong>
                <div class="projection-hist">
                  ${p.predictHistogram.bars.map(b => `<div class="proj-hist-row"><span>${b.positionCm} cm</span><div class="proj-hist-track"><div class="proj-hist-fill" style="width:${b.pct}%"></div></div><span>${b.count}</span></div>`).join('')}
                </div>
              </div>
            ` : ''}
          `}
        </div>
      </div>
    `;
  } else if (mode === 'PRE_DIST' || mode === 'POST_DIST') {
    const list = mode === 'PRE_DIST' ? p.preDistribution : p.postDistribution;
    stageHtml = list ? `
      <h2 class="proj-accent-title" style="margin-bottom:14px">${mode === 'PRE_DIST' ? 'ภาพรวมคำตอบ Precheck (แยกตามแนวคิด · ไม่ระบุชื่อ)' : 'ภาพรวมคำตอบ Postcheck (ครูเลือกแสดง)'}</h2>
      <div class="projection-bars" style="max-width:1050px">
        ${list.map(item => `
          <div class="projection-item">
            <h3>${esc(item.questionId)} (n = ${item.denominator})</h3>
            ${item.categories.map(c => `
              <div style="margin:10px 0">
                <div class="proj-dist-label"><span>${esc(c.label)}</span><strong>${c.count} (${c.pct !== null ? c.pct + '%' : 'N/A'})</strong></div>
                <div class="bar-track" style="margin-top:4px"><div class="bar-fill" style="width:${c.pct ?? 0}%"></div></div>
              </div>
            `).join('')}
          </div>
        `).join('')}
      </div>
    ` : `<p class="subline">${mode === 'PRE_DIST' ? 'รอปิดรับ Precheck ก่อนจึงจะแสดงภาพรวม' : 'การฉายสรุป Postcheck ปิดอยู่ตามค่าเริ่มต้น (ไม่ประกาศคะแนนในคาบ)'}</p>`;
  } else if (mode === 'GROUP') {
    const targetGid = projectorSplitGroupId || p.selectedGroup?.groupId || '';
    const sel = (targetGid && p.groupSummary.find(g => g.groupId === targetGid)) || p.selectedGroup || null;
    const sh = p.starHighlights || {};
    const uploadShortMap = {
      FINALIZED: 'ส่งครบ 2 หน้า',
      STAGED_BOTH: 'แนบครบ รอยืนยัน',
      PARTIAL: 'แนบแล้ว 1 หน้า',
      PAPER_FALLBACK: 'ใบงานกระดาษ',
      EMPTY: 'รอส่งภาพ'
    };
    const selIsTop = Boolean(sel && sh.maxStars > 0 && sel.receivedStarsTotal === sh.maxStars && sel.receivedReviewsCount > 0);
    const imgMatchesSel = Boolean(sel && projectorImages.groupId === sel.groupId);
    const renderPaneContent = (pg, isFull) => {
      const imgUrl = imgMatchesSel ? projectorImages['page' + pg] : null;
      const errMsg = imgMatchesSel ? projectorImages.errors?.[pg - 1] : null;
      const isLoading = Boolean(projectorImages.loading && (!imgMatchesSel || !imgUrl));
      if (imgUrl) {
        return isFull
          ? `<div class="ws-pane-img-wrap">
              <img src="${imgUrl}" alt="ใบงาน A กลุ่ม ${esc(sel.groupId)} หน้า ${pg}" data-proj-zoom-page="${pg}" title="แตะเพื่อซูมขยาย">
              ${s.projectorMaskHeader ? '<div class="privacy-mask-bar">ปิดบังส่วนชื่อสมาชิกกลุ่มบนหัวใบงาน</div>' : ''}
            </div>`
          : `<img src="${imgUrl}" alt="ผลงานกลุ่ม ${esc(sel.groupId)} หน้า ${pg}" data-proj-zoom-page="${pg}" title="แตะเพื่อซูมขยาย" style="cursor:zoom-in">${s.projectorMaskHeader ? '<div class="privacy-mask-bar">ปิดบังส่วนชื่อสมาชิกกลุ่มบนหัวใบงาน</div>' : ''}`;
      }
      if (isLoading) return imgLoadingHtml(`กำลังโหลดใบงาน กลุ่ม ${sel.groupId} หน้า ${pg}...`);
      if (errMsg) {
        return `<div class="img-error-box"><strong>โหลดภาพหน้า ${pg} ไม่สำเร็จ</strong><p class="muted" style="font-size:0.82rem;margin:4px 0 10px">${esc(errMsg)}</p><button type="button" class="button primary" data-action="retryProjectorImages">${icon('refresh')} กดลองโหลดภาพอีกครั้ง</button></div>`;
      }
      const hasUploaded = pg === 1 ? sel.hasPage1 : sel.hasPage2;
      if (hasUploaded) {
        return `<div class="img-error-box"><p class="muted" style="margin-bottom:10px">ยังไม่ได้โหลดภาพหน้า ${pg}</p><button type="button" class="button primary" data-action="retryProjectorImages">${icon('eye')} โหลดภาพหน้า ${pg}</button></div>`;
      }
      return `<div class="muted" style="font-size:0.95rem">กลุ่ม ${esc(sel.groupId)} ยังไม่มีภาพหน้า ${pg}</div>`;
    };
    stageHtml = `
      <div class="proj-board-header">
        <div>
          <h2 class="proj-accent-title" style="margin:0">🏆 กระดานงานกลุ่มทั้ง ${p.groupSummary.length} ทีม & ดาวออร่าสด</h2>
          <p class="muted" style="margin:4px 0 0;font-size:0.88rem">ส่งภาพครบ ${p.counts.groupsUploadedCount}/${p.counts.groupCount} กลุ่ม · โหวตดาวแล้ว ${p.counts.reviewsSubmittedCount}/${p.counts.groupCount} คู่${['GROUP_REGISTER', 'GROUP_UPLOAD', 'PEER_REVIEW'].includes(s.phase) ? ' · ' + esc(ML_PHASE_META[s.phase].short) + ' ' + mlLessonTime(s.phase) : ''} · ปลอดข้อมูลส่วนบุคคล</p>
        </div>
        <div class="proj-board-controls">
          <button class="button primary" data-action="refreshBoard">${icon('refresh')} รีเฟรช ${p.groupSummary.length} ทีม</button>
          <button class="button ${s.projectorMaskHeader ? 'lime' : 'ghost'}" data-action="toggleProjMask">${s.projectorMaskHeader ? 'ปิดแถบชื่อบนหัวกระดาษ: เปิด' : 'ปิดแถบชื่อบนหัวกระดาษ: ปิด'}</button>
        </div>
      </div>

      <div class="team-board-grid proj-team-board" id="projectorTeamBoard">
        ${p.groupSummary.map(g => {
          const isTop = sh.maxStars > 0 && g.receivedStarsTotal === sh.maxStars && g.receivedReviewsCount > 0;
          const isPres = sh.effectivePresenterGroupId === g.groupId;
          const isSel = sel?.groupId === g.groupId;
          const hasAnyPage = Boolean(g.hasPage1 || g.hasPage2);
          const upPillCls = g.uploadStatus === 'FINALIZED' ? 'done' : g.uploadStatus === 'PAPER_FALLBACK' ? 'test' : (hasAnyPage ? 'warn' : 'locked');
          return `<article class="team-card proj-team-card ${isTop ? 'aura-leader' : ''} ${isSel ? 'is-selected' : ''} ${hasAnyPage ? 'has-work' : ''}">
            ${isTop ? `<div class="aura-crown-ribbon">👑 ดาวสูงสุดตอนนี้!</div>` : ''}
            <div class="team-card-head">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <strong class="team-card-id">${esc(g.groupId)}</strong>
                ${isPres ? `<span class="pill open">⭐ พรีเซนต์</span>` : ''}
              </div>
            </div>
            <div class="team-star-row">${renderYellowStarsBadge(g.receivedStarsTotal || 0)}</div>
            <div class="team-card-meta">
              <span class="pill ${upPillCls}">${esc(uploadShortMap[g.uploadStatus] || g.uploadStatus)}</span>
              <span class="team-pages-pill">หน้า 1: ${g.hasPage1 ? '✓' : '—'} · หน้า 2: ${g.hasPage2 ? '✓' : '—'}</span>
            </div>
            <div class="team-card-stats">
              <span>${g.receivedReviewsCount} รีวิว</span>
              <span class="${g.givenReviewsCount > 0 ? 'vote-done-tag' : 'muted'}">${g.givenReviewsCount > 0 ? 'โหวตแล้ว ✓' : 'รอโหวต'}</span>
            </div>
            <div class="team-card-actions">
              ${hasAnyPage
                ? `<button type="button" class="button primary team-split-btn" data-open-split-group="${esc(g.groupId)}">${icon('screen')} แสดง 2 ใบงานเต็มจอ</button>`
                : `<span class="team-wait-tag">รอส่งภาพใบงาน</span>`}
              <button type="button" class="button ${isSel ? 'active' : 'ghost'} team-preview-btn" data-proj-group="${esc(g.groupId)}">${isSel ? 'กำลังดู' : 'ดูตัวอย่าง'}</button>
            </div>
          </article>`;
        }).join('')}
      </div>

      ${sel ? `
        <div class="proj-selected-head">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <h2 class="proj-accent-title" style="margin:0">ผลงานใบงาน A · กลุ่ม ${esc(sel.groupId)} ${selIsTop ? '👑' : ''}</h2>
            ${renderYellowStarsBadge(sel.receivedStarsTotal || 0)}
          </div>
          <button class="button primary" data-action="toggleSplitFullscreen">${icon('screen')} ขยาย 2 ใบงานเต็มจอ (ซ้าย–ขวา)</button>
        </div>
        <div class="projection-group-grid">
          ${[1, 2].map(pg => `<div class="upload-slot proj-group-slot">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <strong class="proj-group-slot-title">ใบงาน A · หน้า ${pg}</strong>
              <div style="display:flex;gap:8px;align-items:center">
                ${imgMatchesSel && projectorImages['page' + pg] ? `<button type="button" class="tiny" data-proj-zoom-page="${pg}">🔍 ซูมหน้า ${pg}</button>` : ''}
                ${!s.isArchived && imgMatchesSel && projectorImages['page' + pg] ? `<button type="button" class="tiny danger-link" data-quick-delete-group="${esc(sel.groupId)}" data-quick-delete-page="${pg}">ลบหน้า ${pg}</button>` : ''}
              </div>
            </div>
            <div class="upload-preview-wrap proj-group-preview" style="min-height:240px">
              ${renderPaneContent(pg, false)}
            </div>
          </div>`).join('')}
        </div>
      ` : '<p class="subline" style="margin-top:12px">กดปุ่ม “แสดง 2 ใบงานเต็มจอ” บนการ์ดกลุ่มใดก็ได้เพื่อฉายใบงานทั้ง 2 หน้าซ้าย–ขวาเต็มจอ</p>'}

      ${projectorSplitFull && sel ? `
        <div class="ws-fullscreen-overlay" id="wsFullscreenOverlay">
          <div class="ws-fs-bar">
            <div class="ws-fs-title">
              <span class="pill ${selIsTop ? 'warn' : 'open'}" style="font-size:0.95rem;padding:6px 14px">${selIsTop ? '👑 ' : ''}กลุ่ม ${esc(sel.groupId)}</span>
              ${renderYellowStarsBadge(sel.receivedStarsTotal || 0)}
              <div class="ws-fs-switcher">
                ${p.groupSummary.map(g => {
                  const gTop = sh.maxStars > 0 && g.receivedStarsTotal === sh.maxStars && g.receivedReviewsCount > 0;
                  const gReady = Boolean(g.hasPage1 || g.hasPage2);
                  return `<button type="button" class="ws-switch-chip ${sel.groupId === g.groupId ? 'active' : ''} ${gTop ? 'aura-chip' : ''}" data-split-switch-group="${esc(g.groupId)}" ${!gReady ? 'disabled' : ''}>${gTop ? '👑' : ''}${esc(g.groupId)}${g.receivedStarsTotal ? ` <span class="ystar-chip-stars">★</span>(${g.receivedStarsTotal})` : ''}</button>`;
                }).join('')}
              </div>
            </div>
            <div class="ws-fs-actions">
              <button type="button" class="button" data-action="refreshBoard" style="min-height:38px">${icon('refresh')} รีเฟรชภาพ</button>
              <button type="button" class="button ${s.projectorMaskHeader ? 'lime' : 'ghost'}" data-action="toggleProjMask" style="min-height:38px">${s.projectorMaskHeader ? 'ปิดแถบชื่อ: เปิด' : 'ปิดแถบชื่อ: ปิด'}</button>
              <button type="button" class="button ghost" data-action="toggleTheme" style="min-height:38px">${icon(darkProj ? 'sun' : 'moon')}</button>
              <button type="button" class="button primary" data-action="toggleSplitFullscreen" style="min-height:38px">${icon('close')} กลับบอร์ด ${p.groupSummary.length} ทีม (Esc)</button>
            </div>
          </div>
          <div class="ws-split-stage">
            ${[1, 2].map(pg => `
              <section class="ws-split-pane">
                <div class="ws-pane-head">
                  <strong>ใบงาน A · หน้า ${pg} (${pg === 1 ? 'ด้านซ้าย' : 'ด้านขวา'})</strong>
                  <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
                    ${imgMatchesSel && projectorImages['page' + pg] ? `<button type="button" class="button" data-proj-zoom-page="${pg}" style="min-height:34px;padding:4px 12px;font-size:0.82rem">🔍 ซูมหน้า ${pg}</button>` : ''}
                    ${!s.isArchived && imgMatchesSel && projectorImages['page' + pg] ? `<button type="button" class="button danger" data-quick-delete-group="${esc(sel.groupId)}" data-quick-delete-page="${pg}" style="min-height:34px;padding:4px 10px;font-size:0.8rem">${icon('trash')} ลบหน้า ${pg}</button>` : ''}
                  </div>
                </div>
                <div class="ws-pane-body">
                  ${renderPaneContent(pg, true)}
                </div>
              </section>
            `).join('')}
          </div>
        </div>
      ` : ''}

      ${wsZoomState ? `
        <div class="ws-zoom-overlay" id="wsZoomOverlay">
          <div class="ws-zoom-bar">
            <strong class="ws-zoom-title">${esc(wsZoomState.title)}</strong>
            <div class="zoom-toolbar">
              <button type="button" class="button ghost" data-ws-zoom-step="-0.25" style="min-height:36px">−</button>
              ${[1, 1.5, 2, 2.5].map(sc => `<button type="button" class="button ${Math.abs(wsZoomState.scale - sc) < 0.05 ? 'primary' : 'ghost'}" data-ws-zoom-scale="${sc}" style="min-height:36px">${Math.round(sc * 100)}%</button>`).join('')}
              <button type="button" class="button ghost" data-ws-zoom-step="0.25" style="min-height:36px">+</button>
              <button type="button" class="button lime" data-action="closeWsZoom" style="min-height:36px">${icon('close')} ปิดซูม (Esc)</button>
            </div>
          </div>
          <div class="ws-zoom-stage">
            <div class="ws-zoom-canvas" style="width:${Math.round(wsZoomState.scale * 100)}%">
              <img src="${wsZoomState.src}" alt="${esc(wsZoomState.title)}">
              ${wsZoomState.maskHeader ? '<div class="privacy-mask-bar">ปิดบังส่วนชื่อสมาชิกกลุ่มบนหัวใบงาน</div>' : ''}
            </div>
          </div>
        </div>
      ` : ''}
    `;
  } else {
    const sh = p.starHighlights || {};
    const showPresenterBanner = (s.phase === 'OPEN_ALL' || s.phase === 'PEER_REVIEW' || s.phase === 'GROUP_DISCUSS') && sh.maxStars > 0;

    stageHtml = `
      <h1>${esc(s.label)}</h1>
      <p class="subline">${esc(ML_PHASE_META[s.phase]?.label || s.phase)}${ML_LESSON_MINUTES[s.phase] && s.phase !== 'B_PRACTICE' ? ' · ' + mlLessonTime(s.phase) : ''}</p>
      ${(s.phase === 'B_PRACTICE' || projectorLocalView.wrench) ? `
        <div style="max-width:780px;width:100%;margin:12px auto 6px">
          ${renderWrenchDiagram({ dark: darkProj, revealed: s.projectorWrenchReveal })}
          <p>ใบงาน B · ${mlLessonTime('B_PRACTICE')} เริ่มข้อ 1 ด้วยเลขที่ของตนเอง ทำครบทั้ง 3 ข้อแล้วส่งคาบหน้า</p>
          <div class="btn-row" style="justify-content:center;margin-top:10px">
            <button class="button ${s.projectorWrenchReveal ? 'ghost' : 'primary'}" data-action="toggleWrenchReveal">${s.projectorWrenchReveal ? 'ซ่อนเฉลยแรงประแจยาว' : 'เฉลยแรงประแจยาว (20 N)'}</button>
          </div>
        </div>
      ` : ''}
      ${showPresenterBanner ? `
        <div class="proj-presenter-banner">
          <div>
            <span class="pill open">👑 กลุ่มที่ได้ดาวมากที่สุด</span>
            <h3>${sh.effectivePresenterGroupId
              ? `ตัวแทนพรีเซนต์หน้าห้อง: กลุ่ม ${esc(sh.effectivePresenterGroupId)} (${renderYellowStarsBadge(sh.maxStars, true)})`
              : `ดาวสูงสุด (${renderYellowStarsBadge(sh.maxStars, true)}) เสมอกัน: ${esc(sh.topGroupIds.join(', '))}`}</h3>
          </div>
          <div class="btn-row" style="margin-top:0">
            ${sh.effectivePresenterGroupId
              ? `<button class="button primary" data-present-group="${esc(sh.effectivePresenterGroupId)}">${icon('screen')} แสดง 2 ใบงานเต็มจอ (${esc(sh.effectivePresenterGroupId)})</button>`
              : `<button class="button primary" data-action="pickRandomTopGroup">🎲 สุ่มตัวแทนจากกลุ่มดาวสูงสุด</button>`}
          </div>
        </div>
      ` : ''}
      ${s.phase !== 'B_PRACTICE' ? `<div style="margin:18px auto 10px"><span class="pill ${s.phase === 'ARCHIVED' ? 'archived' : 'open'}" style="font-size:1.08rem;padding:10px 24px">${esc(ML_PHASE_META[s.phase]?.short || s.phase)}</span></div>` : ''}
      <div class="projection-counts">
        <div><strong>${p.counts.confirmedCount}/${s.rosterCount}</strong><span>ยืนยันตัวตนแล้ว</span></div>
        <div><strong>${p.counts.preSubmittedCount}</strong><span>ส่ง Precheck + ข้อ 4</span></div>
        <div><strong>${p.counts.groupsUploadedCount}/${p.counts.groupCount}</strong><span>ส่งใบงาน A กลุ่ม</span></div>
        <div><strong>${s.phase === 'PEER_REVIEW' || s.phase === 'GROUP_DISCUSS' ? `${p.counts.reviewsSubmittedCount}/${p.counts.groupCount}` : p.counts.postSubmittedCount}</strong><span>${s.phase === 'PEER_REVIEW' || s.phase === 'GROUP_DISCUSS' ? 'โหวตดาวเพื่อนแล้ว' : 'ส่ง Postcheck + สะท้อนผล'}</span></div>
      </div>
    `;
  }

  return `
    <section class="projection">
      <div class="projection-head">
        <span class="proj-brand-row"><span class="brand-symbol brand-symbol-sm" aria-hidden="true"></span><span>Moment Lab Classroom · ${esc(s.room)}${s.purpose && s.purpose !== 'REAL' ? ' · ' + esc(s.purpose) : ''}</span></span>
        <div class="projection-tabs">
          ${[['STATUS', 'สถานะรอบกิจกรรม'], ['PREDICT', 'โจทย์ข้อ 4 + แบบจำลอง'], ['PRE_DIST', 'ภาพรวม Precheck'], ['GROUP', 'ผลงานกลุ่ม'], ['POST_DIST', 'ภาพรวม Postcheck']].map(([m, lbl]) => `
            <button class="button ${mode === m ? 'active' : 'ghost'}" data-proj-mode="${m}">${lbl}</button>
          `).join('')}
          <button class="button ghost" data-action="toggleTheme" title="สลับโหมดสว่าง/กลางคืน">${icon(darkProj ? 'sun' : 'moon')} ${darkProj ? 'โหมดสว่าง' : 'โหมดกลางคืน'}</button>
          ${btn('กลับหน้าครู', 'goTeacher', 'ghost', 'close')}
        </div>
      </div>
      <div class="projection-stage">${stageHtml}</div>
      <footer><span>จอฉายสาธารณะ · ไม่มีชื่อ เลขที่ รหัสนักเรียน หรือคะแนนรายบุคคล</span><span>ปิดบังตัวตนผู้เรียน · ปลอด PII 100%</span></footer>
    </section>
  `;
}

// ============================================================================
// RENDER, EVENTS & POLLING
// ============================================================================

function setDrawer(open) {
  drawerOpen = Boolean(open);
  const drawer = $('#navDrawer');
  const backdrop = $('#drawerBackdrop');
  const toggleBtn = $('#menuToggleBtn');
  if (!drawer || !backdrop) return;
  drawer.classList.toggle('hidden', !drawerOpen);
  backdrop.classList.toggle('hidden', !drawerOpen);
  drawer.setAttribute('aria-hidden', String(!drawerOpen));
  backdrop.setAttribute('aria-hidden', String(!drawerOpen));
  if (toggleBtn) toggleBtn.setAttribute('aria-expanded', String(drawerOpen));
  if (drawerOpen) renderDrawer();
}

function renderDrawer() {
  const box = $('#drawerContent');
  if (!box) return;
  const preset = ML_FONT_PRESETS[currentFontIdx] || ML_FONT_PRESETS[1];
  box.innerHTML = `
    <div class="drawer-head">
      <div class="drawer-brand-row">
        <span class="brand-symbol brand-symbol-sm" aria-hidden="true"></span>
        <div>
          <strong class="drawer-title">เมนูห้องเรียน</strong>
          <div class="muted" style="font-size:0.75rem">Moment Lab Classroom V2.0</div>
        </div>
      </div>
      <button class="icon-button" data-action="closeDrawer" aria-label="ปิดเมนู">${icon('close')}</button>
    </div>

    <div class="drawer-section">
      <div class="drawer-label">โหมดสีหน้าจอ (${currentTheme === 'dark' ? 'โหมดกลางคืน · พื้นดำ' : 'โหมดสว่าง · พื้นขาว'})</div>
      <div class="theme-preset-grid">
        <button type="button" class="font-preset-btn ${currentTheme === 'light' ? 'active' : ''}" data-theme-pick="light">${icon('sun')} โหมดสว่าง</button>
        <button type="button" class="font-preset-btn ${currentTheme === 'dark' ? 'active' : ''}" data-theme-pick="dark">${icon('moon')} โหมดกลางคืน</button>
      </div>
    </div>

    <div class="drawer-section">
      <div class="drawer-label">ขนาดตัวอักษร (${esc(preset.label)})</div>
      <div class="font-preset-grid">
        ${ML_FONT_PRESETS.map((p, idx) => `<button type="button" class="font-preset-btn ${idx === currentFontIdx ? 'active' : ''}" data-font-preset="${idx}">${esc(p.label)}</button>`).join('')}
      </div>
    </div>

    <div class="drawer-section">
      <div class="drawer-label">นำทางด่วน</div>
      <button class="drawer-item ${view === 'rooms' ? 'active' : ''}" data-drawer-go="rooms">${icon('grid')} หน้าเลือกห้องเรียน</button>
      ${selectedRoom ? `<button class="drawer-item ${view === 'room' ? 'active' : ''}" data-drawer-go="room">${icon('book')} เมนูห้อง ${esc(selectedRoom)}</button>` : ''}
      <button class="drawer-item ${view === 'demo' ? 'active' : ''}" data-drawer-go="demo">${icon('sparkles')} ทดสอบระบบ (สำหรับกรรมการ)</button>
    </div>

    <div class="drawer-section">
      <div class="drawer-label">เลือกห้องเรียน</div>
      ${ML_CLASSROOMS_UI.map(c => `<button class="drawer-item ${view !== 'demo' && view !== 'rooms' && selectedRoom === c.classroom ? 'active' : ''}" data-drawer-room="${esc(c.classroom)}">${icon('users')} ห้อง ${esc(c.classroom)}</button>`).join('')}
    </div>

    <div class="drawer-section">
      <div class="drawer-label">เครื่องมือ</div>
      ${view === 'demo' ? `<button class="drawer-item" data-drawer-reset-demo="1">${icon('refresh')} ล้างแคชโหมดทดสอบ</button>` : `<button class="drawer-item" data-drawer-refresh="1">${icon('refresh')} อัปเดตสถานะห้องเรียน</button>`}
      ${studentClaim && view !== 'demo' ? `<button class="drawer-item" data-drawer-switch-student="1">${icon('user')} สลับรหัสนักเรียน</button>` : ''}
      <button class="drawer-item ${view === 'teacher' ? 'active' : ''}" data-drawer-teacher="1">${icon('shield')} พื้นที่ครูผู้สอน</button>
    </div>

    <div class="drawer-owner-foot">
      <div>พัฒนาและดูแลเว็บไซต์โดย</div>
      <strong>นายสาธิต ศิริวัชน์</strong>
      <div>โรงเรียนห้องสอนศึกษา ในพระอุปถัมภ์ฯ</div>
    </div>
  `;
}

function render() {
  const banner = $('#envBanner');
  if (banner) {
    if (IS_PREVIEW) {
      banner.textContent = 'TEST / SYNTHETIC PREVIEW MODE — ใช้ข้อมูลสมมติเท่านั้น ไม่เชื่อมต่อฐานข้อมูลจริงของโรงเรียน';
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }
  }
  document.body.classList.toggle('projector-mode', view === 'projector');
  document.body.classList.toggle('ws-fs-open',
    (view === 'projector' && (projectorSplitFull || Boolean(wsZoomState))) ||
    (view === 'group' && (Boolean(groupUi.peerSplitOpen) || Boolean(wsZoomState)))
  );
  let html = '';
  if (view === 'rooms') html = renderRoomsView();
  else if (view === 'room') html = renderRoomMenuView();
  else if (view === 'identify') html = renderIdentifyView();
  else if (view === 'pre') html = renderPreView();
  else if (view === 'group') html = renderGroupView();
  else if (view === 'post') html = renderPostView();
  else if (view === 'demo') html = renderDemoView();
  else if (view === 'teacher') html = renderTeacherView();
  else if (view === 'projector') html = renderProjectorView();
  $('#app').innerHTML = html;
  if (view === 'demo') bindDemoForms();
  else bindDynamicForms();
  updateQuizClock();
  if (view === 'group') queueMicrotask(maybeAutoLoadPeerImages);
}

async function loadStudentPeerImages(gid, isExtra = false, forceReload = false, versionStamp = '') {
  if (!studentClaim || !gid) return;
  const cleanGid = String(gid).toUpperCase();
  const sid = studentClaim.sessionId;
  const stamp = versionStamp || `${sid}:${cleanGid}`;
  if (isExtra) {
    if (!forceReload && groupUi.extraPeerImagesLoadedFor === stamp && (groupUi.extraPeerImages[0] || groupUi.extraPeerImages[1])) return;
    groupUi.extraPeerImagesLoading = true;
    groupUi.extraPeerImagesErrors = [null, null];
  } else {
    if (!forceReload && groupUi.peerImagesLoadedFor === stamp && (groupUi.peerImages[0] || groupUi.peerImages[1])) return;
    groupUi.peerImagesLoading = true;
    groupUi.peerImagesErrors = [null, null];
  }
  render();
  try {
    const res = await fetchGroupTwoPages({
      sessionId: sid,
      studentId: studentClaim.studentId,
      claimToken: studentClaim.claimToken,
      groupId: cleanGid,
      asTeacher: false,
      forceReload
    });
    if (!studentClaim || studentClaim.sessionId !== sid) return;
    if (isExtra) {
      if (groupUi.extraTargetGroupId === cleanGid || groupUi.peerSplitGroupId === cleanGid) {
        groupUi.extraPeerImages = [res.page1, res.page2];
        groupUi.extraPeerImagesErrors = res.errors || [null, null];
        groupUi.extraPeerImagesLoadedFor = stamp;
      }
      groupUi.extraPeerImagesLoading = false;
    } else {
      groupUi.peerImages = [res.page1, res.page2];
      groupUi.peerImagesErrors = res.errors || [null, null];
      groupUi.peerImagesLoadedFor = stamp;
      groupUi.peerImagesLoading = false;
    }
    if (forceReload && !res.page1 && !res.page2 && (res.errors?.[0] || res.errors?.[1])) {
      notify(res.errors[0] || res.errors[1], true);
    }
  } finally {
    if (isExtra) groupUi.extraPeerImagesLoading = false;
    else groupUi.peerImagesLoading = false;
    render();
  }
}

async function loadGalleryPeerImages(gid, forceReload = false, toggleInline = false) {
  if (!studentClaim || !gid) return;
  const cleanGid = String(gid).toUpperCase();
  const sid = studentClaim.sessionId;
  const cur = groupUi.galleryImages[cleanGid] || { urls: [null, null], loading: false, errors: [null, null], openInline: false };
  if (toggleInline) {
    cur.openInline = !cur.openInline;
    groupUi.galleryImages[cleanGid] = cur;
    if (!cur.openInline) { render(); return; }
  }
  if (!forceReload && (cur.urls?.[0] || cur.urls?.[1])) {
    groupUi.galleryImages[cleanGid] = cur;
    render();
    return;
  }
  cur.loading = true;
  cur.errors = [null, null];
  groupUi.galleryImages[cleanGid] = cur;
  render();
  try {
    const res = await fetchGroupTwoPages({
      sessionId: sid,
      studentId: studentClaim.studentId,
      claimToken: studentClaim.claimToken,
      groupId: cleanGid,
      asTeacher: false,
      forceReload
    });
    if (!studentClaim || studentClaim.sessionId !== sid) return;
    cur.urls = [res.page1, res.page2];
    cur.errors = res.errors || [null, null];
    cur.loading = false;
    groupUi.galleryImages[cleanGid] = cur;
    if (cleanGid === studentSnap?.group?.assignedPeer?.targetGroupId) {
      groupUi.peerImages = [res.page1, res.page2];
      groupUi.peerImagesErrors = res.errors || [null, null];
    }
  } finally {
    cur.loading = false;
    render();
  }
}

function maybeAutoLoadPeerImages() {
  if (view !== 'group' || !studentClaim || !studentSnap?.group) return;
  // In All-Groups Gallery mode (OPEN_ALL / optionalExtraReviews), load images on demand so 39 students don't flood Drive at once!
  if (Array.isArray(studentSnap.group.allPeerGroups) && studentSnap.group.allPeerGroups.length > 0) return;
  const phase = effectiveStudentPhase(studentSnap.session);
  const myGrp = studentSnap.group.myGroup;
  const inOpenAllReview = phase === 'OPEN_ALL' && Boolean(myGrp) && (groupUi.openAllTab || (myGrp.uploadStatus === 'FINALIZED' ? 'review' : 'upload')) === 'review';
  if ((phase !== 'PEER_REVIEW' && !inOpenAllReview) || studentSnap.group.mySubmittedReview) return;
  const peer = studentSnap.group.assignedPeer;
  if (!peer || (!peer.hasPage1 && !peer.hasPage2)) return;
  const stamp = `${studentClaim.sessionId}:${peer.targetGroupId}:${peer.updatedAt || ''}`;
  if (groupUi.peerImagesLoadedFor === stamp || groupUi.peerImagesLoading) return;
  loadStudentPeerImages(peer.targetGroupId, false, false, stamp);
}

function bindDynamicForms() {
  const lookupForm = $('#lookupForm');
  if (lookupForm) {
    lookupForm.onsubmit = async e => {
      e.preventDefault();
      const b = $('#lookupBtn');
      b.disabled = true;
      const studentId = $('#studentIdInput').value.trim();
      const joinPin = $('#joinPinInput')?.value?.trim() || '';
      try {
        const res = await rpcRetryBusy('v2_lookupStudent', { room: selectedRoom, studentId, joinPin });
        lookupPending = { ...res, joinPin };
        editDisplayOpen = false;
        render();
      } catch (err) {
        notify(err.message, true);
        b.disabled = false;
      }
    };
  }

  const confForm = $('#confirmIdentityForm');
  if (confForm) {
    confForm.onsubmit = async e => {
      e.preventDefault();
      await executeConfirmIdentity({
        displayFirst: $('#editFirst').value.trim(),
        displayLast: $('#editLast').value.trim(),
        displayNo: Number($('#editNo').value)
      });
    };
  }

  for (const kind of ['pre', 'post']) {
    const form = $('#' + kind + 'QuizForm');
    if (!form) continue;
    const fields = { predictPosCm: 'predictPositionCm', predictReason: 'predictReason', exitNextStep: 'nextStep' };
    form.oninput = e => {
      const input = e.target;
      if (input.type === 'radio') {
        editQuizDraft(kind, input.name === 'EXIT-5' ? 'selfAssess' : input.name, input.value);
        const n = Object.keys(quizDraft(kind).answers).length;
        $('#' + kind + 'Progress').textContent = kind === 'pre' ? `Precheck ${n}/3 ข้อ` : `ตอบแล้ว ${n}/4 ข้อ`;
      } else if (fields[input.id]) {
        editQuizDraft(kind, fields[input.id], input.value);
        if (input.id === 'exitNextStep') $('#exitCharCount').textContent = input.value.length + ' / 140 ตัวอักษร';
      }
    };
    form.onsubmit = e => { e.preventDefault(); submitQuiz(kind); };
  }

  const addMemForm = $('#addMemberForm');
  if (addMemForm) {
    addMemForm.onsubmit = async e => {
      e.preventDefault();
      const id = $('#peerMemberId').value.trim();
      if (groupUi.members.some(m => m.studentId === id)) {
        notify('นักเรียนคนนี้อยู่ในรายชื่อกลุ่มแล้ว', true);
        return;
      }
      try {
        const m = await rpc('v2_lookupPeerMember', {
          sessionId: studentClaim.sessionId,
          studentId: studentClaim.studentId,
          claimToken: studentClaim.claimToken,
          memberStudentId: id
        });
        if (m.alreadyInGroupId && m.alreadyInGroupId !== groupUi.selectedGroupId) {
          notify(`รหัส ${id} อยู่ในกลุ่ม ${m.alreadyInGroupId} แล้ว กรุณาตรวจสอบ`, true);
          return;
        }
        groupUi.members.push({ ...m, isRepresentative: false });
        render();
      } catch (err) {
        notify(err.message, true);
      }
    };
  }

  document.querySelectorAll('[data-gallery-comment]').forEach(el => {
    const gid = el.dataset.galleryComment;
    el.oninput = () => {
      groupUi.galleryDrafts[gid] ||= { stars: 0, comment: '', pending: null, submitting: false };
      groupUi.galleryDrafts[gid].comment = el.value;
    };
  });
  document.querySelectorAll('[data-gallery-vote-form]').forEach(form => {
    const gid = form.dataset.galleryVoteForm;
    form.onsubmit = async e => {
      e.preventDefault();
      groupUi.galleryDrafts[gid] ||= { stars: 0, comment: '', pending: null, submitting: false };
      const draft = groupUi.galleryDrafts[gid];
      if (draft.submitting) return;
      const comment = (draft.comment || '').trim();
      if (!draft.stars || comment.length < 3) {
        notify('กรุณาเลือก 1–3 ดาว และพิมพ์เหตุผลทางฟิสิกส์อย่างน้อย 3 ตัวอักษร', true);
        return;
      }
      draft.pending ||= {
        submissionKey: uuid(),
        toGroupId: gid,
        stars: draft.stars,
        comment
      };
      draft.submitting = true;
      render();
      try {
        await rpcRetryBusy('v2_submitReview', {
          sessionId: studentClaim.sessionId,
          studentId: studentClaim.studentId,
          claimToken: studentClaim.claimToken,
          ...draft.pending
        });
        delete groupUi.galleryDrafts[gid];
        notify(`ส่งดาวให้กลุ่ม ${gid} เรียบร้อยแล้ว`);
        await refresh(true);
      } catch (err) {
        if (err?.code === 'DUPLICATE_REVIEW') {
          delete groupUi.galleryDrafts[gid];
          notify(`กลุ่มของคุณส่งดาวให้กลุ่ม ${gid} ไปแล้ว (ระบบป้องกันการกดซ้ำ)`, true);
          await refresh(true);
        } else {
          draft.submitting = false;
          notify(err.message, true);
          render();
        }
      }
    };
  });

  const revForm = $('#peerReviewForm');
  if (revForm) {
    const txt = $('#reviewComment');
    if (txt) txt.oninput = () => { groupUi.reviewComment = txt.value; };
    revForm.onsubmit = async e => {
      e.preventDefault();
      if (submitting) return;
      if (!groupUi.reviewStars || groupUi.reviewComment.trim().length < 3) {
        notify(ML_ERRORS.INVALID_REVIEW, true);
        return;
      }
      const peer = studentSnap.group?.assignedPeer;
      if (!peer) return;
      groupUi.pendingReview ||= {
        submissionKey: uuid(),
        toGroupId: peer.targetGroupId,
        stars: groupUi.reviewStars,
        comment: groupUi.reviewComment.trim()
      };
      submitting = true;
      render();
      try {
        await rpcRetryBusy('v2_submitReview', {
          sessionId: studentClaim.sessionId,
          studentId: studentClaim.studentId,
          claimToken: studentClaim.claimToken,
          ...groupUi.pendingReview
        });
        groupUi.pendingReview = null;
        groupUi.reviewComment = '';
        groupUi.reviewStars = 0;
        notify('ส่งผลการประเมินกลุ่มเพื่อนแล้ว');
        await refresh(true);
      } catch (err) {
        if (err?.code === 'DUPLICATE_REVIEW') {
          groupUi.pendingReview = null;
          notify('กลุ่มของคุณส่งผลโหวตดาวไปแล้ว (ระบบป้องกันการกดซ้ำ)', true);
          await refresh(true);
        } else {
          notify(err.message, true);
        }
      } finally {
        submitting = false;
        render();
      }
    };
  }

  const extraRevForm = $('#extraPeerReviewForm');
  if (extraRevForm) {
    const etxt = $('#extraReviewComment');
    if (etxt) etxt.oninput = () => { groupUi.extraReviewComment = etxt.value; };
    extraRevForm.onsubmit = async e => {
      e.preventDefault();
      if (submitting || !groupUi.extraTargetGroupId) return;
      if (!groupUi.extraReviewStars || groupUi.extraReviewComment.trim().length < 3) {
        notify(ML_ERRORS.INVALID_REVIEW, true);
        return;
      }
      groupUi.pendingExtraReview ||= {
        submissionKey: uuid(),
        toGroupId: groupUi.extraTargetGroupId,
        stars: groupUi.extraReviewStars,
        comment: groupUi.extraReviewComment.trim()
      };
      submitting = true;
      render();
      try {
        await rpcRetryBusy('v2_submitReview', {
          sessionId: studentClaim.sessionId,
          studentId: studentClaim.studentId,
          claimToken: studentClaim.claimToken,
          ...groupUi.pendingExtraReview
        });
        notify(`ส่งโหวตดาวให้กลุ่ม ${groupUi.extraTargetGroupId} เรียบร้อยแล้ว`);
        groupUi.pendingExtraReview = null;
        groupUi.extraTargetGroupId = '';
        groupUi.extraPeerImages = [null, null];
        groupUi.extraReviewStars = 0;
        groupUi.extraReviewComment = '';
        await refresh(true);
      } catch (err) {
        if (err?.code === 'DUPLICATE_REVIEW') {
          groupUi.pendingExtraReview = null;
          notify('กลุ่มของคุณโหวตให้กลุ่มนี้ไปแล้ว (ระบบป้องกันการกดซ้ำ)', true);
          await refresh(true);
        } else {
          notify(err.message, true);
        }
      } finally {
        submitting = false;
        render();
      }
    };
  }

  const simSlider = $('#teacherSimSlider') || $('#projSimSlider');
  if (simSlider) {
    simSlider.oninput = () => {
      simRightPosCm = Number(simSlider.value);
      render();
    };
  }

  const sessPicker = $('#sessionPicker');
  if (sessPicker) {
    sessPicker.onchange = async () => {
      selectedSessionId = sessPicker.value;
      projectorLocalView = { mode: '', step: null, maskHeader: null };
      projectorSplitGroupId = '';
      projection = null;
      await refresh(true);
    };
  }

  const rosterIn = $('#rosterCsvInput');
  if (rosterIn) rosterIn.oninput = () => { rosterCsvCache = rosterIn.value; };
  const rosterModeEl = $('#rosterMode');
  if (rosterModeEl) rosterModeEl.onchange = () => { rosterModeCache = rosterModeEl.value; };
  const rosterRoomEl = $('#rosterRoom');
  if (rosterRoomEl) rosterRoomEl.onchange = () => { rosterRoomCache = rosterRoomEl.value; };
}

async function executeConfirmIdentity(overrides = {}) {
  if (!lookupPending) return;
  const btnEl = $('#confirmIdBtn');
  if (btnEl) btnEl.disabled = true;
  try {
    const menu = targetMenu;
    const res = await rpcRetryBusy('v2_confirmIdentity', {
      room: lookupPending.room,
      studentId: lookupPending.studentId,
      joinPin: lookupPending.joinPin || '',
      sessionId: lookupPending.sessionId, menu,
      ...overrides
    });
    saveClaimForSession({
      sessionId: res.session.sessionId,
      studentId: res.student.studentId,
      claimToken: res.claimToken,
      student: res.student
    });
    resetGroupUi();
    loadDrafts();
    lookupPending = null;
    editDisplayOpen = false;
    if (res.student.discrepancyWarning) notify(res.student.discrepancyWarning);
    if (targetMenu === 'post') postIdentityConfirmedFor = `${res.session.sessionId}:${res.student.studentId}`;
    view = menu;
    if (res.snapshot) {
      applyStudentSnapshot(res.snapshot);
      render();
    } else await refresh(true);
    schedulePoll();
  } catch (err) {
    notify(err.message, true);
    if (btnEl) btnEl.disabled = false;
  }
}

async function openStudentMenu(menu) {
  const active = activeSessionForRoom(selectedRoom);
  if (!active) { notify(ML_ERRORS.NOT_OPEN, true); return; }
  const phase = effectiveStudentPhase(active);
  const existing = loadClaimForSession(active.sessionId);
  const hasPreReceipt = existing && studentSnap?.preReceipt && studentSnap.student?.studentId === existing.studentId;
  const hasPostReceipt = existing && studentSnap?.postReceipt && studentSnap.student?.studentId === existing.studentId;

  if (menu === 'pre' && phase !== 'PRE_OPEN' && phase !== 'PREP' && phase !== 'OPEN_ALL' && !hasPreReceipt && !studentSnap?.preInProgress) {
    notify('เมนู Precheck + Predict ปิดรับคำตอบแล้ว', true);
    return;
  }
  if (menu === 'group' && !['OPEN_ALL', 'GROUP_REGISTER', 'GROUP_UPLOAD', 'PEER_REVIEW', 'GROUP_DISCUSS', 'B_PRACTICE', 'POST_OPEN', 'POST_CLOSED', 'ARCHIVED'].includes(phase)) {
    notify('เมนูงานกลุ่มยังไม่เปิดใช้งาน กรุณารอสัญญาณจากครู', true);
    return;
  }
  if (menu === 'post' && phase !== 'POST_OPEN' && phase !== 'B_PRACTICE' && phase !== 'OPEN_ALL' && !hasPostReceipt && !studentSnap?.postInProgress) {
    notify('เมนู Postcheck + Exit Ticket ยังไม่เปิด กรุณารอสัญญาณจากครูช่วงที่ 7', true);
    return;
  }

  targetMenu = menu;
  if (existing) {
    studentClaim = existing;
    loadDrafts();
    view = menu;
    await refresh(true);
    schedulePoll();
  } else {
    lookupPending = null;
    editDisplayOpen = false;
    clearTimeout(pollTimer);
    view = 'identify';
    render();
  }
}

function openTeacherLogin() {
  if (teacherToken) {
    view = 'teacher';
    location.hash = 'teacher';
    refresh(true);
    return;
  }
  modal('เข้าสู่ระบบครูผู้สอน', `
    <div class="brand-symbol brand-symbol-lg" style="margin-bottom:14px" aria-hidden="true"></div>
    <p>ใส่รหัสครูผู้สอนเพื่อควบคุมรอบกิจกรรม ดูผลวิเคราะห์ และเปิดจอฉาย</p>
    <form id="teacherLoginForm">
      <label class="field-label" for="teacherSecretInput">รหัสครูผู้สอน</label>
      <input class="field" id="teacherSecretInput" type="password" autocomplete="current-password" placeholder="กรอกรหัสสำหรับครูเท่านั้น" required>
      <div id="teacherLoginErr" class="modal-error" role="alert"></div>
      <button class="button primary" style="width:100%;margin-top:12px" type="submit" id="teacherLoginBtn">เข้าสู่ศูนย์ควบคุมครู ${icon('arrow')}</button>
    </form>
  `);
  $('#teacherLoginForm').onsubmit = async e => {
    e.preventDefault();
    const b = $('#teacherLoginBtn');
    b.disabled = true;
    $('#teacherLoginErr').textContent = '';
    try {
      const deviceId = mlStoreGet('ml-v2-teacher-login') || uuid();
      mlStoreSet('ml-v2-teacher-login', deviceId);
      const res = await rpc('login', { code: $('#teacherSecretInput').value, deviceId });
      teacherToken = res.teacherToken;
      try { sessionStorage.setItem('ml-v2-teacher-token', teacherToken); } catch {}
      dismiss();
      view = 'teacher';
      location.hash = 'teacher';
      await refresh(true);
      schedulePoll();
    } catch (err) {
      $('#teacherLoginErr').textContent = err.message;
      b.disabled = false;
    }
  };
}

async function openCreateSessionModal() {
  try {
    const prev = await rpc('v2_previewPredict', { room: selectedRoom, predictLeftPosCm: 40 });
    createPreviewSpec = prev.predictSpec;
  } catch { createPreviewSpec = null; }

  const defaultGroupsForRoom = (roomName) => ML_CLASSROOMS_UI.find(c => c.classroom === roomName)?.defaultGroups || 8;
  const nowStampLabel = () => {
    try {
      const d = new Date();
      return `${d.toLocaleDateString('th-TH', { day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}`;
    } catch { return 'คาบเรียน'; }
  };
  const hasLivePrev = Boolean(sessionsMeta?.sessions?.some(x => x.isActive && !x.isArchived));
  modal('เปิดรอบกิจกรรมใหม่ (พร้อมใช้งานทุกเมนูทันที)', `
    <form id="createSessionForm">
      <div class="inline-notice" style="margin-bottom:12px">
        <strong>เปิดรอบปุ๊บ พร้อมใช้ทุกกิจกรรมทันที:</strong> ระบบจะสร้างแท็บ Google Sheet ใหม่ + โฟลเดอร์รูป Drive ใหม่ (ชื่อห้อง–วันที่–เวลา) และเปิดรอทั้ง Precheck, งานกลุ่ม (ลงกลุ่ม+อัปโหลด+โหวตดาว), และ Postcheck โดยไม่ต้องกดเปิดทีละขั้น
      </div>
      ${hasLivePrev ? `<div class="inline-notice warning" style="margin-bottom:12px">การเปิดรอบใหม่จะปิดและเก็บข้อมูลรอบปัจจุบันไว้ถาวรโดยอัตโนมัติ (ไม่ลบข้อมูลเดิม)</div>` : ''}
      <div class="field-grid">
        <div>
          <label class="field-label" for="csRoom" style="margin-top:0">ห้องเรียน</label>
          <select class="field" id="csRoom">
            ${ML_CLASSROOMS_UI.map(c => `<option value="${esc(c.classroom)}" ${c.classroom === selectedRoom ? 'selected' : ''}>${esc(c.classroom)} (${c.rosterSize} คน)</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="field-label" for="csGroups" style="margin-top:0">จำนวนกลุ่ม</label>
          <input class="field" id="csGroups" type="number" min="2" max="15" value="${defaultGroupsForRoom(selectedRoom)}" required>
        </div>
      </div>
      <div class="field-grid">
        <div>
          <label class="field-label" for="csLabel">ชื่อรอบกิจกรรม</label>
          <input class="field" id="csLabel" value="โมเมนต์ของแรง · ${esc(nowStampLabel())}" maxlength="80" required>
        </div>
        <div>
          <label class="field-label" for="csPredictA">ตำแหน่งตุ้ม 100g ข้อ 4 (cm)</label>
          <select class="field" id="csPredictA">
            <option value="">สุ่มคงที่ตามวัน/ห้อง (Asia/Bangkok)</option>
            <option value="40" selected>40 cm (เฉลยทฤษฎี 70 cm · ค่ามาตรฐานแผน)</option>
            <option value="35">35 cm (เฉลยทฤษฎี 80 cm)</option>
            <option value="45">45 cm (เฉลยทฤษฎี 60 cm)</option>
          </select>
        </div>
      </div>
      <p class="muted" style="font-size:12px;margin-top:8px">Precheck + Predict รวม ${mlLessonTime('PRE_OPEN')} · Postcheck + Exit Ticket รวม ${mlLessonTime('POST_OPEN')}<br>เริ่มจับเวลารายคนเมื่อเปิดโจทย์และส่งอัตโนมัติเมื่อหมดเวลา (เก็บเวลาส่งจริงทุกชิ้น)</p>
      <label style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:13px">
        <input type="checkbox" id="csRequirePin"> เปิดใช้รหัสเข้าคาบ (Room PIN 4 หลัก)
      </label>
      <div id="csPreviewDiagram" style="margin-top:10px;max-width:500px;margin-left:auto;margin-right:auto">${createPreviewSpec ? renderPredictDiagram(createPreviewSpec, { dark: mlIsDark(), revealPosCm: createPreviewSpec.expectedPosCm }) : ''}</div>
      <div class="btn-row" style="justify-content:flex-end;margin-top:12px">
        <button class="button" type="button" data-action="dismiss">ยกเลิก</button>
        <button class="button primary" type="submit" id="csSubmitBtn">${icon('plus')} เปิดรอบใหม่ทันที</button>
      </div>
    </form>
  `);

  const updatePreview = async () => {
    try {
      const aVal = $('#csPredictA').value;
      const res = await rpc('v2_previewPredict', { room: $('#csRoom').value, predictLeftPosCm: aVal === '' ? null : Number(aVal) });
      createPreviewSpec = res.predictSpec;
      const box = $('#csPreviewDiagram');
      if (box) box.innerHTML = renderPredictDiagram(createPreviewSpec, { dark: mlIsDark(), revealPosCm: createPreviewSpec.expectedPosCm });
    } catch {}
  };
  $('#csRoom').onchange = () => {
    const grpIn = $('#csGroups');
    if (grpIn) grpIn.value = String(defaultGroupsForRoom($('#csRoom').value));
    updatePreview();
  };
  $('#csPredictA').onchange = updatePreview;

  const createRequestId = uuid();
  $('#createSessionForm').onsubmit = async e => {
    e.preventDefault();
    const b = $('#csSubmitBtn');
    b.disabled = true;
    try {
      const aVal = $('#csPredictA').value;
      const created = await rpc('v2_createSession', {
        requestId: createRequestId,
        room: $('#csRoom').value,
        purpose: 'REAL',
        openAll: true,
        label: $('#csLabel').value.trim(),
        groupCount: Number($('#csGroups').value),
        preDurationMs: ML_LESSON_MINUTES.PRE_OPEN * 60000,
        postDurationMs: ML_LESSON_MINUTES.POST_OPEN * 60000,
        predictLeftPosCm: aVal === '' ? null : Number(aVal),
        requirePin: $('#csRequirePin').checked,
        splitPredictGate: false
      });
      selectedSessionId = created.sessionId;
      teacherTab = ML_PHASE_META[created.phase]?.tab || 'overview';
      lastSyncedPhaseKey = `${created.sessionId}:${created.phase}`;
      simRightPosCm = created.predictSpec?.expectedPosCm || 70;
      dismiss();
      notify(`สร้างรอบ ${created.tabName} (${created.room}) เรียบร้อยแล้ว`);
      await refresh(true, { refreshSessions: true });
    } catch (err) {
      notify(err.message, true);
      b.disabled = false;
    }
  };
}

async function loadProjectorGroupImages(groupId, forceReload = false) {
  const sid = selectedSessionId || projection?.session?.sessionId || dashboard?.session?.sessionId || '';
  if (!sid || !groupId) return;
  const gid = String(groupId).toUpperCase();
  const dashGrp = dashboard?.groups?.find(g => g.groupId === gid);
  const fileIds = dashGrp?.pageMeta?.map(m => m?.fileId || null) || null;
  if (forceReload) invalidateGroupImageCache(sid, gid);
  projectorImages = { groupId: gid, page1: null, page2: null, loading: true, errors: [null, null] };
  render();
  const res = await fetchGroupTwoPages({ sessionId: sid, groupId: gid, asTeacher: true, fileIds, forceReload });
  if (projectorImages.groupId === gid) {
    projectorImages = {
      groupId: gid,
      page1: res.page1,
      page2: res.page2,
      loading: false,
      errors: res.errors || [null, null]
    };
    render();
  }
}

async function openSplitFullscreenForGroup(gid, setPresenter = false) {
  if (!selectedSessionId || !gid) return;
  const cleanGid = String(gid).toUpperCase();
  const archived = isCurrentSessionArchived();
  projectorSplitFull = true;
  projectorSplitGroupId = cleanGid;
  projectorLocalView.mode = 'GROUP';
  if (archived && projectorLocalView.maskHeader === null) projectorLocalView.maskHeader = true;
  wsZoomState = null;
  view = 'projector';
  location.hash = 'projector';
  render();

  if (archived) {
    try {
      await Promise.all([
        loadProjectorGroupImages(cleanGid),
        projection?.session?.sessionId === selectedSessionId ? Promise.resolve() : refresh(true)
      ]);
    } catch (err) {
      notify(err.message, true);
    }
    return;
  }

  const patch = { sessionId: selectedSessionId, projectorMode: 'GROUP', projectorGroupId: cleanGid, projectorMaskHeader: true };
  if (setPresenter) patch.presenterGroupId = cleanGid;
  try {
    await Promise.all([
      loadProjectorGroupImages(cleanGid),
      rpc('v2_updateConfig', patch).then(() => refresh(true))
    ]);
    schedulePoll();
  } catch (err) {
    notify(err.message, true);
  }
}

async function openTeacherGroupImageModal(gid, forceReload = false) {
  const cleanGid = String(gid).toUpperCase();
  const sid = selectedSessionId || dashboard?.session?.sessionId || '';
  const grp = dashboard?.groups?.find(g => g.groupId === cleanGid);
  const fileIds = grp?.pageMeta?.map(m => m?.fileId || null) || null;
  if (forceReload) invalidateGroupImageCache(sid, cleanGid);
  modal('ภาพใบงาน A · กลุ่ม ' + esc(cleanGid), imgLoadingHtml(`กำลังโหลดภาพใบงาน กลุ่ม ${cleanGid} (หน้า 1 และ 2) จาก Google Drive...`));
  const res = await fetchGroupTwoPages({ sessionId: sid, groupId: cleanGid, asTeacher: true, fileIds, forceReload });
  const urls = [res.page1, res.page2];
  const errs = res.errors || [null, null];
  teacherModalImages = { groupId: cleanGid, urls, errors: errs };

  const s = dashboard?.session;
  const freshGrp = dashboard?.groups?.find(g => g.groupId === cleanGid) || grp;
  const canTeacherManage = Boolean(s && !s.isArchived && freshGrp);
  const isLocked = Boolean(freshGrp && (freshGrp.uploadStatus === 'FINALIZED' || freshGrp.uploadStatus === 'PAPER_FALLBACK'));
  const hasAny = Boolean(urls[0] || urls[1]);
  const bothReady = Boolean(urls[0] && urls[1]);

  let noticeHtml = '';
  if (canTeacherManage) {
    noticeHtml = `<div class="inline-notice ${isLocked ? '' : 'warning'}" style="margin-bottom:12px">แตะที่ภาพหรือกด <strong>🔍 ซูม</strong> เพื่อขยาย 100%–250% · หรือกดปุ่ม <strong>แสดง 2 ใบงานเต็มจอ (ซ้าย–ขวา)</strong> ด้านล่าง · ครูสามารถกด <strong>ลบภาพหน้า 1 หรือหน้า 2 ได้ทันที</strong> เพื่อให้นักเรียนส่งใหม่เฉพาะหน้านั้น</div>`;
  }

  const slotsHtml = `<div class="upload-grid">${urls.map((u, i) => {
    const pg = i + 1;
    const err = errs[i];
    return `<div class="upload-slot ${u ? 'uploaded' : ''}">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
        <strong>หน้า ${pg}</strong>
        <div style="display:flex;gap:6px;align-items:center">
          ${u ? `<button type="button" class="tiny" data-teacher-modal-zoom="${pg}">🔍 ซูมหน้า ${pg}</button>` : ''}
          <span class="pill ${u ? 'done' : err ? 'warn' : 'locked'}">${u ? 'มีภาพ' : err ? 'โหลดไม่สำเร็จ' : 'ไม่มีภาพ'}</span>
        </div>
      </div>
      <div class="upload-preview-wrap">
        ${u
          ? `<img src="${u}" alt="ใบงานหน้า ${pg}" data-teacher-modal-zoom="${pg}" title="แตะเพื่อซูมขยาย" style="cursor:zoom-in">`
          : err
            ? `<div class="img-error-box"><strong style="font-size:0.85rem">โหลดภาพหน้า ${pg} ไม่สำเร็จ</strong><p class="muted" style="font-size:0.78rem;margin:4px 0 8px">${esc(err)}</p><button type="button" class="button" data-retry-teacher-modal="${esc(cleanGid)}">${icon('refresh')} ลองโหลดใหม่</button></div>`
            : '<span class="muted">ไม่มีภาพ</span>'}
      </div>
      ${canTeacherManage ? `
        <div class="upload-actions-row">
          <label class="button" style="cursor:pointer">${icon('camera')} เปลี่ยนภาพหน้า ${pg} (ครู)<input type="file" accept="${ML_ACCEPT_IMAGE}" data-teacher-upload-group="${esc(cleanGid)}" data-teacher-upload-page="${pg}" style="display:none"></label>
          ${u ? `<button type="button" class="button danger" data-teacher-delete-group="${esc(cleanGid)}" data-teacher-delete-page="${pg}">${icon('trash')} ลบภาพหน้า ${pg}</button>` : ''}
        </div>
      ` : ''}
    </div>`;
  }).join('')}</div>`;

  let footerButtons = btn('ปิด', 'dismiss');
  if (hasAny) {
    footerButtons = `<button class="button primary" data-modal-open-split="${esc(cleanGid)}">${icon('screen')} แสดง 2 ใบงานเต็มจอ (ซ้าย–ขวา)</button>${footerButtons}`;
  }
  if (canTeacherManage && isLocked) {
    footerButtons = `<button class="button" data-teacher-reopen-modal="${esc(cleanGid)}">${icon('unlock')} ปลดล็อกให้แก้ไขภาพ</button>${footerButtons}`;
  } else if (canTeacherManage && !isLocked && bothReady) {
    footerButtons = `<button class="button lime" data-teacher-finalize-modal="${esc(cleanGid)}">${icon('check')} ยืนยันส่ง (ล็อกภาพ)</button>${footerButtons}`;
  }

  modal('ภาพใบงาน A · กลุ่ม ' + esc(cleanGid), noticeHtml + slotsHtml, footerButtons);
}

function openTeacherEditGroupModal(gid) {
  if (!dashboard) return;
  const grp = dashboard.groups.find(g => g.groupId === gid);
  if (!grp) return;
  const memberSet = new Set(grp.memberIds || []);
  const otherGroupByStudent = {};
  dashboard.groups.forEach(g => {
    if (g.groupId === gid) return;
    (g.memberIds || []).forEach(sid => { otherGroupByStudent[sid] = g.groupId; });
  });
  modal(`แก้ไขสมาชิกกลุ่ม ${esc(gid)} (ครูผู้สอน)`, `
    <p class="muted" style="font-size:13px;margin-bottom:10px">ติ๊กเลือกนักเรียนที่อยู่ในกลุ่ม <strong>${esc(gid)}</strong> (หากนักเรียนเดิมอยู่กลุ่มอื่นที่ยังไม่ล็อก ระบบจะย้ายมาให้โดยอัตโนมัติ)</p>
    <form id="teacherEditGroupForm">
      <div class="teacher-member-picker">
        ${dashboard.students.map(st => {
          const inThis = memberSet.has(st.studentId);
          const inOther = otherGroupByStudent[st.studentId];
          return `<label class="member-pick-row ${inThis ? 'selected' : ''}">
            <input type="checkbox" name="grpMem" value="${esc(st.studentId)}" ${inThis ? 'checked' : ''}>
            <span><strong>${String(st.rosterNo).padStart(2, '0')}</strong> ${esc(st.displayFirst)} ${esc(st.displayLast)} <small class="muted">(${esc(st.studentId)})</small></span>
            ${inOther ? `<span class="pill locked" style="margin-left:auto">อยู่ ${esc(inOther)}</span>` : ''}
          </label>`;
        }).join('')}
      </div>
      <div class="btn-row" style="justify-content:space-between;margin-top:14px">
        <button class="button danger" type="button" id="clearGroupMembersBtn">ล้างสมาชิก & รีเซ็ตกลุ่ม</button>
        <div style="display:flex;gap:8px">
          <button class="button" type="button" data-action="dismiss">ยกเลิก</button>
          <button class="button primary" type="submit" id="saveTeacherGroupBtn">${icon('check')} บันทึกสมาชิกกลุ่ม ${esc(gid)}</button>
        </div>
      </div>
    </form>
  `);
  $('#clearGroupMembersBtn').onclick = async () => {
    try {
      await rpc('v2_teacherUpdateGroup', { sessionId: selectedSessionId, groupId: gid, clearMembers: true, resetGroup: true });
      dismiss();
      notify(`ล้างสมาชิกและรีเซ็ตข้อมูลกลุ่ม ${gid} เรียบร้อยแล้ว`);
      await refresh(true);
    } catch (err) { notify(err.message, true); }
  };
  $('#teacherEditGroupForm').onsubmit = async ev => {
    ev.preventDefault();
    const b = $('#saveTeacherGroupBtn');
    b.disabled = true;
    const ids = Array.from(document.querySelectorAll('input[name="grpMem"]:checked')).map(el => el.value);
    try {
      if (!ids.length) {
        await rpc('v2_teacherUpdateGroup', { sessionId: selectedSessionId, groupId: gid, clearMembers: true });
      } else {
        const rep = ids.includes(grp.representativeStudentId) ? grp.representativeStudentId : ids[0];
        await rpc('v2_teacherUpdateGroup', { sessionId: selectedSessionId, groupId: gid, memberIds: ids, representativeStudentId: rep });
      }
      dismiss();
      notify(`อัปเดตรายชื่อสมาชิกกลุ่ม ${gid} เรียบร้อยแล้ว`);
      await refresh(true);
    } catch (err) {
      notify(err.message, true);
      b.disabled = false;
    }
  };
}

function applySessionLocally(updated) {
  if (!updated || !updated.sessionId) return;
  if (dashboard && dashboard.session?.sessionId === updated.sessionId) {
    dashboard.session = { ...dashboard.session, ...updated };
    dashboard.canRevealPreAnswers = !['PREP', 'PRE_OPEN'].includes(updated.phase);
    dashboard.canRevealPostAnswers = ['OPEN_ALL', 'POST_CLOSED', 'ARCHIVED'].includes(updated.phase);
    if (dashboard.counts && updated.presentCount !== undefined) {
      dashboard.counts.presentCount = updated.presentCount;
    }
    if (dashboard.starHighlights && updated.presenterGroupId !== undefined) {
      dashboard.starHighlights.presenterGroupId = updated.presenterGroupId;
      dashboard.starHighlights.effectivePresenterGroupId = updated.presenterGroupId || (dashboard.starHighlights.topGroupIds?.length === 1 ? dashboard.starHighlights.topGroupIds[0] : null);
    }
  }
  if (projection && projection.session?.sessionId === updated.sessionId) {
    projection.session = { ...projection.session, ...updated };
    if (projection.starHighlights && updated.presenterGroupId !== undefined) {
      projection.starHighlights.presenterGroupId = updated.presenterGroupId;
      projection.starHighlights.effectivePresenterGroupId = updated.presenterGroupId || (projection.starHighlights.topGroupIds?.length === 1 ? projection.starHighlights.topGroupIds[0] : null);
    }
  }
  if (sessionsMeta?.sessions) {
    sessionsMeta.sessions = sessionsMeta.sessions.map(item =>
      item.sessionId === updated.sessionId
        ? { ...item, phase: updated.phase, isArchived: Boolean(updated.isArchived), isActive: !updated.isArchived && item.isActive }
        : item
    );
  }
  render();
}

async function executePhaseChange(target, forceJump = false) {
  if (!selectedSessionId || !target || phaseChangeBusy) return;
  phaseChangeBusy = true;
  dismiss(); // Close any confirm dialog immediately (0ms!) so top progress bar is 100% visible!
  const shortName = ML_PHASE_META[target]?.short || target;
  try {
    const updated = await rpc('v2_setPhase', {
      sessionId: selectedSessionId,
      phase: target,
      forceJump: Boolean(forceJump),
      startTimer: false
    }, 'api', { label: `กำลังเปลี่ยนไปยัง “${shortName}”...` });
    const recTab = ML_PHASE_META[target]?.tab;
    if (recTab) teacherTab = recTab;
    lastSyncedPhaseKey = `${selectedSessionId}:${target}`;
    applySessionLocally(updated);
    notify(`เปลี่ยนสถานะเป็น “${shortName}” เรียบร้อยแล้ว`);
    // Sync fresh counts/outcomes silently in background WITHOUT blocking the teacher!
    if (['PRE_CLOSED', 'PEER_REVIEW', 'GROUP_DISCUSS', 'POST_CLOSED', 'ARCHIVED'].includes(target)) {
      refresh(false, { refreshSessions: target === 'ARCHIVED' });
    }
  } catch (err) {
    notify(err.message, true);
  } finally {
    phaseChangeBusy = false;
  }
}

async function refresh(force = false, opts = {}) {
  if (polling) {
    if (!force) return;
    refreshQueued = true;
    if (activeRefreshPromise) {
      try { await activeRefreshPromise; } catch {}
    }
    if (!polling) return refresh(true, opts);
    return;
  }
  polling = true;
  const silentOpt = { silent: !force };
  activeRefreshPromise = (async () => {
    try {
      if (view === 'teacher') {
        const needSessions = Boolean(opts.refreshSessions || !sessionsMeta || !selectedSessionId || teacherTab === 'roster');
        if (needSessions && selectedSessionId) {
          const [metaRes, dashRes] = await Promise.all([
            rpc('v2_listSessions', {}, 'api', silentOpt),
            rpc('v2_dashboard', { sessionId: selectedSessionId }, 'api', silentOpt)
          ]);
          sessionsMeta = metaRes;
          dashboard = dashRes;
        } else if (needSessions) {
          sessionsMeta = await rpc('v2_listSessions', {}, 'api', silentOpt);
          if (!selectedSessionId && sessionsMeta.activeSessionId) selectedSessionId = sessionsMeta.activeSessionId;
          else if (!selectedSessionId && sessionsMeta.sessions.length) selectedSessionId = sessionsMeta.sessions[0].sessionId;
          dashboard = selectedSessionId ? await rpc('v2_dashboard', { sessionId: selectedSessionId }, 'api', silentOpt) : null;
        } else if (selectedSessionId) {
          dashboard = await rpc('v2_dashboard', { sessionId: selectedSessionId }, 'api', silentOpt);
        } else {
          dashboard = null;
        }
        if (dashboard) {
          const pKey = `${dashboard.session.sessionId}:${dashboard.session.phase}`;
          if (!dashboard.session.isArchived && pKey !== lastSyncedPhaseKey) {
            lastSyncedPhaseKey = pKey;
            const recTab = ML_PHASE_META[dashboard.session.phase]?.tab;
            if (recTab && teacherTab !== 'roster') teacherTab = recTab;
          }
          if (force && dashboard.session?.predictSpec?.expectedPosCm) {
            simRightPosCm = dashboard.session.predictSpec.expectedPosCm;
          }
        }
        online = true;
        render();
      } else if (view === 'projector') {
        projection = await rpc('v2_projection', { sessionId: selectedSessionId }, 'api', silentOpt);
        if (force && projection.predictExpectedPosCm != null) {
          simRightPosCm = projection.predictExpectedPosCm;
        }
        online = true;
        render();
        const targetGid = projectorSplitGroupId || projection.selectedGroup?.groupId || '';
        if (projection.session.projectorMode === 'GROUP' && targetGid && projectorImages.groupId !== targetGid && !projectorImages.loading) {
          loadProjectorGroupImages(targetGid);
        }
      } else {
        const screen = view;
        const roomName = selectedRoom;
        // One request per poll. While waiting or on room hub, poll ONLY the cached
        // shared room status until the phase changes. While working, snapshot includes phase.
        const known = activeSessionForRoom(roomName);
        const working = studentClaim && known?.sessionId === studentClaim.sessionId && ['pre', 'group', 'post'].includes(screen);
        const snapPhase = studentSnap?.session?.phase;
        const myGrp = studentSnap?.group?.myGroup;
        const groupIdle = screen === 'group' && Boolean(myGrp) && (
          (snapPhase === 'PEER_REVIEW' && Boolean(studentSnap?.group?.mySubmittedReview) && !studentSnap?.group?.optionalExtraReviews) ||
          (snapPhase === 'GROUP_DISCUSS' && Boolean(studentSnap?.group?.receivedFeedback?.length))
        );
        const waiting = (screen === 'pre' && snapPhase === 'PREP') ||
          (screen === 'post' && snapPhase === 'B_PRACTICE') ||
          groupIdle;
        const roomHubPoll = screen === 'room' && !force && Boolean(studentSnap) && studentSnap?.session?.sessionId === known?.sessionId;
        if (!working || (!force && waiting) || roomHubPoll) {
          roomsData = await rpc('v2_roomsStatus', {}, 'api', silentOpt);
          if (screen !== view || roomName !== selectedRoom) return;
        }
        online = true;
        const active = activeSessionForRoom(roomName);
        if (active && studentClaim?.sessionId !== active.sessionId) {
          studentClaim = loadClaimForSession(active.sessionId);
          studentSnap = null;
          if (studentClaim) loadDrafts();
        }
        const extraChanged = Boolean(active?.optionalExtraReviews) !== Boolean(studentSnap?.session?.optionalExtraReviews);
        if (!force && (waiting || roomHubPoll) && !extraChanged && active?.sessionId === studentSnap?.session?.sessionId && active?.phase === snapPhase) return;
        // Stagger 39 waiting students when teacher opens PRE_OPEN/POST_OPEN so they stay below GAS's 30-concurrent cap.
        if (!force && waiting && ['PRE_OPEN', 'POST_OPEN'].includes(active?.phase) && active?.phase !== snapPhase) {
          await new Promise(r => setTimeout(r, Math.floor(Math.random() * 1800)));
          if (screen !== view || roomName !== selectedRoom) return;
        }
        if (studentClaim && active?.sessionId === studentClaim.sessionId && ['room', 'pre', 'group', 'post'].includes(screen)) {
          const claim = studentClaim;
          const preReceipt = studentSnap?.preReceipt;
          const postReceipt = studentSnap?.postReceipt;
          const menu = screen === 'post' && postIdentityConfirmedFor !== claim.sessionId + ':' + claim.studentId ? 'identity' : screen;
          try {
            const snap = await rpc('v2_studentSnapshot', {
              ...quizCredentials(claim), menu
            }, 'api', silentOpt);
            if (screen !== view || claim !== studentClaim || roomName !== selectedRoom) return;
            if ((!preReceipt && studentSnap?.preReceipt && !snap.preReceipt) ||
                (!postReceipt && studentSnap?.postReceipt && !snap.postReceipt)) return;
            applyStudentSnapshot(snap);
          } catch (err) {
            if (screen !== view || claim !== studentClaim) return;
            if (['CLAIM_INVALID', 'CLAIM_EXPIRED', 'SESSION_CHANGED'].includes(err.code)) {
              clearStudentLogin();
              notify(err.message, true);
              view = 'room';
            } else throw err;
          }
        }
        // Avoid disruptive re-renders while student is typing inside quiz/group forms!
        const stamp = JSON.stringify([
          view, selectedRoom, roomsData?.activeSession?.sessionId, roomsData?.activeSession?.phase,
          studentSnap?.session?.phase, studentSnap?.preReceipt?.receipt, studentSnap?.postReceipt?.receipt,
          studentSnap?.preQuiz?.attemptId, studentSnap?.postQuiz?.attemptId,
          studentSnap?.preQuiz?.predictUnlocked, studentSnap?.group?.myGroup?.uploadStatus,
          studentSnap?.group?.myGroup?.pagesUploaded, studentSnap?.group?.myGroup?.pageMeta?.map(m => m?.fileId || ''),
          studentSnap?.group?.myGroup?.canEditUpload, studentSnap?.group?.myGroup?.teacherDeletedPage, studentSnap?.group?.assignedPeer?.uploadStatus,
          studentSnap?.group?.assignedPeer?.updatedAt, studentSnap?.group?.mySubmittedReviews?.length,
          studentSnap?.group?.allPeerGroups?.map(g => `${g.groupId}:${g.uploadStatus}:${g.myReview?.receipt || ''}`).join(','),
          studentSnap?.group?.optionalExtraReviews, studentSnap?.group?.receivedFeedback?.length
        ]);
        if (force || stamp !== lastRenderedStamp) {
          lastRenderedStamp = stamp;
          render();
        }
      }
    } catch (err) {
      online = false;
      if (err.code === 'TEACHER_EXPIRED' && (view === 'teacher' || view === 'projector')) {
        teacherToken = '';
        try { sessionStorage.removeItem('ml-v2-teacher-token'); } catch {}
        view = 'rooms';
        dashboard = null;
        projection = null;
        render();
        openTeacherLogin();
      } else if (force) {
        notify(err.message, true);
      }
    } finally {
      polling = false;
      activeRefreshPromise = null;
      if (refreshQueued) { refreshQueued = false; refresh(true); }
    }
  })();
  return activeRefreshPromise;
}

function schedulePoll() {
  clearTimeout(pollTimer);
  if (document.hidden || !HAS_BACKEND) return;
  if (view === 'demo') return;
  // Stop polling after student receives receipt on pre/post screen!
  if (view === 'pre' && studentSnap?.preReceipt) return;
  if (view === 'post' && studentSnap?.postReceipt) return;
  if (view === 'identify') return;
  // Teacher dashboard uses manual refresh by default, or optional 12s poll ONLY on active session
  if (view === 'teacher') {
    if (!teacherAutoPoll || dashboard?.session?.isArchived) return;
    pollTimer = setTimeout(async () => { await refresh(false); schedulePoll(); }, 12000 + Math.random() * 2000);
    return;
  }
  const waitingForQuiz = (view === 'pre' && studentSnap?.session?.phase === 'PREP')
    || (view === 'post' && studentSnap?.session?.phase === 'B_PRACTICE');
  const baseMs = waitingForQuiz ? 7500
    : (view === 'pre' && studentSnap?.preQuiz && !studentSnap.preQuiz.predictUnlocked) ? 12000
    : ['pre', 'post'].includes(view) ? 45000
    : view === 'projector' ? 11000
    : view === 'rooms' ? 22000
    : view === 'group' ? 16000
    : 14000;
  const jitterMs = ['pre', 'post'].includes(view) && !waitingForQuiz ? 6000 : 3500;
  pollTimer = setTimeout(async () => { await refresh(false); schedulePoll(); }, baseMs + Math.random() * jitterMs);
}

// ============================================================================
// GLOBAL DELEGATED EVENT LISTENERS
// ============================================================================

document.addEventListener('click', async e => {
  // Theme controls (Light pure-white vs Night pure-black)
  const themePickBtn = e.target.closest('[data-theme-pick]');
  if (themePickBtn) {
    currentTheme = mlApplyTheme(themePickBtn.dataset.themePick);
    if (drawerOpen) renderDrawer();
    render();
    notify(currentTheme === 'dark' ? 'สลับเป็นโหมดกลางคืน (พื้นหลังดำ) แล้ว' : 'สลับเป็นโหมดสว่าง (พื้นหลังขาว) แล้ว');
    return;
  }

  // Font size controls (available everywhere!)
  const fontStepBtn = e.target.closest('[data-font-step]');
  if (fontStepBtn) {
    currentFontIdx = Math.max(0, Math.min(ML_FONT_PRESETS.length - 1, currentFontIdx + Number(fontStepBtn.dataset.fontStep)));
    const p = mlApplyFontIndex(currentFontIdx);
    if (drawerOpen) renderDrawer();
    notify(`ปรับขนาดตัวอักษรเป็น "${p.label}" แล้ว`);
    return;
  }
  const fontPresetBtn = e.target.closest('[data-font-preset]');
  if (fontPresetBtn) {
    currentFontIdx = Number(fontPresetBtn.dataset.fontPreset);
    const p = mlApplyFontIndex(currentFontIdx);
    renderDrawer();
    notify(`ปรับขนาดตัวอักษรเป็น "${p.label}" แล้ว`);
    return;
  }

  // Hamburger drawer navigation items
  const drawerGo = e.target.closest('[data-drawer-go]');
  if (drawerGo) {
    const dest = drawerGo.dataset.drawerGo;
    setDrawer(false);
    if (dest === 'demo') { clearTimeout(pollTimer); loadDemoState(); view = 'demo'; location.hash = 'demo'; render(); }
    else if (dest === 'room') { view = 'room'; location.hash = 'room'; await refresh(true); schedulePoll(); }
    else { view = 'rooms'; location.hash = 'rooms'; await refresh(true); schedulePoll(); }
    return;
  }
  const drawerRoom = e.target.closest('[data-drawer-room]');
  if (drawerRoom) {
    selectedRoom = drawerRoom.dataset.drawerRoom;
    mlStoreSet('ml-v2-room', selectedRoom);
    setDrawer(false);
    view = 'room';
    location.hash = 'room';
    await refresh(true);
    schedulePoll();
    return;
  }
  if (e.target.closest('[data-drawer-refresh]')) { setDrawer(false); await refresh(true); return; }
  if (e.target.closest('[data-drawer-reset-demo]')) { setDrawer(false); resetDemoState(false); render(); return; }
  if (e.target.closest('[data-drawer-switch-student]')) {
    setDrawer(false);
    clearStudentLogin();
    view = 'room';
    render();
    return;
  }
  if (e.target.closest('[data-drawer-teacher]')) { setDrawer(false); openTeacherLogin(); return; }

  // Precision +/- 1cm simulator stepper buttons + quick demo presets (e.g. 65 cm tilt)
  const simStep = e.target.closest('[data-sim-step]');
  if (simStep) {
    simRightPosCm = Math.max(55, Math.min(95, simRightPosCm + Number(simStep.dataset.simStep)));
    render();
    return;
  }
  const simPreset = e.target.closest('[data-sim-preset]');
  if (simPreset) {
    simRightPosCm = Math.max(55, Math.min(95, Number(simPreset.dataset.simPreset)));
    render();
    return;
  }

  // Context-aware 1-click Projector shortcut
  const quickProjBtn = e.target.closest('[data-quick-projector]');
  if (quickProjBtn && selectedSessionId) {
    const mode = quickProjBtn.dataset.quickProjector;
    const gid = quickProjBtn.dataset.quickProjGroup || '';
    try {
      const patch = { sessionId: selectedSessionId, projectorMode: mode };
      if (mode === 'GROUP' && gid) {
        patch.projectorGroupId = gid;
        patch.projectorMaskHeader = true;
      }
      await rpc('v2_updateConfig', patch);
      projectorSplitFull = false;
      wsZoomState = null;
      view = 'projector';
      location.hash = 'projector';
      await refresh(true);
      if (mode === 'GROUP' && gid) await loadProjectorGroupImages(gid);
      schedulePoll();
    } catch (err) { notify(err.message, true); }
    return;
  }

  // Teacher selects presenter group from Star Highlights panel (1-call instant apply!)
  const setPresBtn = e.target.closest('[data-set-presenter]');
  if (setPresBtn && !setPresBtn.disabled && selectedSessionId) {
    const gid = setPresBtn.dataset.setPresenter;
    try {
      const updated = await rpc('v2_updateConfig', { sessionId: selectedSessionId, presenterGroupId: gid });
      applySessionLocally(updated);
      notify(`ตั้งกลุ่ม ${gid} เป็นตัวแทนพรีเซนต์หน้าห้องแล้ว`);
    } catch (err) { notify(err.message, true); }
    return;
  }

  // 1-click present winning group on Projector with privacy mask ON (instant optimistic fullscreen + parallel fetch!)
  const presGrpBtn = e.target.closest('[data-present-group]');
  if (presGrpBtn && selectedSessionId) {
    await openSplitFullscreenForGroup(presGrpBtn.dataset.presentGroup, true);
    return;
  }

  // 1-click Fullscreen 2-page Side-by-Side Viewer from Teacher 8-Team Aura Board
  const presSplitBtn = e.target.closest('[data-present-split]');
  if (presSplitBtn && selectedSessionId) {
    await openSplitFullscreenForGroup(presSplitBtn.dataset.presentSplit, false);
    return;
  }

  // 1-click Fullscreen 2-page Side-by-Side Viewer directly from Projector 8-Team Wall, Fullscreen Switcher, or Teacher Image Modal
  const openSplitBtn = e.target.closest('[data-open-split-group], [data-split-switch-group], [data-modal-open-split]');
  if (openSplitBtn && !openSplitBtn.disabled && selectedSessionId) {
    const gid = openSplitBtn.dataset.openSplitGroup || openSplitBtn.dataset.splitSwitchGroup || openSplitBtn.dataset.modalOpenSplit;
    if (openSplitBtn.dataset.modalOpenSplit) dismiss();
    await openSplitFullscreenForGroup(gid, false);
    return;
  }

  // Open Teacher Group Image Modal from 8-Team Board card or Retry button inside modal
  const boardViewImgBtn = e.target.closest('[data-board-view-img], [data-retry-teacher-modal]');
  if (boardViewImgBtn) {
    const gid = boardViewImgBtn.dataset.boardViewImg || boardViewImgBtn.dataset.retryTeacherModal;
    await openTeacherGroupImageModal(gid, Boolean(boardViewImgBtn.dataset.retryTeacherModal));
    return;
  }

  // Zoom image directly inside Teacher Group Image Modal
  const teacherModalZoomBtn = e.target.closest('[data-teacher-modal-zoom]');
  if (teacherModalZoomBtn) {
    const pg = Number(teacherModalZoomBtn.dataset.teacherModalZoom);
    const src = teacherModalImages.urls?.[pg - 1];
    if (src) openZoomModal(`ใบงาน A · กลุ่ม ${esc(teacherModalImages.groupId)} · หน้า ${pg}`, src);
    return;
  }

  // Projector interactive worksheet zoom (opens zoomed high-res viewer for Page 1 or Page 2)
  const projZoomBtn = e.target.closest('[data-proj-zoom-page]');
  if (projZoomBtn) {
    const pg = Number(projZoomBtn.dataset.projZoomPage);
    const src = projectorImages['page' + pg];
    const gid = projectorImages.groupId || projectorSplitGroupId || projection?.selectedGroup?.groupId || '';
    if (src) {
      wsZoomState = {
        title: `ใบงาน A · กลุ่ม ${gid} · หน้า ${pg}`,
        src,
        scale: 1.5,
        maskHeader: Boolean((projection || dashboard)?.session?.projectorMaskHeader !== false)
      };
      render();
    }
    return;
  }
  const wsZoomScaleBtn = e.target.closest('[data-ws-zoom-scale]');
  if (wsZoomScaleBtn && wsZoomState) {
    wsZoomState.scale = Math.max(1, Math.min(2.5, Number(wsZoomScaleBtn.dataset.wsZoomScale) || 1));
    render();
    return;
  }
  const wsZoomStepBtn = e.target.closest('[data-ws-zoom-step]');
  if (wsZoomStepBtn && wsZoomState) {
    const next = Math.round((wsZoomState.scale + Number(wsZoomStepBtn.dataset.wsZoomStep)) * 100) / 100;
    wsZoomState.scale = Math.max(1, Math.min(2.5, next));
    render();
    return;
  }

  // Student / Teacher interactive modal zoom controls (100% - 250%)
  const modalZoomScaleBtn = e.target.closest('[data-modal-zoom-scale], [data-modal-zoom-step]');
  if (modalZoomScaleBtn) {
    const frame = $('#modalZoomFrame');
    if (frame) {
      let sc = Number(frame.dataset.scale || 1);
      if (modalZoomScaleBtn.dataset.modalZoomScale) sc = Number(modalZoomScaleBtn.dataset.modalZoomScale);
      else sc = Math.round((sc + Number(modalZoomScaleBtn.dataset.modalZoomStep)) * 100) / 100;
      sc = Math.max(1, Math.min(2.5, sc));
      frame.dataset.scale = String(sc);
      frame.style.width = `${Math.round(sc * 100)}%`;
      const lbl = $('#modalZoomLabel');
      if (lbl) lbl.textContent = `${Math.round(sc * 100)}%`;
      document.querySelectorAll('[data-modal-zoom-scale]').forEach(b => {
        b.classList.toggle('active', Math.abs(Number(b.dataset.modalZoomScale) - sc) < 0.05);
      });
    }
    return;
  }

  // Teacher edit group members modal (wires v2_teacherUpdateGroup!)
  const editGrpMemBtn = e.target.closest('[data-edit-group-members]');
  if (editGrpMemBtn) {
    openTeacherEditGroupModal(editGrpMemBtn.dataset.editGroupMembers);
    return;
  }

  const gallerySplitBtn = e.target.closest('[data-gallery-split]');
  if (gallerySplitBtn && studentClaim) {
    const gid = String(gallerySplitBtn.dataset.gallerySplit || '').toUpperCase();
    groupUi.peerSplitOpen = true;
    groupUi.peerSplitGroupId = gid;
    groupUi.peerSplitScale = 1;
    wsZoomState = null;
    render();
    loadGalleryPeerImages(gid, false, false);
    return;
  }
  const galleryPreviewBtn = e.target.closest('[data-gallery-preview]');
  if (galleryPreviewBtn && studentClaim) {
    const gid = String(galleryPreviewBtn.dataset.galleryPreview || '').toUpperCase();
    loadGalleryPeerImages(gid, false, true);
    return;
  }
  const galleryZoomBtn = e.target.closest('[data-gallery-zoom]');
  if (galleryZoomBtn) {
    const gid = String(galleryZoomBtn.dataset.galleryZoom || '').toUpperCase();
    const pg = Number(galleryZoomBtn.dataset.galleryZoomPage || 1);
    const src = groupUi.galleryImages[gid]?.urls?.[pg - 1];
    if (src) openZoomModal(`ผลงานกลุ่ม ${esc(gid)} · หน้า ${pg}`, src);
    return;
  }
  const galleryStarBtn = e.target.closest('[data-gallery-star-group]');
  if (galleryStarBtn) {
    const gid = String(galleryStarBtn.dataset.galleryStarGroup || '').toUpperCase();
    const st = Number(galleryStarBtn.dataset.galleryStars);
    groupUi.galleryDrafts[gid] ||= { stars: 0, comment: '', pending: null, submitting: false };
    groupUi.galleryDrafts[gid].stars = st;
    const row = galleryStarBtn.closest('.gallery-star-row');
    if (row) {
      row.querySelectorAll('[data-gallery-stars]').forEach(btnEl => {
        btnEl.classList.toggle('active', Number(btnEl.dataset.galleryStars) === st);
      });
    }
    return;
  }

  // Student optional extra peer review controls (auto-loads images using cache!)
  const pickExtraPeer = e.target.closest('[data-pick-extra-peer]');
  if (pickExtraPeer) {
    const gid = pickExtraPeer.dataset.pickExtraPeer;
    groupUi.extraTargetGroupId = gid;
    groupUi.extraPeerImages = [null, null];
    groupUi.extraPeerImagesLoadedFor = '';
    groupUi.extraPeerImagesErrors = [null, null];
    groupUi.extraReviewStars = 0;
    groupUi.extraReviewComment = '';
    groupUi.pendingExtraReview = null;
    const extraTarget = (studentSnap?.group?.extraReviewTargets || []).find(t => t.groupId === gid);
    render();
    if (extraTarget && (extraTarget.hasPage1 || extraTarget.hasPage2)) {
      loadStudentPeerImages(gid, true, false);
    }
    return;
  }
  const peerSplitScaleBtn = e.target.closest('[data-peer-split-scale]');
  if (peerSplitScaleBtn && groupUi.peerSplitOpen) {
    groupUi.peerSplitScale = Math.max(1, Math.min(2.5, Number(peerSplitScaleBtn.dataset.peerSplitScale) || 1));
    render();
    return;
  }
  const peerSplitStepBtn = e.target.closest('[data-peer-split-step]');
  if (peerSplitStepBtn && groupUi.peerSplitOpen) {
    const next = Math.round(((Number(groupUi.peerSplitScale) || 1) + Number(peerSplitStepBtn.dataset.peerSplitStep)) * 100) / 100;
    groupUi.peerSplitScale = Math.max(1, Math.min(2.5, next));
    render();
    return;
  }
  const peerSplitSwitchBtn = e.target.closest('[data-peer-split-switch]');
  if (peerSplitSwitchBtn && groupUi.peerSplitOpen) {
    const gid = String(peerSplitSwitchBtn.dataset.peerSplitSwitch || '').toUpperCase();
    const hasGallery = Array.isArray(studentSnap?.group?.allPeerGroups) && studentSnap.group.allPeerGroups.length > 0;
    const assignedGid = studentSnap?.group?.assignedPeer?.targetGroupId || '';
    groupUi.peerSplitGroupId = gid;
    groupUi.peerSplitScale = 1;
    wsZoomState = null;
    if (hasGallery) {
      render();
      loadGalleryPeerImages(gid, false, false);
    } else {
      const isAssigned = gid === assignedGid;
      if (!isAssigned) {
        groupUi.extraTargetGroupId = gid;
        groupUi.extraPeerImages = [null, null];
        groupUi.extraPeerImagesLoadedFor = '';
      }
      render();
      loadStudentPeerImages(gid, !isAssigned, false);
    }
    return;
  }
  const peerSplitZoomBtn = e.target.closest('[data-peer-split-zoom]');
  if (peerSplitZoomBtn && groupUi.peerSplitOpen) {
    const pg = Number(peerSplitZoomBtn.dataset.peerSplitZoom);
    const splitGid = String(groupUi.peerSplitGroupId || studentSnap?.group?.assignedPeer?.targetGroupId || '').toUpperCase();
    const isAssigned = splitGid === (studentSnap?.group?.assignedPeer?.targetGroupId || '');
    const src = groupUi.galleryImages[splitGid]?.urls?.[pg - 1] || (isAssigned ? groupUi.peerImages[pg - 1] : groupUi.extraPeerImages[pg - 1]);
    if (src) {
      wsZoomState = {
        title: `ผลงานกลุ่ม ${splitGid} · ใบงาน A หน้า ${pg}`,
        src,
        scale: 1.5,
        maskHeader: false
      };
      render();
    }
    return;
  }
  const pickExtraStar = e.target.closest('[data-pick-extra-stars]');
  if (pickExtraStar) {
    groupUi.extraReviewStars = Number(pickExtraStar.dataset.pickExtraStars);
    render();
    return;
  }
  const zoomExtraPeer = e.target.closest('[data-zoom-extra-peer]');
  if (zoomExtraPeer) {
    const pg = Number(zoomExtraPeer.dataset.zoomExtraPeer);
    const src = groupUi.extraPeerImages[pg - 1];
    if (src) openZoomModal(`ผลงานกลุ่ม ${esc(groupUi.extraTargetGroupId)} · หน้า ${pg}`, src);
    return;
  }

  // Full-size interactive image zoom modal (inspect photo clarity & zoom handwriting)
  const zoomOwnBtn = e.target.closest('[data-zoom-preview]');
  if (zoomOwnBtn) {
    const pg = Number(zoomOwnBtn.dataset.zoomPreview);
    const src = groupUi.stagedPreviews[pg - 1];
    if (src) openZoomModal(`ตรวจสอบความชัด · ใบงาน A หน้า ${pg}`, src);
    return;
  }
  const zoomPeerBtn = e.target.closest('[data-zoom-peer]');
  if (zoomPeerBtn) {
    const pg = Number(zoomPeerBtn.dataset.zoomPeer);
    const src = groupUi.peerImages[pg - 1];
    if (src) openZoomModal(`ผลงานกลุ่มเพื่อน · หน้า ${pg}`, src);
    return;
  }
  const zoomSrcEl = e.target.closest('[data-zoom-src]');
  if (zoomSrcEl) {
    const key = String(zoomSrcEl.dataset.zoomSrc || '');
    if (key.startsWith('demo:') && typeof demoState !== 'undefined') {
      const pg = Number(key.split(':')[1]);
      const src = demoState?.group?.pages?.[pg - 1];
      if (src) openZoomModal(`ตรวจสอบความชัด (DEMO) · หน้า ${pg}`, src);
    }
    return;
  }

  const loadOwnPageBtn = e.target.closest('[data-load-own-page]');
  if (loadOwnPageBtn && studentClaim && studentSnap?.group?.myGroup) {
    const page = Number(loadOwnPageBtn.dataset.loadOwnPage);
    loadOwnPageBtn.disabled = true;
    try {
      const fetched = await rpc('v2_getGroupImage', {
        sessionId: studentClaim.sessionId,
        studentId: studentClaim.studentId,
        claimToken: studentClaim.claimToken,
        groupId: studentSnap.group.myGroup.groupId,
        page
      });
      groupUi.stagedPreviews[page - 1] = fetched.dataUrl;
      groupUi.stagedFileIds[page - 1] = studentSnap.group.myGroup.pageMeta?.[page - 1]?.fileId || null;
      render();
    } catch (err) {
      notify(err.message, true);
      loadOwnPageBtn.disabled = false;
    }
    return;
  }

  // Delete one staged Worksheet A page (student) so they can retake/re-upload a clearer or correct photo
  const delPageBtn = e.target.closest('[data-delete-page]');
  if (delPageBtn && !delPageBtn.disabled && studentClaim && studentSnap?.group?.myGroup) {
    const page = Number(delPageBtn.dataset.deletePage);
    const gid = studentSnap.group.myGroup.groupId;
    modal(`ลบภาพใบงาน A หน้า ${page} (กลุ่ม ${esc(gid)})`, `
      <p>ต้องการลบภาพใบงาน A <strong>หน้า ${page}</strong> เพื่อถ่ายหรือเลือกภาพใหม่ที่ชัดเจนกว่าใช่ไหม?</p>
      <p class="muted" style="margin-top:8px;font-size:13px">ระบบจะลบไฟล์ภาพเดิมของหน้านี้ออก จากนั้นสามารถอัปโหลดภาพใหม่ได้ทันที</p>
    `, `${btn('ยกเลิก', 'dismiss')}<button class="button danger" id="confirmDeletePageBtn">${icon('trash')} ยืนยันลบภาพหน้า ${page}</button>`);
    $('#confirmDeletePageBtn').onclick = async () => {
      const b = $('#confirmDeletePageBtn');
      b.disabled = true;
      groupUi.deletingPage = page;
      dismiss();
      render();
      try {
        await rpc('v2_deleteGroupPage', {
          sessionId: studentClaim.sessionId,
          studentId: studentClaim.studentId,
          claimToken: studentClaim.claimToken,
          groupId: gid,
          page
        });
        groupUi.stagedPreviews[page - 1] = null;
        groupUi.stagedFileIds[page - 1] = null;
        notify(`ลบภาพใบงาน A หน้า ${page} เรียบร้อยแล้ว สามารถอัปโหลดภาพใหม่ได้ทันที`);
        groupUi.deletingPage = 0;
        await refresh(true);
      } catch (err) {
        notify(ML_ERRORS[err.message] || err.message, true);
      } finally {
        groupUi.deletingPage = 0;
        render();
      }
    };
    return;
  }

  // Group Worksheet A pre-finalize 90-degree image rotation (portrait <-> landscape fix!)
  const rotBtn = e.target.closest('[data-rotate-page]');
  if (rotBtn && !rotBtn.disabled) {
    if (groupUi.uploadingPage) return;
    const page = Number(rotBtn.dataset.rotatePage);
    const dir = Number(rotBtn.dataset.rotateDir);
    const prevPreview = groupUi.stagedPreviews[page - 1];
    groupUi.uploadingPage = page;
    render();
    try {
      let srcUrl = prevPreview;
      if (!srcUrl && studentSnap?.group?.myGroup) {
        const fetched = await rpc('v2_getGroupImage', {
          sessionId: studentClaim.sessionId,
          studentId: studentClaim.studentId,
          claimToken: studentClaim.claimToken,
          groupId: studentSnap.group.myGroup.groupId,
          page
        });
        srcUrl = fetched.dataUrl;
      }
      if (!srcUrl) throw makeErr('IMAGE_NOT_FOUND');
      const rotated = await rotateDataUrl90(srcUrl, dir);
      const upRes = await rpcRetryBusy('v2_uploadGroupPage', {
        sessionId: studentClaim.sessionId,
        studentId: studentClaim.studentId,
        claimToken: studentClaim.claimToken,
        page,
        mimeType: rotated.mimeType,
        base64Data: rotated.base64Data,
        uploadKey: `rot-${studentClaim.sessionId.slice(0, 8)}-${page}-${uuid().slice(0, 8)}`
      }, 'apiUpload');
      groupUi.stagedPreviews[page - 1] = rotated.dataUrl;
      groupUi.stagedFileIds[page - 1] = upRes?.fileId || null;
      if (studentSnap?.group?.myGroup) {
        if (upRes?.uploadStatus) studentSnap.group.myGroup.uploadStatus = upRes.uploadStatus;
        if (Array.isArray(upRes?.pagesUploaded)) studentSnap.group.myGroup.pagesUploaded = upRes.pagesUploaded;
        if (Array.isArray(upRes?.pageMeta)) studentSnap.group.myGroup.pageMeta = upRes.pageMeta;
        invalidateGroupImageCache(studentClaim.sessionId, studentSnap.group.myGroup.groupId, page);
      }
      notify(`หมุนภาพใบงานหน้า ${page} และอัปเดตเรียบร้อยแล้ว (${Math.round(rotated.sizeBytes / 1024)} KB)`);
    } catch (err) {
      groupUi.stagedPreviews[page - 1] = prevPreview;
      notify(ML_ERRORS[err.message] || err.message, true);
    } finally {
      groupUi.uploadingPage = 0;
      render();
    }
    return;
  }

  if (typeof handleDemoClick === 'function' && handleDemoClick(e)) return;

  const roomBtn = e.target.closest('[data-select-room]');
  if (roomBtn) {
    selectedRoom = roomBtn.dataset.selectRoom;
    mlStoreSet('ml-v2-room', selectedRoom);
    view = 'room';
    location.hash = 'room';
    await refresh(true);
    schedulePoll();
    return;
  }

  const menuBtn = e.target.closest('[data-open-menu]');
  if (menuBtn) {
    await openStudentMenu(menuBtn.dataset.openMenu);
    return;
  }

  const pickGrp = e.target.closest('[data-pick-group]');
  if (pickGrp && !pickGrp.disabled) {
    groupUi.selectedGroupId = pickGrp.dataset.pickGroup;
    render();
    return;
  }

  const rmMem = e.target.closest('[data-remove-member]');
  if (rmMem) {
    groupUi.members = groupUi.members.filter(m => m.studentId !== rmMem.dataset.removeMember);
    render();
    return;
  }

  const starBtn = e.target.closest('[data-pick-stars]');
  if (starBtn) {
    groupUi.reviewStars = Number(starBtn.dataset.pickStars);
    render();
    return;
  }

  const tTab = e.target.closest('[data-teacher-tab]');
  if (tTab) {
    teacherTab = tTab.dataset.teacherTab;
    render();
    return;
  }

  // Manual activity controls. Only archiving requires confirmation.
  const jumpPh = e.target.closest('[data-jump-phase]');
  if (jumpPh && !jumpPh.disabled && selectedSessionId) {
    const target = jumpPh.dataset.jumpPhase;
    if (target === 'ARCHIVED') {
      modal('ยืนยันปิดรอบและเก็บถาวร (Archived)', `<p>ต้องการปิดรอบนี้เป็น <strong>เก็บถาวร (อ่านอย่างเดียว)</strong> ใช่หรือไม่? หลังเก็บถาวรแล้วจะไม่สามารถกลับมาแก้ไขรอบนี้ได้</p>`,
        `<button class="button" data-action="dismiss">ยกเลิก</button><button class="button danger" id="confirmJumpArchiveBtn">ยืนยันเก็บถาวร</button>`);
      $('#confirmJumpArchiveBtn').onclick = () => executePhaseChange('ARCHIVED', true);
    } else {
      await executePhaseChange(target, true);
    }
    return;
  }

  const nextPh = e.target.closest('[data-next-phase]');
  if (nextPh) {
    const target = nextPh.dataset.nextPhase;
    const needConf = nextPh.dataset.needConfirm === '1';
    if (needConf) {
      modal('ยืนยันการเปลี่ยนสถานะกิจกรรม', `<p>ต้องการเปลี่ยนสถานะเป็น <strong>${esc(ML_PHASE_META[target]?.label || target)}</strong> ใช่หรือไม่?</p>`,
        `<button class="button" data-action="dismiss">ยกเลิก</button><button class="button primary" id="confirmPhaseBtn">ยืนยันเปลี่ยนสถานะ</button>`);
      $('#confirmPhaseBtn').onclick = () => executePhaseChange(target, false);
    } else {
      await executePhaseChange(target, false);
    }
    return;
  }

  const resetClaimBtn = e.target.closest('[data-reset-claim]');
  if (resetClaimBtn) {
    const sid = resetClaimBtn.dataset.resetClaim;
    modal('ยกเลิกการเข้าสู่ระบบทุกเครื่อง', `<p>รหัส <strong>${esc(sid)}</strong> เข้าได้หลายเครื่องอยู่แล้ว การยกเลิกสิทธิ์จะให้ทุกเครื่องยืนยันตัวตนใหม่ โดยเวลาและคำตอบเดิมยังอยู่</p>`,
      `<button class="button" data-action="dismiss">ยกเลิก</button><button class="button danger" id="doResetClaimBtn">ยืนยันรีเซ็ต</button>`);
    $('#doResetClaimBtn').onclick = async () => {
      try {
        await rpc('v2_resetClaim', { sessionId: selectedSessionId, studentId: sid });
        dismiss();
        notify('ยกเลิกสิทธิ์เดิมทุกเครื่องแล้ว');
        await refresh(true);
      } catch (err) { notify(err.message, true); }
    };
    return;
  }

  const paperBtn = e.target.closest('[data-paper-student]');
  if (paperBtn) {
    const sid = paperBtn.dataset.paperStudent;
    modal('บันทึกหลักฐานกระดาษสำรอง (รหัส ' + esc(sid) + ')', `
      <form id="paperFallbackForm">
        <label class="field-label" for="pfTarget" style="margin-top:0">รายการ</label>
        <select class="field" id="pfTarget"><option value="pre">Precheck + Predict</option><option value="post">Postcheck + Exit Ticket</option></select>
        <p style="margin-top:10px">ระบบจะบันทึกเป็น <strong>paper_unscored</strong> (ไม่สร้างคะแนนปลอมเป็น 0 หรือคะแนนเดา) เว้นแต่ครูป้อนคำตอบจริงที่ตรวจยืนยันแล้ว</p>
        <div class="btn-row" style="justify-content:flex-end">
          <button class="button" type="button" data-action="dismiss">ยกเลิก</button>
          <button class="button primary" type="submit">บันทึกการใช้กระดาษ</button>
        </div>
      </form>
    `);
    $('#paperFallbackForm').onsubmit = async ev => {
      ev.preventDefault();
      try {
        await rpc('v2_recordPaperFallback', { sessionId: selectedSessionId, studentId: sid, target: $('#pfTarget').value, verified: false });
        dismiss();
        notify('บันทึกหลักฐานกระดาษสำรองแล้ว');
        await refresh(true);
      } catch (err) { notify(err.message, true); }
    };
    return;
  }

  const intvBtn = e.target.closest('[data-intervene-student]');
  if (intvBtn) {
    const sid = intvBtn.dataset.interveneStudent;
    modal('บันทึกการช่วยเหลือนักเรียน (รหัส ' + esc(sid) + ')', `
      <form id="intvForm">
        <label class="field-label" for="intvNote" style="margin-top:0">ประเด็นที่พบ / แนวคิดคลาดเคลื่อน</label>
        <textarea class="field" id="intvNote" rows="2" maxlength="300" required></textarea>
        <label class="field-label" for="intvStrategy">วิธีช่วยเหลือในคาบ / หลังคาบ</label>
        <input class="field" id="intvStrategy" maxlength="200" placeholder="เช่น ซักถามแขนโมเมนต์กับไม้เมตรจริง">
        <label class="field-label" for="intvFollow">ผลติดตาม (ถ้ามี)</label>
        <input class="field" id="intvFollow" maxlength="200">
        <div class="btn-row" style="justify-content:flex-end">
          <button class="button" type="button" data-action="dismiss">ยกเลิก</button>
          <button class="button primary" type="submit">บันทึกข้อมูล</button>
        </div>
      </form>
    `);
    $('#intvForm').onsubmit = async ev => {
      ev.preventDefault();
      try {
        await rpc('v2_recordIntervention', { sessionId: selectedSessionId, studentId: sid, note: $('#intvNote').value.trim(), strategy: $('#intvStrategy').value.trim(), followUp: $('#intvFollow').value.trim() });
        dismiss();
        notify('บันทึกการช่วยเหลือแล้ว');
        await refresh(true);
      } catch (err) { notify(err.message, true); }
    };
    return;
  }

  const viewGrpImg = e.target.closest('[data-view-group-img]');
  if (viewGrpImg) {
    await openTeacherGroupImageModal(viewGrpImg.dataset.viewGroupImg);
    return;
  }

  const teacherReopenBtn = e.target.closest('[data-teacher-reopen-group]');
  if (teacherReopenBtn) {
    const gid = teacherReopenBtn.dataset.teacherReopenGroup;
    const grp = dashboard?.groups?.find(g => g.groupId === gid);
    const phaseNow = dashboard?.session?.phase || '';
    const revCount = grp?.receivedReviewsCount || 0;
    modal(`ปลดล็อกให้กลุ่ม ${esc(gid)} แก้ไขภาพใบงาน A`, `
      <p>ต้องการปลดล็อกให้กลุ่ม <strong>${esc(gid)}</strong> สามารถลบหรืออัปโหลดภาพใบงาน A ใหม่ใช่ไหม?</p>
      ${phaseNow === 'PEER_REVIEW' ? `<div class="inline-notice warning" style="margin-top:10px">กำลังอยู่ในช่วงประเมินเพื่อน — ระบบจะปลดล็อกเฉพาะกลุ่ม <strong>${esc(gid)}</strong> เท่านั้นโดยไม่กระทบกลุ่มอื่น${revCount > 0 ? ` (หมายเหตุ: กลุ่มนี้มีรีวิวจากเพื่อนแล้ว ${revCount} รายการ)` : ''}</div>` : ''}
    `, `${btn('ยกเลิก', 'dismiss')}<button class="button primary" id="confirmTeacherReopenBtn">${icon('unlock')} ยืนยันปลดล็อกให้แก้ไข</button>`);
    $('#confirmTeacherReopenBtn').onclick = async () => {
      const b = $('#confirmTeacherReopenBtn');
      b.disabled = true;
      try {
        await rpc('v2_teacherReopenGroupUpload', { sessionId: selectedSessionId, groupId: gid });
        dismiss();
        notify(`ปลดล็อกให้กลุ่ม ${gid} แก้ไขภาพใบงาน A เรียบร้อยแล้ว`);
        await refresh(true);
      } catch (err) {
        notify(err.message, true);
        b.disabled = false;
      }
    };
    return;
  }

  const teacherReopenModalBtn = e.target.closest('[data-teacher-reopen-modal]');
  if (teacherReopenModalBtn) {
    const gid = teacherReopenModalBtn.dataset.teacherReopenModal;
    teacherReopenModalBtn.disabled = true;
    try {
      await rpc('v2_teacherReopenGroupUpload', { sessionId: selectedSessionId, groupId: gid });
      notify(`ปลดล็อกให้กลุ่ม ${gid} แก้ไขภาพใบงาน A แล้ว`);
      await refresh(true);
      await openTeacherGroupImageModal(gid);
    } catch (err) {
      notify(err.message, true);
      teacherReopenModalBtn.disabled = false;
    }
    return;
  }

  // 1-click Teacher Quick Delete of a specific Worksheet A page (from 8-team board, inline preview, or fullscreen split!)
  const quickDelPageBtn = e.target.closest('[data-quick-delete-group]');
  if (quickDelPageBtn && selectedSessionId) {
    const gid = quickDelPageBtn.dataset.quickDeleteGroup;
    const pg = Number(quickDelPageBtn.dataset.quickDeletePage);
    modal(`ลบภาพใบงาน A หน้า ${pg} (กลุ่ม ${esc(gid)})`, `
      <p>ต้องการลบเฉพาะภาพ <strong>หน้า ${pg}</strong> ของกลุ่ม <strong>${esc(gid)}</strong> เพื่อให้กลุ่มนี้ถ่ายส่งใหม่ใช่ไหม?</p>
      <div class="inline-notice" style="margin-top:10px">ภาพหน้า ${pg === 1 ? 2 : 1} จะยังคงอยู่เหมือนเดิม · เมื่อนักเรียนรีเฟรชหน้าเว็บ ภาพหน้า ${pg} จะหายไปและกลุ่ม ${esc(gid)} สามารถโพสใหม่เฉพาะรูปหน้า ${pg} ได้ทันที</div>
    `, `${btn('ยกเลิก', 'dismiss')}<button class="button danger" id="confirmQuickDeletePageBtn">${icon('trash')} ยืนยันลบภาพหน้า ${pg}</button>`);
    $('#confirmQuickDeletePageBtn').onclick = async () => {
      const b = $('#confirmQuickDeletePageBtn');
      b.disabled = true;
      try {
        await rpc('v2_teacherDeleteGroupPage', { sessionId: selectedSessionId, groupId: gid, page: pg });
        invalidateGroupImageCache(selectedSessionId, gid, pg);
        if (projectorImages.groupId === gid) projectorImages['page' + pg] = null;
        if (wsZoomState) wsZoomState = null;
        dismiss();
        notify(`ลบภาพหน้า ${pg} ของกลุ่ม ${gid} แล้ว · นักเรียนรีเฟรชเพื่อส่งใหม่เฉพาะหน้านั้นได้เลย`);
        await refresh(true);
      } catch (err) {
        notify(err.message, true);
        b.disabled = false;
      }
    };
    return;
  }

  // Teacher Free Delete of a Peer Review (allows source group to re-vote cleanly)
  const delRevBtn = e.target.closest('[data-delete-review]');
  if (delRevBtn && selectedSessionId) {
    const reviewId = delRevBtn.dataset.deleteReview;
    modal('ลบผลโหวตดาวของกลุ่มเพื่อน', `
      <p>ต้องการลบผลโหวตดาวรายการนี้ใช่ไหม?</p>
      <p class="muted" style="margin-top:8px;font-size:13px">ยอดดาวของกลุ่มปลายทางจะลดลงทันที และกลุ่มต้นทางจะสามารถส่งโหวตใหม่ได้ 1 ครั้ง</p>
    `, `${btn('ยกเลิก', 'dismiss')}<button class="button danger" id="confirmDeleteReviewBtn">${icon('trash')} ยืนยันลบผลโหวตนี้</button>`);
    $('#confirmDeleteReviewBtn').onclick = async () => {
      const b = $('#confirmDeleteReviewBtn');
      b.disabled = true;
      try {
        await rpc('v2_teacherDeleteReview', { sessionId: selectedSessionId, reviewId });
        dismiss();
        notify('ลบผลโหวตดาวเรียบร้อยแล้ว');
        await refresh(true);
      } catch (err) {
        notify(err.message, true);
        b.disabled = false;
      }
    };
    return;
  }

  // Teacher Free Delete of a student's Precheck or Postcheck submission
  const delSubBtn = e.target.closest('[data-delete-submission]');
  if (delSubBtn && selectedSessionId) {
    const sid = delSubBtn.dataset.deleteSubmission;
    const target = delSubBtn.dataset.deleteTarget;
    const label = target === 'post' ? 'Postcheck + Exit Ticket' : 'Precheck + Predict';
    modal(`ลบคำตอบ ${label} (รหัส ${esc(sid)})`, `
      <p>ต้องการลบคำตอบ <strong>${label}</strong> ของนักเรียนรหัส <strong>${esc(sid)}</strong> ใช่ไหม?</p>
      <p class="muted" style="margin-top:8px;font-size:13px">หลังลบแล้ว นักเรียนสามารถรีเฟรชหน้าเว็บเพื่อเข้าทำและส่งคำตอบใหม่ได้ (ขณะที่กิจกรรมยังเปิดอยู่)</p>
    `, `${btn('ยกเลิก', 'dismiss')}<button class="button danger" id="confirmDeleteSubBtn">${icon('trash')} ยืนยันลบคำตอบ</button>`);
    $('#confirmDeleteSubBtn').onclick = async () => {
      const b = $('#confirmDeleteSubBtn');
      b.disabled = true;
      try {
        await rpc('v2_teacherDeleteSubmission', { sessionId: selectedSessionId, studentId: sid, target });
        dismiss();
        notify(`ลบคำตอบ ${label} ของรหัส ${sid} เรียบร้อยแล้ว`);
        await refresh(true);
      } catch (err) {
        notify(err.message, true);
        b.disabled = false;
      }
    };
    return;
  }

  const teacherDelModalBtn = e.target.closest('[data-teacher-delete-group]');
  if (teacherDelModalBtn) {
    const gid = teacherDelModalBtn.dataset.teacherDeleteGroup;
    const pg = Number(teacherDelModalBtn.dataset.teacherDeletePage);
    teacherDelModalBtn.disabled = true;
    try {
      await rpc('v2_teacherDeleteGroupPage', { sessionId: selectedSessionId, groupId: gid, page: pg });
      invalidateGroupImageCache(selectedSessionId, gid, pg);
      if (projectorImages.groupId === gid) projectorImages['page' + pg] = null;
      notify(`ลบภาพใบงาน A หน้า ${pg} ของกลุ่ม ${gid} แล้ว (นักเรียนส่งใหม่เฉพาะหน้านั้นได้เลย)`);
      await refresh(true);
      await openTeacherGroupImageModal(gid, true);
    } catch (err) {
      notify(err.message, true);
      teacherDelModalBtn.disabled = false;
    }
    return;
  }

  const teacherFinModalBtn = e.target.closest('[data-teacher-finalize-modal]');
  if (teacherFinModalBtn) {
    const gid = teacherFinModalBtn.dataset.teacherFinalizeModal;
    teacherFinModalBtn.disabled = true;
    try {
      const res = await rpc('v2_teacherFinalizeGroup', { sessionId: selectedSessionId, groupId: gid });
      notify(`ยืนยันส่งและล็อกภาพกลุ่ม ${gid} เรียบร้อยแล้ว (${res.receipt})`);
      await refresh(true);
      await openTeacherGroupImageModal(gid);
    } catch (err) {
      notify(err.message, true);
      teacherFinModalBtn.disabled = false;
    }
    return;
  }

  const projGrp = e.target.closest('[data-project-group]');
  if (projGrp) {
    const gid = projGrp.dataset.projectGroup;
    try {
      const archived = isCurrentSessionArchived();
      projectorSplitFull = false;
      projectorSplitGroupId = gid;
      projectorLocalView.mode = 'GROUP';
      wsZoomState = null;
      view = 'projector';
      location.hash = 'projector';
      render();
      if (archived) {
        await Promise.all([
          loadProjectorGroupImages(gid),
          projection?.session?.sessionId === selectedSessionId ? Promise.resolve() : refresh(true)
        ]);
      } else {
        await Promise.all([
          loadProjectorGroupImages(gid),
          rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorMode: 'GROUP', projectorGroupId: gid }).then(() => refresh(true))
        ]);
        schedulePoll();
      }
    } catch (err) { notify(err.message, true); }
    return;
  }

  const grpPaper = e.target.closest('[data-group-paper]');
  if (grpPaper) {
    const gid = grpPaper.dataset.groupPaper;
    try {
      await rpc('v2_recordGroupPaperFallback', { sessionId: selectedSessionId, kind: 'upload', groupId: gid, note: 'ส่งใบงาน A กระดาษจริง' });
      notify(`บันทึกกลุ่ม ${gid} เป็นใบงานกระดาษจริงแล้ว`);
      await refresh(true);
    } catch (err) { notify(err.message, true); }
    return;
  }

  const paperRevBtn = e.target.closest('[data-paper-review]');
  if (paperRevBtn) {
    const fromId = paperRevBtn.dataset.paperReview;
    modal('บันทึกผลการประเมินจากกระดาษจริง (' + esc(fromId) + ')', `
      <form id="paperRevForm">
        <label class="field-label" for="prTo" style="margin-top:0">ประเมินกลุ่มปลายทาง</label>
        <select class="field" id="prTo">${dashboard.groups.filter(g => g.groupId !== fromId).map(g => `<option value="${esc(g.groupId)}">${esc(g.groupId)}</option>`).join('')}</select>
        <label class="field-label" for="prStars">จำนวนดาวตามใบประเมินกระดาษ (1–3)</label>
        <select class="field" id="prStars"><option value="3">3 ดาว</option><option value="2">2 ดาว</option><option value="1">1 ดาว</option></select>
        <label class="field-label" for="prComment">ข้อความเหตุผลจริงจากใบประเมิน</label>
        <textarea class="field" id="prComment" rows="3" maxlength="300" required></textarea>
        <div class="btn-row" style="justify-content:flex-end"><button class="button" type="button" data-action="dismiss">ยกเลิก</button><button class="button primary" type="submit">บันทึกข้อมูลจริง</button></div>
      </form>
    `);
    $('#paperRevForm').onsubmit = async ev => {
      ev.preventDefault();
      try {
        await rpc('v2_recordGroupPaperFallback', { sessionId: selectedSessionId, kind: 'review', fromGroupId: fromId, toGroupId: $('#prTo').value, stars: Number($('#prStars').value), comment: $('#prComment').value.trim() });
        dismiss();
        notify('บันทึกผลการประเมินจากกระดาษจริงแล้ว');
        await refresh(true);
      } catch (err) { notify(err.message, true); }
    };
    return;
  }

  const grpTabBtn = e.target.closest('[data-group-tab]');
  if (grpTabBtn) {
    const nextTab = grpTabBtn.dataset.groupTab;
    if (nextTab === 'upload' || nextTab === 'review') {
      groupUi.openAllTab = nextTab;
      render();
      if (nextTab === 'review') maybeAutoLoadPeerImages();
    }
    return;
  }

  const projModeBtn = e.target.closest('[data-proj-mode]');
  if (projModeBtn) {
    projectorLocalView.wrench = false;
    try {
      const nextMode = projModeBtn.dataset.projMode;
      if (nextMode !== 'GROUP') {
        projectorSplitFull = false;
        wsZoomState = null;
      }
      if (isCurrentSessionArchived()) {
        projectorLocalView.mode = nextMode;
        render();
      } else {
        projectorLocalView.mode = '';
        await rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorMode: nextMode });
        await refresh(true);
      }
    } catch (err) { notify(err.message, true); }
    return;
  }

  const projStepBtn = e.target.closest('[data-proj-step]');
  if (projStepBtn) {
    try {
      const nextStep = Number(projStepBtn.dataset.projStep);
      if (isCurrentSessionArchived()) {
        projectorLocalView.step = nextStep;
        render();
      } else {
        projectorLocalView.step = null;
        await rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorRevealStep: nextStep });
        await refresh(true);
      }
    } catch (err) { notify(err.message, true); }
    return;
  }

  const projPickGrp = e.target.closest('[data-proj-group]');
  if (projPickGrp) {
    const gid = projPickGrp.dataset.projGroup;
    try {
      projectorSplitGroupId = gid;
      render();
      if (isCurrentSessionArchived()) {
        await loadProjectorGroupImages(gid);
      } else {
        await Promise.all([
          loadProjectorGroupImages(gid),
          rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorGroupId: gid }).then(() => refresh(true))
        ]);
      }
    } catch (err) { notify(err.message, true); }
    return;
  }

  const actBtn = e.target.closest('[data-action]');
  if (!actBtn || actBtn.disabled) return;
  const action = actBtn.dataset.action;

  try {
    if (action === 'dismiss') dismiss();
    else if (action === 'toggleTheme') {
      currentTheme = mlApplyTheme(currentTheme === 'dark' ? 'light' : 'dark');
      if (drawerOpen) renderDrawer();
      render();
      notify(currentTheme === 'dark' ? 'สลับเป็นโหมดกลางคืน (พื้นหลังดำ) แล้ว' : 'สลับเป็นโหมดสว่าง (พื้นหลังขาว) แล้ว');
    }
    else if (action === 'closeDrawer') setDrawer(false);
    else if (action === 'enterDemo') {
      clearTimeout(pollTimer);
      loadDemoState();
      view = 'demo';
      location.hash = 'demo';
      render();
    }
    else if (action === 'exitDemo') {
      document.body.classList.remove('ws-fs-open');
      view = 'rooms';
      location.hash = 'rooms';
      await refresh(true);
      schedulePoll();
    }
    else if (action === 'goRooms') { view = 'rooms'; location.hash = 'rooms'; await refresh(true); schedulePoll(); }
    else if (action === 'goRoom' || action === 'cancelIdentify') { lookupPending = null; view = 'room'; location.hash = 'room'; await refresh(true); schedulePoll(); }
    else if (action === 'switchStudent') {
      clearStudentLogin();
      view = 'room';
      render();
    }
    else if (action === 'resetLookup') { lookupPending = null; editDisplayOpen = false; render(); }
    else if (action === 'toggleEditDisplay') { editDisplayOpen = !editDisplayOpen; render(); }
    else if (action === 'confirmIdentityQuick') { await executeConfirmIdentity({}); }
    else if (action === 'confirmPostIdentity') {
      postIdentityConfirmedFor = `${studentSnap.session.sessionId}:${studentSnap.student.studentId}`;
      await refresh(true);
      schedulePoll();
    }
    else if (action === 'refresh') { await refresh(true); }
    else if (action === 'toggleEditGroupMembers') {
      const myGrp = studentSnap?.group?.myGroup;
      if (myGrp && myGrp.isRepresentative && myGrp.uploadStatus !== 'FINALIZED') {
        groupUi.editingMembers = !groupUi.editingMembers;
        if (groupUi.editingMembers) {
          groupUi.selectedGroupId = myGrp.groupId;
          groupUi.members = (myGrp.members || []).map(m => ({ ...m }));
        }
        render();
      }
    }
    else if (action === 'saveGroupRegister') {
      await rpc('v2_registerGroup', {
        sessionId: studentClaim.sessionId,
        studentId: studentClaim.studentId,
        claimToken: studentClaim.claimToken,
        groupId: groupUi.selectedGroupId,
        memberIds: groupUi.members.map(m => m.studentId)
      });
      const wasEditing = groupUi.editingMembers;
      groupUi.editingMembers = false;
      notify(wasEditing ? `อัปเดตรายชื่อสมาชิกกลุ่ม ${groupUi.selectedGroupId} เรียบร้อยแล้ว` : `ลงทะเบียนกลุ่ม ${groupUi.selectedGroupId} เรียบร้อยแล้ว`);
      await refresh(true);
    }
    else if (action === 'reopenGroupUpload') {
      const myGrp = studentSnap?.group?.myGroup;
      if (!myGrp) return;
      modal(`แก้ไข / ลบภาพใบงาน A (กลุ่ม ${esc(myGrp.groupId)})`, `
        <p>ระบบจะปลดล็อกการส่งชั่วคราวเพื่อให้ลบ หมุน หรือเปลี่ยนภาพใหม่ได้</p>
        <p class="muted" style="margin-top:8px;font-size:13px">หลังจากแก้ไขภาพเรียบร้อยแล้ว อย่าลืมกดปุ่ม <strong>"ยืนยันส่งใบงาน A ทั้ง 2 หน้า"</strong> อีกครั้ง</p>
      `, `${btn('ยกเลิก', 'dismiss')}<button class="button primary" id="confirmReopenGroupBtn">${icon('edit')} เปิดโหมดแก้ไขภาพ</button>`);
      $('#confirmReopenGroupBtn').onclick = async () => {
        const b = $('#confirmReopenGroupBtn');
        b.disabled = true;
        submitting = true;
        dismiss();
        render();
        try {
          await rpc('v2_reopenGroupUpload', {
            sessionId: studentClaim.sessionId,
            studentId: studentClaim.studentId,
            claimToken: studentClaim.claimToken,
            groupId: myGrp.groupId
          });
          notify('เปิดโหมดแก้ไขภาพใบงาน A แล้ว สามารถลบหรืออัปโหลดภาพใหม่ได้ทันที');
          submitting = false;
          await refresh(true);
        } catch (err) {
          notify(ML_ERRORS[err.message] || err.message, true);
        } finally {
          submitting = false;
          render();
        }
      };
    }
    else if (action === 'finalizeGroupUpload') {
      submitting = true; render();
      try {
        const res = await rpc('v2_finalizeGroup', {
          sessionId: studentClaim.sessionId,
          studentId: studentClaim.studentId,
          claimToken: studentClaim.claimToken
        });
        notify(`ยืนยันส่งใบงาน A แล้ว (${res.receipt})`);
        if (studentSnap?.session?.phase === 'OPEN_ALL') {
          groupUi.openAllTab = 'review';
        }
        await refresh(true);
      } finally { submitting = false; render(); }
    }
    else if (action === 'openPeerSplit') {
      const peer = studentSnap?.group?.assignedPeer;
      if (!peer) return;
      groupUi.peerSplitOpen = true;
      groupUi.peerSplitGroupId = peer.targetGroupId;
      groupUi.peerSplitScale = 1;
      wsZoomState = null;
      render();
      loadStudentPeerImages(peer.targetGroupId, false, false, `${studentClaim.sessionId}:${peer.targetGroupId}:${peer.updatedAt || ''}`);
    }
    else if (action === 'openExtraPeerSplit') {
      if (!groupUi.extraTargetGroupId || !studentClaim) return;
      groupUi.peerSplitOpen = true;
      groupUi.peerSplitGroupId = groupUi.extraTargetGroupId;
      groupUi.peerSplitScale = 1;
      wsZoomState = null;
      render();
      loadStudentPeerImages(groupUi.extraTargetGroupId, true, false);
    }
    else if (action === 'closePeerSplit') {
      groupUi.peerSplitOpen = false;
      groupUi.peerSplitScale = 1;
      wsZoomState = null;
      render();
    }
    else if (action === 'refreshPeerSplit') {
      const splitGid = String(groupUi.peerSplitGroupId || studentSnap?.group?.assignedPeer?.targetGroupId || '').toUpperCase();
      if (!splitGid) return;
      if (Array.isArray(studentSnap?.group?.allPeerGroups) && studentSnap.group.allPeerGroups.length > 0) {
        await loadGalleryPeerImages(splitGid, true, false);
      } else {
        const isAssigned = splitGid === (studentSnap?.group?.assignedPeer?.targetGroupId || '');
        await loadStudentPeerImages(splitGid, !isAssigned, true);
      }
    }
    else if (action === 'loadPeerImages') {
      const peer = studentSnap.group?.assignedPeer;
      if (!peer) return;
      notify('กำลังโหลดภาพผลงานกลุ่มเพื่อน...');
      await loadStudentPeerImages(peer.targetGroupId, false, true, `${studentClaim.sessionId}:${peer.targetGroupId}:${peer.updatedAt || ''}`);
    }
    else if (action === 'loadExtraPeerImages') {
      if (!groupUi.extraTargetGroupId || !studentClaim) return;
      notify(`กำลังโหลดภาพผลงานกลุ่ม ${groupUi.extraTargetGroupId}...`);
      await loadStudentPeerImages(groupUi.extraTargetGroupId, true, true);
    }
    else if (action === 'pickRandomTopGroup') {
      const sh = (view === 'projector' ? projection?.starHighlights : dashboard?.starHighlights) || {};
      const pool = sh.topGroupIds?.length ? sh.topGroupIds : [];
      if (!pool.length) { notify('ยังไม่มีกลุ่มที่ได้รับโหวตดาว', true); return; }
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      const updated = await rpc('v2_updateConfig', { sessionId: selectedSessionId, presenterGroupId: chosen });
      applySessionLocally(updated);
      notify(`สุ่มได้กลุ่ม ${chosen} เป็นตัวแทนพรีเซนต์หน้าห้อง!`);
    }
    else if (action === 'toggleWrenchReveal') {
      const cur = Boolean((projection || dashboard)?.session?.projectorWrenchReveal);
      const updated = await rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorWrenchReveal: !cur });
      applySessionLocally(updated);
    }
    else if (action === 'openWrenchProjector') {
      projectorSplitFull = false;
      projectorLocalView.mode = 'STATUS';
      projectorLocalView.wrench = true;
      wsZoomState = null;
      view = 'projector';
      location.hash = 'projector';
      render();
      if (dashboard && !dashboard.session.isArchived) {
        if (dashboard.session.phase === 'OPEN_ALL') {
          if (dashboard.session.projectorMode !== 'STATUS') {
            await rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorMode: 'STATUS' });
          }
        } else if (dashboard.session.phase !== 'B_PRACTICE') {
          const up = await rpc('v2_setPhase', { sessionId: selectedSessionId, phase: 'B_PRACTICE', forceJump: true, startTimer: false, projectorMode: 'STATUS' });
          applySessionLocally(up);
        } else if (dashboard.session.projectorMode !== 'STATUS') {
          await rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorMode: 'STATUS' });
        }
      }
      await refresh(true);
      schedulePoll();
    }
    else if (action === 'toggleSplitFullscreen') {
      projectorSplitFull = !projectorSplitFull;
      wsZoomState = null;
      if (projectorSplitFull) {
        const gid = projectorSplitGroupId || projection?.selectedGroup?.groupId || '';
        if (gid) projectorSplitGroupId = gid;
      }
      render();
    }
    else if (action === 'closeWsZoom') {
      wsZoomState = null;
      render();
    }
    else if (action === 'retryProjectorImages') {
      const gid = projectorSplitGroupId || projection?.selectedGroup?.groupId || projectorImages.groupId || '';
      if (gid) await loadProjectorGroupImages(gid, true);
    }
    else if (action === 'refreshBoard') {
      const gid = projectorSplitGroupId || projection?.selectedGroup?.groupId || '';
      if (view === 'projector' && gid) {
        await Promise.all([refresh(true), loadProjectorGroupImages(gid, true)]);
      } else {
        await refresh(true);
      }
      notify('อัปเดตสถานะงานกลุ่มและยอดดาวออร่าล่าสุดแล้ว');
    }
    else if (action === 'openProjectorBoard') {
      const archived = isCurrentSessionArchived();
      projectorSplitFull = false;
      projectorLocalView.mode = 'GROUP';
      wsZoomState = null;
      view = 'projector';
      location.hash = 'projector';
      render();
      if (!archived) {
        const updated = await rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorMode: 'GROUP', projectorMaskHeader: true });
        applySessionLocally(updated);
      }
      await refresh(true);
      schedulePoll();
    }
    else if (action === 'openCreateSession') { await openCreateSessionModal(); }
    else if (action === 'openProjector') { projectorLocalView.wrench = false; view = 'projector'; location.hash = 'projector'; render(); await refresh(true); schedulePoll(); }
    else if (action === 'projectPredict') {
      const archived = isCurrentSessionArchived();
      projectorLocalView.mode = 'PREDICT';
      view = 'projector'; location.hash = 'projector';
      render();
      if (!archived) {
        const updated = await rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorMode: 'PREDICT' });
        applySessionLocally(updated);
      }
      await refresh(true); schedulePoll();
    }
    else if (action === 'goTeacher') {
      projectorSplitFull = false;
      projectorSplitGroupId = '';
      projectorLocalView = { mode: '', step: null, maskHeader: null };
      wsZoomState = null;
      view = 'teacher';
      location.hash = 'teacher';
      if (dashboard) render();
      refresh(false);
      schedulePoll();
    }
    else if (action === 'resetSim') {
      const exp = dashboard?.session?.predictSpec?.expectedPosCm ?? projection?.predictExpectedPosCm ?? 70;
      simRightPosCm = exp;
      render();
    }
    else if (action === 'unlockPredictQ4') {
      const updated = await rpc('v2_updateConfig', { sessionId: selectedSessionId, unlockPredictQ4: true });
      applySessionLocally(updated);
      notify('ปลดล็อกข้อ 4 (Predict) ให้ทั้งห้องแล้ว');
    }
    else if (action === 'openPresentModal') {
      const cur = dashboard?.session?.presentCount ?? '';
      modal('ยืนยันจำนวนผู้มาเรียนจริง', `
        <form id="presentForm">
          <label class="field-label" for="presentInput" style="margin-top:0">จำนวนนักเรียนที่มาเรียนจริงในคาบ (สูงสุด ${dashboard.session.rosterCount})</label>
          <input class="field" id="presentInput" type="number" min="0" max="${dashboard.session.rosterCount}" value="${esc(cur)}">
          <div class="btn-row" style="justify-content:flex-end"><button class="button" type="button" data-action="dismiss">ยกเลิก</button><button class="button primary" type="submit">บันทึก</button></div>
        </form>
      `);
      $('#presentForm').onsubmit = async ev => {
        ev.preventDefault();
        const val = $('#presentInput').value;
        dismiss();
        const updated = await rpc('v2_updateConfig', { sessionId: selectedSessionId, presentCount: val === '' ? null : Number(val) });
        applySessionLocally(updated);
        notify('บันทึกจำนวนผู้มาเรียนจริงแล้ว');
      };
    }
    else if (action === 'openRemapPeers') {
      modal('ปรับวงรอบประเมินกรณีมีกลุ่มขาด', `
        <p>เลือกเฉพาะกลุ่มที่มาเรียนและมีผลงานจริง ระบบจะจัดวงรอบใหม่โดยไม่ให้กลุ่มใดประเมินตนเอง</p>
        <form id="remapForm" style="margin-top:12px">
          <div class="group-slot-grid">${dashboard.groups.map(g => `<label class="group-slot" style="cursor:pointer"><input type="checkbox" name="activeGrp" value="${esc(g.groupId)}" ${g.memberIds.length || g.uploadStatus !== 'EMPTY' ? 'checked' : ''}><strong>${esc(g.groupId)}</strong></label>`).join('')}</div>
          <div class="btn-row" style="justify-content:flex-end"><button class="button" type="button" data-action="dismiss">ยกเลิก</button><button class="button primary" type="submit">จัดวงรอบประเมินใหม่</button></div>
        </form>
      `);
      $('#remapForm').onsubmit = async ev => {
        ev.preventDefault();
        const ids = Array.from(document.querySelectorAll('input[name="activeGrp"]:checked')).map(el => el.value);
        await rpc('v2_remapPeers', { sessionId: selectedSessionId, activeGroupIds: ids });
        dismiss(); notify('ปรับวงรอบการประเมินกลุ่มเพื่อนแล้ว'); await refresh(true);
      };
    }
    else if (action === 'toggleOptionalReviews') {
      const updated = await rpc('v2_updateConfig', { sessionId: selectedSessionId, optionalExtraReviews: !dashboard.session.optionalExtraReviews });
      applySessionLocally(updated);
    }
    else if (action === 'toggleProjectorPost') {
      const updated = await rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorPostAggregate: !dashboard.session.projectorPostAggregate });
      applySessionLocally(updated);
    }
    else if (action === 'toggleProjMask') {
      const curMask = projectorLocalView.maskHeader !== null
        ? projectorLocalView.maskHeader
        : ((projection || dashboard)?.session?.projectorMaskHeader !== false);
      const nextMask = !curMask;
      if (isCurrentSessionArchived()) {
        projectorLocalView.maskHeader = nextMask;
        if (wsZoomState) wsZoomState.maskHeader = nextMask;
        render();
      } else {
        projectorLocalView.maskHeader = null;
        const updated = await rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorMaskHeader: nextMask });
        if (wsZoomState) wsZoomState.maskHeader = nextMask;
        applySessionLocally(updated);
      }
    }
    else if (action === 'previewRoster') {
      if (rosterBusy) return;
      rosterBusy = true;
      try {
        rosterPreviewData = await rpc('v2_importRosterPreview', { csvText: rosterCsvCache, mode: rosterModeCache, room: rosterRoomCache });
        render();
      } finally { rosterBusy = false; }
    }
    else if (action === 'commitRoster') {
      if (!rosterPreviewData?.valid || rosterBusy) return;
      rosterBusy = true;
      try {
        const res = await rpc('v2_importRosterCommit', { csvText: rosterCsvCache, mode: rosterModeCache, room: rosterRoomCache, commitHash: rosterPreviewData.commitHash });
        rosterPreviewData = null;
        notify(`นำเข้าทะเบียนนักเรียนสำเร็จ ${res.importedCount} คน`);
        await refresh(true, { refreshSessions: true });
      } finally { rosterBusy = false; }
    }
    else if (action === 'exportDownloadLocal') {
      const exp = await rpc('v2_exportRound', { sessionId: selectedSessionId, saveToDrive: false });
      const tag = exp.manifest.tabName;
      mlDownloadText(`MomentLab_RAW_${tag}.csv`, exp.privateRawCsv, 'text/csv;charset=utf-8');
      mlDownloadText(`MomentLab_ANON_PAIRED_${tag}.csv`, exp.anonymizedSummaryCsv, 'text/csv;charset=utf-8');
      mlDownloadText(`MomentLab_ANON_${tag}.json`, JSON.stringify(exp.anonymizedSummaryJson, null, 2), 'application/json;charset=utf-8');
      notify('ดาวน์โหลดไฟล์ Raw และ Anonymized เรียบร้อยแล้ว');
    }
    else if (action === 'exportSaveDrive') {
      notify('กำลังสร้างไฟล์ส่งออกใน Drive ส่วนตัว...');
      const exp = await rpc('v2_exportRound', { sessionId: selectedSessionId, saveToDrive: true });
      modal('ส่งออกลง Google Drive ส่วนตัวแล้ว', `
        <p>สร้างไฟล์เฉพาะรอบ <strong>${esc(exp.manifest.tabName)}</strong> เรียบร้อยแล้ว:</p>
        <div class="btn-row" style="flex-direction:column;align-items:stretch">
          ${exp.driveFiles.map(f => `<a class="button" href="${esc(f.url)}" target="_blank" rel="noopener">${icon('download')} ${esc(f.fileName)}</a>`).join('')}
        </div>
      `, btn('ปิด', 'dismiss'));
    }
    else if (action === 'loadLegacySummary') {
      legacySummary = await rpc('v2_legacySummary');
      render();
    }
    else if (action === 'teacherLogout') {
      try { await rpc('logout'); } catch {}
      teacherToken = '';
      dashboard = null;
      projection = null;
      try { sessionStorage.removeItem('ml-v2-teacher-token'); } catch {}
      view = 'rooms';
      location.hash = 'rooms';
      await refresh(true);
    }
  } catch (err) {
    notify(err.message, true);
  }
});

// File upload listener for Demo upload, Roster CSV, Worksheet A Page 1 / Page 2 (student) & optional post-class revision (teacher)
document.addEventListener('change', async e => {
  if (view === 'demo' && typeof handleDemoFileChange === 'function' && await handleDemoFileChange(e)) return;
  if (e.target && e.target.id === 'rosterCsvFile' && e.target.files?.[0]) {
    try {
      const text = await e.target.files[0].text();
      rosterCsvCache = text;
      rosterPreviewData = null;
      render();
      notify('โหลดไฟล์ CSV เรียบร้อยแล้ว กด "ตรวจสอบตัวอย่าง (Dry-Run)" เพื่อตรวจข้อมูลก่อนบันทึก');
    } catch {
      notify('ไม่สามารถอ่านไฟล์ CSV ได้ กรุณาตรวจสอบรูปแบบ UTF-8', true);
    }
    return;
  }

  const revInput = e.target.closest('input[data-revision-group]');
  if (revInput && revInput.files?.[0]) {
    const gid = revInput.dataset.revisionGroup;
    try {
      notify(`กำลังบีบอัดและแนบภาพหลังแก้ของกลุ่ม ${gid}...`);
      const compressed = await compressWorksheetImage(revInput.files[0]);
      await rpc('v2_uploadGroupPage', {
        sessionId: selectedSessionId,
        groupId: gid,
        page: 1,
        kind: 'revision',
        mimeType: compressed.mimeType,
        base64Data: compressed.base64Data,
        uploadKey: `rev-${gid}-${uuid().slice(0, 8)}`
      }, 'apiUpload');
      notify(`บันทึกภาพหลังแก้ของกลุ่ม ${gid} เรียบร้อยแล้ว (คงภาพต้นฉบับเดิมไว้)`);
      await refresh(true);
    } catch (err) {
      notify(ML_ERRORS[err.message] || err.message, true);
    } finally {
      revInput.value = '';
    }
    return;
  }

  const teacherUpInput = e.target.closest('input[data-teacher-upload-group]');
  if (teacherUpInput && teacherUpInput.files?.[0]) {
    const gid = teacherUpInput.dataset.teacherUploadGroup;
    const page = Number(teacherUpInput.dataset.teacherUploadPage);
    try {
      notify(`กำลังบีบอัดและอัปโหลดภาพหน้า ${page} ให้กลุ่ม ${gid}...`);
      const compressed = await compressWorksheetImage(teacherUpInput.files[0]);
      await rpc('v2_uploadGroupPage', {
        sessionId: selectedSessionId,
        groupId: gid,
        page,
        kind: 'pre',
        asTeacher: true,
        mimeType: compressed.mimeType,
        base64Data: compressed.base64Data,
        uploadKey: `tchr-pre-${gid}-p${page}-${uuid().slice(0, 8)}`
      }, 'apiUpload');
      invalidateGroupImageCache(selectedSessionId, gid, page);
      notify(`อัปโหลดภาพใบงาน A หน้า ${page} ให้กลุ่ม ${gid} เรียบร้อยแล้ว`);
      await refresh(true);
      await openTeacherGroupImageModal(gid, true);
    } catch (err) {
      notify(ML_ERRORS[err.message] || err.message, true);
    } finally {
      teacherUpInput.value = '';
    }
    return;
  }

  const pageInput = e.target.closest('input[data-upload-page]');
  if (!pageInput || !pageInput.files?.[0]) return;
  if (groupUi.uploadingPage) { pageInput.value = ''; return; }
  const page = Number(pageInput.dataset.uploadPage);
  const file = pageInput.files[0];
  const prevPreview = groupUi.stagedPreviews[page - 1];
  groupUi.uploadingPage = page;
  render();
  try {
    const compressed = await compressWorksheetImage(file);
    const upRes = await rpcRetryBusy('v2_uploadGroupPage', {
      sessionId: studentClaim.sessionId,
      studentId: studentClaim.studentId,
      claimToken: studentClaim.claimToken,
      page,
      mimeType: compressed.mimeType,
      base64Data: compressed.base64Data,
      uploadKey: `upl-${studentClaim.sessionId.slice(0, 8)}-${page}-${uuid().slice(0, 8)}`
    }, 'apiUpload');
    groupUi.stagedPreviews[page - 1] = compressed.dataUrl;
    groupUi.stagedFileIds[page - 1] = upRes?.fileId || null;
    if (studentSnap?.group?.myGroup) {
      if (upRes?.uploadStatus) studentSnap.group.myGroup.uploadStatus = upRes.uploadStatus;
      if (Array.isArray(upRes?.pagesUploaded)) studentSnap.group.myGroup.pagesUploaded = upRes.pagesUploaded;
      if (Array.isArray(upRes?.pageMeta)) studentSnap.group.myGroup.pageMeta = upRes.pageMeta;
      invalidateGroupImageCache(studentClaim.sessionId, studentSnap.group.myGroup.groupId, page);
    }
    notify(`อัปโหลดใบงาน A หน้า ${page} สำเร็จ (${Math.round(compressed.sizeBytes / 1024)} KB)`);
  } catch (err) {
    groupUi.stagedPreviews[page - 1] = prevPreview;
    notify(ML_ERRORS[err.message] || err.message, true);
  } finally {
    pageInput.value = '';
    groupUi.uploadingPage = 0;
    render();
  }
});

$('#teacherEntry').onclick = openTeacherLogin;
$('#menuToggleBtn').onclick = () => setDrawer(!drawerOpen);
$('#drawerBackdrop').onclick = () => setDrawer(false);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (typeof handleDemoEscape === 'function' && handleDemoEscape()) return;
    if (wsZoomState) { wsZoomState = null; render(); return; }
    if (groupUi.peerSplitOpen) { groupUi.peerSplitOpen = false; groupUi.peerSplitScale = 1; render(); return; }
    if (projectorSplitFull) { projectorSplitFull = false; render(); return; }
    if (drawerOpen) setDrawer(false);
  }
});
$('#homeLink').onclick = async e => {
  e.preventDefault();
  view = 'rooms';
  location.hash = 'rooms';
  await refresh(true);
  schedulePoll();
};
$('#modal').addEventListener('click', e => {
  if (e.target === $('#modal')) {
    const r = $('#modal').getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dismiss();
  }
});
document.addEventListener('visibilitychange', () => {
  if (view === 'demo') return;
  if (!document.hidden) { updateQuizClock(); refresh(false); schedulePoll(); }
  else {
    clearTimeout(pollTimer);
    if (['pre', 'post'].includes(view)) flushDraft(view, quizDraft(view));
  }
});
window.addEventListener('pagehide', () => {
  if (view !== 'demo' && ['pre', 'post'].includes(view)) flushDraft(view, quizDraft(view));
});

window.addEventListener('online', () => {
  if (['pre', 'post'].includes(view)) {
    flushDraft(view, quizDraft(view));
    refresh(false);
  }
});

async function init() {
  if (location.hash === '#demo') { loadDemoState(); view = 'demo'; render(); return; }
  if (location.hash === '#teacher' && teacherToken) view = 'teacher';
  render();
  if (HAS_BACKEND) {
    await refresh(true);
    schedulePoll();
  }
}

init();
