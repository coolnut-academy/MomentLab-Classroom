/**
 * Moment Lab Classroom V2.0 — Evaluator / Committee Interactive Sandbox Mode.
 * 100% client-side localStorage simulation: NEVER writes to Google Sheets or Drive.
 * Uses dedicated DEMO sample items (never exposes server-side production answer keys).
 */
'use strict';

const ML_DEMO_STORAGE_KEY = 'ml-v2-demo-sandbox-v1';

const ML_DEMO_ROSTER = [
  { studentId: '90001', first: 'นายสมชาย', last: 'จำลองหนึ่ง', no: 15 },
  { studentId: '90002', first: 'นางสาวสมหญิง', last: 'จำลองสอง', no: 16 },
  { studentId: '90003', first: 'นายมานะ', last: 'จำลองสาม', no: 17 },
  { studentId: '90004', first: 'นางสาวชูใจ', last: 'จำลองสี่', no: 18 }
];

const ML_DEMO_PREDICT_SPEC = {
  specId: 'DEMO-PRED4-A40',
  scaleMinCm: 0,
  scaleMaxCm: 100,
  pivotCm: 50,
  comCm: 50,
  leftMassG: 100,
  leftPosCm: 40,
  rightMassG: 50,
  demoTargetCm: 70,
  stem: 'ไม้เมตรสม่ำเสมอวางในแนวระดับ สเกล 0–100 cm เพิ่มจากซ้ายไปขวา จุดหมุนและจุดศูนย์กลางมวลอยู่ที่ตำแหน่ง 50 cm แขวนตุ้มมวล 100 g ที่ตำแหน่ง 40 cm หากต้องการแขวนตุ้มมวล 50 g ทางด้านขวาเพื่อให้ไม้เมตรอยู่ในสมดุลต่อการหมุน ควรแขวนที่ตำแหน่งใดบนสเกลไม้เมตร (cm) พร้อมอธิบายเหตุผลสั้น ๆ'
};

const ML_DEMO_PRE_ITEMS = [
  {
    id: 'DEMO-PRE-1',
    construct: 'แขนโมเมนต์ของแรง',
    stem: 'วางไม้เมตรในแนวระดับ โดยมีจุดหมุนอยู่ที่ตำแหน่ง 50 cm (สเกล 0–100 cm เพิ่มจากซ้ายไปขวา) เมื่อแขวนตุ้มน้ำหนักในแนวดิ่งที่ตำแหน่ง 30 cm แขนโมเมนต์ของแรงน้ำหนักตุ้มนี้รอบจุดหมุนมีค่าเท่าใด',
    choices: [
      { id: 'A', letter: 'ก', text: '30 cm' },
      { id: 'B', letter: 'ข', text: '20 cm' },
      { id: 'C', letter: 'ค', text: '50 cm' },
      { id: 'D', letter: 'ง', text: '80 cm' }
    ],
    ans: 'B',
    explain: 'แขนโมเมนต์คือระยะตั้งฉากจากจุดหมุนถึงแนวแรง: d = |50 − 30| = 20 cm (ไม่ใช่ค่าตำแหน่ง 30 cm บนสเกล)'
  },
  {
    id: 'DEMO-PRE-2',
    construct: 'ทิศโมเมนต์จากน้ำหนักไม้เมตร',
    stem: 'ไม้เมตรสม่ำเสมอวางในแนวระดับ (สเกล 0–100 cm เพิ่มจากซ้ายไปขวา) มีจุดศูนย์กลางมวลที่ตำแหน่ง 50 cm หากวางจุดหมุนไว้ที่ตำแหน่ง 42 cm แล้วปล่อยมือ น้ำหนักของไม้เมตรจะก่อให้เกิดโมเมนต์ของแรงรอบจุดหมุนในทิศใด',
    choices: [
      { id: 'A', letter: 'ก', text: 'ทิศตามเข็มนาฬิกา' },
      { id: 'B', letter: 'ข', text: 'ทิศทวนเข็มนาฬิกา' },
      { id: 'C', letter: 'ค', text: 'ไม่เกิดโมเมนต์ของแรงจากน้ำหนักไม้เมตร' },
      { id: 'D', letter: 'ง', text: 'ไม่สามารถระบุทิศได้เพราะไม่ทราบมวลของไม้เมตร' }
    ],
    ans: 'A',
    explain: 'จุดศูนย์กลางมวล (50 cm) อยู่ทางขวาของจุดหมุน (42 cm) แรงน้ำหนักดึงลงแนวดิ่งฝั่งขวา จึงก่อให้เกิดโมเมนต์ทิศตามเข็มนาฬิกา'
  },
  {
    id: 'DEMO-PRE-3',
    construct: 'เงื่อนไขสมดุลต่อการหมุน',
    stem: 'ข้อใดกล่าวถึงเงื่อนไขที่ทำให้คานอยู่ในสภาวะสมดุลต่อการหมุนได้ถูกต้องที่สุด',
    choices: [
      { id: 'A', letter: 'ก', text: 'มวลของวัตถุที่แขวนทั้งสองข้างของจุดหมุนต้องมีค่าเท่ากันเสมอ' },
      { id: 'B', letter: 'ข', text: 'ระยะจากจุดหมุนถึงตำแหน่งแขวนวัตถุทั้งสองข้างต้องเท่ากันเสมอ' },
      { id: 'C', letter: 'ค', text: 'ผลรวมขนาดของโมเมนต์ของแรงในทิศตามเข็มนาฬิกาเท่ากับผลรวมขนาดของโมเมนต์ของแรงในทิศทวนเข็มนาฬิกา' },
      { id: 'D', letter: 'ง', text: 'แรงทุกแรงที่กระทำต่อไม้เมตรต้องมีขนาดเท่ากันและมีทิศตรงข้ามกันเสมอ' }
    ],
    ans: 'C',
    explain: 'สมดุลต่อการหมุนเกิดขึ้นเมื่อ ΣM ตามเข็ม = ΣM ทวนเข็ม (ผลรวมโมเมนต์ของแรงลัพธ์เป็นศูนย์) แม้แรงหรือแขนโมเมนต์สองฝั่งไม่เท่ากันก็ตาม'
  }
];

const ML_DEMO_POST_ITEMS = [
  {
    id: 'DEMO-POST-1',
    construct: 'แขนโมเมนต์ของแรง (คู่ PRE-1)',
    stem: 'ไม้เมตรวางในแนวระดับ โดยมีจุดหมุนอยู่ที่ตำแหน่ง 45 cm (สเกล 0–100 cm เพิ่มจากซ้ายไปขวา) เมื่อแขวนตุ้มน้ำหนักในแนวดิ่งที่ตำแหน่ง 65 cm แขนโมเมนต์ของแรงน้ำหนักตุ้มนี้รอบจุดหมุนมีค่าเท่าใด',
    choices: [
      { id: 'A', letter: 'ก', text: '65 cm' },
      { id: 'B', letter: 'ข', text: '45 cm' },
      { id: 'C', letter: 'ค', text: '20 cm' },
      { id: 'D', letter: 'ง', text: '15 cm' }
    ],
    ans: 'C',
    explain: 'วัดระยะตั้งฉากจากจุดหมุน 45 cm ถึงตำแหน่งแขวน 65 cm จะได้ d = |65 − 45| = 20 cm'
  },
  {
    id: 'DEMO-POST-2',
    construct: 'ทิศโมเมนต์จากน้ำหนักไม้เมตร (คู่ PRE-2)',
    stem: 'ไม้เมตรสม่ำเสมอวางในแนวระดับ (สเกล 0–100 cm เพิ่มจากซ้ายไปขวา) มีจุดศูนย์กลางมวลที่ตำแหน่ง 50 cm เมื่อเลื่อนจุดหมุนมาไว้ที่ตำแหน่ง 60 cm แล้วปล่อยมือ น้ำหนักของไม้เมตรจะก่อให้เกิดโมเมนต์ของแรงรอบจุดหมุนในทิศใด',
    choices: [
      { id: 'A', letter: 'ก', text: 'ทิศตามเข็มนาฬิกา' },
      { id: 'B', letter: 'ข', text: 'ทิศทวนเข็มนาฬิกา' },
      { id: 'C', letter: 'ค', text: 'ไม่เกิดโมเมนต์ของแรงจากน้ำหนักไม้เมตร' },
      { id: 'D', letter: 'ง', text: 'ไม่สามารถระบุทิศได้เพราะไม่ทราบมวลของไม้เมตร' }
    ],
    ans: 'B',
    explain: 'จุดศูนย์กลางมวล (50 cm) อยู่ทางซ้ายของจุดหมุน (60 cm) แรงน้ำหนักดึงลงแนวดิ่งฝั่งซ้าย จึงก่อให้เกิดโมเมนต์ทิศทวนเข็มนาฬิกา'
  },
  {
    id: 'DEMO-POST-3',
    construct: 'เงื่อนไขสมดุลต่อการหมุน (คู่ PRE-3)',
    stem: 'เมื่อแขวนตุ้มน้ำหนักหลายขนาดบนไม้เมตรทั้งสองข้างของจุดหมุนแล้วไม้เมตรวางนิ่งอยู่ในแนวระดับ ข้อใดอธิบายเงื่อนไขของสมดุลต่อการหมุนได้ถูกต้อง',
    choices: [
      { id: 'A', letter: 'ก', text: 'ผลรวมขนาดโมเมนต์ของแรงทิศตามเข็มนาฬิกาเท่ากับผลรวมขนาดโมเมนต์ของแรงทิศทวนเข็มนาฬิกา' },
      { id: 'B', letter: 'ข', text: 'มวลรวมของตุ้มน้ำหนักฝั่งซ้ายและฝั่งขวาต้องเท่ากันเสมอ' },
      { id: 'C', letter: 'ค', text: 'ระยะห่างจากจุดหมุนถึงจุดแขวนตุ้มน้ำหนักทั้งสองฝั่งต้องเท่ากันเสมอ' },
      { id: 'D', letter: 'ง', text: 'แรงดึงของตุ้มน้ำหนักทุกตัวต้องมีขนาดเท่ากันเสมอ' }
    ],
    ans: 'A',
    explain: 'เมื่อไม้เมตรหยุดนิ่งในแนวระดับ แสดงว่าอยู่ในสมดุลต่อการหมุน: ΣM ตามเข็ม = ΣM ทวนเข็ม'
  },
  {
    id: 'DEMO-POST-4',
    construct: 'ประยุกต์คำนวณอิสระ (แยกจากคู่ 1–3)',
    stem: 'ไม้เมตรสม่ำเสมอหนัก 2.0 N มีจุดศูนย์กลางมวลที่ตำแหน่ง 50 cm วางบนจุดหมุนที่ตำแหน่ง 40 cm (สเกลเพิ่มจากซ้ายไปขวา) ถ้าตุ้มน้ำหนักที่แขวนอยู่ก่อให้เกิดโมเมนต์ของแรงรวม 0.12 N·m ในทิศทวนเข็มนาฬิกา โมเมนต์ของแรงเนื่องจากน้ำหนักไม้เมตรมีค่าเท่าใด และไม้เมตรมีแนวโน้มหมุนในทิศใด',
    choices: [
      { id: 'A', letter: 'ก', text: '0.20 N·m ทิศตามเข็มนาฬิกา และไม้เมตรมีแนวโน้มหมุนตามเข็มนาฬิกา' },
      { id: 'B', letter: 'ข', text: '0.20 N·m ทิศทวนเข็มนาฬิกา และไม้เมตรมีแนวโน้มหมุนทวนเข็มนาฬิกา' },
      { id: 'C', letter: 'ค', text: '20 N·m ทิศตามเข็มนาฬิกา และไม้เมตรมีแนวโน้มหมุนตามเข็มนาฬิกา' },
      { id: 'D', letter: 'ง', text: '0.80 N·m ทิศตามเข็มนาฬิกา และไม้เมตรมีแนวโน้มหมุนตามเข็มนาฬิกา' }
    ],
    ans: 'A',
    explain: 'แขนโมเมนต์ของน้ำหนักไม้เมตร d = |50 − 40| = 10 cm = 0.10 m → M = 2.0 × 0.10 = 0.20 N·m ทิศตามเข็มนาฬิกา ซึ่งมากกว่า 0.12 N·m ทวนเข็ม จึงมีแนวโน้มหมุนตามเข็มนาฬิกา'
  }
];

