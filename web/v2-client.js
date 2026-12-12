/**
 * Moment Lab Classroom V2.0 — Client Helpers, Error Dictionary, Draft Storage & Image Compressor.
 */
'use strict';

const ML_CLASSROOMS_UI = [
  { classroom: 'ม.4/1', rosterSize: 30, defaultGroups: 8 },
  { classroom: 'ม.4/2', rosterSize: 30, defaultGroups: 8 },
  { classroom: 'ม.4/3', rosterSize: 30, defaultGroups: 8 },
  { classroom: 'ม.4/4', rosterSize: 39, defaultGroups: 10 },
  { classroom: 'ม.4/5', rosterSize: 39, defaultGroups: 10 }
];

const ML_PHASE_META = {
  PREP: { label: 'เตรียมเปิดกิจกรรม', short: 'เตรียมรอบ', next: 'PRE_OPEN', nextLabel: 'เปิด Precheck + Predict (6 นาที)', confirm: true },
  PRE_OPEN: { label: 'กำลังทำ Precheck + Predict', short: 'Precheck เปิด', next: 'PRE_CLOSED', nextLabel: 'ปิดรับ Precheck + Predict', confirm: true },
  PRE_CLOSED: { label: 'ปิดรับ Precheck แล้ว · พร้อมอภิปรายและทดลองสาธิต', short: 'ปิด Precheck', next: 'DEMO', nextLabel: 'เข้าสู่ช่วงคำนวณ/สาธิต Predict', confirm: false },
  DEMO: { label: 'คำนวณทางทฤษฎี · แบบจำลอง · ทดลองจริง', short: 'สาธิต/ทดลอง', next: 'GROUP_REGISTER', nextLabel: 'เปิดลงทะเบียนงานกลุ่ม (ใบงาน A)', confirm: false },
  GROUP_REGISTER: { label: 'ทำใบงาน A และลงทะเบียนกลุ่ม', short: 'ลงทะเบียนกลุ่ม', next: 'GROUP_UPLOAD', nextLabel: 'เปิดแนบภาพใบงาน A (2 หน้า)', confirm: false },
  GROUP_UPLOAD: { label: 'เปิดแนบภาพใบงาน A (2 หน้า)', short: 'แนบใบงาน A', next: 'PEER_REVIEW', nextLabel: 'เปิดประเมินกลุ่มเพื่อน (ดาว + เหตุผล)', confirm: true },
  PEER_REVIEW: { label: 'กำลังประเมินกลุ่มเพื่อน', short: 'ประเมินเพื่อน', next: 'GROUP_DISCUSS', nextLabel: 'ปิดประเมินและแสดงข้อเสนอแนะ', confirm: true },
  GROUP_DISCUSS: { label: 'นำเสนอ · อภิปราย · แก้ใบงาน A ด้วยปากกาต่างสี', short: 'อภิปราย/แก้ A', next: 'B_PRACTICE', nextLabel: 'พักออนไลน์ · ทำใบงาน B กระดาษ', confirm: false },
  B_PRACTICE: { label: 'พักออนไลน์ · ฝึกทำใบงาน B กระดาษ (ปรึกษาเพื่อนได้)', short: 'ใบงาน B กระดาษ', next: 'POST_OPEN', nextLabel: 'เปิด Postcheck + Exit Ticket (5 นาที)', confirm: true },
  POST_OPEN: { label: 'กำลังทำ Postcheck + Exit Ticket', short: 'Postcheck เปิด', next: 'POST_CLOSED', nextLabel: 'ปิดรับ Postcheck + Exit Ticket', confirm: true },
  POST_CLOSED: { label: 'ปิดรับ Postcheck แล้ว · ถามตอบปิดคาบ', short: 'ปิด Postcheck', next: 'ARCHIVED', nextLabel: 'ปิดรอบและเก็บถาวร (Archived)', confirm: true },
  ARCHIVED: { label: 'รอบที่จัดเก็บถาวรแล้ว (อ่านอย่างเดียว)', short: 'เก็บถาวร', next: null, nextLabel: '', confirm: false }
};

