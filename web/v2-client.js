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

const ML_ACTIVITY_TIMER_DEFAULTS_MS = {
  GROUP_REGISTER: 1080000,
  GROUP_UPLOAD: 120000,
  PEER_REVIEW: 240000,
  B_PRACTICE: 180000
};

const ML_SOFT_TIMED_PHASES = ['GROUP_REGISTER', 'GROUP_UPLOAD', 'PEER_REVIEW', 'B_PRACTICE'];

const ML_PHASE_META = {
  PREP: { label: 'เตรียมเปิดกิจกรรม · นักเรียนเช็กชื่อรอ', short: 'เตรียมรอบ', next: 'PRE_OPEN', nextLabel: 'เริ่มจับเวลา Precheck + Predict (3 นาที)', confirm: true },
  PRE_OPEN: { label: 'ช่วงที่ 2 · กำลังทำ Precheck + Predict', short: 'Precheck เปิด', next: 'PRE_CLOSED', nextLabel: 'ปิดรับ Precheck + Predict', confirm: true },
  PRE_CLOSED: { label: 'ช่วงที่ 3 · ปิดรับ Precheck แล้ว · พร้อมดูผลทาย', short: 'ปิด Precheck', next: 'DEMO', nextLabel: 'เข้าช่วงสาธิตแบบจำลองคาน & ไม้เมตรจริง', confirm: false },
  DEMO: { label: 'ช่วงที่ 3 · สาธิตแบบจำลองคานและทดลองจริงหน้าห้อง', short: 'สาธิต/ทดลอง', next: 'GROUP_REGISTER', nextLabel: 'เริ่มช่วง 4.1 ใบงาน A + ลงทะเบียนกลุ่ม (18 นาที)', confirm: false },
  GROUP_REGISTER: { label: 'ช่วงที่ 4.1 · ทำใบงาน A ทดลองจริง & ลงทะเบียนกลุ่ม', short: 'ใบงาน A (18 น.)', next: 'GROUP_UPLOAD', nextLabel: 'เริ่มช่วง 4.2 ถ่ายรูปส่งใบงาน A 2 หน้า (2 นาที)', confirm: false },
  GROUP_UPLOAD: { label: 'ช่วงที่ 4.2 · ถ่ายภาพใบงาน A 2 หน้าส่งขึ้นเว็บ', short: 'ส่งภาพ A (2 น.)', next: 'PEER_REVIEW', nextLabel: 'เริ่มช่วง 4.3 ประเมินเพื่อน + โหวตดาว (4 นาที)', confirm: true },
  PEER_REVIEW: { label: 'ช่วงที่ 4.3 · ประเมินเพื่อน 8 คู่ (ใบคะแนน 12 + โหวตดาว)', short: 'โหวตดาว (4 น.)', next: 'GROUP_DISCUSS', nextLabel: 'หยุดจับเวลา · เข้าช่วง 5 พรีเซนต์และแก้ปากกาต่างสี', confirm: true },
  GROUP_DISCUSS: { label: 'ช่วงที่ 5 · กลุ่มดาวมากสุดพรีเซนต์ + แก้ปากกาต่างสี', short: 'พรีเซนต์/แก้ A', next: 'B_PRACTICE', nextLabel: 'เข้าช่วง 6 คุยเรื่องประแจ & ใบงาน B กระดาษ', confirm: false },
  B_PRACTICE: { label: 'ช่วงที่ 6 · คุยเรื่องประแจ + ลองเริ่มใบงาน B (ที่เหลือส่งคาบหน้า)', short: 'ใบงาน B', next: 'POST_OPEN', nextLabel: 'เริ่มช่วง 7 Postcheck + Exit Ticket (5 นาที)', confirm: true },
  POST_OPEN: { label: 'ช่วงที่ 7 · กำลังสอบหลังเรียน Postcheck + Exit Ticket', short: 'Postcheck เปิด', next: 'POST_CLOSED', nextLabel: 'ปิดรับ Postcheck + Exit Ticket', confirm: true },
  POST_CLOSED: { label: 'ช่วงที่ 8 · ปิดรับ Postcheck แล้ว · คุยสรุปปิดคาบ', short: 'ปิดคาบ', next: 'ARCHIVED', nextLabel: 'ปิดรอบและเก็บถาวร (Archived)', confirm: true },
  ARCHIVED: { label: 'รอบที่จัดเก็บถาวรแล้ว (อ่านอย่างเดียว)', short: 'เก็บถาวร', next: null, nextLabel: '', confirm: false }
};

