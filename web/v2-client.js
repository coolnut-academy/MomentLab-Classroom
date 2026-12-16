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

// Build wildcard image MIME dynamically so Apps Script HtmlService (Caja ES5
// sanitizer) never misparses a slash-asterisk inside a template literal as a comment.
const ML_ACCEPT_IMAGE = 'image/' + '*';
const ML_QUIZ_MS = 4 * 60 * 1000;
function mlQuizClock(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
}
const ML_LESSON_MINUTES = {
  PRE_OPEN: 4,
  GROUP_REGISTER: 18,
  GROUP_UPLOAD: 2,
  PEER_REVIEW: 4,
  B_PRACTICE: 5,
  POST_OPEN: 4
};

function mlLessonTime(phase) {
  return `<span class="lesson-duration">${ML_LESSON_MINUTES[phase]} นาที</span>`;
}

const ML_PHASE_META = {
  PREP: { label: 'เตรียมพร้อมเปิดรอบ · นักเรียนเช็กชื่อรอ', short: 'เตรียมรอบ', tab: 'overview' },
  OPEN_ALL: { label: 'เปิดพร้อมทุกกิจกรรม (Precheck · งานกลุ่ม · Postcheck)', short: 'เปิดครบทุกกิจกรรม', tab: 'overview' },
  PRE_OPEN: { label: 'กิจกรรมที่ 1 · เปิดรับ Precheck + คาดการณ์ข้อ 4', short: 'กิจกรรม 1: เปิดรับ', tab: 'overview' },
  PRE_CLOSED: { label: 'กิจกรรมที่ 1 · ปิดรับแล้ว · ดูแนวคิด & ผลทายข้อ 4', short: 'กิจกรรม 1: ปิดรับ', tab: 'overview' },
  DEMO: { label: 'กิจกรรมที่ 1 · สาธิตแบบจำลองคาน & ไม้เมตรจริง', short: 'สาธิตข้อ 4', tab: 'overview' },
  GROUP_REGISTER: { label: 'กิจกรรมที่ 2 · ลงทะเบียนกลุ่มและทำใบงาน A', short: 'กิจกรรม 2: ลงกลุ่ม', tab: 'groups' },
  GROUP_UPLOAD: { label: 'กิจกรรมที่ 2 · ส่งภาพใบงาน A ทั้ง 2 หน้า', short: 'กิจกรรม 2: อัปโหลด A', tab: 'groups' },
  PEER_REVIEW: { label: 'กิจกรรมที่ 2 · เปิดประเมินเพื่อน & โหวตดาว (1–3 ดาว)', short: 'กิจกรรม 2: โหวตดาว', tab: 'groups' },
  GROUP_DISCUSS: { label: 'กิจกรรมที่ 2 · ปิดโหวต · พรีเซนต์ & อ่านคอมเมนต์', short: 'กิจกรรม 2: พรีเซนต์', tab: 'groups' },
  B_PRACTICE: { label: 'ช่วงเชื่อมโยง · ประแจ & ใบงาน B รายบุคคล', short: 'ประแจ/ใบงาน B', tab: 'outcomes' },
  POST_OPEN: { label: 'กิจกรรมที่ 3 · เปิดรับ Postcheck (4 ข้อ) + สะท้อนผล (2 ข้อ)', short: 'กิจกรรม 3: เปิดรับ', tab: 'outcomes' },
  POST_CLOSED: { label: 'กิจกรรมที่ 3 · ปิดรับแล้ว · ดูผลเทียบก่อน–หลัง', short: 'กิจกรรม 3: ปิดรับ', tab: 'outcomes' },
  ARCHIVED: { label: 'ปิดรอบและเก็บผลงานถาวรแล้ว (อ่านอย่างเดียว)', short: 'เก็บถาวรแล้ว', tab: 'outcomes' }
};