const ML_ERRORS = {
  INVALID_REQUEST: 'ข้อมูลไม่ครบหรือไม่ถูกต้อง กรุณาตรวจสอบแล้วลองใหม่',
  INVALID_STUDENT: 'ไม่พบรหัสนักเรียน 5 หลักนี้ในห้องที่เลือก กรุณาตรวจสอบรหัสอีกครั้ง',
  INVALID_ROOM: 'ห้องเรียนไม่ตรงกับรอบที่กำลังเปิดใช้งาน',
  INVALID_PIN: 'รหัสเข้าคาบไม่ถูกต้อง กรุณาดูรหัสจากหน้าจอครู',
  INVALID_GROUP: 'ไม่พบหมายเลขกลุ่มที่เลือกในรอบนี้',
  INVALID_GROUP_SIZE: 'จำนวนสมาชิกกลุ่มไม่อยู่ในช่วงที่กำหนดของห้องนี้',
  INVALID_REVIEW: 'กรุณาเลือกดาว (1–3 ดาว) และเขียนเหตุผลอย่างน้อย 3 ตัวอักษร',
  INVALID_IMAGE: 'ไฟล์ภาพไม่ถูกต้อง รองรับเฉพาะภาพถ่าย JPEG, PNG หรือ WebP',
  IMAGE_TOO_LARGE: 'ขนาดภาพเกิน 2 MB กรุณาถ่ายใหม่หรือลดความละเอียด',
  IMAGE_NOT_FOUND: 'ยังไม่มีภาพใบงานสำหรับกลุ่มและหน้านี้',
  INVALID_ROSTER_FORMAT: 'รูปแบบไฟล์ทะเบียนนักเรียนไม่ถูกต้อง กรุณาตรวจสอบคอลัมน์และรหัส 5 หลัก',
  ROSTER_PREVIEW_MISMATCH: 'ข้อมูลทะเบียนเปลี่ยนแปลงหลังจากแสดงตัวอย่าง กรุณาตรวจสอบตัวอย่างอีกครั้ง',
  ROSTER_EMPTY: 'ยังไม่มีรายชื่อนักเรียน active ในห้องนี้ กรุณานำเข้าทะเบียนนักเรียนก่อนสร้างรอบ',
  INVALID_PREDICT_SPEC: 'ค่าตำแหน่งตุ้มของข้อ 4 ไม่อยู่ในช่วงที่วางทดลองบนไม้เมตรได้จริง',
  CLAIM_INVALID: 'สิทธิ์เข้าใช้งานรอบนี้ไม่ถูกต้อง กรุณายืนยันรหัสนักเรียนใหม่',
  CLAIM_TAKEN: 'รหัสนักเรียนนี้ถูกใช้งานบนอุปกรณ์อื่นแล้ว กรุณาแจ้งครูเพื่อรีเซ็ตอุปกรณ์',
  CLAIM_EXPIRED: 'หมดเวลาการยืนยันตัวตน กรุณากรอกรหัสนักเรียนอีกครั้ง',
  SESSION_CHANGED: 'ครูเปลี่ยนรอบกิจกรรมแล้ว กรุณากลับไปหน้าเลือกห้องเรียน',
  SESSION_NOT_FOUND: 'ไม่พบรอบกิจกรรมที่ต้องการ',
  NO_ACTIVE_SESSION: 'ยังไม่มีรอบกิจกรรมที่เปิดอยู่ในขณะนี้',
  SESSION_ARCHIVED: 'รอบนี้ถูกเก็บถาวรแล้ว ไม่สามารถแก้ไขข้อมูลได้',
  SESSION_CAP_REACHED: 'ครบจำนวนรอบสูงสุดตามที่ตั้งค่าไว้แล้ว (10 รอบ) ระบบไม่ลบรอบเก่าอัตโนมัติ กรุณาปรับค่าหรือสำรองข้อมูลก่อน',
  ACTIVE_SESSION_LIVE: 'มีรอบที่กำลังเปิดรับข้อมูลอยู่ กรุณาปิดรับรอบปัจจุบันก่อนสร้างรอบใหม่',
  TAB_COLLISION: 'พบชื่อแท็บซ้ำในชีต กรุณาตรวจสอบและกู้คืนรอบที่ไม่สมบูรณ์',
  NOT_OPEN: 'กิจกรรมนี้ยังไม่เปิดหรือปิดรับแล้ว กรุณารอสัญญาณจากครู',
  NOT_LIVE: 'ปิดรับคำตอบแล้ว กรุณาแจ้งครู',
  DEADLINE_PASSED: 'หมดเวลาส่งคำตอบแล้ว ไม่สามารถส่งคำตอบใหม่ได้',
  PREDICT_LOCKED: 'ครูยังไม่ปลดล็อกข้อ 4 (Predict) กรุณาทำข้อ 1–3 ให้เรียบร้อยและรอสัญญาณจากครู',
  INVALID_ANSWERS: 'กรุณาตอบคำถามและกรอกข้อมูลให้ครบทุกช่องก่อนส่ง',
  SUBMISSION_CONFLICT: 'บันทึกคำตอบไปแล้ว ไม่สามารถส่งซ้ำหรือแก้ไขคำตอบเดิมได้',
  BAD_STATE: 'ไม่สามารถเปลี่ยนไปยังขั้นตอนนี้ได้จากสถานะปัจจุบัน',
  TEACHER_DENIED: 'รหัสผ่านครูไม่ถูกต้อง',
  TEACHER_EXPIRED: 'หมดเวลาเข้าสู่ระบบครู กรุณาเข้าสู่ระบบใหม่อีกครั้ง',
  TOO_MANY_ATTEMPTS: 'ทำรายการซ้ำหลายครั้งเกินกำหนด กรุณารอสักครู่แล้วลองใหม่',
  BUSY: 'มีผู้ส่งพร้อมกันจำนวนมาก ระบบกำลังประมวลผล กรุณากดลองอีกครั้ง (ข้อมูลเดิมยังอยู่ครบ)',
  NOT_CONFIGURED: 'ยังไม่ได้ตั้งค่าฐานข้อมูล Sheet/Drive ใน Script Properties กรุณาแจ้งผู้ดูแล',
  STORAGE_UNCONFIRMED: 'ยังไม่สามารถยืนยันการบันทึกได้ กรุณากดส่งซ้ำด้วยข้อมูลเดิม (ไม่บันทึกซ้ำ)',
  GROUP_TAKEN: 'กลุ่มนี้มีตัวแทนลงทะเบียนแล้ว กรุณาเลือกกลุ่มอื่นหรือแจ้งครู',
  GROUP_LOCKED: 'ใบงานกลุ่มนี้ยืนยันส่งแล้ว กรุณากดปุ่ม "แก้ไข / ลบภาพแล้วโพสใหม่" ก่อน (หรือแจ้งครูปลดล็อกหากเข้าช่วงประเมินเพื่อนแล้ว)',
  GROUP_NOT_REGISTERED: 'ยังไม่ได้ลงทะเบียนกลุ่ม กรุณาลงทะเบียนกลุ่มก่อนแนบภาพหรือประเมินเพื่อน',
  REP_MUST_BE_MEMBER: 'ตัวแทนกลุ่มต้องมีรายชื่อเป็นสมาชิกในกลุ่มด้วย',
  DUPLICATE_GROUP_MEMBER: 'มีสมาชิกบางคนอยู่ในกลุ่มอื่นแล้ว กรุณาตรวจสอบหรือแจ้งครูแก้ไข',
  INCOMPLETE_UPLOAD: 'กรุณาแนบภาพใบงาน A ให้ครบทั้งหน้า 1 และหน้า 2 ก่อนกดยืนยันส่ง',
  SELF_REVIEW_DENIED: 'ไม่สามารถประเมินผลงานกลุ่มตนเองได้',
  REVIEW_NOT_ASSIGNED: 'กลุ่มนี้ยังไม่ใช่กลุ่มที่ได้รับมอบหมายให้ประเมินในรอบนี้',
  DUPLICATE_REVIEW: 'ส่งผลการประเมินกลุ่มนี้ไปแล้ว ไม่สามารถส่งซ้ำได้',
  ACCESS_DENIED: 'ไม่มีสิทธิ์เข้าถึงภาพหรือข้อมูลของกลุ่มนี้',
  TIMEOUT: 'การเชื่อมต่อล่าช้า ยังไม่ได้รับการยืนยันจากเซิร์ฟเวอร์ กรุณาลองอีกครั้ง',
  GAS_POST_UNAVAILABLE: 'เชื่อมต่อระบบหลังบ้าน Apps Script ไม่สำเร็จ กรุณาตรวจสอบว่าวาง Code.gs เวอร์ชันล่าสุดและ Deploy สิทธิ์เป็น Anyone แล้ว',
  SERVICE_UNAVAILABLE: 'เชื่อมต่อบริการไม่สำเร็จ กรุณารอสักครู่แล้วลองใหม่',
  NO_BACKEND: 'กรุณาเปิดเว็บจากลิงก์ห้องเรียนที่ครูส่งให้'
};