function demoWorksheetSvgDataUrl(groupCode, pageNo) {
  const title = pageNo === 1
    ? `ใบงาน A (หน้า 1/2) · การทดลองสมดุลไม้เมตรจริง · กลุ่ม ${groupCode}`
    : `ใบงาน A (หน้า 2/2) · สรุปผลและอธิบายแนวคิด · กลุ่ม ${groupCode}`;
  const bodyLines = pageNo === 1
    ? [
        '1. ข้อมูลอุปกรณ์จริง: มวลไม้เมตร m = 280 g · จุดศูนย์กลางมวล COM = 50.0 cm',
        '2. ตั้งจุดหมุน p = 45.0 cm · แขวนตุ้ม 100 g ที่ตำแหน่ง a = 20.0 cm',
        '3. คาดการณ์และคำนวณ: 100(45 − 20) = 280(50 − 45) + 50(x − 45)',
        '   → 2500 = 1400 + 50(x − 45) → x − 45 = 22 → x = 67.0 cm',
        '4. ผลการทดลองจริงด้วยไม้เมตร: แขวนตุ้ม 50 g ที่ 67.5 cm แล้วคานสมดุล'
      ]
    : [
        '4. ผลต่าง 0.5 cm อาจเกิดจากการอ่านสเกลหรือจุดศูนย์กลางมวลคลาดเคลื่อน',
        '   น้ำหนักไม้เมตรอยู่ทางขวาของจุดหมุน จึงเกิดโมเมนต์ตามเข็มนาฬิกา',
        '5. อีกวิธีหนึ่งคือเลื่อนตุ้ม 100 g ไปที่ 22 cm และตุ้ม 50 g ไปที่ 63 cm',
        '   ตรวจสอบสมดุลได้จาก 100(45 − 22) = 280(50 − 45) + 50(63 − 45)',
        'แก้ไขหลังรับข้อเสนอแนะเพื่อนด้วยปากกาต่างสีโดยไม่ลบคำตอบเดิม'
      ];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 420">
    <rect x="0" y="0" width="640" height="420" fill="#ffffff"/>
    <rect x="14" y="14" width="612" height="392" rx="12" fill="#fcfdfb" stroke="#c8d8cc" stroke-width="2"/>
    <rect x="28" y="26" width="584" height="44" rx="8" fill="#153f39"/>
    <text x="44" y="53" fill="#d5ef8b" font-size="15" font-weight="700" font-family="Tahoma,sans-serif">${title}</text>
    <rect x="28" y="80" width="584" height="30" rx="6" fill="#edf4ee" stroke="#d5e4d8"/>
    <text x="42" y="100" fill="#51695e" font-size="12" font-family="Tahoma,sans-serif">[ภาพตัวอย่างจำลองสำหรับโหมดทดสอบกรรมการ · ปิดบังข้อมูลส่วนบุคคล]</text>
    <rect x="28" y="124" width="584" height="256" rx="10" fill="#f7faf7" stroke="#dde7de"/>
    ${bodyLines.map((ln, idx) => `<text x="44" y="${160 + idx * 42}" fill="#1f3831" font-size="14" font-family="Tahoma,sans-serif">${ln}</text>`).join('')}
    <text x="596" y="394" fill="#7c8f85" font-size="11" text-anchor="end" font-family="Tahoma,sans-serif">DEMO SAMPLE · Moment Lab Classroom V2.0</text>
  </svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function defaultDemoState() {
  return {
    subView: 'menu', // menu | identify | pre | group | post | report
    targetMenu: 'pre',
    identity: {
      confirmed: false,
      studentId: '90001',
      displayFirst: 'นายสมชาย',
      displayLast: 'จำลองหนึ่ง',
      displayNo: 15,
      edited: false
    },
    pre: {
      answers: {},
      predictPositionCm: '',
      predictReason: '',
      submittedAt: null,
      receipt: null,
      showSolution: false,
      simX: 70
    },
    group: {
      step: 'register', // register | upload | peer | feedback
      groupId: 'G01',
      members: [],
      registered: false,
      pages: [null, null],
      finalized: false,
      receipt: null,
      uploadedAt: null,
      peerTargetId: 'G02',
      reviewStars: 0,
      reviewComment: '',
      reviewSubmittedAt: null,
      reviewReceipt: null,
      receivedFeedback: [
        {
          fromGroupId: 'G08',
          stars: 3,
          comment: 'คำนวณโมเมนต์ของแรงจากน้ำหนักไม้เมตรได้ชัดเจนมาก แนะนำให้ระบุหน่วย N·m และลูกศรทิศการหมุนบนภาพร่างเพิ่มเติม'
        }
      ]
    },
    post: {
      identityReconfirmed: false,
      answers: {},
      selfAssess: '',
      nextStep: '',
      submittedAt: null,
      receipt: null
    }
  };
}

let demoState = null;
let demoLookupId = '90001';
let demoEditOpen = false;
let demoQuizTimer = null;

function loadDemoState() {
  try {
    const raw = localStorage.getItem(ML_DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.identity && parsed.pre && parsed.group && parsed.post) {
        demoState = parsed;
        return demoState;
      }
    }
  } catch {}
  demoState = defaultDemoState();
  return demoState;
}

function saveDemoState() {
  try {
    localStorage.setItem(ML_DEMO_STORAGE_KEY, JSON.stringify(demoState));
  } catch {
    notify('พื้นที่เก็บข้อมูลชั่วคราวในเบราว์เซอร์เต็ม แนะนำกดใช้ภาพตัวอย่างจำลองหรือล้างแคช', true);
  }
}

function resetDemoState(silent = false) {
  clearTimeout(demoQuizTimer);
  try { localStorage.removeItem(ML_DEMO_STORAGE_KEY); } catch {}
  demoState = defaultDemoState();
  demoLookupId = '90001';
  demoEditOpen = false;
  if (!silent) notify('ล้างแคชโหมดทดสอบเรียบร้อยแล้ว เริ่มจำลองใหม่ตั้งแต่ต้นได้เลย');
}

// Keep each simulated learner's attempts separate when switching demo IDs.
function setDemoIdentity(identity) {
  const d = demoState;
  if (d.identity.studentId !== identity.studentId) {
    if (!d.otherQuizzes) d.otherQuizzes = {};
    d.otherQuizzes[d.identity.studentId] = { pre: d.pre, post: d.post };
    const next = d.otherQuizzes[identity.studentId] || defaultDemoState();
    d.pre = next.pre;
    d.post = next.post;
    delete d.otherQuizzes[identity.studentId];
  }
  d.identity = identity;
}

function finishDemoQuiz(kind, quiz, timedOut) {
  if (quiz.receipt) return;
  if (timedOut) {
    quiz.guessed = [];
    const items = kind === 'pre' ? ML_DEMO_PRE_ITEMS : ML_DEMO_POST_ITEMS;
    for (const item of items) {
      if (quiz.answers[item.id]) continue;
      quiz.answers[item.id] = item.choices[Math.floor(Math.random() * item.choices.length)].id;
      quiz.guessed.push(item.id);
    }
    if (kind === 'pre') {
      const pos = Number(quiz.predictPositionCm);
      if (quiz.predictPositionCm === '' || !Number.isFinite(pos) || pos < 0 || pos > 100) {
        quiz.predictPositionCm = String(Math.floor(Math.random() * 201) / 2);
        quiz.guessed.push('predictPositionCm');
      }
    }
  }
  quiz.timedOut = timedOut;
  quiz.submittedAt = timedOut ? quiz.deadlineAt : Date.now();
  quiz.receipt = 'DEMO-' + kind.toUpperCase() + '-' + Math.random().toString(36).slice(2, 10).toUpperCase();
}