/** Ordered 60-minute classroom guideline milestones for Teacher Dashboard live tracker. */
const ML_GUIDELINE_TIMELINE = [
  { phase: 'PREP', num: 1, title: 'เปิดคาบ & เช็กชื่อ', group: 'ช่วงที่ 1–2', time: '0–5 น.' },
  { phase: 'PRE_OPEN', num: 2, title: 'Precheck + ทาย', group: 'กิจกรรมที่ 1', time: '3 น.' },
  { phase: 'PRE_CLOSED', num: 3, title: 'ปิดรับ & ดูแนวคิด', group: 'ช่วงที่ 3.1', time: '2 น.' },
  { phase: 'DEMO', num: 4, title: 'สาธิตคาน & ไม้จริง', group: 'ช่วงที่ 3.2', time: '6 น.' },
  { phase: 'GROUP_REGISTER', num: 5, title: 'ใบงาน A & ลงกลุ่ม', group: 'กิจกรรมที่ 2.1', time: '18 น.' },
  { phase: 'GROUP_UPLOAD', num: 6, title: 'ส่งภาพงาน 8 ทีม', group: 'กิจกรรมที่ 2.2', time: '2 น.' },
  { phase: 'PEER_REVIEW', num: 7, title: 'โหวตดาว 8 ทีม', group: 'กิจกรรมที่ 2.3', time: '4 น.' },
  { phase: 'GROUP_DISCUSS', num: 8, title: 'พรีเซนต์ & แก้ A', group: 'ช่วงที่ 5', time: '7 น.' },
  { phase: 'B_PRACTICE', num: 9, title: 'ประแจ & ใบงาน B', group: 'ช่วงที่ 6', time: '6 น.' },
  { phase: 'POST_OPEN', num: 10, title: 'Postcheck + Exit', group: 'กิจกรรมที่ 3', time: '5 น.' },
  { phase: 'POST_CLOSED', num: 11, title: 'สรุปปิดคาบ', group: 'ช่วงที่ 8', time: '2 น.' },
  { phase: 'ARCHIVED', num: 12, title: 'เก็บถาวร', group: 'จบคาบ', time: 'ส่งออก' }
];