const ML_STAR_RUBRIC = [
  { stars: 3, title: '3 ดาว', desc: 'ถูกต้อง ครบถ้วน และอธิบายเหตุผลชัดเจน' },
  { stars: 2, title: '2 ดาว', desc: 'ถูกบางส่วน ควรเพิ่มเหตุผลหรือรายละเอียด' },
  { stars: 1, title: '1 ดาว', desc: 'ควรตรวจแก้หลักการหรือวิธีคิด' }
];

function mlStoreGet(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}

function mlStoreSet(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
}

function mlStoreDel(key) {
  try { localStorage.removeItem(key); } catch {}
}

function mlDraftKey(sessionId, studentId, kind) {
  return `ml-v2-draft:${sessionId}:${studentId}:${kind}`;
}

function mlClaimKey(sessionId) {
  return `ml-v2-claim:${sessionId}`;
}

function mlFormatClock(deadlineMs, serverNowFn, fallbackMs) {
  if (!deadlineMs) {
    const totalSec = Math.ceil((fallbackMs || 360000) / 1000);
    return String(Math.floor(totalSec / 60)).padStart(2, '0') + ':' + String(totalSec % 60).padStart(2, '0');
  }
  const leftSec = Math.ceil(Math.max(0, deadlineMs - serverNowFn()) / 1000);
  return String(Math.floor(leftSec / 60)).padStart(2, '0') + ':' + String(leftSec % 60).padStart(2, '0');
}