// Absolute deadlines survive navigation, background throttling and reloads.
function syncDemoQuizzes() {
  clearTimeout(demoQuizTimer);
  const d = demoState;
  const now = Date.now();
  let nextTick = Infinity;
  let changed = false;
  for (const learner of [d, ...Object.values(d.otherQuizzes || {})]) {
    for (const kind of ['pre', 'post']) {
      const quiz = learner[kind];
      if (quiz.receipt) continue;
      const shown = learner === d && view === 'demo' && d.subView === kind &&
        (kind === 'pre' || quiz.identityReconfirmed);
      if (!quiz.deadlineAt && shown) {
        quiz.deadlineAt = now + ML_QUIZ_MS;
        changed = true;
      }
      if (!quiz.deadlineAt) continue;
      const remaining = quiz.deadlineAt - now;
      if (remaining <= 0) {
        finishDemoQuiz(kind, quiz, true);
        changed = true;
      } else {
        nextTick = Math.min(nextTick, shown ? remaining % 1000 || 1000 : remaining);
      }
    }
  }
  if (changed) saveDemoState();
  if (Number.isFinite(nextTick)) demoQuizTimer = setTimeout(tickDemoClock, nextTick);
  return changed;
}

function tickDemoClock() {
  const changed = syncDemoQuizzes();
  if (view !== 'demo') return;
  const kind = demoState.subView;
  if (changed && (['menu', 'report'].includes(kind) || demoState[kind]?.timedOut)) {
    render();
    return;
  }
  const clock = $('#demoQuizClock');
  if (clock && demoState[kind]?.deadlineAt) {
    const remaining = demoState[kind].deadlineAt - Date.now();
    clock.textContent = mlQuizClock(remaining);
    clock.classList.toggle('urgent', remaining <= 30000);
  }
}

function demoQuizOpen(kind) {
  const quiz = demoState[kind];
  if (!quiz.receipt && Date.now() < quiz.deadlineAt) return true;
  tickDemoClock();
  return false;
}

function demoClockHtml(quiz) {
  const remaining = quiz.deadlineAt - Date.now();
  return `<span class="quiz-clock${remaining <= 30000 ? ' urgent' : ''}" id="demoQuizClock" role="timer" aria-label="เวลาที่เหลือ">${mlQuizClock(remaining)}</span>`;
}

function demoTimeoutNotice(label, quiz) {
  if (!quiz.timedOut) return '';
  const count = quiz.guessed.length;
  return `<div class="inline-notice">${label} หมดเวลาและส่งอัตโนมัติแล้ว${count ? ` · ระบบสุ่มคำตอบ ${count} ข้อ แยกออกจากคะแนนและผลเปรียบเทียบ` : ''}</div>`;
}

function demoProgressSummary(d) {
  const s1 = Boolean(d.pre.receipt);
  const s2 = Boolean(d.group.finalized && d.group.reviewReceipt);
  const s3 = Boolean(d.post.receipt);
  const doneCount = [s1, s2, s3].filter(Boolean).length;
  return { s1, s2, s3, doneCount };
}

function demoGradeSummary(d) {
  const grade = (quiz, items) => items.map(item => {
    const picked = quiz.answers[item.id] || null;
    const guessed = quiz.guessed?.includes(item.id);
    const correct = picked && !guessed ? Number(picked === item.ans) : null;
    return { item, picked, correct, guessed };
  });
  const score = (quiz, results) => quiz.receipt && results.every(x => x.correct !== null)
    ? results.reduce((sum, x) => sum + x.correct, 0) : null;
  const preResults = grade(d.pre, ML_DEMO_PRE_ITEMS);
  const postResults = grade(d.post, ML_DEMO_POST_ITEMS);
  const preScore = score(d.pre, preResults);
  const postScore = score(d.post, postResults);
  const pairs = [0, 1, 2].map(i => {
    const preC = d.pre.receipt ? preResults[i].correct : null;
    const postC = d.post.receipt ? postResults[i].correct : null;
    let code = preResults[i].guessed || postResults[i].guessed ? 'มีคำตอบสุ่ม' : 'รอทำครบทั้งคู่';
    if (preC !== null && postC !== null) code = `${preC}${postC}`;
    return {
      label: `PRE-${i + 1} ↔ POST-${i + 1}`,
      construct: preResults[i].item.construct,
      preC,
      postC,
      code
    };
  });
  return { preResults, postResults, preScore, postScore, pairs };
}

function renderDemoTopStrip(d) {
  const prog = demoProgressSummary(d);
  return `
    <div class="demo-bar">
      <div class="demo-bar-info">
        <span class="pill test">DEMO · โหมดทดสอบสำหรับกรรมการ</span>
        <span>บันทึกเฉพาะในเบราว์เซอร์ (LocalStorage) · <strong>ไม่ส่งข้อมูลเข้าฐานข้อมูลจริง</strong> · ความคืบหน้า ${prog.doneCount}/3 กิจกรรม</span>
      </div>
      <div class="actions">
        ${(prog.s1 || prog.s2 || prog.s3) ? `<button class="button lime" data-demo-nav="report" style="min-height:36px">${icon('eye')} ดูผลสอบจำลอง</button>` : ''}
        <button class="button" data-demo-action="resetDemo" style="min-height:36px">${icon('refresh')} ล้างแคช / เริ่มใหม่</button>
        <button class="button" data-action="exitDemo" style="min-height:36px">${icon('close')} ออกจากโหมดทดสอบ</button>
      </div>
    </div>
  `;
}

function renderDemoView() {
  if (!demoState) loadDemoState();
  syncDemoQuizzes();
  const d = demoState;
  const top = renderDemoTopStrip(d);
  let body = '';

  if (d.subView === 'identify') body = renderDemoIdentify(d);
  else if (d.subView === 'pre') body = renderDemoPre(d);
  else if (d.subView === 'group') body = renderDemoGroup(d);
  else if (d.subView === 'post') body = renderDemoPost(d);
  else if (d.subView === 'report') body = renderDemoReport(d);
  else body = renderDemoMenu(d);

  return `${top}${body}${footerHtml()}`;
}

function renderDemoMenu(d) {
  const prog = demoProgressSummary(d);
  const id = d.identity;
  return `
    <div style="margin-bottom:18px">
      <h1>ห้องทดสอบระบบ · จำลองมุมมองนักเรียนครบ 1 คาบ</h1>
      <p class="muted" style="font-size:13px;margin-top:4px">กรรมการสามารถทดลองกดทุกเมนูได้ทันทีโดยไม่ต้องรอครูเปิดเฟส ระบบจะแสดงผลสอบจริงและตารางเปรียบเทียบก่อน–หลังให้ตรวจสอบทันทีหลังส่ง</p>
    </div>

    ${id.confirmed ? `
      <div class="inline-notice" style="margin-bottom:18px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <span>ผู้เรียนจำลองปัจจุบัน: <strong>${esc(id.displayFirst)} ${esc(id.displayLast)}</strong> (เลขที่ ${id.displayNo} · รหัส ${esc(id.studentId)} · ห้องทดสอบ)</span>
        <button class="tiny" data-demo-nav="identify" style="font-size:12px">แก้ไข / ทดลองหน้ายืนยันตัวตน</button>
      </div>
    ` : `
      <div class="inline-notice" style="margin-bottom:18px">
        <strong>แนะนำลำดับการทดสอบ:</strong> เริ่มกด <strong>1. Precheck + Predict</strong> → ระบบจะพาเข้าหน้ายืนยันตัวตนด้วยรหัส 5 หลักจำลอง (` + '`90001`' + `) ก่อน แล้วทำต่อเนื่องไปจนถึง <strong>2. งานกลุ่ม</strong> และ <strong>3. Postcheck + Exit Ticket</strong>
      </div>
    `}

    <div class="menu-grid" id="demoPrimaryMenus">
      <button class="menu-card open" data-demo-menu="pre">
        <div class="menu-card-head">
          <span class="menu-icon">${icon('book')}</span>
          <span class="pill ${prog.s1 ? 'done' : 'open'}">${prog.s1 ? 'ส่งแล้ว · ดูผลได้' : 'ขั้นที่ 1 · เปิดทดลอง'}</span>
        </div>
        <h2>1. Precheck + Predict</h2>
        <p>ก่อนเรียน 3 ข้อและทายข้อ 4 พร้อมเหตุผล มีเวลา ${mlLessonTime('PRE_OPEN')} เมื่อเปิดโจทย์ หมดเวลาแล้วระบบส่งให้อัตโนมัติ</p>
        <span class="menu-cta">${prog.s1 ? 'ดูใบยืนยันและผลสอบจำลอง' : 'เริ่มทำ Precheck + Predict'} ${icon('arrow')}</span>
      </button>

      <button class="menu-card open" data-demo-menu="group">
        <div class="menu-card-head">
          <span class="menu-icon">${icon('users')}</span>
          <span class="pill ${prog.s2 ? 'done' : 'open'}">${prog.s2 ? 'ครบทุกขั้นแล้ว' : 'ขั้นที่ 2 · เปิดทดลอง'}</span>
        </div>
        <h2>2. งานกลุ่ม (Mock ครบวงจร)</h2>
        <p>ในคาบลงทะเบียนและทำใบงาน A ${mlLessonTime('GROUP_REGISTER')} ส่งภาพ 2 หน้า ${mlLessonTime('GROUP_UPLOAD')} ประเมินเพื่อนและโหวตดาว ${mlLessonTime('PEER_REVIEW')}</p>
        <span class="menu-cta">${prog.s2 ? 'ดูหลักฐานงานกลุ่มและการประเมิน' : 'เข้าทดลองงานกลุ่ม'} ${icon('arrow')}</span>
      </button>

      <button class="menu-card open" data-demo-menu="post">
        <div class="menu-card-head">
          <span class="menu-icon">${icon('check')}</span>
          <span class="pill ${prog.s3 ? 'done' : 'open'}">${prog.s3 ? 'ส่งแล้ว · ดูผลรวมได้' : 'ขั้นที่ 3 · เปิดทดลอง'}</span>
        </div>
        <h2>3. Postcheck + Exit Ticket</h2>
        <p>หลังเรียน 4 ข้อและสะท้อนการเรียนรู้ 2 ข้อ มีเวลา ${mlLessonTime('POST_OPEN')} เมื่อเปิดโจทย์ หมดเวลาแล้วระบบส่งให้อัตโนมัติ</p>
        <span class="menu-cta">${prog.s3 ? 'ดูผลสอบและเปรียบเทียบก่อน–หลัง' : 'เริ่มทำ Postcheck + Exit Ticket'} ${icon('arrow')}</span>
      </button>
    </div>

    <div class="inline-notice" style="margin-top:18px;font-size:13px">
      <strong>ใบงาน B บนกระดาษ · ${mlLessonTime('B_PRACTICE')}</strong> เริ่มข้อ 1 ด้วยเลขที่ของตนเอง ปรึกษาเพื่อนได้ ทำให้ครบ 3 ข้อแล้วส่งคาบหน้า ครูจับเวลาใบงานด้วยนาฬิกาแยก
    </div>

    ${(prog.s1 || prog.s2 || prog.s3) ? `
      <div class="btn-row" style="justify-content:center;margin-top:20px">
        <button class="button primary" data-demo-nav="report">${icon('eye')} เปิดหน้ารายงานผลทดสอบจำลองฉบับเต็ม (Pre ↔ Post + งานกลุ่ม)</button>
      </div>
    ` : ''}
  `;
}