/** 60-minute Teaching Copilot Runbook — tells the teacher exact screen, projector view & step-by-step cue at every phase. */
const ML_TEACHING_GUIDE = {
  PREP: {
    stage: 'ช่วงที่ 1–2 · ขั้นที่ 1/12',
    title: 'เปิดคาบ (คุยประตู) + ให้นักเรียนเช็กชื่อ 5 หลักรอไว้ก่อน',
    timing: 'ไม่จับเวลา · รอพร้อมแล้วค่อยกดเริ่ม 3 น.',
    tab: 'overview',
    tabLabel: 'ภาพรวม & Precheck',
    studentMenu: 'เมนูที่ 1: Precheck + Predict (เช็กชื่อรอ)',
    projectorMode: 'STATUS',
    projectorBtn: 'เปิดจอฉายหน้าห้อง (รอเช็กชื่อ)',
    steps: [
      'คุยเปิดคาบเรื่องผลักประตู แล้วให้นักเรียนกดเมนูที่ 1 พิมพ์รหัส 5 หลักเช็กชื่อรอไว้',
      'ดูยอด “ยืนยันตัวตนแล้ว” จนครบห้อง',
      'กดปุ่มสีเขียว “เริ่มจับเวลา Precheck + Predict (3 นาที)” เพื่อเปิดข้อสอบพร้อมกัน'
    ],
    cue: 'คุยเรื่องผลักประตูเสร็จแล้ว ให้เด็กเข้าห้องแล้วกดเมนูที่ 1 พิมพ์รหัส 5 หลักเช็กชื่อรอไว้ พอเห็นยอด “ยืนยันตัวตนแล้ว” ครบห้องค่อยกดปุ่มเริ่มจับเวลา Precheck 3 นาที'
  },
  PRE_OPEN: {
    stage: 'ช่วงที่ 2 · กิจกรรมที่ 1 (ขั้นที่ 2/12)',
    title: 'ทำก่อนเรียน 3 ข้อ + ทายข้อ 4 บนเว็บ',
    timing: 'จับเวลา 3 นาที (หมดเวลาค้างไว้ · ครูเป็นผู้กดปิด)',
    tab: 'overview',
    tabLabel: 'ภาพรวม & Precheck',
    studentMenu: 'เมนูที่ 1: Precheck + Predict',
    projectorMode: 'STATUS',
    projectorBtn: 'ฉายนาฬิกา & ยอดส่ง (ขยายเต็มจอได้)',
    steps: [
      'กด “ฉายนาฬิกา & ยอดส่ง” หรือ “ขยายนาฬิกาเต็มจอ” เพื่อกระตุ้นนักเรียนทั้งห้อง',
      'เตือนตอนเหลือ 30 วิ (ถ้าหมดเวลานาฬิกาจะหยุดค้าง 00:00 ให้เด็กยังกดส่งทัน)',
      'เห็นยอดส่งครบแล้วกดปุ่ม “ปิดรับ Precheck + Predict” ด้วยตนเอง'
    ],
    cue: 'ดูยอดส่งสดด้านบน · เตือนตอนเหลือ 30 วิ “ตอนนี้ส่งมาแล้ว ... คน ใครพิมพ์เหตุผลข้อ 4 เสร็จแล้วกดส่งได้เลย” · ถ้าเน็ตช้ากด +1 นาที หรือปล่อยค้าง 00:00 จนกว่าครูกดปิดเอง'
  },
  PRE_CLOSED: {
    stage: 'ช่วงที่ 3 (ขั้นที่ 3/12)',
    title: 'ปิดรับแล้ว · ดูแนวคิดที่เด็กยังงง (ไม่โชว์ชื่อ)',
    timing: 'ไม่จับเวลา (คุยสบาย ๆ)',
    tab: 'overview',
    tabLabel: 'ภาพรวม & Precheck',
    studentMenu: 'คว่ำมือถือ · มองจอใหญ่หน้าห้อง',
    projectorMode: 'PRE_DIST',
    projectorBtn: 'ฉายภาพรวม Precheck (ไม่โชว์ชื่อ)',
    steps: [
      'กด “ฉายภาพรวม Precheck” ชี้จุดที่ห้องยังสับสนเรื่องระยะจากจุดหมุน (ไม่โชว์ชื่อ)',
      'ไม่ต้องเฉลยละเอียดทั้งหมด เก็บแรงไปเฉลยต่อในแบบจำลองคาน',
      'กดปุ่มเขียว “เข้าช่วงสาธิตแบบจำลองคาน & ไม้เมตรจริง”'
    ],
    cue: 'ชี้ให้ดูว่าข้อ 1–2 บางคนยังเอาเลขบนสเกลมาตอบตรง ๆ แทนระยะจากจุดหมุน จากนั้นกดเข้าช่วงสาธิตแบบจำลองคาน'
  },
  DEMO: {
    stage: 'ช่วงที่ 3 (ขั้นที่ 4/12)',
    title: 'ดูผลทายข้อ 4 + เล่นแบบจำลองคาน + ลองไม้เมตรจริง',
    timing: 'ไม่จับเวลา (สาธิตตามจังหวะเด็ก)',
    tab: 'overview',
    tabLabel: 'ภาพรวม & Precheck',
    studentMenu: 'พักมือถือ · ร่วมสาธิตหน้าห้อง',
    projectorMode: 'PREDICT',
    projectorBtn: 'ฉายโจทย์ข้อ 4 + แบบจำลองคาน',
    steps: [
      'กด “ฉายโจทย์ข้อ 4 + แบบจำลองคาน” เปิดฮิสโทแกรมที่เด็กทายแล้วกดเฉลยทีละขั้น 1–4',
      'กดปุ่ม “ลองวาง 65 ซม. (เอียง)” เทียบกับ “70 ซม. (สมดุล)” แล้วให้ตัวแทน 2 คนลองไม้เมตรจริง',
      'โยนคำถามจุดหมุน 45 ซม. แล้วกดปุ่มเขียวเข้า “ช่วง 4.1 ใบงาน A (18 นาที)”'
    ],
    cue: 'กดเฉลยทีละขั้น 1–4 แล้วลองกด “วาง 65 ซม. (เอียง)” เทียบกับ “วาง 70 ซม. (สมดุล)” → ให้ตัวแทน 2 คนลองวางไม้เมตรจริง → โยนคำถามถ้าเลื่อนจุดหมุนมา 45 ซม. น้ำหนักไม้เมตรจะดึงไหม?'
  },
  GROUP_REGISTER: {
    stage: 'ช่วงที่ 4.1 · กิจกรรมที่ 2 (ขั้นที่ 5/12)',
    title: 'แบ่ง 4 หน้าที่ + ทำใบงาน A ทดลองจริง + ลงทะเบียนกลุ่ม',
    timing: 'จับเวลา 18 นาที (เตือน 5 น. / 1 น.)',
    tab: 'groups',
    tabLabel: 'งานกลุ่ม & ประเมินเพื่อน',
    studentMenu: 'เมนูที่ 2: งานกลุ่ม (ตัวแทนลงทะเบียน)',
    projectorMode: 'STATUS',
    projectorBtn: 'ฉายนาฬิกา 18 น. & ยอดลงทะเบียนกลุ่ม',
    steps: [
      'ให้นักเรียนแบ่ง 4 หน้าที่ และตัวแทนกลุ่มกดเมนูที่ 2 ลงทะเบียนสมาชิกกลุ่ม (G01–G08)',
      'ฉายนาฬิกา 18 น. (ขยายเต็มจอได้) เตือนเหลือ 5 นาทีให้เริ่มทดลองจริง+ข้อ 5',
      'ทำใบงาน A เสร็จแล้วกดปุ่มเขียวเข้า “ช่วง 4.2 ถ่ายรูปส่งใบงาน A 2 หน้า (2 นาที)”'
    ],
    cue: 'ย้ำ 2 กติกา: จุดหมุน 44/45/46 ตามเศษเลขที่หาร 3 และเล็ง “เส้นขีดสีดำตรงกลางสัน” · เครื่องชั่ง 2 ฝั่ง (กลุ่ม 1–4 ซ้าย / 5–8 ขวา) · เตือนเหลือ 5 น. (เริ่มทดลองจริง+ข้อ 5) และ 1 น.'
  },
  GROUP_UPLOAD: {
    stage: 'ช่วงที่ 4.2 · กิจกรรมที่ 2 (ขั้นที่ 6/12)',
    title: 'ถ่ายภาพใบงาน A 2 หน้าส่งขึ้นเว็บ · ตรวจบอร์ดทั้ง 8 ทีม',
    timing: 'จับเวลา 2 นาที',
    tab: 'groups',
    tabLabel: 'งานกลุ่ม & ประเมินเพื่อน',
    studentMenu: 'เมนูที่ 2: งานกลุ่ม (แนบภาพหน้า 1–2)',
    projectorMode: 'GROUP',
    projectorBtn: 'ฉายบอร์ด 8 ทีมสดขึ้นจอ',
    steps: [
      'ดู “กระดานงานกลุ่มทั้ง 8 ทีม” ด้านล่าง กด “รีเฟรชยอด 8 ทีม” เพื่อเช็กว่าแต่ละทีมส่งครบหน้า 1–2 หรือยัง',
      'กด “ฉายบอร์ด 8 ทีมสดขึ้นจอ” ให้ห้องเห็นพร้อมกัน (และกดดู 2 ใบงานเต็มจอของทีมใดก็ได้)',
      'ส่งครบทุกทีมแล้วกดปุ่มเขียวเข้า “ช่วง 4.3 ประเมินเพื่อน + โหวตดาว (4 นาที)”'
    ],
    cue: 'ให้ตัวแทนกลุ่มถ่ายหน้า 1 และ 2 (หมุนภาพ 90° หรือลบถ่ายใหม่ได้ในเว็บ) ครูคอยกดรีเฟรชบอร์ด 8 ทีมเพื่อดูสถานะ ใครมือถือมีปัญหากด “ดู / แก้ไขภาพใบงาน” ช่วยถ่ายส่งแทนได้'
  },
  PEER_REVIEW: {
    stage: 'ช่วงที่ 4.3 · กิจกรรมที่ 2 (ขั้นที่ 7/12)',
    title: 'ประเมินเพื่อน 8 คู่ · ลุ้นดาวออร่าบนบอร์ด 8 ทีม',
    timing: 'จับเวลา 4 นาที (1 กลุ่มโหวตได้ 1 ครั้ง · ห้ามซ้ำ)',
    tab: 'groups',
    tabLabel: 'งานกลุ่ม & ประเมินเพื่อน',
    studentMenu: 'เมนูที่ 2: งานกลุ่ม (ดูงานเพื่อน + ให้ดาว)',
    projectorMode: 'GROUP',
    projectorBtn: 'ฉายบอร์ด 8 ทีม + ดาวออร่าสด',
    steps: [
      'กด “ฉายบอร์ด 8 ทีม + ดาวออร่าสด” และคอยกด “รีเฟรช” เพื่อดูจำนวนดาวแต่ละทีมแบบเรียลไทม์',
      'กลุ่มที่ได้ดาวเยอะสุด ณ ตอนนั้นจะเปล่งแสงออร่าสีทอง 👑 โดยระบบล็อกห้ามกลุ่มใดกดดาวซ้ำอัตโนมัติ',
      'ครบทุกคู่แล้วกดปุ่มเขียวเข้า “ช่วง 5 พรีเซนต์และแก้ปากกาต่างสี” (หรือกดแสดง 2 ใบงานเต็มจอได้เลย)'
    ],
    cue: 'ทำ 2 อย่างคู่กัน: ให้คะแนนจริง 12 คะแนนบนใบกระดาษ + โหวต 1–3 ดาวพร้อมเหตุผลในเว็บ (1 กลุ่มกดได้ 1 ครั้ง ระบบกันซ้ำให้แล้ว) · พอกลุ่มครบและรู้กลุ่มออร่าดาวสูงสุด กดเข้าช่วง 5 ได้เลย!'
  },
  GROUP_DISCUSS: {
    stage: 'ช่วงที่ 5 · พรีเซนต์ & แก้ปากกาต่างสี (ขั้นที่ 8/12)',
    title: 'เปิด 2 ใบงานเต็มจอให้กลุ่มออร่าพรีเซนต์ + แก้ปากกาต่างสี',
    timing: 'ไม่จับเวลา! (ให้เด็กเล่าสบาย ๆ)',
    tab: 'groups',
    tabLabel: 'งานกลุ่ม & ประเมินเพื่อน',
    studentMenu: 'เมนูที่ 2: งานกลุ่ม (อ่านคอมเมนต์เพื่อน)',
    projectorMode: 'GROUP',
    projectorBtn: 'ฉายบอร์ด 8 ทีม & เปิด 2 ใบงานเต็มจอ',
    steps: [
      'กดปุ่ม “แสดง 2 ใบงานเต็มจอ (ซ้าย–ขวา)” บนการ์ดกลุ่มดาวสูงสุด 👑 ครูคุมหน้าจอแทนเด็กจะได้ไม่เสียเวลา',
      'แตะที่ใบงานหน้า 1 หรือหน้า 2 เพื่อ “ซูมขยาย” เฉพาะจุดที่เด็กกำลังอธิบาย แล้วสลับดูทีมอื่นจากแถบด้านบนได้ทันที',
      'สรุป 3 ข้อหลัก + ให้เด็กแก้ใบงาน A ปากกาต่างสี แล้วกดปุ่มเขียวเข้า “ช่วง 6 ประแจ & ใบงาน B”'
    ],
    cue: 'เชิญกลุ่มออร่าดาวสูงสุดเล่าวิธีคิดและข้อ 5 แบบไม่กดดัน (ครูกดเปิด 2 ใบงานซ้าย–ขวาเต็มจอให้พร้อมซูม) → สรุป 3 ข้อหลัก → ให้ทุกกลุ่มอ่านคอมเมนต์เพื่อนแล้วแก้ใบงาน A ด้วยปากกาต่างสีโดยไม่ลบเดิม'
  },
  B_PRACTICE: {
    stage: 'ช่วงที่ 6 · ประแจ & ใบงาน B (ขั้นที่ 9/12)',
    title: 'ชวนคุยเรื่องประแจขันน็อต + ลองตั้งต้นใบงาน B ในคาบ',
    timing: 'คุยประแจไม่จับเวลา · ลองใบงาน B จับเวลา 3 น.',
    tab: 'outcomes',
    tabLabel: 'Postcheck & เปรียบเทียบ',
    studentMenu: 'พักมือถือ · ทำใบงาน B กระดาษ (ปรึกษาได้)',
    projectorMode: 'STATUS',
    projectorBtn: 'ฉายภาพประแจขันน็อต & นาฬิกา 3 น.',
    steps: [
      'กด “ฉายภาพประแจขันน็อต” คุยเปรียบเทียบ 10 ซม. (40 N) กับ 20 ซม. (? N) แล้วกดปุ่มเฉลย 20 N',
      'แจกใบงาน B แล้วกด “เริ่มจับเวลา 3 นาที” ให้ลองตั้งต้นข้อ 1–2 ในคาบ',
      'ครบ 3 นาทีกดปุ่มเขียวเปิด “ช่วง 7 Postcheck + Exit Ticket (5 นาที)”'
    ],
    cue: '1) ฉายภาพประแจ 10 ซม. (40 N) vs 20 ซม. (? N → 20 N) คุยสบาย ๆ ไม่จับเวลา → 2) แจกใบงาน B แล้วกด “เริ่มจับเวลา 3 น.” ให้ลองตั้งต้นข้อ 1–2 (ที่เหลือเอาไปทำต่อส่งคาบหน้าได้)'
  },
  POST_OPEN: {
    stage: 'ช่วงที่ 7 · กิจกรรมที่ 3 (ขั้นที่ 10/12)',
    title: 'สอบหลังเรียน 4 ข้อ + สะท้อนใจ 2 ข้อบนเว็บ',
    timing: 'จับเวลา 5 นาที (หมดเวลาค้างไว้ · ครูเป็นผู้กดปิด)',
    tab: 'outcomes',
    tabLabel: 'Postcheck & เปรียบเทียบ',
    studentMenu: 'เมนูที่ 3: Postcheck + Exit Ticket',
    projectorMode: 'STATUS',
    projectorBtn: 'ฉายนาฬิกา 5 น. & ยอดส่ง Postcheck',
    steps: [
      'ให้นักเรียนกดเมนูที่ 3 ยืนยันตัวตนแล้วทำเงียบ ๆ คนเดียว (ข้อ 1–4 คิดคะแนน, 5–6 สะท้อนใจ)',
      'ฉายนาฬิกา 5 นาที (ขยายเต็มจอได้) เตือนเหลือ 1 นาทีให้พิมพ์ข้อ 6 สั้น ๆ แล้วกดส่ง',
      'ส่งครบแล้วกดปุ่ม “ปิดรับ Postcheck + Exit Ticket” ด้วยตนเอง'
    ],
    cue: 'ให้นักเรียนกดเมนูที่ 3 ยืนยันตัวตนแล้วทำเงียบ ๆ คนเดียว (ข้อ 1–4 คิดคะแนน, ข้อ 5–6 ไม่คิดคะแนน) · เตือนตอนเหลือ 1 นาทีให้พิมพ์ข้อ 6 สั้น ๆ แล้วกดส่ง'
  },
  POST_CLOSED: {
    stage: 'ช่วงที่ 8 · ปิดคาบ & ตรวจผล (ขั้นที่ 11/12)',
    title: 'ถาม-ตอบปิดคาบ + นัดส่งใบงาน B คาบหน้า + ดูผลจับคู่',
    timing: 'ไม่จับเวลา (ปิดคาบชิล ๆ ~2 น.)',
    tab: 'outcomes',
    tabLabel: 'Postcheck & เปรียบเทียบ',
    studentMenu: 'เก็บมือถือ · ถาม-ตอบปิดคาบ',
    projectorMode: null,
    projectorBtn: '',
    steps: [
      'ถามปิดท้าย 2 ข้อเบา ๆ (โมเมนต์ขึ้นกับอะไร? / ใช้ทำอะไรในชีวิตประจำวัน?) และนัดส่งใบงาน B คาบหน้า',
      'ตรวจตารางจับคู่พัฒนาการก่อน–หลัง (00/01/10/11) และ Exit-6 ด้านล่าง',
      'เสร็จแล้วกด “ปิดรอบและเก็บถาวร (Archived)” เพื่อล็อกข้อมูลและส่งออก CSV'
    ],
    cue: 'ถามปิดท้าย 2 ข้อเบา ๆ (โมเมนต์ขึ้นกับอะไร? / ใช้ทำอะไรในชีวิตประจำวัน?) และนัดส่งใบงาน B คาบหน้า · ตรวจตารางพัฒนาการ 00/01/10/11 ด้านล่าง แล้วกดปิดรอบเก็บถาวร'
  },
  ARCHIVED: {
    stage: 'จบคาบ · ขั้นที่ 12/12',
    title: 'รอบนี้เก็บถาวรแล้ว (อ่านอย่างเดียว)',
    timing: 'ส่งออกรายงาน CSV / JSON / Drive ได้',
    tab: 'outcomes',
    tabLabel: 'Postcheck & เปรียบเทียบ',
    studentMenu: 'ปิดกิจกรรมแล้ว',
    projectorMode: null,
    projectorBtn: '',
    steps: [
      'ตรวจดูผลจับคู่ก่อน–หลังและข้อความสะท้อน Exit-6 ได้ตลอดเวลา',
      'ไปที่แท็บ “ทะเบียน & ส่งออก” เพื่อดาวน์โหลดไฟล์ Raw และ Anonymized ส่งงานวิจัย/PLC'
    ],
    cue: 'ตรวจสอบตารางจับคู่ก่อน–หลังและข้อความสะท้อน Exit-6 หรือไปที่แท็บ “ทะเบียน & ส่งออก” เพื่อดาวน์โหลดไฟล์ Raw และ Anonymized'
  }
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

function mlFormatClock(deadlineMs, serverNowFn, fallbackMs, pausedRemainingMs = null) {
  if (pausedRemainingMs !== null && pausedRemainingMs !== undefined) {
    const pSec = Math.ceil(Math.max(0, Number(pausedRemainingMs)) / 1000);
    return String(Math.floor(pSec / 60)).padStart(2, '0') + ':' + String(pSec % 60).padStart(2, '0');
  }
  if (!deadlineMs) {
    const totalSec = Math.ceil((fallbackMs || 180000) / 1000);
    return String(Math.floor(totalSec / 60)).padStart(2, '0') + ':' + String(totalSec % 60).padStart(2, '0');
  }
  const leftSec = Math.ceil(Math.max(0, deadlineMs - serverNowFn()) / 1000);
  return String(Math.floor(leftSec / 60)).padStart(2, '0') + ':' + String(leftSec % 60).padStart(2, '0');
}

/** Compute live timer state (supports paused freeze, 00:00 hold without auto-close, color zones & progress %). */
function mlTimerState(sess, serverNowFn) {
  if (!sess) return { visible: false, running: false, paused: false, expired: false, remainingMs: 0, totalMs: 180000, pct: 0, zone: 'idle', statusText: '' };
  const phase = sess.phase;
  const defaultMs = phase === 'POST_OPEN'
    ? (sess.postDurationMs || 300000)
    : phase === 'PRE_OPEN'
      ? (sess.preDurationMs || 180000)
      : (ML_ACTIVITY_TIMER_DEFAULTS_MS[phase] || 180000);
  const pausedMs = sess.timerPausedRemainingMs != null ? Math.max(0, Number(sess.timerPausedRemainingMs)) : null;
  const dl = sess.phaseDeadline || null;
  const totalMs = Math.max(1000, Number(sess.timerDurationMs || defaultMs));

  if (pausedMs !== null && !dl) {
    const expired = pausedMs <= 0;
    return {
      visible: true,
      running: false,
      paused: true,
      expired,
      remainingMs: pausedMs,
      totalMs,
      pct: Math.max(0, Math.min(100, (pausedMs / totalMs) * 100)),
      zone: expired ? 'expired' : 'paused',
      statusText: expired ? '⏰ หมดเวลาแล้ว! (หยุดค้างไว้ · รอครูกดปิดกิจกรรม)' : '⏸ พักเวลาชั่วคราว (กิจกรรมยังเปิดอยู่)'
    };
  }
  if (dl) {
    const rem = Math.max(0, dl - serverNowFn());
    const expired = rem <= 0;
    const zone = expired ? 'expired' : (rem < 30000 ? 'urgent' : (rem < 60000 ? 'warn' : 'normal'));
    const statusText = expired
      ? '⏰ หมดเวลาแล้ว! รีบกดส่งก่อนครูปิดกิจกรรม'
      : zone === 'urgent'
        ? '🚨 โค้งสุดท้าย! เหลือไม่ถึง 30 วินาที'
        : zone === 'warn'
          ? '🔥 เหลือไม่ถึง 1 นาที! เร่งมืออีกนิด'
          : '⚡ กำลังจับเวลากิจกรรม';
    return {
      visible: true,
      running: !expired,
      paused: false,
      expired,
      remainingMs: rem,
      totalMs,
      pct: Math.max(0, Math.min(100, (rem / totalMs) * 100)),
      zone,
      statusText
    };
  }
  return { visible: false, running: false, paused: false, expired: false, remainingMs: defaultMs, totalMs, pct: 100, zone: 'idle', statusText: '' };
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