function mlFormatTime(ms) {
  if (!ms) return '—';
  try {
    return new Date(ms).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch { return String(ms); }
}

function mlFormatDateTime(ms) {
  if (!ms) return '—';
  try {
    return new Date(ms).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' });
  } catch { return String(ms); }
}

function mlDownloadText(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Client-side worksheet image compression (JPEG/WebP, long side <= 1800px, target <= 1 MB, hard cap 2 MB).
 * Keeps handwriting legible while staying well under GAS upload limits.
 */
async function compressWorksheetImage(file, maxSide = 1800, targetBytes = 950000) {
  if (!file) throw new Error('INVALID_IMAGE');
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (file.type && !allowed.includes(file.type.toLowerCase())) {
    throw new Error('INVALID_IMAGE');
  }

  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('INVALID_IMAGE'));
    reader.readAsDataURL(file);
  });

  // Load into Image element for canvas resizing & compression
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('INVALID_IMAGE'));
    el.src = dataUrl;
  });

  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || img.width || 1, img.naturalHeight || img.height || 1));
  const width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
  const height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let outUrl = '';
  let sizeBytes = 0;
  for (const quality of [0.86, 0.76, 0.66, 0.56]) {
    outUrl = canvas.toDataURL('image/jpeg', quality);
    const b64 = outUrl.split(',')[1] || '';
    sizeBytes = Math.floor(b64.length * 0.75);
    if (sizeBytes <= targetBytes) break;
  }

  if (sizeBytes > 2 * 1024 * 1024) {
    throw new Error('IMAGE_TOO_LARGE');
  }

  return {
    mimeType: 'image/jpeg',
    base64Data: outUrl.split(',')[1],
    dataUrl: outUrl,
    sizeBytes,
    width,
    height
  };
}