function renderDemoIdentify(d) {
  const matched = ML_DEMO_ROSTER.find(r => r.studentId === demoLookupId) || null;
  const menuNames = { pre: 'Precheck + Predict', group: 'งานกลุ่ม', post: 'Postcheck + Exit Ticket' };
  return `
    <div class="card-box">
      <button class="button" data-demo-nav="menu" style="margin-bottom:14px">${icon('back')} กลับหน้าเมนูทดสอบ</button>
      <h1>จำลองการยืนยันตัวตนด้วยรหัสนักเรียน 5 หลัก</h1>
      <p>กำลังเข้าสู่เมนู <strong>${esc(menuNames[d.targetMenu] || 'ทดสอบระบบ')}</strong> · ลองกรอกรหัสจำลอง <code>90001</code> (หรือแตะปุ่มด้านล่าง)</p>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:14px 0">
        ${ML_DEMO_ROSTER.map(r => `<button type="button" class="button ${demoLookupId === r.studentId ? 'lime' : ''}" data-demo-fill-id="${r.studentId}" style="min-height:38px">รหัส ${r.studentId} (เลขที่ ${r.no})</button>`).join('')}
      </div>

      <label class="field-label" for="demoIdInput" style="margin-top:8px">รหัสนักเรียน 5 หลักจำลอง</label>
      <input class="field big" id="demoIdInput" type="text" inputmode="numeric" maxlength="5" value="${esc(demoLookupId)}">

      ${matched ? `
        <div class="id-summary-box">
          <div class="id-summary-row"><span>รหัสนักเรียน (คงที่)</span><strong>${esc(matched.studentId)}</strong></div>
          <div class="id-summary-row"><span>ชื่อ–นามสกุล</span><strong>${esc(d.identity.studentId === matched.studentId && d.identity.edited ? d.identity.displayFirst : matched.first)} ${esc(d.identity.studentId === matched.studentId && d.identity.edited ? d.identity.displayLast : matched.last)}</strong></div>
          <div class="id-summary-row"><span>เลขที่</span><strong>${d.identity.studentId === matched.studentId && d.identity.edited ? d.identity.displayNo : matched.no}</strong></div>
          <div class="id-summary-row"><span>ห้องเรียน</span><strong>ห้องทดสอบระบบ (DEMO)</strong></div>
        </div>
        ${demoEditOpen ? `
          <form id="demoEditIdForm">
            <label class="field-label" for="demoEditFirst">ชื่อสำหรับแสดงผล</label>
            <input class="field" id="demoEditFirst" value="${esc(matched.first)}" maxlength="80" required>
            <label class="field-label" for="demoEditLast">นามสกุลสำหรับแสดงผล</label>
            <input class="field" id="demoEditLast" value="${esc(matched.last)}" maxlength="80" required>
            <label class="field-label" for="demoEditNo">เลขที่แสดงผล (1–30)</label>
            <input class="field" id="demoEditNo" type="number" min="1" max="30" value="${matched.no}" required>
            <div class="btn-row">
              <button class="button primary" type="submit">${icon('check')} บันทึกและยืนยันเข้ากิจกรรม</button>
              <button class="button" type="button" data-demo-action="toggleDemoEdit">ยกเลิก</button>
            </div>
          </form>
        ` : `
          <div class="btn-row">
            <button class="button primary" data-demo-action="confirmDemoId">${icon('check')} ยืนยันข้อมูลถูกต้อง</button>
            <button class="button" data-demo-action="toggleDemoEdit">${icon('edit')} ทดลองแก้ไขชื่อ/เลขที่แสดงผล</button>
          </div>
        `}
      ` : `<div class="inline-notice warning" style="margin-top:14px">ไม่พบรหัสนี้ในทะเบียนจำลอง (โหมดทดสอบใช้รหัส 90001–90004)</div>`}
    </div>
  `;
}

function demoAnswerList(results) {
  return `<div class="dist-list">
    ${results.map((r, i) => `
      <div class="dist-card">
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <strong>ข้อ ${i + 1} · ${esc(r.item.construct)}</strong>
          <span class="pill ${r.correct ? 'done' : 'warn'}">${r.guessed ? 'ระบบสุ่ม · ไม่คิดคะแนน' : r.correct ? 'ถูกต้อง (+1)' : 'คลาดเคลื่อน (0)'}</span>
        </div>
        <p style="font-size:13px;margin-top:6px">${r.guessed ? 'คำตอบที่ระบบสุ่ม' : 'คำตอบที่เลือก'} <strong>${esc(r.item.choices.find(c => c.id === r.picked)?.text || '—')}</strong></p>
        <p style="font-size:13px;color:var(--green);margin-top:4px">เฉลย ${esc(r.item.choices.find(c => c.id === r.item.ans)?.text)} — ${esc(r.item.explain)}</p>
      </div>
    `).join('')}
  </div>`;
}

