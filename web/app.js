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
let serverOffset = 0;
let online = false;
let deviceId = '';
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
  reviewStars: 0,
  reviewComment: '',
  pendingReview: null,
  extraTargetGroupId: '',
  extraPeerImages: [null, null],
  extraReviewStars: 0,
  extraReviewComment: '',
  pendingExtraReview: null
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
let teacherAutoPoll = true;
let projectorClockFull = false;
let projectorSplitFull = false;
let projectorSplitGroupId = '';
let wsZoomState = null; // { title, src, scale, maskHeader }
let simRightPosCm = 70;
let projectorImages = { groupId: '', page1: null, page2: null, loading: false, errors: [null, null] };
let teacherModalImages = { groupId: '', urls: [null, null], errors: [null, null] };
const groupImageCache = new Map();
let activeRefreshPromise = null;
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
  deviceId = localStorage.getItem('ml-v2-device') || uuid();
  localStorage.setItem('ml-v2-device', deviceId);
  const savedRoom = mlStoreGet('ml-v2-room');
  if (ML_CLASSROOMS_UI.some(c => c.classroom === savedRoom)) selectedRoom = savedRoom;
} catch {
  deviceId = uuid();
}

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
    reviewStars: 0,
    reviewComment: '',
    pendingReview: null,
    extraTargetGroupId: '',
    extraPeerImages: [null, null],
    extraReviewStars: 0,
    extraReviewComment: '',
    pendingExtraReview: null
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

function serverNow() { return Date.now() + serverOffset; }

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
    const sent = Date.now();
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
          const srv = res.data?.serverNow ?? res.data?.session?.serverNow;
          if (typeof srv === 'number') serverOffset = srv - (sent + Date.now()) / 2;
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
        const srv = res.data?.serverNow ?? res.data?.session?.serverNow;
        if (typeof srv === 'number') serverOffset = srv - (sent + Date.now()) / 2;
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

  const basePayload = asTeacher
    ? { sessionId: sid, groupId: gid, asTeacher: true }
    : { sessionId: sid, studentId, claimToken, groupId: gid };

  // Fast path: single round-trip page='both'
  try {
    const res = await rpc('v2_getGroupImage', { ...basePayload, page: 'both' }, 'api', { label: `กำลังโหลดภาพใบงาน กลุ่ม ${gid} (2 หน้า)...` });
    const p1 = res.page1 || null;
    const p2 = res.page2 || null;
    const errs = Array.isArray(res.errors) ? res.errors : [null, null];
    if (p1) groupImageCache.set(`${sid}:${gid}:p1:${res.fileIds?.[0] || fileIds?.[0] || 'latest'}`, p1);
    if (p2) groupImageCache.set(`${sid}:${gid}:p2:${res.fileIds?.[1] || fileIds?.[1] || 'latest'}`, p2);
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
      if (r.dataUrl) groupImageCache.set(pg === 1 ? k1 : k2, r.dataUrl);
    } catch (err) {
      if (err?.code !== 'IMAGE_NOT_FOUND') out.errors[pg - 1] = err.message || 'โหลดภาพไม่สำเร็จ';
    }
  }));
  return out;
}