/**
 * Rotate a dataUrl image cleanly by -90 deg (left) or +90 deg (right) for portrait/landscape correction.
 * Swaps width & height accurately without cropping or stretching, re-compresses to JPEG <= targetBytes.
 */
async function rotateDataUrl90(dataUrl, direction = 1, maxSide = 1800, targetBytes = 950000) {
  if (!dataUrl) throw new Error('INVALID_IMAGE');
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('INVALID_IMAGE'));
    el.src = dataUrl;
  });

  const srcW = img.naturalWidth || img.width || 640;
  const srcH = img.naturalHeight || img.height || 420;
  const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
  const drawW = Math.max(1, Math.round(srcW * scale));
  const drawH = Math.max(1, Math.round(srcH * scale));

  // Rotated 90 deg swaps canvas width and height
  const canvas = document.createElement('canvas');
  canvas.width = drawH;
  canvas.height = drawW;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((direction >= 0 ? 1 : -1) * Math.PI / 2);
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);

  let outUrl = '';
  let sizeBytes = 0;
  for (const quality of [0.88, 0.78, 0.68, 0.58]) {
    outUrl = canvas.toDataURL('image/jpeg', quality);
    const b64 = outUrl.split(',')[1] || '';
    sizeBytes = Math.floor(b64.length * 0.75);
    if (sizeBytes <= targetBytes) break;
  }
  if (sizeBytes > 2 * 1024 * 1024) throw new Error('IMAGE_TOO_LARGE');

  return {
    mimeType: 'image/jpeg',
    base64Data: outUrl.split(',')[1],
    dataUrl: outUrl,
    sizeBytes,
    width: canvas.width,
    height: canvas.height
  };
}

const ML_FONT_PRESETS = [
  { id: 'sm', label: 'เล็ก', scale: 0.92 },
  { id: 'md', label: 'ปกติ', scale: 1.00 },
  { id: 'lg', label: 'ใหญ่', scale: 1.14 },
  { id: 'xl', label: 'ใหญ่มาก', scale: 1.26 }
];

function mlGetFontIndex() {
  const saved = mlStoreGet('ml-v2-font-idx', 1);
  return Number.isInteger(saved) && saved >= 0 && saved < ML_FONT_PRESETS.length ? saved : 1;
}

function mlApplyFontIndex(idx) {
  const clamped = Math.max(0, Math.min(ML_FONT_PRESETS.length - 1, Number(idx)));
  const preset = ML_FONT_PRESETS[clamped];
  document.documentElement.style.setProperty('--ui-scale', String(preset.scale));
  document.documentElement.dataset.fontSize = preset.id;
  mlStoreSet('ml-v2-font-idx', clamped);
  return preset;
}

function mlGetTheme() {
  const saved = mlStoreGet('ml-v2-theme', 'light');
  return saved === 'dark' ? 'dark' : 'light';
}

function mlIsDark() {
  return document.documentElement.dataset.theme === 'dark';
}

function mlApplyTheme(theme) {
  const mode = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = mode;
  mlStoreSet('ml-v2-theme', mode);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', mode === 'dark' ? '#000000' : '#ffffff');
  const toggleBtn = document.getElementById('themeToggleBtn');
  if (toggleBtn) {
    const useEl = toggleBtn.querySelector('use');
    if (useEl) useEl.setAttribute('href', mode === 'dark' ? '#i-sun' : '#i-moon');
    toggleBtn.title = mode === 'dark' ? 'สลับเป็นโหมดสว่าง (พื้นขาว)' : 'สลับเป็นโหมดกลางคืน (พื้นดำ)';
    toggleBtn.setAttribute('aria-label', toggleBtn.title);
  }
  return mode;
}