function renderDemoPre(d) {
  const id = d.identity;
  if (d.pre.receipt) {
    const grade = demoGradeSummary(d);
    const simInfo = computeBeamSim(ML_DEMO_PREDICT_SPEC, d.pre.simX);
    return `
      <section class="stage" style="max-width:860px;text-align:left">
        <div style="text-align:center">
          <div class="ready-orbit">${icon('check')}</div>
          <h1>ส่ง Precheck + Predict เรียบร้อยแล้ว (โหมดทดสอบ)</h1>
          <p>ในห้องเรียนจริง นักเรียนจะเห็นเฉพาะหน้ายืนยันการส่งนี้และเก็บมือถือโดยไม่เฉลย<br>สำหรับกรรมการ สามารถตรวจสอบผลคะแนนจริง เฉลย และแบบจำลองคานด้านล่างได้ทันที</p>
          <div class="receipt" style="text-align:left">
            <strong>หลักฐานการบันทึกในเบราว์เซอร์ (DEMO)</strong><br>
            รหัสอ้างอิง: ${esc(d.pre.receipt)} · เวลา: ${mlFormatTime(d.pre.submittedAt)}<br>
            ผู้ทดสอบ: ${esc(id.displayFirst)} ${esc(id.displayLast)} (รหัส ${esc(id.studentId)})
          </div>
        </div>

        ${demoTimeoutNotice('Precheck', d.pre)}
        <div class="section-divider"><span>ผลตรวจ Precheck (เฉพาะโหมดทดสอบกรรมการ)</span><span>คะแนนดิบ ${grade.preScore ?? '—'} / 3 ข้อ</span></div>
        ${demoAnswerList(grade.preResults)}

        <div class="section-divider"><span>Predict ข้อ 4 (ไม่คิดคะแนน) + แบบจำลองคานทางทฤษฎี</span><span>${d.pre.guessed?.includes('predictPositionCm') ? 'ระบบสุ่มตำแหน่ง' : 'คุณคาดการณ์ไว้'} ${esc(d.pre.predictPositionCm)} cm</span></div>
        <div class="dist-card">
          <p style="font-size:13px;margin-bottom:8px"><strong>เหตุผลที่คุณตอบ</strong> ${esc(d.pre.predictReason || '—')} · <strong>คำตอบทางทฤษฎี</strong> 70 cm (100×10 = 50×d₂ → d₂ = 20 cm → x = 50 + 20 = 70 cm)</p>
          ${renderPredictDiagram(ML_DEMO_PREDICT_SPEC, { dark: mlIsDark(), revealPosCm: d.pre.simX, simulate: true })}
          <div class="sim-controls">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
              <strong>ทดลองเลื่อนตำแหน่งตุ้ม 50 g: ${d.pre.simX} cm</strong>
              <button class="button" data-demo-action="resetDemoSim" style="min-height:36px">รีเซ็ตไปจุดสมดุล (70 cm)</button>
            </div>
            <div class="sim-slider-row">
              <button type="button" class="button sim-step-btn" data-demo-sim-step="-1" aria-label="ลดตำแหน่ง 1 เซนติเมตร">−1</button>
              <input class="sim-range" id="demoSimSlider" type="range" min="55" max="95" step="1" value="${d.pre.simX}">
              <button type="button" class="button sim-step-btn" data-demo-sim-step="1" aria-label="เพิ่มตำแหน่ง 1 เซนติเมตร">+1</button>
            </div>
            <div class="sim-readout">
              <div><small class="muted">M ทวนเข็ม (100 g)</small><br><strong>${simInfo.mCcwNm.toFixed(3)} N·m</strong></div>
              <div><small class="muted">M ตามเข็ม (50 g)</small><br><strong>${simInfo.mCwNm.toFixed(3)} N·m</strong></div>
              <div><small class="muted">แนวโน้ม</small><br><strong style="color:${simInfo.balanced ? 'var(--green)' : 'var(--amber)'}">${simInfo.balanced ? 'สมดุล' : (simInfo.netNm > 0 ? 'ทวนเข็ม' : 'ตามเข็ม')}</strong></div>
            </div>
          </div>
        </div>

        <div class="btn-row" style="justify-content:center;margin-top:20px">
          <button class="button" data-demo-nav="menu">${icon('back')} กลับหน้าเมนูทดสอบ</button>
          <button class="button primary" data-demo-menu="group">ไปขั้นถัดไป: 2. งานกลุ่ม ${icon('arrow')}</button>
        </div>
      </section>
    `;
  }

  const answered = ML_DEMO_PRE_ITEMS.filter(it => d.pre.answers[it.id]).length;
  return `
    <div class="student-quiz">
      <div style="margin-bottom:12px"><button class="button" data-demo-nav="menu">${icon('back')} กลับหน้าเมนูทดสอบ</button></div>
      <div class="quiz-sticky">
        <div>
          <h2>Precheck + Predict (4 ข้อชุดเดียว · DEMO)</h2>
          <p>${esc(id.displayFirst)} ${esc(id.displayLast)} · เลขที่ ${id.displayNo} · <span id="demoPreProg">Precheck ${answered}/3 ข้อ</span></p>
        </div>
        ${demoClockHtml(d.pre)}
      </div>
      <p class="muted">หมดเวลาแล้วระบบจะส่งให้และสุ่มเฉพาะตัวเลือกกับตำแหน่งที่เว้นว่าง คำตอบสุ่มไม่คิดคะแนน</p>

      <form id="demoPreForm">
        <div class="section-divider"><span>ส่วนที่ 1 · Precheck ตรวจสอบความรู้เดิม (ข้อ 1–3)</span><span>ชุดคำถามตัวอย่างสำหรับกรรมการ</span></div>
        ${ML_DEMO_PRE_ITEMS.map((q, i) => `
          <section class="quiz-card">
            <div class="question-index"><span>ข้อที่ ${i + 1} จาก 4</span><span>${esc(q.id)}</span></div>
            <h3>${esc(q.stem)}</h3>
            <div class="options">
              ${q.choices.map(c => `
                <label class="option">
                  <input type="radio" name="${esc(q.id)}" value="${esc(c.id)}" ${d.pre.answers[q.id] === c.id ? 'checked' : ''} required>
                  <span class="letter">${esc(c.letter)}</span>
                  <span class="option-text">${esc(c.text)}</span>
                </label>
              `).join('')}
            </div>
          </section>
        `).join('')}

        <div class="section-divider"><span>ส่วนที่ 2 · Predict คาดการณ์ก่อนทดลอง (ข้อ 4 · โจทย์เดียวกันทั้งห้อง)</span><span>ไม่คิดคะแนนเก็บ</span></div>
        <section class="quiz-card">
          <div class="question-index"><span>ข้อที่ 4 จาก 4 · Predict</span><span>${esc(ML_DEMO_PREDICT_SPEC.specId)}</span></div>
          <h3>${esc(ML_DEMO_PREDICT_SPEC.stem)}</h3>
          ${renderPredictDiagram(ML_DEMO_PREDICT_SPEC, { dark: mlIsDark() })}
          <div class="predict-inputs">
            <div>
              <label class="field-label" for="demoPredictPos" style="margin-top:0">ตำแหน่งที่คาดการณ์ (cm)</label>
              <input class="field" id="demoPredictPos" type="number" step="0.5" min="0" max="100" inputmode="decimal" placeholder="เช่น 70" value="${esc(d.pre.predictPositionCm)}" required>
            </div>
            <div>
              <label class="field-label" for="demoPredictReason" style="margin-top:0">เหตุผลสั้น ๆ</label>
              <input class="field" id="demoPredictReason" type="text" maxlength="300" placeholder="อธิบายเหตุผลของตำแหน่งที่คาดการณ์" value="${esc(d.pre.predictReason)}" required>
            </div>
          </div>
        </section>

        <div class="submit-bar">
          <p>ส่งครบ 4 ข้อเพื่อดูใบยืนยันและผลสอบจำลองทันที</p>
          <button class="button primary" type="submit" id="demoSubmitPreBtn">ส่งคำตอบทั้ง 4 ข้อ ${icon('send')}</button>
        </div>
      </form>
    </div>
  `;
}