/** Auto-retry helper for BUSY lock contention during classroom bursts (preserves exact submissionKey). */
async function rpcRetryBusy(action, data = {}, endpoint = 'api', maxRetries = 2) {
  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await rpc(action, data, endpoint);
    } catch (err) {
      lastErr = err;
      if (err?.code === 'BUSY' && attempt < maxRetries) {
        await new Promise(r => setTimeout(r, 750 + attempt * 500 + Math.floor(Math.random() * 450)));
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
  return mlStoreGet(mlClaimKey(sessionId), null);
}

function saveClaimForSession(claimObj) {
  if (!claimObj?.sessionId) return;
  studentClaim = claimObj;
  mlStoreSet(mlClaimKey(claimObj.sessionId), claimObj);
}

function loadDrafts() {
  if (!studentClaim) return;
  preDraft = mlStoreGet(mlDraftKey(studentClaim.sessionId, studentClaim.studentId, 'pre'), {
    answers: {}, predictPositionCm: '', predictReason: '', pending: null
  });
  postDraft = mlStoreGet(mlDraftKey(studentClaim.sessionId, studentClaim.studentId, 'post'), {
    answers: {}, selfAssess: '', nextStep: '', pending: null
  });
}

function savePreDraft() {
  if (!studentClaim) return;
  mlStoreSet(mlDraftKey(studentClaim.sessionId, studentClaim.studentId, 'pre'), preDraft);
}

function savePostDraft() {
  if (!studentClaim) return;
  mlStoreSet(mlDraftKey(studentClaim.sessionId, studentClaim.studentId, 'post'), postDraft);
}

function effectiveStudentPhase(sess) {
  if (!sess) return null;
  // Timer is strictly a pacing cue; ONLY the teacher advancing/closing changes phase!
  return sess.phase;
}

function purposeBadge(purpose) {
  const p = String(purpose || 'TEST').toUpperCase();
  const cls = p === 'REAL' ? 'real' : (p === 'PILOT' ? 'pilot' : 'test');
  const label = p === 'REAL' ? 'REAL · การสอนจริง' : (p === 'PILOT' ? 'PILOT · ทดลองนำร่อง' : 'TEST · ทดสอบระบบ');
  return `<span class="pill ${cls}">${label}</span>`;
}

function footerHtml() {
  return `<footer class="footnote"><span>Moment Lab Classroom V2.0 · โมเมนต์ของแรงและสมดุลต่อการหมุน</span><span>แบบจำลองช่วยอธิบาย · ควบคู่การทดลองจริงด้วยไม้เมตร</span></footer>`;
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
        <h3>ทดสอบระบบ (จำลองนักเรียนครบ 1 คาบ + ดูผลสอบจริงทันที)</h3>
        <p>ทดลองทำตั้งแต่ยืนยันตัวตน, Precheck + Predict, งานกลุ่ม (แนบภาพจำลอง · กดให้ดาว · คอมเมนต์เพื่อน) จนจบ Postcheck + Exit Ticket พร้อมดูผลสอบและตารางเปรียบเทียบก่อน–หลังโดยไม่กระทบฐานข้อมูลจริง และกดล้างแคชได้ทุกเมื่อ</p>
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

  const prePrep = Boolean(active && phase === 'PREP');
  const preOpen = Boolean(active && phase === 'PRE_OPEN');
  const preAccessible = preOpen || preDone || prePrep;
  const groupPhases = ['GROUP_REGISTER', 'GROUP_UPLOAD', 'PEER_REVIEW', 'GROUP_DISCUSS'];
  const groupOpen = Boolean(active && groupPhases.includes(phase));
  const groupViewable = Boolean(active && ['B_PRACTICE', 'POST_OPEN', 'POST_CLOSED', 'ARCHIVED'].includes(phase) && hasSnap && studentSnap.group?.myGroup);
  const postOpen = Boolean(active && phase === 'POST_OPEN');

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
    phase === 'GROUP_REGISTER' ? 'เปิดลงทะเบียนกลุ่ม' :
    phase === 'GROUP_UPLOAD' ? 'เปิดแนบใบงาน A' :
    phase === 'PEER_REVIEW' ? 'เปิดประเมินเพื่อน' :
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
      : active && ['POST_CLOSED', 'ARCHIVED'].includes(phase)
        ? '<span class="pill closed">ปิดรับแล้ว</span>'
        : '<span class="pill locked">ยังไม่เปิด</span>';

  return `
    <div class="menu-header">
      <div>
        <button class="button" data-action="goRooms">${icon('back')} เปลี่ยนห้องเรียน</button>
      </div>
      <div class="actions">
        ${active ? purposeBadge(active.purpose) : ''}
        <span class="pill ${active ? 'open' : 'locked'}">${esc(selectedRoom)} · ${active ? esc(ML_PHASE_META[phase]?.short || phase) : 'ยังไม่เปิดรอบ'}</span>
        ${btn('อัปเดตสถานะ', 'refresh', '', 'refresh')}
      </div>
    </div>

    <div style="margin-bottom:18px">
      <h1>ห้อง ${esc(selectedRoom)}</h1>
      <p class="muted" style="font-size:13px;margin-top:4px">${active ? `${esc(active.label)} · ${esc(ML_PHASE_META[phase]?.label || '')}` : 'ยังไม่มีรอบกิจกรรมที่เปิดสำหรับห้องนี้ กรุณารอสัญญาณจากครูผู้สอน'}</p>
    </div>

    ${phase === 'PREP' ? `<div class="inline-notice" style="margin-bottom:18px;font-size:13px"><strong>เตรียมเริ่มกิจกรรมที่ 1:</strong> กดเมนู <strong>1. Precheck + Predict</strong> เพื่อพิมพ์รหัส 5 หลักเช็กชื่อรอไว้ก่อนได้เลย เมื่อครูกดเริ่มจับเวลาแบบทดสอบจะเปิดอัตโนมัติ</div>` : ''}
    ${phase === 'B_PRACTICE' ? `<div class="inline-notice" style="margin-bottom:18px;font-size:13px"><strong>ช่วงที่ 6 · ฝึกประยุกต์ใช้ (ใบงาน B กระดาษ):</strong> พักการใช้งานมือถือ ลองตั้งต้นทำใบงาน B บนกระดาษโดยปรึกษาเพื่อนได้ (ที่เหลือเอาไปทำต่อส่งคาบหน้า) เมื่อครูให้สัญญาณจึงเปิดเมนู <strong>Postcheck + Exit Ticket</strong></div>` : ''}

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
        <p>ตรวจสอบความรู้เดิม 3 ข้อ และคาดการณ์ก่อนทดลอง 1 ข้อ ส่งครั้งเดียวโดยไม่เฉลยระหว่างทำ</p>
        <span class="menu-cta">${preDone ? 'ดูใบยืนยันการส่ง' : preOpen ? 'เข้าทำ Precheck + Predict' : prePrep ? (hasSnap ? 'เข้าหน้ารอเริ่มจับเวลา' : 'ยืนยันรหัส 5 หลัก รอครูเริ่ม') : 'รอครูเปิดกิจกรรม'} ${preAccessible ? icon('arrow') : icon('lock')}</span>
      </button>

      <button class="menu-card ${groupOpen || groupViewable ? 'open' : 'locked'}" data-open-menu="group" aria-disabled="${!(groupOpen || groupViewable)}">
        <div class="menu-card-head">
          <span class="menu-icon">${icon('users')}</span>
          ${groupPill}
        </div>
        <h2>2. งานกลุ่ม</h2>
        <p>ตัวแทนลงทะเบียนสมาชิก แนบภาพใบงาน A 2 หน้า ประเมินกลุ่มเพื่อนด้วยดาวและเหตุผล และอ่านข้อเสนอแนะ</p>
        <span class="menu-cta">${groupOpen ? groupSub : groupViewable ? 'ดูข้อเสนอแนะของกลุ่ม' : 'รอครูเปิดงานกลุ่ม'} ${groupOpen || groupViewable ? icon('arrow') : icon('lock')}</span>
      </button>

      <button class="menu-card ${postOpen || postDone ? 'open' : 'locked'}" data-open-menu="post" aria-disabled="${!(postOpen || postDone)}">
        <div class="menu-card-head">
          <span class="menu-icon">${icon('check')}</span>
          ${postPill}
        </div>
        <h2>3. Postcheck + Exit Ticket</h2>
        <p>ตรวจสอบความเข้าใจด้วยตนเองหลังฝึกใบงาน B (4 ข้อสั้น + ประเมินตนเองและสะท้อนการเรียนรู้)</p>
        <span class="menu-cta">${postDone ? 'ดูใบยืนยันการส่ง' : postOpen ? 'เข้าทำ Postcheck + Exit Ticket' : 'รอครูเปิดช่วงที่ 7'} ${postOpen || postDone ? icon('arrow') : icon('lock')}</span>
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
        </div>
        <div class="btn-row" style="justify-content:center">
          <button class="button primary" data-action="goRoom">${icon('back')} กลับหน้าเมนู 3 กิจกรรม</button>
        </div>
      </section>
      ${footerHtml()}
    `;
  }

  if (phase === 'PREP') {
    const preMin = Math.max(1, Math.round((s.preDurationMs || 180000) / 60000));
    return `
      <section class="stage">
        <div class="ready-orbit">${icon('check')}</div>
        <h1>เช็กชื่อเรียบร้อยแล้ว · รอครูเริ่มจับเวลา</h1>
        <p>เปิดหน้าจอนี้ค้างไว้ได้เลย เมื่อครูกดเริ่มจับเวลา <strong>Precheck + Predict (${preMin} นาที)</strong> แบบทดสอบ 4 ข้อจะแสดงขึ้นอัตโนมัติทันที</p>
        <div class="student-tag">${esc(st.displayFirst)} ${esc(st.displayLast)} · เลขที่ ${st.displayNo} · รหัส ${esc(st.studentId)}</div>
        <div class="btn-row" style="justify-content:center">
          <button class="button primary" data-action="refresh">${icon('refresh')} อัปเดตสถานะตอนนี้</button>
          <button class="button" data-action="goRoom">${icon('back')} กลับหน้าเมนู</button>
        </div>
      </section>
      ${footerHtml()}
    `;
  }

  if (phase !== 'PRE_OPEN' && !preDraft.pending) {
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
  const lockedInputs = Boolean(preDraft.pending || phase !== 'PRE_OPEN');

  return `
    <div class="student-quiz">
      <div style="margin-bottom:12px">
        <button class="button" data-action="goRoom">${icon('back')} กลับหน้าเมนู (คำตอบร่างยังคงอยู่)</button>
      </div>
      <div class="quiz-sticky">
        <div>
          <h2>Precheck + Predict (4 ข้อชุดเดียว)</h2>
          <p>${esc(st.displayFirst)} ${esc(st.displayLast)} · เลขที่ ${st.displayNo} · <span id="preProgress">Precheck ${answeredCount}/3 ข้อ</span></p>
        </div>
        <div style="text-align:right">
          <p data-clock-status>${mlTimerState(s, serverNow).visible ? (mlTimerState(s, serverNow).expired ? '⏰ หมดเวลา (รีบกดส่งก่อนครูปิด)' : mlTimerState(s, serverNow).paused ? '⏸ พักเวลาชั่วคราว' : 'เวลาที่เหลือ') : 'ยังไม่จับเวลา'}</p>
          <div class="timer" data-clock data-timer-zone="${mlTimerState(s, serverNow).zone}">${mlFormatClock(s.phaseDeadline, serverNow, s.preDurationMs, s.timerPausedRemainingMs)}</div>
        </div>
      </div>

      ${preDraft.pending ? `<div class="unknown">ส่งคำตอบแล้วแต่ยังไม่ได้รับการยืนยันจากเซิร์ฟเวอร์ สามารถกดปุ่มด้านล่างเพื่อตรวจสอบการส่งซ้ำด้วยรหัสอ้างอิงเดิมได้โดยไม่บันทึกซ้ำ</div>` : ''}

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
  const canRegister = ['GROUP_REGISTER', 'GROUP_UPLOAD'].includes(phase) && (!myGroup || myGroup.uploadStatus !== 'FINALIZED');
  const teacherUnlockedEdit = phase !== 'GROUP_UPLOAD' && phase !== 'ARCHIVED' && Boolean(myGroup?.canEditUpload) && myGroup?.uploadStatus !== 'FINALIZED';
  const canUpload = (phase === 'GROUP_UPLOAD' && Boolean(myGroup)) || teacherUnlockedEdit;
  const canReview = phase === 'PEER_REVIEW' && Boolean(myGroup) && !teacherUnlockedEdit;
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

  // Section 1: Registration (shown during GROUP_REGISTER, if not yet registered, or when editing members in GROUP_UPLOAD)
  const showMemberEditor = phase === 'GROUP_REGISTER'
    || (phase === 'GROUP_UPLOAD' && !myGroup)
    || (phase === 'GROUP_UPLOAD' && Boolean(myGroup) && myGroup.uploadStatus !== 'FINALIZED' && myGroup.isRepresentative && groupUi.editingMembers);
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
          ${phase === 'GROUP_UPLOAD' && !finalized && myGroup.isRepresentative ? `<button type="button" class="tiny" data-action="toggleEditGroupMembers">${icon('edit')} แก้ไขสมาชิกกลุ่ม</button>` : ''}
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
            ตรวจสอบภาพที่ส่งด้านล่างอีกครั้ง หากภาพไม่ชัดหรือส่งผิดหน้า สามารถกดปุ่ม <strong>แก้ไข / ลบภาพแล้วโพสใหม่</strong> ได้จนกว่าครูจะเปิดช่วงประเมินกลุ่มเพื่อน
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
            <button class="button" data-action="reopenGroupUpload" ${submitting ? 'disabled' : ''}>${icon('edit')} แก้ไข / ลบภาพแล้วโพสใหม่</button>
            <button class="button primary" data-action="goRoom">${icon('back')} กลับหน้าเมนู</button>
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
                    <input type="file" accept="image/*" data-upload-page="${page}" style="display:none" ${isBusy ? 'disabled' : ''}>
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
    // Section 3: Peer Assessment (+ optional extra group voting when teacher enables it)
    const peer = gCtx.assignedPeer;
    const submittedRev = gCtx.mySubmittedReview;
    const extraTargets = gCtx.extraReviewTargets || [];
    const extraSelected = extraTargets.find(t => t.groupId === groupUi.extraTargetGroupId) || null;
    const extraSubmittedList = (gCtx.mySubmittedReviews || []).filter(r => !peer || r.toGroupId !== peer.targetGroupId);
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
                      <button type="button" class="button" data-action="loadExtraPeerImages">${icon('eye')} โหลดภาพใบงานของกลุ่ม ${esc(extraSelected.groupId)}</button>
                    </div>
                    <div class="upload-grid">
                      ${[0, 1].map(idx => `<div class="upload-slot">
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                          <strong>ผลงานกลุ่ม ${esc(extraSelected.groupId)} · หน้า ${idx + 1}</strong>
                          ${groupUi.extraPeerImages[idx] ? `<button type="button" class="tiny" data-zoom-extra-peer="${idx + 1}">🔍 ซูมดูภาพ</button>` : ''}
                        </div>
                        <div class="upload-preview-wrap">
                          ${groupUi.extraPeerImages[idx] ? `<img src="${groupUi.extraPeerImages[idx]}" alt="ผลงานกลุ่มเพื่อนหน้า ${idx + 1}" data-zoom-extra-peer="${idx + 1}" title="แตะเพื่อขยายดูภาพ">` : `<span class="muted" style="font-size:12px">กดปุ่มด้านบนเพื่อเปิดดูภาพ</span>`}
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
          <div class="btn-row"><button class="button primary" data-action="goRoom">${icon('back')} กลับหน้าเมนู</button></div>
        ` : `
          <div style="margin:16px 0">
            ${peer.uploadStatus !== 'FINALIZED' && peer.source !== 'paper' ? `<div class="inline-notice warning" style="margin-bottom:12px">กลุ่ม ${esc(peer.targetGroupId)} กำลังแก้ไขหรืออัปโหลดภาพใบงาน A อยู่ สามารถกดปุ่มด้านล่างเพื่อโหลดภาพล่าสุดอีกครั้ง</div>` : ''}
            ${peer.hasPage1 || peer.hasPage2 ? `
              <div class="btn-row" style="margin-top:0;margin-bottom:12px">
                <button class="button" data-action="loadPeerImages">${icon('eye')} ${groupUi.peerImages[0] || groupUi.peerImages[1] ? `โหลดภาพล่าสุดของกลุ่ม ${esc(peer.targetGroupId)}` : `โหลดภาพใบงานของกลุ่ม ${esc(peer.targetGroupId)}`}</button>
              </div>
              <div class="upload-grid">
                ${[0, 1].map(idx => `<div class="upload-slot">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                    <strong>ผลงานกลุ่ม ${esc(peer.targetGroupId)} · หน้า ${idx + 1}</strong>
                    ${groupUi.peerImages[idx] ? `<button type="button" class="tiny" data-zoom-peer="${idx + 1}">🔍 ซูมดูภาพ</button>` : ''}
                  </div>
                  <div class="upload-preview-wrap">
                    ${groupUi.peerImages[idx] ? `<img src="${groupUi.peerImages[idx]}" alt="ผลงานกลุ่มเพื่อนหน้า ${idx + 1}" data-zoom-peer="${idx + 1}" title="แตะเพื่อขยายดูภาพ">` : `<span class="muted" style="font-size:12px">กดปุ่มด้านบนเพื่อเปิดดูภาพ</span>`}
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

  return `
    <div style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <button class="button" data-action="goRoom">${icon('back')} กลับหน้าเมนู</button>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <button class="button" data-action="refresh" style="min-height:38px;padding:6px 12px">${icon('refresh')} รีเฟรช</button>
        ${ML_SOFT_TIMED_PHASES.includes(phase) && mlTimerState(s, serverNow).visible ? `<span class="pill warn" style="font-size:0.86rem">${mlTimerState(s, serverNow).paused ? '⏸ พักเวลา' : '⏱ เหลือเวลา'} <strong data-clock>${mlFormatClock(s.phaseDeadline, serverNow, ML_ACTIVITY_TIMER_DEFAULTS_MS[phase], s.timerPausedRemainingMs)}</strong></span>` : ''}
        <span class="pill open">${esc(ML_PHASE_META[phase]?.short || phase)}</span>
      </div>
    </div>
    ${bodyHtml}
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
        <p>ขอบคุณที่ตั้งใจทำด้วยตนเอง · กรุณาเก็บมือถือและร่วมถาม–ตอบสรุปบทเรียนกับครู<br>ไม่ต้องดูคะแนนในคาบเรียน</p>
        <div class="student-tag">${esc(st.displayFirst)} ${esc(st.displayLast)} · เลขที่ ${st.displayNo} · รหัส ${esc(st.studentId)}</div>
        <div class="receipt">
          <strong>หลักฐานยืนยันจากเซิร์ฟเวอร์</strong><br>
          รหัสอ้างอิง: ${esc(studentSnap.postReceipt.receipt)}<br>
          เวลาบันทึก: ${mlFormatTime(studentSnap.postReceipt.submittedAtServer)}
        </div>
        <div class="btn-row" style="justify-content:center">
          <button class="button primary" data-action="goRoom">${icon('back')} กลับหน้าเมนู 3 กิจกรรม</button>
        </div>
      </section>
      ${footerHtml()}
    `;
  }

  // One-tap identity re-confirmation before opening Postcheck (blueprint §2.1 & Phase 4)
  if (postIdentityConfirmedFor !== `${s.sessionId}:${st.studentId}` && phase === 'POST_OPEN') {
    return `
      <div class="card-box">
        <button class="button" data-action="goRoom" style="margin-bottom:14px">${icon('back')} กลับหน้าเมนู</button>
        <h1>ยืนยันข้อมูลก่อนทำ Postcheck + Exit Ticket</h1>
        <p>ตรวจสอบว่าเป็นข้อมูลของตนเอง (ทำด้วยตนเองเงียบ ๆ ในช่วงที่ 7 · 5 นาที)</p>
        <div class="id-summary-box">
          <div class="id-summary-row"><span>รหัสนักเรียน</span><strong>${esc(st.studentId)}</strong></div>
          <div class="id-summary-row"><span>ชื่อ–นามสกุล</span><strong>${esc(st.displayFirst)} ${esc(st.displayLast)}</strong></div>
          <div class="id-summary-row"><span>เลขที่ / ห้อง</span><strong>เลขที่ ${st.displayNo} · ${esc(st.room)}</strong></div>
        </div>
        <div class="btn-row">
          <button class="button primary" data-action="confirmPostIdentity">${icon('check')} ใช่ ข้อมูลของฉัน · เริ่มทำ Postcheck</button>
          <button class="button" data-action="switchStudent">เปลี่ยนรหัสนักเรียน</button>
        </div>
      </div>
      ${footerHtml()}
    `;
  }

  if (phase !== 'POST_OPEN' && !postDraft.pending) {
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
  const locked = Boolean(postDraft.pending || phase !== 'POST_OPEN');
  const ansCount = ['POST-1', 'POST-2', 'POST-3', 'POST-4'].filter(id => postDraft.answers?.[id]).length;

  return `
    <div class="student-quiz">
      <div style="margin-bottom:12px">
        <button class="button" data-action="goRoom">${icon('back')} กลับหน้าเมนู</button>
      </div>
      <div class="quiz-sticky">
        <div>
          <h2>Postcheck + Exit Ticket (ทำด้วยตนเอง)</h2>
          <p>${esc(st.displayFirst)} ${esc(st.displayLast)} · เลขที่ ${st.displayNo} · <span id="postProgress">ตอบแล้ว ${ansCount}/4 ข้อ</span></p>
        </div>
        <div style="text-align:right">
          <p data-clock-status>${mlTimerState(s, serverNow).visible ? (mlTimerState(s, serverNow).expired ? '⏰ หมดเวลา (รีบกดส่งก่อนครูปิด)' : mlTimerState(s, serverNow).paused ? '⏸ พักเวลาชั่วคราว' : 'เวลาที่เหลือ') : 'ยังไม่จับเวลา'}</p>
          <div class="timer" data-clock data-timer-zone="${mlTimerState(s, serverNow).zone}">${mlFormatClock(s.phaseDeadline, serverNow, s.postDurationMs, s.timerPausedRemainingMs)}</div>
        </div>
      </div>

      ${postDraft.pending ? `<div class="unknown">ส่งแล้วแต่ยังไม่ได้รับการยืนยัน กดส่งซ้ำด้วยคำตอบเดิมได้โดยไม่บันทึกซ้ำ</div>` : ''}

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

function phaseNextButtonLabel(s) {
  if (!s) return '';
  const pMeta = ML_PHASE_META[s.phase] || {};
  if (s.phase === 'PREP') {
    const preMin = Math.max(1, Math.round((s.preDurationMs || 180000) / 60000));
    return `เริ่มจับเวลา Precheck + Predict (${preMin} นาที)`;
  }
  if (s.phase === 'B_PRACTICE') {
    const postMin = Math.max(1, Math.round((s.postDurationMs || 300000) / 60000));
    return `เริ่มช่วง 7 Postcheck + Exit Ticket (${postMin} นาที)`;
  }
  return pMeta.nextLabel || '';
}

function buildTeacherLiveProgressText(d) {
  const s = d.session;
  const c = d.counts;
  const sh = d.starHighlights;
  const ph = s.phase;
  if (ph === 'PREP') return `เช็กชื่อพร้อมแล้ว ${c.confirmedCount}/${c.rosterCount} คน`;
  if (ph === 'PRE_OPEN' || ph === 'PRE_CLOSED' || ph === 'DEMO') return `ส่ง Precheck + Predict แล้ว ${c.preDigitalCount + c.prePaperCount}/${c.rosterCount} คน`;
  if (ph === 'GROUP_REGISTER') return `ลงทะเบียนกลุ่มแล้ว ${c.groupsRegistered}/${s.groupCount} กลุ่ม`;
  if (ph === 'GROUP_UPLOAD') return `ส่งภาพใบงาน A ครบ 2 หน้า ${c.groupsFinalized}/${s.groupCount} กลุ่ม`;
  if (ph === 'PEER_REVIEW' || ph === 'GROUP_DISCUSS') {
    let txt = `ส่งรีวิวแล้ว ${c.reviewsSubmitted}/${s.groupCount} คู่`;
    if (sh?.effectivePresenterGroupId) txt += ` · ⭐ ตัวแทนพรีเซนต์: ${sh.effectivePresenterGroupId}`;
    else if (sh?.topGroupIds?.length) txt += ` · ⭐ ดาวสูงสุด (${sh.maxStars}★): ${sh.topGroupIds.join(', ')}`;
    return txt;
  }
  if (ph === 'B_PRACTICE') return s.phaseDeadline ? 'กำลังจับเวลาลองทำใบงาน B (ที่เหลือส่งคาบหน้า)' : 'ช่วงคุยเรื่องประแจ (ยังไม่จับเวลา)';
  if (ph === 'POST_OPEN' || ph === 'POST_CLOSED' || ph === 'ARCHIVED') return `ส่ง Postcheck + Exit แล้ว ${c.postDigitalCount + c.postPaperCount}/${c.rosterCount} คน`;
  return `ยืนยันตัวตนแล้ว ${c.confirmedCount}/${c.rosterCount} คน`;
}

function renderTeacherView() {
  const allSess = sessionsMeta?.sessions || [];
  const readyCount = sessionsMeta?.readyCount || 0;
  const maxSess = sessionsMeta?.maxSessions || 10;
  const activeGuide = dashboard ? (ML_TEACHING_GUIDE[dashboard.session.phase] || null) : null;

  const headerControls = `
    <div class="page-heading">
      <div>
        <h1>ศูนย์ควบคุมครู · Moment Lab Classroom</h1>
        <p>บริหารรอบกิจกรรม 60 นาที · ระบบแนะนำแท็บและจอฉายให้อัตโนมัติตามช่วงการสอน</p>
      </div>
      <div class="actions">
        ${btn('ผังสอน 60 นาที', 'openLessonMap', '', 'book')}
        ${btn('สร้างรอบใหม่', 'openCreateSession', 'primary', 'plus')}
        ${dashboard ? btn('จอฉาย (Projector)', 'openProjector', '', 'screen') : ''}
        ${btn('รีเฟรช', 'refresh', '', 'refresh')}
        <button class="button ${teacherAutoPoll ? 'lime' : ''}" data-action="toggleAutoPoll">${icon('clock')} ${teacherAutoPoll ? 'อัปเดตอัตโนมัติ: เปิด' : 'อัปเดตอัตโนมัติ: ปิด'}</button>
        ${btn('ออกจากระบบครู', 'teacherLogout', '', 'shield')}
      </div>
    </div>
    <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:16px">
      <label class="classroom-picker" style="margin:0">รอบกิจกรรม (${readyCount}/${maxSess} รอบ)
        <select class="field" id="sessionPicker" style="width:auto;min-width:250px">
          ${allSess.length ? allSess.map(s => `<option value="${esc(s.sessionId)}" ${s.sessionId === selectedSessionId ? 'selected' : ''}>[${esc(s.tabName)}] ${esc(s.room)} · ${esc(s.label)} (${esc(s.purpose)}) ${s.isActive && !s.isArchived ? '★ ACTIVE' : '· ARCHIVED'}</option>`).join('') : '<option value="">ยังไม่มีรอบกิจกรรม</option>'}
        </select>
      </label>
      <div class="subtabs" style="margin:0">
        ${[['overview', 'ภาพรวม & Precheck'], ['groups', 'งานกลุ่ม & ประเมินเพื่อน'], ['outcomes', 'Postcheck & เปรียบเทียบ'], ['roster', 'ทะเบียน & ส่งออก']].map(([id, lbl]) => {
          const isRec = activeGuide && !dashboard?.session?.isArchived && activeGuide.tab === id;
          return `<button class="subtab ${teacherTab === id ? 'active' : ''} ${isRec ? 'recommended' : ''}" data-teacher-tab="${id}">${lbl}${isRec ? '<span class="subtab-now-tag">ตอนนี้</span>' : ''}</button>`;
        }).join('')}
      </div>
    </div>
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

  let bannerHtml = '';
  if (dashboard) {
    const s = dashboard.session;
    const isArch = s.isArchived || !allSess.find(x => x.sessionId === s.sessionId)?.isActive;
    const pMeta = ML_PHASE_META[s.phase] || {};
    const guide = ML_TEACHING_GUIDE[s.phase] || null;
    const stepList = ['PREP', 'PRE_OPEN', 'PRE_CLOSED', 'DEMO', 'GROUP_REGISTER', 'GROUP_UPLOAD', 'PEER_REVIEW', 'GROUP_DISCUSS', 'B_PRACTICE', 'POST_OPEN', 'POST_CLOSED', 'ARCHIVED'];
    const curIdx = stepList.indexOf(s.phase);
    const isHardTimed = s.phase === 'PRE_OPEN' || s.phase === 'POST_OPEN';
    const isSoftTimed = ML_SOFT_TIMED_PHASES.includes(s.phase);
    const isTimablePhase = isHardTimed || isSoftTimed;
    const tState = mlTimerState(s, serverNow);
    const hasTimerVisible = Boolean(isTimablePhase && tState.visible);
    const hasRunningTimer = Boolean(isTimablePhase && tState.running);
    const defaultPhaseMin = isHardTimed
      ? Math.max(1, Math.round(((s.phase === 'PRE_OPEN' ? s.preDurationMs : s.postDurationMs) || 180000) / 60000))
      : Math.round((ML_ACTIVITY_TIMER_DEFAULTS_MS[s.phase] || 180000) / 60000);
    const nextBtnLabel = phaseNextButtonLabel(s);
    const liveProgress = buildTeacherLiveProgressText(dashboard);
    const sh = dashboard.starHighlights;
    const quickProjTargetGroup = (s.phase === 'GROUP_DISCUSS' && (sh?.effectivePresenterGroupId || sh?.topGroupIds?.[0])) || '';
    const quickProjLabel = guide?.projectorBtn
      ? (quickProjTargetGroup && guide.projectorMode === 'GROUP' ? `ฉายผลงานกลุ่มพรีเซนต์ (${quickProjTargetGroup}) ปิดบังชื่อ` : guide.projectorBtn)
      : '';

    let timerBoxHtml = '';
    if (hasTimerVisible) {
      const fbMs = isHardTimed ? (s.phase === 'PRE_OPEN' ? s.preDurationMs : s.postDurationMs) : ML_ACTIVITY_TIMER_DEFAULTS_MS[s.phase];
      timerBoxHtml = `
        <div class="teacher-timer-box" data-timer-zone="${tState.zone}">
          <div class="teacher-timer-label" data-clock-status>${esc(tState.expired ? '⏰ หมดเวลาแล้ว (ค้างไว้รอครูกดปิดเอง)' : tState.paused ? '⏸ พักเวลาชั่วคราว (กิจกรรมยังเปิดอยู่)' : 'เวลากระตุ้นกิจกรรม (ปิดรับเมื่อครูกดเอง)')}</div>
          <div class="teacher-timer-val" data-clock data-timer-zone="${tState.zone}">${mlFormatClock(s.phaseDeadline, serverNow, fbMs, s.timerPausedRemainingMs)}</div>
          ${!isArch ? `
            <div class="teacher-timer-actions">
              ${tState.paused
                ? `<button class="tiny" data-timer-action="resume">▶ เดินต่อ</button>`
                : `<button class="tiny" data-timer-action="pause">⏸ พักเวลา</button>`}
              <button class="tiny" data-timer-action="extend">+1 นาที</button>
              <button class="tiny" data-timer-action="start">↻ เริ่มใหม่</button>
              <button class="tiny" data-action="openFullscreenClock">⛶ ฉายเต็มจอ</button>
            </div>
          ` : ''}
        </div>
      `;
    } else if (isTimablePhase && !isArch) {
      timerBoxHtml = `
        <div class="teacher-timer-box">
          <div class="teacher-timer-label">${s.phase === 'B_PRACTICE' ? 'ช่วงคุยประแจ (ไม่จับเวลา)' : 'ยังไม่จับเวลา (กิจกรรมยังเปิดอยู่)'}</div>
          <button class="button primary" data-timer-action="start" style="min-height:40px;margin-top:4px">${icon('clock')} ${s.phase === 'B_PRACTICE' ? 'เริ่มจับเวลาใบงาน B (3 นาที)' : `เริ่มจับเวลา (${defaultPhaseMin} นาที)`}</button>
        </div>
      `;
    } else if (!isArch) {
      timerBoxHtml = `<div class="teacher-timer-box"><span class="pill done">ไม่จับเวลา · คุย/สาธิตสบาย ๆ</span></div>`;
    }

    bannerHtml = `
      <section class="teacher-topbar-card ${isArch ? 'archived-banner' : ''}">
        <div class="teacher-topbar-row">
          <div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <span class="pill ${isArch ? 'archived' : 'live'}">${isArch ? 'ARCHIVED · อ่านอย่างเดียว' : 'ACTIVE SESSION'}</span>
              ${purposeBadge(s.purpose)}
              <span class="teacher-banner-meta">${esc(s.tabName)} · ${esc(s.room)}</span>
              ${s.joinPin ? `<span class="pill warn">PIN เข้าคาบ: ${esc(s.joinPin)}</span>` : ''}
            </div>
            <h2>${esc(s.label)} — ${esc(pMeta.label || s.phase)}</h2>
            <p>ทะเบียน ${s.rosterCount} คน · ผู้มาเรียนจริงที่ครูยืนยัน: ${s.presentCount ?? 'ยังไม่ระบุ'} · <strong>${esc(liveProgress)}</strong></p>
          </div>
          ${timerBoxHtml}
        </div>

        ${guide ? `
          <div class="guideline-strip" id="teacherGuidelineStrip" aria-label="แผนลำดับกิจกรรม 60 นาที">
            ${ML_GUIDELINE_TIMELINE.map((st, idx) => {
              const isCur = st.phase === s.phase;
              const isDone = curIdx >= 0 && idx < curIdx;
              const isNext = curIdx >= 0 && idx === curIdx + 1;
              return `<div class="guide-step ${isCur ? 'current' : isDone ? 'done' : isNext ? 'next' : ''}">
                <div class="guide-step-top">
                  <span class="guide-step-num">${isDone ? '✓' : st.num}</span>
                  <span class="guide-step-badge">${isCur ? '▶ ตอนนี้' : isNext ? 'ถัดไป →' : esc(st.time)}</span>
                </div>
                <strong class="guide-step-title">${esc(st.title)}</strong>
                <small class="guide-step-sub">${esc(st.group)}</small>
              </div>`;
            }).join('')}
          </div>

          <div class="teacher-copilot-box" id="teacherCopilotBox">
            <div class="copilot-head">
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                <span class="pill live">📍 ตอนนี้ถึงกิจกรรมนี้</span>
                <span class="pill open">${esc(guide.stage)}</span>
                <strong>${esc(guide.title)}</strong>
              </div>
              <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
                ${pMeta.next ? `<span class="pill test">⏭ ถัดไป: ${esc(ML_PHASE_META[pMeta.next]?.short || pMeta.next)}</span>` : ''}
                <span class="pill ${hasRunningTimer ? 'warn' : 'test'}">${esc(guide.timing)}</span>
              </div>
            </div>
            <div class="copilot-grid">
              <div class="copilot-cell"><small>นักเรียนใช้หน้าไหน</small><strong>${esc(guide.studentMenu)}</strong></div>
              <div class="copilot-cell">
                <small>ครูควรดูหน้าไหนตอนนี้</small>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                  <strong>แท็บ “${esc(guide.tabLabel)}”</strong>
                  ${teacherTab !== guide.tab ? `<button class="tiny" data-teacher-tab="${esc(guide.tab)}">ไปแท็บนี้ทันที →</button>` : `<span class="copilot-here">✓ อยู่หน้านี้แล้ว</span>`}
                </div>
              </div>
              <div class="copilot-cell"><small>ความคืบหน้าสด</small><strong>${esc(liveProgress)}</strong></div>
            </div>
            ${guide.steps?.length ? `
              <ol class="copilot-steps">
                ${guide.steps.map(stepTxt => `<li>${esc(stepTxt)}</li>`).join('')}
              </ol>
            ` : ''}
            <p class="copilot-cue"><strong>บทพูด/ทริคครูตอนนี้:</strong> ${esc(guide.cue)}</p>
          </div>
        ` : ''}

        <div class="phase-stepper" style="display:none">
          ${stepList.map((ph, idx) => `<span class="phase-chip ${idx === curIdx ? 'current' : idx < curIdx ? 'done' : ''}">${esc(ML_PHASE_META[ph]?.short || ph)}</span>`).join('')}
        </div>
        ${!isArch ? `
          <div class="btn-row" style="margin-top:10px">
            ${pMeta.next ? `<button class="button lime" data-next-phase="${pMeta.next}" data-need-confirm="${pMeta.confirm ? '1' : '0'}">${icon('play')} ${esc(nextBtnLabel)}</button>` : ''}
            ${guide?.projectorMode ? `<button class="button" data-quick-projector="${esc(guide.projectorMode)}" ${quickProjTargetGroup ? `data-quick-proj-group="${esc(quickProjTargetGroup)}"` : ''}>${icon('screen')} ${esc(quickProjLabel)}</button>` : ''}
            ${s.phase === 'PRE_OPEN' && s.splitPredictGate && !s.predictUnlocked ? `<button class="button" data-action="unlockPredictQ4">${icon('lock')} ปลดล็อกข้อ 4 (Predict)</button>` : ''}
            ${s.phase === 'PRE_CLOSED' ? `<button class="button ghost" data-next-phase="GROUP_REGISTER" data-need-confirm="0">ข้ามไปลงทะเบียนกลุ่ม</button>` : ''}
            <button class="button ghost" data-action="openPresentModal">${icon('users')} ระบุจำนวนมาเรียนจริง</button>
          </div>
        ` : `<div class="teacher-archived-note">กำลังดูรอบย้อนหลังแบบอ่านอย่างเดียว สามารถตรวจสอบผลและส่งออกรายงานได้โดยไม่กระทบข้อมูลเดิม</div>`}
      </section>
    `;
  }

  let tabBody = '';
  if (teacherTab === 'overview' && dashboard) tabBody = renderTeacherOverviewTab();
  else if (teacherTab === 'groups' && dashboard) tabBody = renderTeacherGroupsTab();
  else if (teacherTab === 'outcomes' && dashboard) tabBody = renderTeacherOutcomesTab();
  else tabBody = renderTeacherRosterTab();

  return `${headerControls}${bannerHtml}${tabBody}${footerHtml()}`;
}

function renderTeacherOverviewTab() {
  const d = dashboard;
  const s = d.session;
  const c = d.counts;
  const spec = s.predictSpec;
  const simInfo = spec ? computeBeamSim(spec, simRightPosCm) : null;

  return `
    <div class="metrics">
      <article class="metric"><div class="metric-top">ยืนยันตัวตนแล้ว<span class="metric-icon">${icon('users')}</span></div><div class="metric-number">${c.confirmedCount}<span>/ ${c.rosterCount}</span></div><p class="metric-note">มาเรียนจริงที่ครูยืนยัน: ${c.presentCount ?? '—'}</p></article>
      <article class="metric"><div class="metric-top">ส่ง Precheck + Predict<span class="metric-icon">${icon('check')}</span></div><div class="metric-number">${c.preDigitalCount}<span>+ ${c.prePaperCount} กระดาษ</span></div><p class="metric-note">ยังไม่ส่ง: ${Math.max(0, c.rosterCount - c.preDigitalCount - c.prePaperCount)} คน</p></article>
      <article class="metric"><div class="metric-top">งานกลุ่ม (ใบงาน A)<span class="metric-icon">${icon('upload')}</span></div><div class="metric-number">${c.groupsFinalized}<span>/ ${s.groupCount} กลุ่ม</span></div><p class="metric-note">ลงทะเบียนแล้ว ${c.groupsRegistered} กลุ่ม · รีวิว ${c.reviewsSubmitted}</p></article>
      <article class="metric"><div class="metric-top">ส่ง Postcheck + Exit<span class="metric-icon">${icon('book')}</span></div><div class="metric-number">${c.postDigitalCount}<span>+ ${c.postPaperCount} กระดาษ</span></div><p class="metric-note">ตรวจคู่ก่อน–หลังตามรหัสนักเรียน</p></article>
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
                        ${st.predictPositionCm !== null ? `<div style="font-size:11px;margin-top:3px">Q4: <strong>${st.predictPositionCm} cm</strong></div>` : ''}
                        ${st.interventions?.length ? `<div style="font-size:10px;color:var(--green)">ช่วยแล้ว ${st.interventions.length} ครั้ง</div>` : ''}
                      </td>
                      <td style="white-space:nowrap">
                        ${!s.isArchived ? `
                          <button class="tiny" data-reset-claim="${esc(st.studentId)}">รีเซ็ตเครื่อง</button><br>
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

function renderTeacherGroupsTab() {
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
    <section class="panel presenter-panel" style="margin-bottom:18px" id="presenterSummaryPanel">
      <div class="panel-header">
        <div>
          <h2>🏆 กระดานงานกลุ่มทั้ง ${s.groupCount} ทีม & ดาวออร่าสด (ช่วงที่ 4.2–5)</h2>
          <p>ส่งภาพครบ ${d.counts.groupsFinalized}/${s.groupCount} กลุ่ม · โหวตดาวแล้ว ${sh.totalReviewsSubmitted}/${s.groupCount} คู่ · ล็อกระบบห้ามกดดาวซ้ำ · กดปุ่มแสดง 2 ใบงานเต็มจอได้ทันที</p>
        </div>
        <div class="actions">
          <button class="button" data-action="refreshBoard">${icon('refresh')} รีเฟรชยอด ${s.groupCount} ทีม</button>
          <button class="button" data-action="openProjectorBoard">${icon('screen')} ฉายบอร์ด ${s.groupCount} ทีมขึ้นจอ</button>
          ${!s.isArchived && sh.topGroupIds.length > 1 ? `<button class="button" data-action="pickRandomTopGroup">🎲 สุ่มจากกลุ่มดาวสูงสุด</button>` : ''}
          ${activePresenter ? `<button class="button primary" data-present-group="${esc(activePresenter)}">${icon('screen')} ฉายกลุ่ม ${esc(activePresenter)} พรีเซนต์</button>` : ''}
        </div>
      </div>
      <div class="panel-body">
        ${sh.maxStars > 0 ? `
          <div class="inline-notice aura-banner" style="margin-bottom:14px">
            ${sh.presenterGroupId
              ? `<strong>👑 ตัวแทนพรีเซนต์ที่ครูเลือกไว้: กลุ่ม ${esc(sh.presenterGroupId)}</strong> ${sh.topGroupIds.length ? `(กลุ่มดาวออร่าสูงสุด ${renderYellowStarsBadge(sh.maxStars, true)}: ${esc(sh.topGroupIds.join(', '))})` : ''}`
              : sh.isTie
                ? `<strong>👑 ดาวออร่าสูงสุด ${renderYellowStarsBadge(sh.maxStars, true)} เสมอกัน ${sh.topGroupIds.length} กลุ่ม: ${esc(sh.topGroupIds.join(', '))}</strong> — กดปุ่ม “แสดง 2 ใบงานเต็มจอ” บนการ์ดกลุ่ม หรือกด “สุ่มจากกลุ่มดาวสูงสุด” ได้เลย`
                : `<strong>👑 กลุ่มดาวออร่าสูงสุดตอนนี้: กลุ่ม ${esc(sh.topGroupIds[0])} ${renderYellowStarsBadge(sh.maxStars)}</strong> — พร้อมกด “แสดง 2 ใบงานเต็มจอ (ซ้าย–ขวา)” เพื่อให้นักเรียนพรีเซนต์ได้ทันที!`}
          </div>
        ` : `<div class="inline-notice" style="margin-bottom:14px">คอยกดปุ่ม <strong>“รีเฟรชยอด ${s.groupCount} ทีม”</strong> เพื่อดูความคืบหน้าการอัปโหลดและจำนวนดาวเหลืองสด · กลุ่มที่ได้ดาวสูงสุด ณ ตอนนั้นจะเปล่ง <strong>แสงออร่าสีทอง 👑</strong> รอบการ์ดอัตโนมัติ (แต่ละกลุ่มกดดาวได้ 1 ครั้ง ห้ามกดซ้ำ)</div>`}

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
                    ? `<span class="page-chip ok">หน้า ${pg} ✓ ${!s.isArchived ? `<button type="button" class="page-del-x" data-quick-delete-group="${esc(g.groupId)}" data-quick-delete-page="${pg}" title="ลบภาพหน้า ${pg} ให้กลุ่ม ${esc(g.groupId)} ส่งใหม่">ลบ</button>` : ''}</span>`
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
                     <button type="button" class="button team-preview-btn" data-board-view-img="${esc(g.groupId)}">${icon('eye')} ดู / ซูม / ลบภาพ</button>`
                  : `<span class="team-wait-tag">รออัปโหลดใบงาน A</span>`}
                ${!s.isArchived ? `<button type="button" class="tiny team-pres-btn" data-set-presenter="${esc(g.groupId)}">${isChosen ? '✓ เลือกพรีเซนต์แล้ว' : '⭐ ตั้งพรีเซนต์'}</button>` : ''}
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
          ${!s.isArchived ? `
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
                    ${g.receivedReviews.map(r => `<div style="font-size:11px;margin-top:3px">จาก ${esc(r.fromGroupId)}: <span class="ystar-inline">${'★'.repeat(r.stars)}</span> (${r.stars} ดาวเหลือง) "${esc(r.comment)}" ${!s.isArchived ? `<button type="button" class="tiny danger-link" data-delete-review="${esc(r.reviewId)}" style="margin-left:4px">ลบดาว</button>` : ''}</div>`).join('')}
                  </td>
                  <td>
                    <div style="display:flex;flex-direction:column;gap:5px;align-items:flex-start">
                      ${!s.isArchived ? `<button class="tiny" data-edit-group-members="${esc(g.groupId)}">แก้ไขสมาชิกกลุ่ม</button>` : ''}
                      ${(g.pagesUploaded[0] || g.pagesUploaded[1] || (!s.isArchived && g.members.length)) ? `<button class="tiny" data-view-group-img="${esc(g.groupId)}">${!s.isArchived ? 'ดู / ลบ / แก้ไขภาพใบงาน' : 'ดูภาพใบงาน'}</button>` : ''}
                      ${(g.pagesUploaded[0] || g.pagesUploaded[1]) ? `<button class="tiny" data-project-group="${esc(g.groupId)}">เลือกฉายบน Projector</button>` : ''}
                      ${!s.isArchived && (g.uploadStatus === 'FINALIZED' || g.uploadStatus === 'PAPER_FALLBACK') ? `<button class="tiny" data-teacher-reopen-group="${esc(g.groupId)}">ปลดล็อกให้แก้ไขภาพ</button>` : ''}
                      ${!s.isArchived ? `
                        <button class="tiny" data-group-paper="${esc(g.groupId)}">บันทึกส่งกระดาษ</button>
                        <button class="tiny" data-paper-review="${esc(g.groupId)}">บันทึกการประเมินกระดาษ</button>
                        <label class="tiny" style="cursor:pointer">แนบภาพหลังแก้ (ครู)<input type="file" accept="image/*" data-revision-group="${esc(g.groupId)}" style="display:none"></label>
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
  `;
}

function renderTeacherOutcomesTab() {
  const d = dashboard;
  const s = d.session;
  const po = d.pairedOutcomes;
  return `
    <div style="display:grid;gap:18px">
      <section class="panel">
        <div class="panel-header">
          <div><h2>ผลเปรียบเทียบรายข้อแบบจับคู่ (Paired Pre ↔ Post ตามรหัสนักเรียน)</h2><p>เทียบเฉพาะคู่ PRE-1↔POST-1, 2↔2, 3↔3 ด้วยตัวหารเดียวกัน (ไม่นำคะแนนรวม Pre/3 เทียบ Post/4 หรือใบงาน B)</p></div>
          ${!s.isArchived ? `<button class="button ${s.projectorPostAggregate ? 'lime' : ''}" data-action="toggleProjectorPost">${s.projectorPostAggregate ? 'ฉายสรุป Post บนจอ: เปิด' : 'ฉายสรุป Post บนจอ: ปิด (ค่าเริ่มต้น)'}</button>` : ''}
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
              return `<div class="member-chip"><span><strong>${esc(st.displayFirst)} (${st.rosterNo}):</strong> ${esc(st.nextStep)}</span><div style="display:flex;align-items:center;gap:8px;flex-shrink:0"><small class="muted" style="white-space:nowrap">${esc(saLabel)}</small>${!s.isArchived && st.postReceipt ? `<button type="button" class="tiny danger-link" data-delete-submission="${esc(st.studentId)}" data-delete-target="post">ลบ Post</button>` : ''}</div></div>`;
            }).join('') || '<p class="muted" style="font-size:12px">ยังไม่มีข้อความสะท้อนผล</p>'}
          </div>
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

function renderProjectorView() {
  const p = projection || buildProjectionFallbackFromDashboard();
  if (!p) return `<div class="loading">${imgLoadingHtml('กำลังเปิดหน้าจอฉายแบบปิดบังข้อมูลส่วนบุคคล...')}</div>`;
  const s = p.session;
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
    const tState = mlTimerState(s, serverNow);
    const showMiniClock = ML_SOFT_TIMED_PHASES.includes(s.phase) && tState.visible;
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
          <p class="muted" style="margin:4px 0 0;font-size:0.88rem">ส่งภาพครบ ${p.counts.groupsUploadedCount}/${p.counts.groupCount} กลุ่ม · โหวตดาวแล้ว ${p.counts.reviewsSubmittedCount}/${p.counts.groupCount} คู่ · ปลอดข้อมูลส่วนบุคคล</p>
        </div>
        <div class="proj-board-controls">
          ${showMiniClock ? `
            <span class="proj-mini-clock" data-timer-zone="${tState.zone}">
              ⏱ <strong data-clock data-timer-zone="${tState.zone}">${mlFormatClock(s.phaseDeadline, serverNow, ML_ACTIVITY_TIMER_DEFAULTS_MS[s.phase], s.timerPausedRemainingMs)}</strong>
            </span>
            <button class="button ghost" data-action="openFullscreenClock">⛶ นาฬิกาเต็มจอ</button>
          ` : ''}
          <button class="button" data-action="refreshBoard">${icon('refresh')} รีเฟรช ${p.groupSummary.length} ทีม</button>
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
    const isHardTimed = s.phase === 'PRE_OPEN' || s.phase === 'POST_OPEN';
    const isSoftTimed = ML_SOFT_TIMED_PHASES.includes(s.phase);
    const isTimablePhase = isHardTimed || isSoftTimed;
    const tState = mlTimerState(s, serverNow);
    const hasTimerVisible = Boolean(isTimablePhase && tState.visible);
    const fallbackMs = isHardTimed
      ? (s.phase === 'POST_OPEN' ? (s.postDurationMs || 300000) : (s.preDurationMs || 180000))
      : (ML_ACTIVITY_TIMER_DEFAULTS_MS[s.phase] || 180000);
    const defaultMin = Math.max(1, Math.round(fallbackMs / 60000));
    const showPresenterBanner = (s.phase === 'PEER_REVIEW' || s.phase === 'GROUP_DISCUSS') && sh.maxStars > 0;
    const liveSummaryPill = s.phase === 'PRE_OPEN'
      ? `ส่ง Precheck แล้ว ${p.counts.preSubmittedCount} / ${s.rosterCount} คน`
      : s.phase === 'POST_OPEN'
        ? `ส่ง Postcheck แล้ว ${p.counts.postSubmittedCount} / ${s.rosterCount} คน`
        : s.phase === 'GROUP_REGISTER'
          ? `ลงทะเบียนกลุ่มแล้ว ${p.counts.groupsRegisteredCount ?? 0} / ${p.counts.groupCount} กลุ่ม`
          : s.phase === 'GROUP_UPLOAD'
            ? `ส่งภาพครบ 2 หน้า ${p.counts.groupsUploadedCount} / ${p.counts.groupCount} กลุ่ม`
            : s.phase === 'PEER_REVIEW'
              ? `โหวตดาวเพื่อนแล้ว ${p.counts.reviewsSubmittedCount} / ${p.counts.groupCount} คู่`
              : `ยืนยันตัวตนแล้ว ${p.counts.confirmedCount} / ${s.rosterCount} คน`;

    const vividClockBlock = hasTimerVisible ? `
      <div class="vivid-timer-stage" data-timer-stage data-timer-zone="${tState.zone}">
        <div class="vivid-timer-badge" data-clock-status>${esc(tState.statusText)}</div>
        <div class="huge-time vivid-clock-digits" data-clock data-timer-zone="${tState.zone}">${mlFormatClock(s.phaseDeadline, serverNow, fallbackMs, s.timerPausedRemainingMs)}</div>
        <div class="vivid-progress-track">
          <div class="vivid-progress-fill" data-clock-bar style="width:${tState.pct.toFixed(1)}%"></div>
        </div>
        <div class="vivid-timer-controls">
          <button class="button primary" data-action="toggleClockFullscreen">⛶ ขยายนาฬิกาเต็มจอ</button>
          ${tState.paused
            ? `<button class="button lime" data-timer-action="resume">▶ เดินเวลาต่อ</button>`
            : `<button class="button ghost" data-timer-action="pause">⏸ พักเวลา (หยุดค้าง)</button>`}
          <button class="button ghost" data-timer-action="extend">+1 นาที</button>
          <button class="button ghost" data-timer-action="start">↻ เริ่ม ${defaultMin} น. ใหม่</button>
          <button class="button ghost" data-timer-action="stop">✕ ซ่อนนาฬิกา</button>
        </div>
      </div>
    ` : '';

    stageHtml = `
      <h1>${esc(s.label)}</h1>
      <p class="subline">${esc(ML_PHASE_META[s.phase]?.label || s.phase)}</p>
      ${s.phase === 'B_PRACTICE' ? `
        <div style="max-width:780px;width:100%;margin:12px auto 6px">
          ${renderWrenchDiagram({ dark: darkProj, revealed: s.projectorWrenchReveal })}
          <div class="btn-row" style="justify-content:center;margin-top:10px">
            <button class="button ${s.projectorWrenchReveal ? 'ghost' : 'primary'}" data-action="toggleWrenchReveal">${s.projectorWrenchReveal ? 'ซ่อนเฉลยแรงประแจยาว' : 'เฉลยแรงประแจยาว (20 N)'}</button>
            ${!hasTimerVisible ? `<button class="button lime" data-timer-action="start">${icon('clock')} เริ่มจับเวลาลองทำใบงาน B (3 นาที)</button>` : ''}
          </div>
        </div>
      ` : ''}
      ${showPresenterBanner ? `
        <div class="proj-presenter-banner">
          <div>
            <span class="pill open">⭐ กลุ่มที่ได้ดาวมากที่สุด</span>
            <h3>${sh.effectivePresenterGroupId
              ? `ตัวแทนพรีเซนต์หน้าห้อง: กลุ่ม ${esc(sh.effectivePresenterGroupId)} (${sh.maxStars} ดาว)`
              : `ดาวสูงสุด (${sh.maxStars} ดาว) เสมอกัน: ${esc(sh.topGroupIds.join(', '))}`}</h3>
          </div>
          <div class="btn-row" style="margin-top:0">
            ${sh.effectivePresenterGroupId
              ? `<button class="button primary" data-present-group="${esc(sh.effectivePresenterGroupId)}">${icon('screen')} ฉายผลงานกลุ่ม ${esc(sh.effectivePresenterGroupId)} (ปิดบังชื่อ)</button>`
              : `<button class="button primary" data-action="pickRandomTopGroup">🎲 สุ่มตัวแทนจากกลุ่มดาวสูงสุด</button>`}
            ${s.phase === 'PEER_REVIEW' && hasTimerVisible && !tState.paused ? `<button class="button ghost" data-timer-action="pause">⏸ หยุดค้างเวลา</button>` : ''}
          </div>
        </div>
      ` : ''}
      ${vividClockBlock || (isTimablePhase && s.phase !== 'B_PRACTICE' ? `
        <div style="margin:18px auto 10px;display:flex;flex-direction:column;align-items:center;gap:10px">
          <span class="pill open" style="font-size:1rem;padding:8px 20px">${esc(ML_PHASE_META[s.phase]?.short || s.phase)} · กิจกรรมยังเปิดรับอยู่</span>
          <button class="button primary" data-timer-action="start">${icon('clock')} เริ่มจับเวลา (${defaultMin} นาที)</button>
        </div>
      ` : (s.phase !== 'B_PRACTICE' ? `<div style="margin:22px auto 12px"><span class="pill ${s.phase === 'ARCHIVED' ? 'archived' : 'open'}" style="font-size:1.1rem;padding:10px 24px">${esc(ML_PHASE_META[s.phase]?.short || s.phase)}</span></div>` : ''))}
      <div class="projection-counts">
        <div><strong>${p.counts.confirmedCount}/${s.rosterCount}</strong><span>ยืนยันตัวตนแล้ว</span></div>
        <div><strong>${p.counts.preSubmittedCount}</strong><span>ส่ง Precheck+Predict</span></div>
        <div><strong>${p.counts.groupsUploadedCount}/${p.counts.groupCount}</strong><span>ส่งใบงาน A กลุ่ม</span></div>
        <div><strong>${s.phase === 'PEER_REVIEW' || s.phase === 'GROUP_DISCUSS' ? `${p.counts.reviewsSubmittedCount}/${p.counts.groupCount}` : p.counts.postSubmittedCount}</strong><span>${s.phase === 'PEER_REVIEW' || s.phase === 'GROUP_DISCUSS' ? 'โหวตดาวเพื่อนแล้ว' : 'ส่ง Postcheck+Exit'}</span></div>
      </div>
      ${projectorClockFull && hasTimerVisible ? `
        <div class="clock-fullscreen-overlay" id="clockFullscreenOverlay" data-timer-stage data-timer-zone="${tState.zone}">
          <div class="clock-fs-top">
            <span class="pill open" style="font-size:1rem;padding:8px 18px">${esc(s.room)} · ${esc(ML_PHASE_META[s.phase]?.label || s.phase)}</span>
            <span class="clock-fs-count">${esc(liveSummaryPill)}</span>
          </div>
          <div class="clock-fs-center">
            <div class="vivid-timer-badge clock-fs-badge" data-clock-status>${esc(tState.statusText)}</div>
            <div class="clock-fs-digits" data-clock data-timer-zone="${tState.zone}">${mlFormatClock(s.phaseDeadline, serverNow, fallbackMs, s.timerPausedRemainingMs)}</div>
            <div class="vivid-progress-track clock-fs-track">
              <div class="vivid-progress-fill" data-clock-bar style="width:${tState.pct.toFixed(1)}%"></div>
            </div>
          </div>
          <div class="clock-fs-controls">
            ${tState.paused
              ? `<button class="button lime" data-timer-action="resume">▶ เดินเวลาต่อ</button>`
              : `<button class="button ghost" data-timer-action="pause">⏸ พักเวลา (หยุดค้าง)</button>`}
            <button class="button ghost" data-timer-action="extend">+1 นาที</button>
            <button class="button ghost" data-timer-action="start">↻ เริ่ม ${defaultMin} น. ใหม่</button>
            <button class="button ghost" data-action="toggleTheme">${icon(darkProj ? 'sun' : 'moon')} ${darkProj ? 'โหมดสว่าง' : 'โหมดกลางคืน'}</button>
            <button class="button primary" data-action="toggleClockFullscreen">ย่อกลับหน้าจอฉาย (Esc)</button>
          </div>
        </div>
      ` : ''}
    `;
  }

  return `
    <section class="projection">
      <div class="projection-head">
        <span class="small">Moment Lab Classroom · ${esc(s.room)} · ${esc(s.purpose)}</span>
        <div class="projection-tabs">
          ${[['STATUS', 'สถานะ & เวลา'], ['PREDICT', 'โจทย์ข้อ 4 + แบบจำลอง'], ['PRE_DIST', 'ภาพรวม Precheck'], ['GROUP', 'ผลงานกลุ่ม'], ['POST_DIST', 'ภาพรวม Postcheck']].map(([m, lbl]) => `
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
      <div>
        <strong class="drawer-title">เมนูห้องเรียน</strong>
        <div class="muted" style="font-size:0.75rem">Moment Lab Classroom V2.0</div>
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
  document.body.classList.toggle('clock-fs-open', view === 'projector' && projectorClockFull);
  document.body.classList.toggle('ws-fs-open', view === 'projector' && (projectorSplitFull || Boolean(wsZoomState)));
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
  tickClock();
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
        const res = await rpc('v2_lookupStudent', { room: selectedRoom, studentId, joinPin, deviceId });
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

  const preForm = $('#preQuizForm');
  if (preForm) {
    preForm.onchange = e => {
      if (e.target.type === 'radio' && !preDraft.pending) {
        preDraft.answers[e.target.name] = e.target.value;
        savePreDraft();
        const cnt = ['PRE-1', 'PRE-2', 'PRE-3'].filter(id => preDraft.answers[id]).length;
        const pEl = $('#preProgress');
        if (pEl) pEl.textContent = `Precheck ${cnt}/3 ข้อ`;
      }
    };
    const posIn = $('#predictPosCm');
    if (posIn) posIn.oninput = () => { preDraft.predictPositionCm = posIn.value; savePreDraft(); };
    const rsnIn = $('#predictReason');
    if (rsnIn) rsnIn.oninput = () => { preDraft.predictReason = rsnIn.value; savePreDraft(); };
    preForm.onsubmit = async e => {
      e.preventDefault();
      if (submitting) return;
      if (!preDraft.pending) {
        const ok3 = ['PRE-1', 'PRE-2', 'PRE-3'].every(id => preDraft.answers[id]);
        if (!ok3 || preDraft.predictPositionCm === '' || !String(preDraft.predictReason || '').trim()) {
          notify(ML_ERRORS.INVALID_ANSWERS, true);
          return;
        }
        preDraft.pending = {
          submissionKey: uuid(),
          answers: { ...preDraft.answers },
          predictPositionCm: Number(preDraft.predictPositionCm),
          predictReason: String(preDraft.predictReason).trim()
        };
        savePreDraft();
      }
      submitting = true;
      render();
      try {
        const res = await rpcRetryBusy('v2_submitPre', {
          sessionId: studentClaim.sessionId,
          studentId: studentClaim.studentId,
          claimToken: studentClaim.claimToken,
          ...preDraft.pending
        });
        if (!res.accepted || !res.receipt) throw makeErr('STORAGE_UNCONFIRMED');
        studentSnap.preReceipt = res;
        studentSnap.preQuiz = null;
        preDraft = { answers: {}, predictPositionCm: '', predictReason: '', pending: null };
        mlStoreDel(mlDraftKey(studentClaim.sessionId, studentClaim.studentId, 'pre'));
        notify('เซิร์ฟเวอร์ยืนยันการบันทึกคำตอบแล้ว');
      } catch (err) {
        notify(err.message, true);
      } finally {
        submitting = false;
        render();
        schedulePoll();
      }
    };
  }

  const postForm = $('#postQuizForm');
  if (postForm) {
    postForm.onchange = e => {
      if (e.target.type === 'radio' && !postDraft.pending) {
        if (e.target.name === 'EXIT-5') postDraft.selfAssess = e.target.value;
        else postDraft.answers[e.target.name] = e.target.value;
        savePostDraft();
        const cnt = ['POST-1', 'POST-2', 'POST-3', 'POST-4'].filter(id => postDraft.answers[id]).length;
        const pEl = $('#postProgress');
        if (pEl) pEl.textContent = `ตอบแล้ว ${cnt}/4 ข้อ`;
      }
    };
    const nextIn = $('#exitNextStep');
    if (nextIn) nextIn.oninput = () => {
      postDraft.nextStep = nextIn.value;
      savePostDraft();
      const cc = $('#exitCharCount');
      if (cc) cc.textContent = `${nextIn.value.length} / 140 ตัวอักษร`;
    };
    postForm.onsubmit = async e => {
      e.preventDefault();
      if (submitting) return;
      if (!postDraft.pending) {
        const ok4 = ['POST-1', 'POST-2', 'POST-3', 'POST-4'].every(id => postDraft.answers[id]);
        if (!ok4 || !postDraft.selfAssess || !String(postDraft.nextStep || '').trim()) {
          notify(ML_ERRORS.INVALID_ANSWERS, true);
          return;
        }
        postDraft.pending = {
          submissionKey: uuid(),
          answers: { ...postDraft.answers },
          selfAssess: postDraft.selfAssess,
          nextStep: String(postDraft.nextStep).trim()
        };
        savePostDraft();
      }
      submitting = true;
      render();
      try {
        const res = await rpcRetryBusy('v2_submitPost', {
          sessionId: studentClaim.sessionId,
          studentId: studentClaim.studentId,
          claimToken: studentClaim.claimToken,
          ...postDraft.pending
        });
        if (!res.accepted || !res.receipt) throw makeErr('STORAGE_UNCONFIRMED');
        studentSnap.postReceipt = res;
        studentSnap.postQuiz = null;
        postDraft = { answers: {}, selfAssess: '', nextStep: '', pending: null };
        mlStoreDel(mlDraftKey(studentClaim.sessionId, studentClaim.studentId, 'post'));
        notify('เซิร์ฟเวอร์ยืนยันการบันทึก Postcheck + Exit Ticket แล้ว');
      } catch (err) {
        notify(err.message, true);
      } finally {
        submitting = false;
        render();
        schedulePoll();
      }
    };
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
          memberStudentId: id,
          deviceId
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
    const existing = loadClaimForSession(lookupPending.sessionId);
    const res = await rpcRetryBusy('v2_confirmIdentity', {
      room: lookupPending.room,
      studentId: lookupPending.studentId,
      joinPin: lookupPending.joinPin || '',
      existingClaimToken: existing && existing.studentId === lookupPending.studentId ? existing.claimToken : '',
      deviceId,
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
    view = targetMenu;
    await refresh(true);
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

  if (menu === 'pre' && phase !== 'PRE_OPEN' && phase !== 'PREP' && !hasPreReceipt) {
    notify('เมนู Precheck + Predict ปิดรับคำตอบแล้ว', true);
    return;
  }
  if (menu === 'group' && !['GROUP_REGISTER', 'GROUP_UPLOAD', 'PEER_REVIEW', 'GROUP_DISCUSS', 'B_PRACTICE', 'POST_OPEN', 'POST_CLOSED', 'ARCHIVED'].includes(phase)) {
    notify('เมนูงานกลุ่มยังไม่เปิดใช้งาน กรุณารอสัญญาณจากครู', true);
    return;
  }
  if (menu === 'post' && phase !== 'POST_OPEN' && !hasPostReceipt) {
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
    <div class="join-symbol" style="margin-bottom:14px">${icon('shield')}</div>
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
  modal('สร้างรอบกิจกรรมใหม่ (V2)', `
    <form id="createSessionForm">
      <div class="field-grid">
        <div>
          <label class="field-label" for="csRoom" style="margin-top:0">ห้องเรียน</label>
          <select class="field" id="csRoom">
            ${ML_CLASSROOMS_UI.map(c => `<option value="${esc(c.classroom)}" ${c.classroom === selectedRoom ? 'selected' : ''}>${esc(c.classroom)} (${c.rosterSize} คน)</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="field-label" for="csPurpose" style="margin-top:0">ประเภทการใช้งาน</label>
          <select class="field" id="csPurpose">
            <option value="TEST">TEST · ทดสอบระบบ</option>
            <option value="PILOT">PILOT · นำร่องจับเวลา</option>
            <option value="REAL">REAL · การสอนจริง</option>
          </select>
        </div>
      </div>
      <label class="field-label" for="csLabel">ชื่อรอบกิจกรรม</label>
      <input class="field" id="csLabel" value="โมเมนต์ของแรง · คาบ 1" maxlength="80" required>
      <div class="field-grid">
        <div>
          <label class="field-label" for="csGroups">จำนวนกลุ่ม</label>
          <input class="field" id="csGroups" type="number" min="2" max="15" value="${defaultGroupsForRoom(selectedRoom)}" required>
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
      <div class="field-grid">
        <div>
          <label class="field-label" for="csPreMin">เวลา Precheck+Predict (นาที)</label>
          <input class="field" id="csPreMin" type="number" min="1" max="30" value="3" required>
        </div>
        <div>
          <label class="field-label" for="csPostMin">เวลา Postcheck+Exit (นาที)</label>
          <input class="field" id="csPostMin" type="number" min="1" max="30" value="5" required>
        </div>
      </div>
      <p class="muted" style="font-size:12px;margin-top:6px">ค่าเริ่มต้นตรงตามสคริปต์ 60 นาที: Precheck 3 น. · ใบงาน A 18 น. · ส่งภาพ 2 น. · โหวตดาว 4 น. · ใบงาน B 3 น. · Postcheck 5 น.</p>
      <label style="display:flex;align-items:center;gap:8px;margin-top:14px;font-size:13px">
        <input type="checkbox" id="csRequirePin"> เปิดใช้รหัสเข้าคาบ (Room PIN 4 หลัก)
      </label>
      <label style="display:flex;align-items:center;gap:8px;margin-top:8px;font-size:13px">
        <input type="checkbox" id="csSplitQ4"> แยกล็อกข้อ 4 (Predict) ให้ครูกดปลดล็อกระหว่างทำ
      </label>
      <div id="csPreviewDiagram" style="margin-top:10px;max-width:500px;margin-left:auto;margin-right:auto">${createPreviewSpec ? renderPredictDiagram(createPreviewSpec, { dark: mlIsDark(), revealPosCm: createPreviewSpec.expectedPosCm }) : ''}</div>
      <div class="btn-row" style="justify-content:flex-end;margin-top:12px">
        <button class="button" type="button" data-action="dismiss">ยกเลิก</button>
        <button class="button primary" type="submit" id="csSubmitBtn">${icon('plus')} ยืนยันสร้างรอบใหม่</button>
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
        purpose: $('#csPurpose').value,
        label: $('#csLabel').value.trim(),
        groupCount: Number($('#csGroups').value),
        preDurationMs: Number($('#csPreMin').value) * 60000,
        postDurationMs: Number($('#csPostMin').value) * 60000,
        predictLeftPosCm: aVal === '' ? null : Number(aVal),
        requirePin: $('#csRequirePin').checked,
        splitPredictGate: $('#csSplitQ4').checked
      });
      selectedSessionId = created.sessionId;
      teacherTab = ML_TEACHING_GUIDE[created.phase]?.tab || 'overview';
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
  projectorSplitFull = true;
  projectorSplitGroupId = cleanGid;
  projectorClockFull = false;
  wsZoomState = null;
  view = 'projector';
  location.hash = 'projector';
  render();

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
          <label class="button" style="cursor:pointer">${icon('camera')} เปลี่ยนภาพหน้า ${pg} (ครู)<input type="file" accept="image/*" data-teacher-upload-group="${esc(cleanGid)}" data-teacher-upload-page="${pg}" style="display:none"></label>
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

function openLessonMapModal() {
  const curPhase = dashboard?.session?.phase || projection?.session?.phase || '';
  const rows = [
    ['ช่วงที่ 1–2 (PREP)', 'คุยเรื่องประตู + เด็กเช็กชื่อ 5 หลักรอเริ่ม', 'ไม่จับเวลา', 'เมนูที่ 1 (เช็กชื่อรอ)', 'ภาพรวม & Precheck · จอสถานะ'],
    ['ช่วงที่ 2 (PRE_OPEN)', 'กิจกรรมที่ 1: ก่อนเรียน 3 ข้อ + ทายข้อ 4', 'จับเวลา 3 น.', 'เมนูที่ 1: Precheck + Predict', 'ภาพรวม & Precheck · จอนาฬิกา'],
    ['ช่วงที่ 3 (PRE_CLOSED → DEMO)', 'ดูผลทาย + แบบจำลองคาน (65→70 ซม.) + ไม้เมตรจริง', 'ไม่จับเวลา', 'พักมือถือ · มองจอหน้าห้อง', 'ภาพรวม & Precheck · จอ PRE_DIST → PREDICT'],
    ['ช่วงที่ 4.1 (GROUP_REGISTER)', 'กิจกรรมที่ 2: แบ่ง 4 หน้าที่ + ทำใบงาน A + ลงทะเบียนกลุ่ม', 'จับเวลา 18 น.', 'เมนูที่ 2: งานกลุ่ม (ลงทะเบียน)', 'งานกลุ่มฯ · จอนาฬิกา 18 น.'],
    ['ช่วงที่ 4.2 (GROUP_UPLOAD)', 'ถ่ายภาพใบงาน A 2 หน้าส่งขึ้นเว็บ (หมุน/ลบได้)', 'จับเวลา 2 น.', 'เมนูที่ 2: งานกลุ่ม (แนบภาพ)', 'งานกลุ่มฯ · จอนาฬิกา 2 น.'],
    ['ช่วงที่ 4.3 (PEER_REVIEW)', 'ใบประเมินกระดาษ 12 คะแนน + โหวต 1–3 ดาวบนเว็บ', 'จับเวลา 4 น. (ได้ดาวมากสุด=หยุด!)', 'เมนูที่ 2: งานกลุ่ม (โหวตดาว)', 'งานกลุ่มฯ · จอผลโหวตดาว'],
    ['ช่วงที่ 5 (GROUP_DISCUSS)', 'กลุ่มดาวมากสุดพรีเซนต์ + สรุป 3 ข้อ + แก้ปากกาต่างสี', 'ไม่จับเวลา!', 'เมนูที่ 2: อ่านคอมเมนต์เพื่อน', 'งานกลุ่มฯ · จอฉายผลงานกลุ่ม (ปิดบังชื่อ)'],
    ['ช่วงที่ 6 (B_PRACTICE)', 'คุยประแจ 10/20 ซม. + แจกใบงาน B ลองทำ (ที่เหลือส่งคาบหน้า)', 'คุยไม่จับ · ใบงาน B 3 น.', 'พักมือถือ · ใบงาน B กระดาษ', 'Postcheckฯ · จอภาพประแจ & นาฬิกา 3 น.'],
    ['ช่วงที่ 7 (POST_OPEN)', 'กิจกรรมที่ 3: สอบหลังเรียน 4 ข้อ + สะท้อนใจ 2 ข้อ', 'จับเวลา 5 น.', 'เมนูที่ 3: Postcheck + Exit', 'Postcheckฯ · จอนาฬิกา 5 น.'],
    ['ช่วงที่ 8 (POST_CLOSED)', 'ถาม-ตอบปิดคาบ + นัดส่งใบงาน B + ดูตารางจับคู่ 00/01/10/11', 'ไม่จับเวลา', 'เก็บมือถือ', 'Postcheckฯ · แท็บทะเบียน & ส่งออก']
  ];
  const phaseMatch = (lbl) => curPhase && lbl.includes(curPhase);
  modal('ผังการสอน 60 นาที · คู่มือหน้าจอครูและนักเรียน', `
    <p class="muted" style="font-size:13px;margin-bottom:12px">จังหวะที่ต้องกดจับเวลามีเพียง 4 ช่วง: <strong>(1) Precheck 3 น. → (2) งานกลุ่ม 18+2+4 น. (ได้ดาวมากสุด=หยุด!) → (3) ใบงาน B 3 น. → (4) Postcheck 5 น.</strong> นอกนั้นคุยและพรีเซนต์สบาย ๆ</p>
    <div class="data-table-wrap">
      <table class="data-table" style="min-width:620px">
        <thead><tr><th>ช่วง (เฟส)</th><th>กิจกรรม</th><th>เวลา</th><th>นักเรียนเข้าเมนู</th><th>แท็บครู & จอฉาย</th></tr></thead>
        <tbody>
          ${rows.map(([st, act, tm, stu, tch]) => `
            <tr class="${phaseMatch(st) ? 'lesson-map-current' : ''}">
              <td><strong>${esc(st)}</strong>${phaseMatch(st) ? '<br><span class="pill open">ตอนนี้</span>' : ''}</td>
              <td>${esc(act)}</td>
              <td><strong>${esc(tm)}</strong></td>
              <td>${esc(stu)}</td>
              <td>${esc(tch)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `, btn('ปิด', 'dismiss'));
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
            const recTab = ML_TEACHING_GUIDE[dashboard.session.phase]?.tab;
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
        roomsData = await rpc('v2_roomsStatus', {}, 'api', silentOpt);
        online = true;
        const active = activeSessionForRoom(selectedRoom);
        if (active) {
          const saved = loadClaimForSession(active.sessionId);
          if (saved && (!studentClaim || studentClaim.sessionId !== active.sessionId)) {
            studentClaim = saved;
            loadDrafts();
          }
        }
        if (studentClaim && active && studentClaim.sessionId === active.sessionId && ['room', 'pre', 'group', 'post'].includes(view)) {
          try {
            studentSnap = await rpc('v2_studentSnapshot', {
              sessionId: studentClaim.sessionId,
              studentId: studentClaim.studentId,
              claimToken: studentClaim.claimToken
            }, 'api', silentOpt);
            syncGroupPreviewCache(studentSnap?.group?.myGroup);
          } catch (err) {
            if (['CLAIM_INVALID', 'CLAIM_EXPIRED', 'SESSION_CHANGED'].includes(err.code)) {
              mlStoreDel(mlClaimKey(studentClaim.sessionId));
              studentClaim = null;
              studentSnap = null;
              notify(err.message, true);
              view = 'room';
            } else {
              throw err;
            }
          }
        }
        // Avoid disruptive re-renders while student is typing inside quiz/group forms!
        const stamp = JSON.stringify([
          view, selectedRoom, roomsData?.activeSession?.sessionId, roomsData?.activeSession?.phase, roomsData?.activeSession?.phaseDeadline, roomsData?.activeSession?.timerPausedRemainingMs,
          studentSnap?.session?.phase, studentSnap?.session?.phaseDeadline, studentSnap?.session?.timerPausedRemainingMs, studentSnap?.preReceipt?.receipt, studentSnap?.postReceipt?.receipt,
          studentSnap?.preQuiz?.predictUnlocked, studentSnap?.group?.myGroup?.uploadStatus,
          studentSnap?.group?.myGroup?.pagesUploaded, studentSnap?.group?.myGroup?.pageMeta?.map(m => m?.fileId || ''),
          studentSnap?.group?.myGroup?.canEditUpload, studentSnap?.group?.myGroup?.teacherDeletedPage, studentSnap?.group?.assignedPeer?.uploadStatus,
          studentSnap?.group?.assignedPeer?.updatedAt, studentSnap?.group?.mySubmittedReviews?.length,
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
  // Teacher dashboard uses manual refresh by default, or optional 10s poll ONLY on active session
  if (view === 'teacher') {
    if (!teacherAutoPoll || dashboard?.session?.isArchived) return;
    pollTimer = setTimeout(async () => { await refresh(false); schedulePoll(); }, 8000 + Math.random() * 800);
    return;
  }
  const waitingInPrep = view === 'pre' && studentSnap?.session?.phase === 'PREP';
  const baseMs = waitingInPrep ? 4500 : ((view === 'pre' || view === 'post') ? 12000 : (view === 'projector' ? 7500 : 7000));
  pollTimer = setTimeout(async () => { await refresh(false); schedulePoll(); }, baseMs + Math.random() * 1200);
}

function tickClock() {
  const activeSess = view === 'teacher' ? dashboard?.session : view === 'projector' ? projection?.session : (studentSnap?.session || activeSessionForRoom(selectedRoom));
  if (!activeSess) return;
  const tState = mlTimerState(activeSess, serverNow);
  const clockStr = mlFormatClock(activeSess.phaseDeadline, serverNow, tState.totalMs, activeSess.timerPausedRemainingMs);
  const urgent = tState.zone === 'urgent' || tState.zone === 'expired';
  document.querySelectorAll('[data-clock]').forEach(el => {
    el.textContent = clockStr;
    el.classList.toggle('urgent', urgent);
    el.dataset.timerZone = tState.zone;
  });
  document.querySelectorAll('[data-timer-stage]').forEach(el => {
    el.dataset.timerZone = tState.zone;
  });
  document.querySelectorAll('[data-clock-bar]').forEach(el => {
    el.style.width = `${tState.pct.toFixed(1)}%`;
  });
  document.querySelectorAll('[data-clock-status]').forEach(el => {
    if (view === 'projector' && tState.visible) el.textContent = tState.statusText;
    else if (view === 'teacher' && tState.visible) {
      el.textContent = tState.expired ? '⏰ หมดเวลาแล้ว (ค้างไว้รอครูกดปิดเอง)' : tState.paused ? '⏸ พักเวลาชั่วคราว (กิจกรรมยังเปิดอยู่)' : 'เวลากระตุ้นกิจกรรม (ปิดรับเมื่อครูกดเอง)';
    } else if ((view === 'pre' || view === 'post') && tState.visible) {
      el.textContent = tState.expired ? '⏰ หมดเวลา (รีบกดส่งก่อนครูปิด)' : tState.paused ? '⏸ พักเวลาชั่วคราว' : 'เวลาที่เหลือ';
    }
  });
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
    const act = activeSessionForRoom(selectedRoom);
    if (act) mlStoreDel(mlClaimKey(act.sessionId));
    studentClaim = null; studentSnap = null; postIdentityConfirmedFor = '';
    resetGroupUi();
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

  // Activity timer controls (start, pause/freeze, resume, +1 min extend, hide — NEVER auto-closes!)
  const timerActBtn = e.target.closest('[data-timer-action]');
  if (timerActBtn && selectedSessionId) {
    const tAct = timerActBtn.dataset.timerAction;
    try {
      await rpc('v2_updateConfig', { sessionId: selectedSessionId, timerAction: tAct });
      const msgMap = {
        extend: 'เพิ่มเวลา +1 นาทีแล้ว',
        pause: 'พักเวลาค้างไว้แล้ว (กิจกรรมยังเปิดรับอยู่จนกว่าครูกดปิด)',
        resume: 'เดินเวลาต่อแล้ว',
        stop: 'ซ่อนนาฬิกาแล้ว (กิจกรรมยังเปิดรับอยู่)',
        start: 'เริ่มนับถอยหลังใหม่แล้ว'
      };
      if (tAct === 'stop') projectorClockFull = false;
      notify(msgMap[tAct] || 'อัปเดตเวลาแล้ว');
      await refresh(true);
    } catch (err) { notify(err.message, true); }
    return;
  }

  // Context-aware 1-click Projector shortcut from Teacher Copilot Deck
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
      projectorClockFull = false;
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

  // Teacher selects presenter group from Star Highlights panel
  const setPresBtn = e.target.closest('[data-set-presenter]');
  if (setPresBtn && !setPresBtn.disabled && selectedSessionId) {
    const gid = setPresBtn.dataset.setPresenter;
    try {
      await rpc('v2_updateConfig', { sessionId: selectedSessionId, presenterGroupId: gid });
      notify(`ตั้งกลุ่ม ${gid} เป็นตัวแทนพรีเซนต์หน้าห้องแล้ว`);
      await refresh(true);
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

  // Student optional extra peer review controls
  const pickExtraPeer = e.target.closest('[data-pick-extra-peer]');
  if (pickExtraPeer) {
    groupUi.extraTargetGroupId = pickExtraPeer.dataset.pickExtraPeer;
    groupUi.extraPeerImages = [null, null];
    groupUi.extraReviewStars = 0;
    groupUi.extraReviewComment = '';
    groupUi.pendingExtraReview = null;
    render();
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
      const upRes = await rpc('v2_uploadGroupPage', {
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
      notify(`หมุนภาพใบงานหน้า ${page} และอัปเดตเรียบร้อยแล้ว`);
      groupUi.uploadingPage = 0;
      await refresh(true);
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

  const nextPh = e.target.closest('[data-next-phase]');
  if (nextPh) {
    const target = nextPh.dataset.nextPhase;
    const needConf = nextPh.dataset.needConfirm === '1';
    const run = async () => {
      try {
        await rpc('v2_setPhase', { sessionId: selectedSessionId, phase: target });
        const recTab = ML_TEACHING_GUIDE[target]?.tab;
        if (recTab) teacherTab = recTab;
        lastSyncedPhaseKey = `${selectedSessionId}:${target}`;
        dismiss();
        notify('เปลี่ยนสถานะกิจกรรมเรียบร้อยแล้ว');
        await refresh(true, { refreshSessions: target === 'ARCHIVED' });
      } catch (err) { notify(err.message, true); }
    };
    if (needConf) {
      modal('ยืนยันการเปลี่ยนสถานะกิจกรรม', `<p>ต้องการเปลี่ยนสถานะเป็น <strong>${esc(ML_PHASE_META[target]?.label || target)}</strong> ใช่หรือไม่? (เมื่อปิดรับคำตอบแล้วจะไม่เปิดย้อนกลับ)</p>`,
        `<button class="button" data-action="dismiss">ยกเลิก</button><button class="button primary" id="confirmPhaseBtn">ยืนยันเปลี่ยนสถานะ</button>`);
      $('#confirmPhaseBtn').onclick = run;
    } else {
      await run();
    }
    return;
  }

  const resetClaimBtn = e.target.closest('[data-reset-claim]');
  if (resetClaimBtn) {
    const sid = resetClaimBtn.dataset.resetClaim;
    modal('รีเซ็ตอุปกรณ์ของนักเรียน', `<p>ปลดล็อกสิทธิ์เครื่องเดิมของรหัส <strong>${esc(sid)}</strong> เพื่อให้เข้าใช้งานจากอุปกรณ์ใหม่ได้ คำตอบที่ส่งแล้วจะยังคงเดิม</p>`,
      `<button class="button" data-action="dismiss">ยกเลิก</button><button class="button danger" id="doResetClaimBtn">ยืนยันรีเซ็ต</button>`);
    $('#doResetClaimBtn').onclick = async () => {
      try {
        await rpc('v2_resetClaim', { sessionId: selectedSessionId, studentId: sid });
        dismiss();
        notify('รีเซ็ตสิทธิ์เครื่องนักเรียนแล้ว');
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
      projectorSplitFull = false;
      projectorSplitGroupId = gid;
      wsZoomState = null;
      view = 'projector';
      location.hash = 'projector';
      render();
      await Promise.all([
        loadProjectorGroupImages(gid),
        rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorMode: 'GROUP', projectorGroupId: gid }).then(() => refresh(true))
      ]);
      schedulePoll();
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

  const projModeBtn = e.target.closest('[data-proj-mode]');
  if (projModeBtn) {
    try {
      if (projModeBtn.dataset.projMode !== 'GROUP') {
        projectorSplitFull = false;
        wsZoomState = null;
      }
      await rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorMode: projModeBtn.dataset.projMode });
      await refresh(true);
    } catch (err) { notify(err.message, true); }
    return;
  }

  const projStepBtn = e.target.closest('[data-proj-step]');
  if (projStepBtn) {
    try {
      await rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorRevealStep: Number(projStepBtn.dataset.projStep) });
      await refresh(true);
    } catch (err) { notify(err.message, true); }
    return;
  }

  const projPickGrp = e.target.closest('[data-proj-group]');
  if (projPickGrp) {
    const gid = projPickGrp.dataset.projGroup;
    try {
      projectorSplitGroupId = gid;
      render();
      await Promise.all([
        loadProjectorGroupImages(gid),
        rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorGroupId: gid }).then(() => refresh(true))
      ]);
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
      view = 'rooms';
      location.hash = 'rooms';
      await refresh(true);
      schedulePoll();
    }
    else if (action === 'goRooms') { view = 'rooms'; location.hash = 'rooms'; await refresh(true); schedulePoll(); }
    else if (action === 'goRoom' || action === 'cancelIdentify') { lookupPending = null; view = 'room'; location.hash = 'room'; await refresh(true); schedulePoll(); }
    else if (action === 'switchStudent') {
      const act = activeSessionForRoom(selectedRoom);
      if (act) mlStoreDel(mlClaimKey(act.sessionId));
      studentClaim = null; studentSnap = null; postIdentityConfirmedFor = '';
      resetGroupUi();
      render();
    }
    else if (action === 'resetLookup') { lookupPending = null; editDisplayOpen = false; render(); }
    else if (action === 'toggleEditDisplay') { editDisplayOpen = !editDisplayOpen; render(); }
    else if (action === 'confirmIdentityQuick') { await executeConfirmIdentity({}); }
    else if (action === 'confirmPostIdentity') {
      postIdentityConfirmedFor = `${studentSnap.session.sessionId}:${studentSnap.student.studentId}`;
      render();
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
        await refresh(true);
      } finally { submitting = false; render(); }
    }
    else if (action === 'loadPeerImages') {
      const peer = studentSnap.group?.assignedPeer;
      if (!peer) return;
      notify('กำลังโหลดภาพผลงานกลุ่มเพื่อน...');
      const res = await fetchGroupTwoPages({
        sessionId: studentClaim.sessionId,
        studentId: studentClaim.studentId,
        claimToken: studentClaim.claimToken,
        groupId: peer.targetGroupId,
        asTeacher: false,
        forceReload: true
      });
      groupUi.peerImages = [res.page1, res.page2];
      if (!res.page1 && !res.page2 && (res.errors[0] || res.errors[1])) {
        notify(res.errors[0] || res.errors[1], true);
      }
      render();
    }
    else if (action === 'loadExtraPeerImages') {
      if (!groupUi.extraTargetGroupId || !studentClaim) return;
      notify(`กำลังโหลดภาพผลงานกลุ่ม ${groupUi.extraTargetGroupId}...`);
      const res = await fetchGroupTwoPages({
        sessionId: studentClaim.sessionId,
        studentId: studentClaim.studentId,
        claimToken: studentClaim.claimToken,
        groupId: groupUi.extraTargetGroupId,
        asTeacher: false,
        forceReload: true
      });
      groupUi.extraPeerImages = [res.page1, res.page2];
      if (!res.page1 && !res.page2 && (res.errors[0] || res.errors[1])) {
        notify(res.errors[0] || res.errors[1], true);
      }
      render();
    }
    else if (action === 'openLessonMap') { openLessonMapModal(); }
    else if (action === 'pickRandomTopGroup') {
      const sh = (view === 'projector' ? projection?.starHighlights : dashboard?.starHighlights) || {};
      const pool = sh.topGroupIds?.length ? sh.topGroupIds : [];
      if (!pool.length) { notify('ยังไม่มีกลุ่มที่ได้รับโหวตดาว', true); return; }
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      await rpc('v2_updateConfig', { sessionId: selectedSessionId, presenterGroupId: chosen });
      notify(`สุ่มได้กลุ่ม ${chosen} เป็นตัวแทนพรีเซนต์หน้าห้อง!`);
      await refresh(true);
    }
    else if (action === 'toggleWrenchReveal') {
      const cur = Boolean(projection?.session?.projectorWrenchReveal);
      await rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorWrenchReveal: !cur });
      await refresh(true);
    }
    else if (action === 'toggleClockFullscreen') {
      projectorClockFull = !projectorClockFull;
      if (projectorClockFull) { projectorSplitFull = false; wsZoomState = null; }
      render();
    }
    else if (action === 'toggleSplitFullscreen') {
      projectorSplitFull = !projectorSplitFull;
      wsZoomState = null;
      if (projectorSplitFull) {
        projectorClockFull = false;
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
      projectorSplitFull = false;
      projectorClockFull = false;
      wsZoomState = null;
      view = 'projector';
      location.hash = 'projector';
      render();
      await rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorMode: 'GROUP', projectorMaskHeader: true });
      await refresh(true);
      schedulePoll();
    }
    else if (action === 'openFullscreenClock') {
      await rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorMode: 'STATUS' });
      projectorClockFull = true;
      projectorSplitFull = false;
      wsZoomState = null;
      view = 'projector';
      location.hash = 'projector';
      await refresh(true);
      schedulePoll();
    }
    else if (action === 'openCreateSession') { await openCreateSessionModal(); }
    else if (action === 'openProjector') { view = 'projector'; location.hash = 'projector'; await refresh(true); schedulePoll(); }
    else if (action === 'projectPredict') {
      await rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorMode: 'PREDICT' });
      view = 'projector'; location.hash = 'projector';
      await refresh(true); schedulePoll();
    }
    else if (action === 'goTeacher') { projectorClockFull = false; projectorSplitFull = false; projectorSplitGroupId = ''; wsZoomState = null; view = 'teacher'; location.hash = 'teacher'; await refresh(true); schedulePoll(); }
    else if (action === 'toggleAutoPoll') { teacherAutoPoll = !teacherAutoPoll; render(); schedulePoll(); }
    else if (action === 'resetSim') {
      const exp = dashboard?.session?.predictSpec?.expectedPosCm ?? projection?.predictExpectedPosCm ?? 70;
      simRightPosCm = exp;
      render();
    }
    else if (action === 'unlockPredictQ4') {
      await rpc('v2_updateConfig', { sessionId: selectedSessionId, unlockPredictQ4: true });
      notify('ปลดล็อกข้อ 4 (Predict) ให้ทั้งห้องแล้ว');
      await refresh(true);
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
        await rpc('v2_updateConfig', { sessionId: selectedSessionId, presentCount: val === '' ? null : Number(val) });
        dismiss(); notify('บันทึกจำนวนผู้มาเรียนจริงแล้ว'); await refresh(true);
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
      await rpc('v2_updateConfig', { sessionId: selectedSessionId, optionalExtraReviews: !dashboard.session.optionalExtraReviews });
      await refresh(true);
    }
    else if (action === 'toggleProjectorPost') {
      await rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorPostAggregate: !dashboard.session.projectorPostAggregate });
      await refresh(true);
    }
    else if (action === 'toggleProjMask') {
      const nextMask = !projection.session.projectorMaskHeader;
      await rpc('v2_updateConfig', { sessionId: selectedSessionId, projectorMaskHeader: nextMask });
      if (wsZoomState) wsZoomState.maskHeader = nextMask;
      await refresh(true);
    }
    else if (action === 'previewRoster') {
      rosterPreviewData = await rpc('v2_importRosterPreview', { csvText: rosterCsvCache, mode: rosterModeCache, room: rosterRoomCache });
      render();
    }
    else if (action === 'commitRoster') {
      if (!rosterPreviewData?.valid) return;
      const res = await rpc('v2_importRosterCommit', { csvText: rosterCsvCache, mode: rosterModeCache, room: rosterRoomCache, commitHash: rosterPreviewData.commitHash });
      rosterPreviewData = null;
      notify(`นำเข้าทะเบียนนักเรียนสำเร็จ ${res.importedCount} คน`);
      await refresh(true, { refreshSessions: true });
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
  const page = Number(pageInput.dataset.uploadPage);
  const file = pageInput.files[0];
  const prevPreview = groupUi.stagedPreviews[page - 1];
  groupUi.uploadingPage = page;
  render();
  try {
    const compressed = await compressWorksheetImage(file);
    const upRes = await rpc('v2_uploadGroupPage', {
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
    notify(`อัปโหลดใบงาน A หน้า ${page} สำเร็จ (${Math.round(compressed.sizeBytes / 1024)} KB)`);
    groupUi.uploadingPage = 0;
    await refresh(true);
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
    if (wsZoomState) { wsZoomState = null; render(); return; }
    if (projectorSplitFull) { projectorSplitFull = false; render(); return; }
    if (projectorClockFull) { projectorClockFull = false; render(); return; }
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
  if (!document.hidden) { refresh(false); schedulePoll(); }
  else clearTimeout(pollTimer);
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
setInterval(tickClock, 500);