// Show just the current teaching cue alongside the manual controls.
const ML_TEACHER_CUES = {
  PREP: 'นาทีที่ 0–3 · คุยเรื่องผลักประตู ให้นักเรียนยืนยันรหัส 5 หลักที่เมนู 1 ก่อนเปิดรับพร้อมกัน',
  OPEN_ALL: 'ทุกกิจกรรมเปิดพร้อมรอไว้แล้ว นักเรียนเข้าทำ Precheck, งานกลุ่ม (ลงกลุ่ม+อัปโหลด 2 หน้า+โหวตดาว), และ Postcheck ได้เลยตามจังหวะที่ครูสั่งในห้อง ไม่ต้องรอครูกดเปิดทีละขั้น',
  PRE_OPEN: 'นาทีที่ 3–7 · นักเรียนมีเวลา 4 นาทีตั้งแต่เปิดโจทย์ ปิดรับแล้วผู้ที่เริ่มทำยังใช้เวลาที่เหลือได้',
  PRE_CLOSED: 'ดูผลรวม 07:00–08:30 แล้วสาธิตคานและไม้เมตรจริงถึงนาทีที่ 15 โดยไม่ต้องจับเวลา',
  DEMO: 'สาธิตคานและไม้เมตรจริง 08:30–15:00 แล้วชวนคิดเรื่องจุดหมุนเยื้องศูนย์',
  GROUP_REGISTER: 'แบ่ง 4 หน้าที่ ลงทะเบียนและทำใบงาน A ถึงข้อ 5 เตือนเมื่อเหลือ 5 นาทีและ 1 นาที',
  GROUP_UPLOAD: 'ให้ตัวแทนถ่ายหน้า 1 และ 2 ตรวจความชัดและกดยืนยันส่งทั้งสองหน้า',
  PEER_REVIEW: 'ให้คะแนนบนกระดาษเต็ม 12 คะแนน ส่ง 1–3 ดาวพร้อมเหตุผลในเว็บ เตือนเมื่อเหลือ 1 นาที หยุดจับเวลาเมื่อทราบผล',
  GROUP_DISCUSS: 'ไม่จับเวลา · เชิญกลุ่มดาวสูงสุดนำเสนอ แล้วให้ทุกกลุ่มอ่านข้อเสนอแนะและแก้ใบงาน A ด้วยปากกาต่างสี',
  B_PRACTICE: 'คุยเรื่องประแจนาทีที่ 45–47 ชี้แจง 47–48 จับเวลาเฉพาะทำใบงาน B นาทีที่ 48–53 แล้วให้ยืนยันรหัสที่เมนู 3',
  POST_OPEN: 'นาทีที่ 53–58 · ทำข้อ 1–4 และสะท้อนผลข้อ 5–6 ในเวลา 4 นาทีต่อคน ระบบส่งให้เมื่อหมดเวลา',
  POST_CLOSED: 'นาทีที่ 58–60 · ถามตอบปิดคาบโดยไม่จับเวลา นัดส่งใบงาน B ครบทั้ง 3 ข้อคาบหน้า'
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
 * Client-side worksheet image compression (JPEG, long side <= 1500px, target 300-450 KB, hard cap 2 MB).
 * Preserves Thai handwriting readability on A4 worksheets while cutting GAS upload/view latency 2-3x.
 */
async function compressWorksheetImage(file, maxSide = 1500, targetBytes = 420000) {
  if (!file) throw new Error('INVALID_IMAGE');
  const mimeLower = String(file.type || '').toLowerCase();
  if (mimeLower && !mimeLower.startsWith('image/')) {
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
    if (/^https?:\/\//i.test(dataUrl)) el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('INVALID_IMAGE'));
    el.src = dataUrl;
  });

  const srcW = img.naturalWidth || img.width || 1;
  const srcH = img.naturalHeight || img.height || 1;
  const encodeAt = (sideLimit, qualities) => {
    const scale = Math.min(1, sideLimit / Math.max(srcW, srcH));
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    let url = '';
    let bytes = 0;
    for (const q of qualities) {
      url = canvas.toDataURL('image/jpeg', q);
      const b64 = url.split(',')[1] || '';
      bytes = Math.floor(b64.length * 0.75);
      if (bytes <= targetBytes) break;
    }
    return { outUrl: url, sizeBytes: bytes, width: w, height: h };
  };

  let res = encodeAt(maxSide, [0.78, 0.70, 0.62, 0.55]);
  // Adaptive second pass if a dense photo still exceeds ~480 KB, keeping handwriting crisp
  if (res.sizeBytes > Math.max(targetBytes * 1.15, 480000) && maxSide > 1240) {
    res = encodeAt(1240, [0.68, 0.60, 0.54]);
  }
  const { outUrl, sizeBytes, width, height } = res;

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
async function rotateDataUrl90(dataUrl, direction = 1, maxSide = 1500, targetBytes = 420000) {
  if (!dataUrl) throw new Error('INVALID_IMAGE');
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    if (/^https?:\/\//i.test(dataUrl)) el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('INVALID_IMAGE'));
    el.src = dataUrl;
  });

  const srcW = img.naturalWidth || img.width || 640;
  const srcH = img.naturalHeight || img.height || 420;
  const rotateAt = (sideLimit, qualities) => {
    const scale = Math.min(1, sideLimit / Math.max(srcW, srcH));
    const drawW = Math.max(1, Math.round(srcW * scale));
    const drawH = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = drawH;
    canvas.height = drawW;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((direction >= 0 ? 1 : -1) * Math.PI / 2);
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    let url = '';
    let bytes = 0;
    for (const q of qualities) {
      url = canvas.toDataURL('image/jpeg', q);
      const b64 = url.split(',')[1] || '';
      bytes = Math.floor(b64.length * 0.75);
      if (bytes <= targetBytes) break;
    }
    return { outUrl: url, sizeBytes: bytes, width: canvas.width, height: canvas.height };
  };

  let res = rotateAt(maxSide, [0.78, 0.70, 0.62, 0.55]);
  if (res.sizeBytes > Math.max(targetBytes * 1.15, 480000) && maxSide > 1240) {
    res = rotateAt(1240, [0.68, 0.60, 0.54]);
  }
  const { outUrl, sizeBytes, width, height } = res;
  if (sizeBytes > 2 * 1024 * 1024) throw new Error('IMAGE_TOO_LARGE');

  return {
    mimeType: 'image/jpeg',
    base64Data: outUrl.split(',')[1],
    dataUrl: outUrl,
    sizeBytes,
    width,
    height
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