function renderDemoGroup(d) {
  const g = d.group;
  const id = d.identity;
  if (!g.members.length) {
    g.members = [{ studentId: id.studentId, first: id.displayFirst, last: id.displayLast, no: id.displayNo, isRep: true }];
  }

  const steps = [
    ['register', '1. ลงทะเบียนกลุ่ม', g.registered],
    ['upload', '2. แนบใบงาน A (2 หน้า)', g.finalized],
    ['peer', '3. ประเมินกลุ่มเพื่อน (ดาว+เหตุผล)', Boolean(g.reviewReceipt)],
    ['feedback', '4. ข้อเสนอแนะที่ได้รับ', true]
  ];

  let stepBody = '';
  if (g.step === 'register') {
    stepBody = `
      <h1>2.1 ลงทะเบียนสมาชิกกลุ่ม (จำลอง)</h1>
      <p>ตัวแทนกลุ่มเลือกหมายเลขกลุ่มแล้วดึงชื่อสมาชิกด้วยรหัส 5 หลัก (ลองกดปุ่มเพื่อนจำลองด้านล่างได้เลย)</p>
      <div class="group-slot-grid">
        ${['G01', 'G02', 'G03', 'G04', 'G05', 'G06', 'G07', 'G08'].map(gid => `
          <button type="button" class="group-slot ${g.groupId === gid ? 'selected' : ''}" data-demo-pick-group="${gid}">
            <strong>${gid}</strong>
            <small>${g.groupId === gid ? 'กลุ่มที่คุณเลือก' : 'เลือกกลุ่มนี้'}</small>
          </button>
        `).join('')}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0">
        ${ML_DEMO_ROSTER.filter(r => r.studentId !== id.studentId).map(r => {
          const added = g.members.some(m => m.studentId === r.studentId);
          return `<button type="button" class="button ${added ? 'lime' : ''}" data-demo-add-peer="${r.studentId}" ${added ? 'disabled' : ''} style="min-height:38px">${icon('plus')} เพิ่มรหัส ${r.studentId} (${esc(r.first)})</button>`;
        }).join('')}
      </div>
      <div class="member-chip-list">
        ${g.members.map(m => `
          <div class="member-chip">
            <span><strong>${esc(m.first)} ${esc(m.last)}</strong> · เลขที่ ${m.no} · รหัส ${esc(m.studentId)} ${m.isRep ? '(ตัวแทนกลุ่ม)' : ''}</span>
            ${!m.isRep ? `<button type="button" class="tiny" data-demo-rm-peer="${esc(m.studentId)}">นำออก</button>` : ''}
          </div>
        `).join('')}
      </div>
      <div class="btn-row">
        <button class="button primary" data-demo-action="saveDemoGroup">${icon('check')} ยืนยันลงทะเบียนกลุ่ม ${esc(g.groupId)} และไปแนบใบงาน A</button>
      </div>
    `;
  } else if (g.step === 'upload') {
    const both = Boolean(g.pages[0] && g.pages[1]);
    stepBody = `
      <h1>2.2 แนบภาพใบงาน A ทั้ง 2 หน้า (กลุ่ม ${esc(g.groupId)})</h1>
      <p>กรรมการสามารถอัปโหลดภาพจากเครื่องเพื่อทดสอบการบีบอัด (บันทึกใน LocalStorage ไม่เข้า Drive) หรือกดปุ่มใช้ภาพใบงานตัวอย่างจำลองได้ทันที</p>
      ${!g.finalized ? `
        <div class="btn-row" style="margin-top:10px;margin-bottom:14px">
          <button class="button lime" data-demo-action="fillSampleWorksheet">${icon('camera')} เติมภาพใบงาน A ตัวอย่างทั้ง 2 หน้าอัตโนมัติ</button>
        </div>
      ` : ''}
      <div class="upload-grid">
        ${[1, 2].map(pg => `
          <div class="upload-slot ${g.pages[pg - 1] ? 'uploaded' : ''}">
            <div style="display:flex;justify-content:space-between"><strong>ใบงาน A · หน้า ${pg}</strong><span class="pill ${g.pages[pg - 1] ? 'done' : 'locked'}">${g.pages[pg - 1] ? 'พร้อมแล้ว' : 'ยังไม่มีภาพ'}</span></div>
            <div class="upload-preview-wrap">
              ${g.pages[pg - 1] ? `<img src="${g.pages[pg - 1]}" alt="ใบงานจำลองหน้า ${pg}" data-zoom-src="demo:${pg}" title="แตะเพื่อขยายดูความชัด">` : '<span class="muted" style="font-size:12px">เลือกภาพจากเครื่องหรือกดปุ่มเติมภาพตัวอย่าง</span>'}
            </div>
            ${!g.finalized && g.pages[pg - 1] ? `
              <div class="rotate-bar">
                <button type="button" class="button" data-demo-rotate-page="${pg}" data-demo-rotate-dir="-1">${icon('rotate-left')} หมุนซ้าย 90°</button>
                <button type="button" class="button" data-demo-rotate-page="${pg}" data-demo-rotate-dir="1">${icon('rotate-right')} หมุนขวา 90°</button>
              </div>
            ` : ''}
            ${!g.finalized ? `
              <div class="upload-actions-row">
                <label class="button ${g.pages[pg - 1] ? '' : 'primary'}" style="cursor:pointer">${icon('camera')} ${g.pages[pg - 1] ? 'เปลี่ยนภาพ' : `ถ่ายภาพ / เลือกรูปหน้า ${pg}`}<input type="file" accept="${ML_ACCEPT_IMAGE}" data-demo-upload-page="${pg}" style="display:none"></label>
                ${g.pages[pg - 1] ? `<button type="button" class="button danger" data-demo-delete-page="${pg}">${icon('trash')} ลบภาพ</button>` : ''}
              </div>
            ` : ''}
          </div>
        `).join('')}
      </div>
      ${g.finalized ? `
        <div class="receipt" style="max-width:none;margin:16px 0"><strong>ยืนยันส่งใบงาน A เรียบร้อยแล้ว (DEMO)</strong><br>รหัสอ้างอิง: ${esc(g.receipt)} · เวลา: ${mlFormatTime(g.uploadedAt)}</div>
        <div class="btn-row">
          <button class="button" data-demo-action="reopenDemoGroup">${icon('edit')} แก้ไข / ลบภาพแล้วโพสใหม่</button>
          <button class="button primary" data-demo-group-step="peer">ไปขั้นถัดไป: ประเมินกลุ่มเพื่อน ${icon('arrow')}</button>
        </div>
      ` : `
        <div class="btn-row"><button class="button primary" data-demo-action="finalizeDemoGroup" ${!both ? 'disabled' : ''}>${icon('send')} ยืนยันส่งใบงาน A ทั้ง 2 หน้า</button></div>
      `}
    `;
  } else if (g.step === 'peer') {
    const peerTarget = g.groupId === 'G02' ? 'G03' : 'G02';
    g.peerTargetId = peerTarget;
    stepBody = `
      <h1>2.3 ประเมินผลงานกลุ่มเพื่อน (${esc(g.groupId)} → ${esc(peerTarget)})</h1>
      <p>ตรวจผลงานใบงาน A จำลองของกลุ่ม <strong>${esc(peerTarget)}</strong> แล้วทดลอง <strong>กดให้ดาว (1–3 ดาว)</strong> และ <strong>พิมพ์เหตุผล</strong> ได้จริง</p>
      <div class="upload-grid" style="margin-bottom:16px">
        <div class="upload-slot uploaded"><strong>ผลงานกลุ่มเพื่อน ${esc(peerTarget)} · หน้า 1</strong><div class="upload-preview-wrap"><img src="${demoWorksheetSvgDataUrl(peerTarget, 1)}" alt="ผลงานกลุ่มเพื่อนหน้า 1"></div></div>
        <div class="upload-slot uploaded"><strong>ผลงานกลุ่มเพื่อน ${esc(peerTarget)} · หน้า 2</strong><div class="upload-preview-wrap"><img src="${demoWorksheetSvgDataUrl(peerTarget, 2)}" alt="ผลงานกลุ่มเพื่อนหน้า 2"></div></div>
      </div>

      ${g.reviewReceipt ? `
        <div class="receipt" style="max-width:none;margin:14px 0">
          <strong>ส่งผลการประเมินกลุ่ม ${esc(peerTarget)} แล้ว (บันทึกใน LocalStorage)</strong><br>
          ดาวที่ให้: ${'★'.repeat(g.reviewStars)}${'☆'.repeat(3 - g.reviewStars)} (${g.reviewStars} ดาว)<br>
          เหตุผล: ${esc(g.reviewComment)}<br>
          รหัสอ้างอิง: ${esc(g.reviewReceipt)}
        </div>
        <div class="btn-row">
          <button class="button" data-demo-action="editDemoReview">ทดลองแก้ดาว/คอมเมนต์อีกครั้ง</button>
          <button class="button primary" data-demo-group-step="feedback">ไปดูข้อเสนอแนะที่กลุ่มได้รับ ${icon('arrow')}</button>
        </div>
      ` : `
        <form id="demoPeerReviewForm">
          <label class="field-label">กดเลือกจำนวนดาวตามเกณฑ์ใบประเมินภาคผนวก ซ</label>
          <div class="star-picker">
            ${ML_STAR_RUBRIC.map(r => `
              <button type="button" class="star-btn ${g.reviewStars === r.stars ? 'active' : ''}" data-demo-stars="${r.stars}">
                <span class="star-icons">${'★'.repeat(r.stars)}</span>
                <strong>${r.title}</strong>
                <small style="text-align:center">${r.desc}</small>
              </button>
            `).join('')}
          </div>
          <label class="field-label" for="demoReviewComment">พิมพ์เหตุผลประกอบการให้ดาว 1 ข้อ</label>
          <textarea class="field" id="demoReviewComment" rows="3" maxlength="300" placeholder="เช่น คำนวณสมดุลโมเมนต์และคิดน้ำหนักไม้เมตรถูกต้อง ชัดเจนดีมาก" required>${esc(g.reviewComment)}</textarea>
          <div class="btn-row">
            <button class="button primary" type="submit" id="demoSubmitReviewBtn">${icon('send')} ส่งผลการประเมินกลุ่ม ${esc(peerTarget)}</button>
          </div>
        </form>
      `}
    `;
  } else {
    stepBody = `
      <h1>2.4 ข้อเสนอแนะที่กลุ่ม ${esc(g.groupId)} ได้รับ (จำลอง)</h1>
      <p>หลังปิดช่วงประเมินเพื่อน นักเรียนจะเห็นข้อเสนอแนะของกลุ่มตนและแก้ไขใบงาน A บนกระดาษจริงด้วย <strong>ปากกาต่างสีโดยไม่ลบคำตอบเดิม</strong></p>
      ${g.receivedFeedback.map(fb => `
        <div class="feedback-card">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <strong>จากกลุ่ม ${esc(fb.fromGroupId)}</strong>
            <span style="color:#b77b21;font-size:16px">${'★'.repeat(fb.stars)} (${fb.stars} ดาว)</span>
          </div>
          <p style="margin-top:8px;color:var(--ink);font-size:14px">${esc(fb.comment)}</p>
        </div>
      `).join('')}
      <div class="inline-notice" style="margin-top:16px">ขั้นต่อไปในคาบเรียนจริง นักเรียนจะฝึกทำ <strong>ใบงาน B กระดาษ (ปรึกษาเพื่อนได้)</strong> แล้วจึงทำ <strong>3. Postcheck + Exit Ticket</strong></div>
      <div class="btn-row">
        <button class="button" data-demo-nav="menu">${icon('back')} กลับหน้าเมนูทดสอบ</button>
        <button class="button primary" data-demo-menu="post">ไปขั้นสุดท้าย: 3. Postcheck + Exit Ticket ${icon('arrow')}</button>
      </div>
    `;
  }

  return `
    <div style="margin-bottom:12px"><button class="button" data-demo-nav="menu">${icon('back')} กลับหน้าเมนูทดสอบ</button></div>
    <div class="subtabs">
      ${steps.map(([k, lbl, done]) => `<button class="subtab ${g.step === k ? 'active' : ''}" data-demo-group-step="${k}">${lbl} ${done && k !== 'feedback' ? '✓' : ''}</button>`).join('')}
    </div>
    <div class="card-box" style="max-width:880px">${stepBody}</div>
  `;
}

function renderDemoPost(d) {
  const id = d.identity;
  if (d.post.receipt) {
    return renderDemoReport(d);
  }
  if (!d.post.identityReconfirmed) {
    return `
      <div class="card-box">
        <button class="button" data-demo-nav="menu" style="margin-bottom:14px">${icon('back')} กลับหน้าเมนูทดสอบ</button>
        <h1>ยืนยันข้อมูลก่อนทำ Postcheck + Exit Ticket (จำลอง)</h1>
        <p>หลังฝึกใบงาน B ให้ยืนยันตัวตนอีกครั้งเพื่อทำ Postcheck ด้วยตนเอง</p>
        <div class="id-summary-box">
          <div class="id-summary-row"><span>รหัสนักเรียน</span><strong>${esc(id.studentId)}</strong></div>
          <div class="id-summary-row"><span>ชื่อ–นามสกุล</span><strong>${esc(id.displayFirst)} ${esc(id.displayLast)}</strong></div>
          <div class="id-summary-row"><span>เลขที่ / ห้อง</span><strong>เลขที่ ${id.displayNo} · ห้องทดสอบ (DEMO)</strong></div>
        </div>
        <div class="btn-row">
          <button class="button primary" data-demo-action="confirmDemoPostId">${icon('check')} ยืนยันและเริ่มทำ Postcheck + Exit Ticket</button>
        </div>
      </div>
    `;
  }

  const ansCount = ML_DEMO_POST_ITEMS.filter(it => d.post.answers[it.id]).length;
  return `
    <div class="student-quiz">
      <div style="margin-bottom:12px"><button class="button" data-demo-nav="menu">${icon('back')} กลับหน้าเมนูทดสอบ</button></div>
      <div class="quiz-sticky">
        <div>
          <h2>Postcheck + Exit Ticket (ทำด้วยตนเอง · DEMO)</h2>
          <p>${esc(id.displayFirst)} ${esc(id.displayLast)} · เลขที่ ${id.displayNo} · <span id="demoPostProg">ตอบแล้ว ${ansCount}/4 ข้อ</span></p>
        </div>
        ${demoClockHtml(d.post)}
      </div>
      <p class="muted">หมดเวลาแล้วระบบจะส่งให้และสุ่มเฉพาะข้อ 1–4 ที่เว้นว่าง คำตอบสุ่มไม่คิดคะแนน</p>

      <form id="demoPostForm">
        <div class="section-divider"><span>ส่วนที่ 1 · Postcheck ตรวจสอบความเข้าใจ (4 ข้อสั้น)</span><span>ชุดตัวอย่างสำหรับกรรมการ</span></div>
        ${ML_DEMO_POST_ITEMS.map((q, i) => `
          <section class="quiz-card">
            <div class="question-index"><span>ข้อที่ ${i + 1} จาก 4</span><span>${esc(q.id)}</span></div>
            <h3>${esc(q.stem)}</h3>
            <div class="options">
              ${q.choices.map(c => `
                <label class="option">
                  <input type="radio" name="${esc(q.id)}" value="${esc(c.id)}" ${d.post.answers[q.id] === c.id ? 'checked' : ''} required>
                  <span class="letter">${esc(c.letter)}</span>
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
            ${[
              ['INDEPENDENT', 'ทำได้ด้วยตนเอง'],
              ['PARTIAL', 'เข้าใจบางส่วน'],
              ['NEED_HELP', 'ต้องการคำแนะนำเพิ่มเติม']
            ].map(([val, lbl]) => `
              <label class="option">
                <input type="radio" name="DEMO-EXIT-5" value="${val}" ${d.post.selfAssess === val ? 'checked' : ''} required>
                <span class="option-text">${lbl}</span>
              </label>
            `).join('')}
          </div>
        </section>

        <section class="quiz-card">
          <div class="question-index"><span>ข้อที่ 6 · สะท้อนสั้น ๆ</span><span>EXIT-6</span></div>
          <h3>เรื่องที่ยังไม่เข้าใจ หรือสิ่งที่จะนำไปฝึกต่อ (ไม่เกิน 140 ตัวอักษร)</h3>
          <textarea class="field" id="demoExitNext" rows="3" maxlength="140" placeholder="เขียนสั้น ๆ ไม่เกิน 140 ตัวอักษร" required>${esc(d.post.nextStep)}</textarea>
          <div class="char-count" id="demoExitCount">${(d.post.nextStep || '').length} / 140 ตัวอักษร</div>
        </section>

        <div class="submit-bar">
          <p>ส่งเพื่อดูผลสอบจริงและตารางเปรียบเทียบก่อน–หลังครบชุด</p>
          <button class="button primary" type="submit" id="demoSubmitPostBtn">ส่ง Postcheck + Exit Ticket ${icon('send')}</button>
        </div>
      </form>
    </div>
  `;
}

function renderDemoReport(d) {
  const g = demoGradeSummary(d);
  const id = d.identity;
  const selfMap = { INDEPENDENT: 'ทำได้ด้วยตนเอง', PARTIAL: 'เข้าใจบางส่วน', NEED_HELP: 'ต้องการคำแนะนำเพิ่มเติม' };
  return `
    <div style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <button class="button" data-demo-nav="menu">${icon('back')} กลับหน้าเมนูทดสอบ</button>
      <button class="button danger" data-demo-action="resetDemo">${icon('refresh')} ล้างแคชและเริ่มทดสอบใหม่</button>
    </div>

    <div class="card-box" style="max-width:940px">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
        <div>
          <span class="pill test">รายงานผลสอบจำลอง · เฉพาะโหมดกรรมการ</span>
          <h1 style="margin-top:8px">สรุปผลการทำกิจกรรมครบวงจร (Local Storage เท่านั้น)</h1>
          <p>ผู้ทดสอบ: <strong>${esc(id.displayFirst)} ${esc(id.displayLast)}</strong> (รหัส ${esc(id.studentId)} · เลขที่ ${id.displayNo}) · ไม่มีการบันทึกข้อมูลเข้าฐานข้อมูลจริง</p>
        </div>
      </div>

      ${demoTimeoutNotice('Precheck', d.pre)}
      ${demoTimeoutNotice('Postcheck', d.post)}
      <div class="metrics">
        <article class="metric"><div class="metric-top">Precheck (ข้อ 1–3)</div><div class="metric-number">${g.preScore !== null ? g.preScore : '—'}<span>/ 3</span></div><p class="metric-note">${d.pre.receipt ? 'ส่งแล้ว · Predict ไม่คิดคะแนน' : 'ยังไม่ได้ทำ'}</p></article>
        <article class="metric"><div class="metric-top">Postcheck (ข้อ 1–4)</div><div class="metric-number">${g.postScore !== null ? g.postScore : '—'}<span>/ 4</span></div><p class="metric-note">${d.post.receipt ? 'ส่งแล้ว · แยกจากคะแนน Pre' : 'ยังไม่ได้ทำ'}</p></article>
        <article class="metric"><div class="metric-top">งานกลุ่ม (${esc(d.group.groupId)})</div><div class="metric-number">${d.group.finalized ? '2/2' : '0/2'}<span>หน้า</span></div><p class="metric-note">ประเมินเพื่อน: ${d.group.reviewReceipt ? d.group.reviewStars + ' ดาว' : 'ยังไม่ส่ง'}</p></article>
        <article class="metric"><div class="metric-top">Exit Ticket</div><div class="metric-number" style="font-size:18px;margin-top:14px">${esc(selfMap[d.post.selfAssess] || '—')}</div><p class="metric-note">ไม่คิดคะแนนเก็บ</p></article>
      </div>

      <div class="section-divider"><span>ตารางจับคู่ผลรายข้อก่อน–หลัง (PRE-1..3 ↔ POST-1..3 · โครงสร้างเดียวกับหน้าครู)</span></div>
      <div class="data-table-wrap">
        <table class="data-table">
          <thead><tr><th>คู่ข้อสอบ</th><th>แนวคิด</th><th>ก่อนเรียน (Pre)</th><th>หลังเรียน (Post)</th><th>สถานะเปลี่ยนผ่าน (00/01/10/11)</th></tr></thead>
          <tbody>
            ${g.pairs.map(p => `
              <tr>
                <td><strong>${esc(p.label)}</strong></td>
                <td>${esc(p.construct)}</td>
                <td>${p.preC === null ? '—' : (p.preC ? '✓ ถูก (1)' : '✗ ผิด (0)')}</td>
                <td>${p.postC === null ? '—' : (p.postC ? '✓ ถูก (1)' : '✗ ผิด (0)')}</td>
                <td><strong>${esc(p.code)}</strong> ${p.code === '01' ? '(พัฒนาขึ้น)' : p.code === '11' ? '(เข้าใจต่อเนื่อง)' : ''}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      ${d.post.receipt ? `
        <div class="section-divider"><span>รายละเอียดคำตอบ Postcheck (ข้อ 1–4) และ Exit Ticket</span></div>
        ${demoAnswerList(g.postResults)}
        <div class="feedback-card">
          <strong>Exit Ticket ของคุณ:</strong> ${esc(selfMap[d.post.selfAssess] || '—')}<br>
          <span style="font-size:13px">ข้อความสะท้อน ${esc(d.post.nextStep || '—')}</span>
        </div>
      ` : ''}

      ${d.group.reviewReceipt ? `
        <div class="section-divider"><span>บันทึกงานกลุ่มและการประเมินเพื่อน</span></div>
        <div class="feedback-card">
          <strong>กลุ่มของคุณ:</strong> ${esc(d.group.groupId)} (สมาชิก ${d.group.members.length} คน) · <strong>ประเมินให้กลุ่ม ${esc(d.group.peerTargetId)}:</strong> ${'★'.repeat(d.group.reviewStars)} (${d.group.reviewStars} ดาว)<br>
          <span style="font-size:13px">เหตุผลที่คุณบันทึก: "${esc(d.group.reviewComment)}"</span>
        </div>
      ` : ''}
    </div>
  `;
}

function bindDemoForms() {
  const idIn = $('#demoIdInput');
  if (idIn) {
    idIn.oninput = () => {
      demoLookupId = idIn.value.trim();
      if (demoLookupId.length === 5) render();
    };
  }

  const editIdForm = $('#demoEditIdForm');
  if (editIdForm) {
    editIdForm.onsubmit = e => {
      e.preventDefault();
      setDemoIdentity({
        confirmed: true,
        studentId: demoLookupId,
        displayFirst: $('#demoEditFirst').value.trim(),
        displayLast: $('#demoEditLast').value.trim(),
        displayNo: Number($('#demoEditNo').value),
        edited: true
      });
      demoEditOpen = false;
      demoState.subView = demoState.targetMenu || 'pre';
      saveDemoState();
      notify('ยืนยันและแก้ไขข้อมูลแสดงผลในโหมดทดสอบแล้ว');
      render();
    };
  }

  const preForm = $('#demoPreForm');
  if (preForm) {
    preForm.oninput = e => {
      if (!demoQuizOpen('pre')) return;
      if (e.target.type === 'radio') {
        demoState.pre.answers[e.target.name] = e.target.value;
        const cnt = ML_DEMO_PRE_ITEMS.filter(it => demoState.pre.answers[it.id]).length;
        const el = $('#demoPreProg');
        if (el) el.textContent = `Precheck ${cnt}/3 ข้อ`;
      } else if (e.target.id === 'demoPredictPos') demoState.pre.predictPositionCm = e.target.value;
      else if (e.target.id === 'demoPredictReason') demoState.pre.predictReason = e.target.value;
      saveDemoState();
    };
    preForm.onsubmit = e => {
      e.preventDefault();
      if (!demoQuizOpen('pre')) return;
      const ok3 = ML_DEMO_PRE_ITEMS.every(it => demoState.pre.answers[it.id]);
      if (!ok3 || demoState.pre.predictPositionCm === '' || !demoState.pre.predictReason.trim()) {
        notify(ML_ERRORS.INVALID_ANSWERS, true);
        return;
      }
      finishDemoQuiz('pre', demoState.pre, false);
      saveDemoState();
      notify('บันทึกผล Precheck + Predict ลงเบราว์เซอร์แล้ว (แสดงผลสอบจำลองทันที)');
      render();
    };
  }

  const demoSlider = $('#demoSimSlider');
  if (demoSlider) {
    demoSlider.oninput = () => {
      demoState.pre.simX = Number(demoSlider.value);
      saveDemoState();
      render();
    };
  }

  const peerForm = $('#demoPeerReviewForm');
  if (peerForm) {
    const txt = $('#demoReviewComment');
    if (txt) txt.oninput = () => { demoState.group.reviewComment = txt.value; saveDemoState(); };
    peerForm.onsubmit = e => {
      e.preventDefault();
      if (!demoState.group.reviewStars || demoState.group.reviewComment.trim().length < 3) {
        notify(ML_ERRORS.INVALID_REVIEW, true);
        return;
      }
      demoState.group.reviewSubmittedAt = Date.now();
      demoState.group.reviewReceipt = 'DEMO-REV-' + Math.random().toString(36).slice(2, 10).toUpperCase();
      saveDemoState();
      notify('บันทึกดาวและคอมเมนต์ประเมินเพื่อนในเบราว์เซอร์แล้ว');
      render();
    };
  }

  const postForm = $('#demoPostForm');
  if (postForm) {
    postForm.oninput = e => {
      if (!demoQuizOpen('post')) return;
      if (e.target.type === 'radio') {
        if (e.target.name === 'DEMO-EXIT-5') demoState.post.selfAssess = e.target.value;
        else demoState.post.answers[e.target.name] = e.target.value;
        const cnt = ML_DEMO_POST_ITEMS.filter(it => demoState.post.answers[it.id]).length;
        const el = $('#demoPostProg');
        if (el) el.textContent = `ตอบแล้ว ${cnt}/4 ข้อ`;
      } else if (e.target.id === 'demoExitNext') {
        demoState.post.nextStep = e.target.value;
        const cc = $('#demoExitCount');
        if (cc) cc.textContent = `${e.target.value.length} / 140 ตัวอักษร`;
      }
      saveDemoState();
    };
    postForm.onsubmit = e => {
      e.preventDefault();
      if (!demoQuizOpen('post')) return;
      const ok4 = ML_DEMO_POST_ITEMS.every(it => demoState.post.answers[it.id]);
      if (!ok4 || !demoState.post.selfAssess || !demoState.post.nextStep.trim()) {
        notify(ML_ERRORS.INVALID_ANSWERS, true);
        return;
      }
      finishDemoQuiz('post', demoState.post, false);
      demoState.subView = 'report';
      saveDemoState();
      notify('ส่ง Postcheck + Exit Ticket สำเร็จ · แสดงสรุปผลสอบจำลองและเปรียบเทียบก่อน–หลังแล้ว');
      render();
    };
  }
}

function handleDemoClick(e) {
  if (view !== 'demo') return false;
  const d = demoState || loadDemoState();

  const navBtn = e.target.closest('[data-demo-nav]');
  if (navBtn) {
    d.subView = navBtn.dataset.demoNav;
    saveDemoState();
    render();
    return true;
  }

  const menuBtn = e.target.closest('[data-demo-menu]');
  if (menuBtn) {
    const m = menuBtn.dataset.demoMenu;
    d.targetMenu = m;
    if (!d.identity.confirmed) {
      d.subView = 'identify';
    } else {
      d.subView = m;
    }
    saveDemoState();
    render();
    return true;
  }

  const fillId = e.target.closest('[data-demo-fill-id]');
  if (fillId) {
    demoLookupId = fillId.dataset.demoFillId;
    render();
    return true;
  }

  const pickGrp = e.target.closest('[data-demo-pick-group]');
  if (pickGrp) {
    d.group.groupId = pickGrp.dataset.demoPickGroup;
    saveDemoState();
    render();
    return true;
  }

  const addPeer = e.target.closest('[data-demo-add-peer]');
  if (addPeer) {
    const found = ML_DEMO_ROSTER.find(r => r.studentId === addPeer.dataset.demoAddPeer);
    if (found && !d.group.members.some(m => m.studentId === found.studentId)) {
      d.group.members.push({ ...found, isRep: false });
      saveDemoState();
      render();
    }
    return true;
  }

  const rmPeer = e.target.closest('[data-demo-rm-peer]');
  if (rmPeer) {
    d.group.members = d.group.members.filter(m => m.studentId !== rmPeer.dataset.demoRmPeer);
    saveDemoState();
    render();
    return true;
  }

  const grpStep = e.target.closest('[data-demo-group-step]');
  if (grpStep) {
    d.group.step = grpStep.dataset.demoGroupStep;
    saveDemoState();
    render();
    return true;
  }

  const starBtn = e.target.closest('[data-demo-stars]');
  if (starBtn) {
    d.group.reviewStars = Number(starBtn.dataset.demoStars);
    saveDemoState();
    render();
    return true;
  }

  const demoSimStep = e.target.closest('[data-demo-sim-step]');
  if (demoSimStep) {
    d.pre.simX = Math.max(55, Math.min(95, Number(d.pre.simX || 70) + Number(demoSimStep.dataset.demoSimStep)));
    saveDemoState();
    render();
    return true;
  }

  const demoDelPage = e.target.closest('[data-demo-delete-page]');
  if (demoDelPage) {
    const pg = Number(demoDelPage.dataset.demoDeletePage);
    if (!d.group.finalized && d.group.pages[pg - 1]) {
      d.group.pages[pg - 1] = null;
      saveDemoState();
      notify(`ลบภาพใบงานจำลองหน้า ${pg} แล้ว สามารถอัปโหลดภาพใหม่ได้ทันที`);
      render();
    }
    return true;
  }

  const demoRot = e.target.closest('[data-demo-rotate-page]');
  if (demoRot) {
    const pg = Number(demoRot.dataset.demoRotatePage);
    const dir = Number(demoRot.dataset.demoRotateDir);
    const curUrl = d.group.pages[pg - 1];
    if (curUrl) {
      rotateDataUrl90(curUrl, dir, 900, 180000).then(res => {
        d.group.pages[pg - 1] = res.dataUrl;
        saveDemoState();
        notify(`หมุนภาพหน้า ${pg} เรียบร้อยแล้ว (${res.width}×${res.height} px)`);
        render();
      }).catch(() => notify('ไม่สามารถหมุนภาพได้ กรุณาลองใหม่', true));
    }
    return true;
  }

  const actBtn = e.target.closest('[data-demo-action]');
  if (actBtn) {
    const act = actBtn.dataset.demoAction;
    if (act === 'resetDemo') {
      resetDemoState(false);
      render();
    } else if (act === 'toggleDemoEdit') {
      demoEditOpen = !demoEditOpen;
      render();
    } else if (act === 'confirmDemoId') {
      const m = ML_DEMO_ROSTER.find(r => r.studentId === demoLookupId);
      if (!m) return true;
      setDemoIdentity({ confirmed: true, studentId: m.studentId, displayFirst: m.first, displayLast: m.last, displayNo: m.no, edited: false });
      d.subView = d.targetMenu || 'pre';
      saveDemoState();
      notify('ยืนยันข้อมูลจำลองแล้ว (ไม่เข้าฐานข้อมูลจริง)');
      render();
    } else if (act === 'resetDemoSim') {
      d.pre.simX = 70;
      saveDemoState();
      render();
    } else if (act === 'saveDemoGroup') {
      d.group.registered = true;
      d.group.step = 'upload';
      saveDemoState();
      notify(`ลงทะเบียนกลุ่ม ${d.group.groupId} (จำลอง) เรียบร้อยแล้ว`);
      render();
    } else if (act === 'fillSampleWorksheet') {
      d.group.pages = [
        demoWorksheetSvgDataUrl(d.group.groupId, 1),
        demoWorksheetSvgDataUrl(d.group.groupId, 2)
      ];
      saveDemoState();
      notify('เติมภาพใบงาน A ตัวอย่างทั้ง 2 หน้าแล้ว กดปุ่มยืนยันส่งด้านล่างได้เลย');
      render();
    } else if (act === 'finalizeDemoGroup') {
      if (!d.group.pages[0] || !d.group.pages[1]) return true;
      d.group.finalized = true;
      d.group.uploadedAt = Date.now();
      d.group.receipt = 'DEMO-GRP-' + Math.random().toString(36).slice(2, 10).toUpperCase();
      saveDemoState();
      notify('ยืนยันส่งใบงาน A ทั้ง 2 หน้าในโหมดทดสอบแล้ว');
      render();
    } else if (act === 'reopenDemoGroup') {
      d.group.finalized = false;
      d.group.receipt = null;
      d.group.uploadedAt = null;
      saveDemoState();
      notify('เปิดโหมดแก้ไขภาพใบงานจำลองแล้ว สามารถลบหรือเปลี่ยนภาพใหม่ได้');
      render();
    } else if (act === 'editDemoReview') {
      d.group.reviewReceipt = null;
      saveDemoState();
      render();
    } else if (act === 'confirmDemoPostId') {
      d.post.identityReconfirmed = true;
      saveDemoState();
      render();
    }
    return true;
  }

  return false;
}

async function handleDemoFileChange(e) {
  const input = e.target.closest('input[data-demo-upload-page]');
  if (!input || !input.files?.[0]) return false;
  const page = Number(input.dataset.demoUploadPage);
  try {
    const compressed = await compressWorksheetImage(input.files[0], 900, 180000);
    demoState.group.pages[page - 1] = compressed.dataUrl;
    saveDemoState();
    notify(`แนบภาพหน้า ${page} ลง LocalStorage เรียบร้อยแล้ว (ไม่เข้า Drive จริง)`);
    render();
  } catch (err) {
    notify(ML_ERRORS[err.message] || 'ไม่สามารถอ่านไฟล์ภาพได้', true);
  } finally {
    input.value = '';
  }
  return true;
}
