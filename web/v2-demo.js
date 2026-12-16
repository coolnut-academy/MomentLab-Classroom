/**
 * Moment Lab Classroom V2.0 — Evaluator / Committee Interactive Sandbox Mode.
 * 100% client-side localStorage simulation: NEVER writes to Google Sheets or Drive.
 * Uses dedicated DEMO sample items, 8 real-format filled Worksheet A pairs (16 JPEGs),
 * live multi-group peer voting, 8-team Golden Aura Board, fullscreen 2-page viewer
 * with header privacy masking, and 5E+POE pedagogical guide + real lab activity visuals.
 */
'use strict';

const ML_DEMO_STORAGE_KEY = 'ml-v2-demo-sandbox-v1';
const ML_DEMO_ASSETS_GH_BASE = 'https://coolnut-academy.github.io/MomentLab-Classroom/demo-assets/';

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

// 8 distinct real-format Worksheet A teams (matching physics calibration from Lesson Plan 5)
const ML_DEMO_GROUPS_SEED = [
  {
    groupId: 'G01',
    stickCode: 'M-01',
    pivotCm: 46,
    massG: 240,
    comCm: 50.0,
    calcCm: '78.8',
    expCm: '80.0',
    diffCm: '1.2',
    badge: 'ข้อ 5 สลับตุ้ม · ครบทุกขั้น',
    summary: 'จุดหมุน 46 cm · ไม้เมตร 240 g → คำนวณ 78.8 cm (ทดลอง 80.0 cm) · ข้อ 5 สลับ 50 g ที่ 10 cm, 100 g ที่ 54.4 cm',
    quickComment: 'แผนภาพ FBD และสมการ 3 โมเมนต์ครบถ้วนชัดเจนมาก อธิบายเหตุผลความคลาดเคลื่อน 1.2 cm และข้อ 5 สลับตุ้มได้อย่างถูกต้อง',
    seedReviews: [
      { fromGroupId: 'G08', stars: 3, comment: 'คำนวณโมเมนต์ของแรงจากน้ำหนักไม้เมตรได้ชัดเจนมาก วาดแผนภาพ FBD ครบทั้งจุดหมุน O, COM และลูกศรทิศการหมุน' },
      { fromGroupId: 'G02', stars: 3, comment: 'วิธีทำเป็นระเบียบ อ่านง่าย และข้อ 5 สลับตุ้ม 50 g มาไว้ฝั่งซ้ายคิดได้สร้างสรรค์และสมดุลจริง' },
      { fromGroupId: 'G03', stars: 3, comment: 'อธิบายเหตุผลผลต่าง 1.2 cm จากความกว้างสันฐานรองได้ตรงประเด็นทางฟิสิกส์' },
      { fromGroupId: 'G04', stars: 3, comment: 'ตรวจสอบหน่วยและทำเครื่องหมายยืนยันด้วยปากกาแดงครบถ้วน สมควรเป็นตัวแทนนำเสนอ' },
      { fromGroupId: 'G05', stars: 3, comment: 'แสดงการหาร g ตลอดสมการและระบุแขนโมเมนต์ d₁, dᵣ, d₂ ครบทุกแรง' },
      { fromGroupId: 'G06', stars: 3, comment: 'ผลงานสมบูรณ์ทั้ง 2 หน้า คำนวณและทดลองสอดคล้องกันมาก' }
    ]
  },
  {
    groupId: 'G02',
    stickCode: 'M-02',
    pivotCm: 45,
    massG: 250,
    comCm: 51.0,
    calcCm: '65.0',
    expCm: '60.0',
    diffCm: '5.0',
    badge: 'COM 51.0 cm · วิเคราะห์ผลต่าง 5 cm',
    summary: 'จุดหมุน 45 cm · ไม้เมตร 250 g (COM 51 cm) → คำนวณ 65.0 cm (ทดลอง 60.0 cm) · ข้อ 5 วาง 100 g ที่ 15 cm, 50 g ที่ 75 cm',
    quickComment: 'ตั้งสมการคิด COM = 51.0 cm ถูกต้องและวิเคราะห์สาเหตุผลต่าง 5.0 cm ได้มีเหตุผล แนะนำเพิ่มขั้นตอนการตัดหน่วยให้ชัดขึ้น',
    seedReviews: [
      { fromGroupId: 'G03', stars: 2, comment: 'คำนวณค่าทฤษฎี 65.0 cm ถูกต้อง และวิเคราะห์ผลต่าง 5.0 cm จากตำแหน่งสันฐานรองได้ดี แนะนำเพิ่มลูกศรทิศหมุนในข้อ 5' },
      { fromGroupId: 'G04', stars: 2, comment: 'เข้าใจเรื่องจุดศูนย์กลางมวลไม่ตรง 50 cm (ได้ 51.0 cm) ควรระบุรายละเอียดการวัด COM เพิ่มอีกเล็กน้อย' },
      { fromGroupId: 'G05', stars: 2, comment: 'สมการถูกต้องชัดเจน แต่อยากให้เขียนหน่วย g·cm กำกับทุกบรรทัด' },
      { fromGroupId: 'G07', stars: 2, comment: 'ทดลองจริงแล้วบันทึกผลตามจริงไม่ปรับแก้ตัวเลขให้ตรงทฤษฎี ดีมากครับ' },
      { fromGroupId: 'G08', stars: 2, comment: 'ปรับปรุงเพิ่มรายละเอียดด้วยปากกาแดงแล้ว อ่านเข้าใจง่ายขึ้น' }
    ]
  },
  {
    groupId: 'G03',
    stickCode: 'M-03',
    pivotCm: 45,
    massG: 240,
    comCm: 50.0,
    calcCm: '71.0',
    expCm: '71.0',
    diffCm: '0.0',
    badge: 'เด่นข้อ 6 แก้ปากกาแดง (74→71 cm)',
    summary: 'จุดหมุน 45 cm · ไม้เมตร 240 g → เดิมคูณพลาดได้ 74 cm แล้วขีดฆ่าปากกาแดง (ไม่ลบของเดิม) แก้เป็น 71.0 cm ตรงผลทดลองเป๊ะ!',
    quickComment: 'ยอดเยี่ยมมากที่ขีดฆ่าแก้ไขจุดคูณ 240×5 ด้วยปากกาแดงโดยไม่ลบคำตอบเดิม จนคำนวณได้ 71.0 cm ตรงกับผลการทดลองจริง 100%!',
    seedReviews: [
      { fromGroupId: 'G02', stars: 3, comment: 'แก้จุดคูณ 240×5 ด้วยปากกาแดงชัดเจนโดยคงคำตอบเดิมไว้ ทำให้เห็นกระบวนการเรียนรู้และตรงผลทดลอง 71.0 cm พอดี!' },
      { fromGroupId: 'G04', stars: 3, comment: 'แสดงร่องรอยการปรับปรุงตามข้อเสนอแนะได้ดีมาก ครบทุกขั้นตอนตามเกณฑ์ข้อ 6' },
      { fromGroupId: 'G05', stars: 3, comment: 'ลายมืออ่านง่าย แผนภาพแรงชัด และข้อ 5 เลื่อนตุ้ม 100 g มาที่ 25 cm คำนวณได้ 61.0 cm ถูกต้อง' },
      { fromGroupId: 'G06', stars: 3, comment: 'การอธิบายผลข้อ 4 เชื่อมโยงผลทดลองกับความผิดพลาดเดิมได้อย่างซื่อสัตย์และเป็นวิทยาศาสตร์' },
      { fromGroupId: 'G07', stars: 2, comment: 'ภาพรวมดีมากหลังแก้ปากกาแดง อยากให้เขียนระยะแขนโมเมนต์ข้อ 5 บนภาพเพิ่มอีกนิด' },
      { fromGroupId: 'G08', stars: 2, comment: 'ตรวจทานครบถ้วน ตรงกับผลทดลอง 0.0 cm เยี่ยมมาก' }
    ]
  },
  {
    groupId: 'G04',
    stickCode: 'M-04',
    pivotCm: 45,
    massG: 300,
    comCm: 50.0,
    calcCm: '65.0',
    expCm: '65.0',
    diffCm: '0.0',
    badge: 'เด่นข้อ 5 วางตุ้มทั้งสองฝั่งซ้ายหมด!',
    summary: 'จุดหมุน 45 cm · ไม้เมตร 300 g → คำนวณ 65.0 cm (ทดลอง 65.0 cm) · ข้อ 5 วางทั้ง 50 g (21 cm) และ 100 g (42 cm) ฝั่งซ้ายหมดถ่วงน้ำหนักไม้เมตร!',
    quickComment: 'ข้อ 5 คิดนอกกรอบได้น่าประทับใจมาก วางตุ้มทั้งสองฝั่งซ้ายหมดเพื่อถ่วงน้ำหนักไม้เมตร 300 g ฝั่งขวา และคำนวณสมดุล 1,500 = 1,500 ได้เป๊ะ!',
    seedReviews: [
      { fromGroupId: 'G03', stars: 3, comment: 'ประทับใจข้อ 5 มาก! วางตุ้มทั้งสองฝั่งซ้ายหมดโดยใช้น้ำหนักไม้เมตร 300 g ถ่วงฝั่งขวาแทน แสดงว่าเข้าใจหลักโมเมนต์อย่างลึกซึ้ง' },
      { fromGroupId: 'G05', stars: 3, comment: 'ผลการทดลอง 65.0 cm ตรงกับทฤษฎี 0.0 cm และแผนภาพ FBD สวยชัดเจน' },
      { fromGroupId: 'G06', stars: 3, comment: 'คิดสมการสะอาด เป็นระบบ อ่านตามได้ทันที' },
      { fromGroupId: 'G07', stars: 2, comment: 'คำนวณถูกต้องครบถ้วน แนะนำอธิบายเพิ่มเติมว่าถ้าวาง 50 g ไกลกว่า 21 cm จะเกิดอะไรขึ้น' },
      { fromGroupId: 'G08', stars: 2, comment: 'ไอเดียข้อ 5 ดีมากครับ ทำตามเกณฑ์ครบทุกข้อ' },
      { fromGroupId: 'G02', stars: 2, comment: 'ทดลองแม่นยำมาก สมการถูกต้องชัดเจน' }
    ]
  },
  {
    groupId: 'G05',
    stickCode: 'M-05',
    pivotCm: 45,
    massG: 280,
    comCm: 50.5,
    calcCm: '64.2',
    expCm: '66.5',
    diffCm: '2.3',
    badge: 'COM 50.5 cm · คำนวณทศนิยมละเอียด',
    summary: 'จุดหมุน 45 cm · ไม้เมตร 280 g (COM 50.5 cm) → คำนวณ 64.2 cm (ทดลอง 66.5 cm) · ข้อ 5 วาง 100 g ที่ 22 cm, 50 g ที่ 60.2 cm',
    quickComment: 'คำนวณทศนิยม COM = 50.5 cm ได้แม่นยำ (64.2 cm) และอธิบายความคลาดเคลื่อนจากสเกลเครื่องชั่งสปริงได้สมเหตุสมผล',
    seedReviews: [
      { fromGroupId: 'G04', stars: 3, comment: 'ละเอียดเรื่อง COM = 50.5 cm คำนวณ 280×5.5 = 1,540 ได้ถูกต้องไม่ปัดทิ้ง' },
      { fromGroupId: 'G06', stars: 2, comment: 'คำนวณถูกต้องชัดเจน อยากให้ระบุการแปลงหน่วย SI เพิ่มในข้อ 2 (เห็นเติมด้วยปากกาแดงแล้ว ดีครับ)' },
      { fromGroupId: 'G07', stars: 3, comment: 'อธิบายเหตุผลความต่าง 2.3 cm จากความละเอียดเครื่องชั่งสปริง 10 g ได้ดีมาก' },
      { fromGroupId: 'G08', stars: 2, comment: 'แผนภาพอ่านง่าย สมการครบถ้วนดีครับ' },
      { fromGroupId: 'G02', stars: 2, comment: 'ข้อ 5 คิดสัดส่วนการเลื่อนตุ้มได้ดี' }
    ]
  },
  {
    groupId: 'G06',
    stickCode: 'M-06',
    pivotCm: 44,
    massG: 250,
    comCm: 50.0,
    calcCm: '62.0',
    expCm: '60.0',
    diffCm: '2.0',
    badge: 'จุดหมุน 44 cm (เศษ 0)',
    summary: 'จุดหมุน 44 cm · ไม้เมตร 250 g → คำนวณ 62.0 cm (ทดลอง 60.0 cm) · ข้อ 5 วาง 100 g ที่ 12 cm, 50 g ที่ 78.0 cm',
    quickComment: 'ใช้กติกาจุดหมุนเศษ 0 = 44 cm ถูกต้อง คำนวณและทดลองใกล้เคียงกัน (ต่าง 2.0 cm) และปรับปรุงคำอธิบายข้อ 4 ด้วยปากกาแดงแล้ว',
    seedReviews: [
      { fromGroupId: 'G05', stars: 2, comment: 'สมการจุดหมุน 44 cm ถูกต้อง แนะนำขยายคำอธิบายข้อ 4 เรื่องแรงเสียดทานบนสันฐานรอง' },
      { fromGroupId: 'G07', stars: 3, comment: 'ข้อ 5 เลือกวาง 100 g ที่ 12 cm และหาตำแหน่ง 50 g ที่ 78.0 cm ได้ถูกต้องชัดเจน' },
      { fromGroupId: 'G08', stars: 2, comment: 'เขียนเป็นระเบียบ อ่านง่าย ครบทั้ง 2 หน้า' },
      { fromGroupId: 'G03', stars: 2, comment: 'คำนวณถูกต้องครบถ้วน แนะนำเน้นลูกศรทิศทวน/ตามเข็มให้เด่นขึ้น' },
      { fromGroupId: 'G04', stars: 2, comment: 'ทดลองจริงและวิเคราะห์ผลต่าง 2.0 cm ได้เหมาะสม' }
    ]
  },
  {
    groupId: 'G07',
    stickCode: 'M-07',
    pivotCm: 44,
    massG: 300,
    comCm: 50.0,
    calcCm: '56.0',
    expCm: '53.0',
    diffCm: '3.0',
    badge: 'เด่นข้อ 5 คิดย้อนกลับหา 100 g',
    summary: 'จุดหมุน 44 cm · ไม้เมตร 300 g → คำนวณ 56.0 cm (ทดลอง 53.0 cm) · ข้อ 5 กำหนด 50 g ที่ 78 cm ย้อนคำนวณ 100 g ที่ 9.0 cm',
    quickComment: 'วิเคราะห์เชิงปริมาณได้ว่า COM คลาดเคลื่อน 0.5 cm เทียบเท่าเลื่อนตุ้ม 50 g ถึง 3 cm และข้อ 5 คิดย้อนกลับหาตำแหน่ง 100 g ได้เฉียบคม',
    seedReviews: [
      { fromGroupId: 'G06', stars: 3, comment: 'ข้อ 4 อธิบายเชิงปริมาณ (300×0.5 = 150 → 3 cm) ได้น่าทึ่งมาก! แสดงว่าเข้าใจความไวของสมดุลจริง' },
      { fromGroupId: 'G08', stars: 3, comment: 'ข้อ 5 กำหนดตุ้ม 50 g ก่อนแล้วย้อนหาตำแหน่ง 100 g (ได้ 9.0 cm) เป็นแนวคิดที่แตกต่างจากกลุ่มอื่นมาก' },
      { fromGroupId: 'G02', stars: 2, comment: 'คำนวณดีมาก แนะนำเขียนระยะแขนโมเมนต์บนภาพให้ตัวใหญ่ขึ้นเล็กน้อย' },
      { fromGroupId: 'G03', stars: 3, comment: 'แก้เพิ่มเติมรายละเอียดตามคำแนะนำด้วยปากกาแดงครบถ้วน' },
      { fromGroupId: 'G05', stars: 2, comment: 'สมการชัดเจน ทดลองจริงบันทึกครบถ้วน' }
    ]
  },
  {
    groupId: 'G08',
    stickCode: 'M-08',
    pivotCm: 44,
    massG: 250,
    comCm: 50.0,
    calcCm: '62.0',
    expCm: '62.0',
    diffCm: '0.0',
    badge: 'จุดหมุน 44 cm · ทดลองตรงเป๊ะ 0.0 cm',
    summary: 'จุดหมุน 44 cm · ไม้เมตร 250 g → คำนวณ 62.0 cm (ทดลอง 62.0 cm, ผลต่าง 0.0 cm) · ข้อ 5 วาง 100 g ที่ 10 cm, 50 g ที่ 82.0 cm',
    quickComment: 'ผลการทดลอง 62.0 cm ตรงกับค่าคำนวณ 0.0 cm สมการเรียบร้อยอ่านง่าย ข้อ 5 ขยายระยะสมดุลได้ถูกต้องครบถ้วน',
    seedReviews: [
      { fromGroupId: 'G07', stars: 3, comment: 'ทดลองแม่นยำมาก ได้ 62.0 cm ตรงทฤษฎีเป๊ะ (ผลต่าง 0.0 cm) แผนภาพเรียบร้อยมาก' },
      { fromGroupId: 'G02', stars: 3, comment: 'อธิบายผลข้อ 4 แสดงตัวเลขเปรียบเทียบ M ทวน = 2,400 กับ M ตาม = 1,500 + 900 ชัดเจนมาก' },
      { fromGroupId: 'G03', stars: 3, comment: 'ข้อ 5 วาง 100 g ที่ 10 cm และ 50 g ที่ 82 cm ใช้ช่วงไม้เมตรได้คุ้มค่าและถูกต้อง' },
      { fromGroupId: 'G04', stars: 3, comment: 'ตรวจทานครบถ้วนและยืนยันด้วยปากกาแดงเรียบร้อย' },
      { fromGroupId: 'G06', stars: 2, comment: 'ดีมากครับ งานสะอาดอ่านง่ายทั้ง 2 หน้า' }
    ]
  }
];

const ML_DEMO_ACTIVITY_MEDIA = [
  {
    id: 'engage',
    stepTag: 'ขั้นที่ 1 · สร้างความสนใจ (5 นาที)',
    title: 'สถานการณ์ผลักประตูใกล้–ไกลบานพับ & Precheck 3 ข้อ',
    file: 'activity/01_door_engage.jpg',
    caption: 'กระตุ้นประสบการณ์เดิมเรื่องระยะแขนโมเมนต์ (d₁ vs d₂) ก่อนให้นักเรียนยืนยันตัวตน 5 หลักทำ Precheck รายบุคคลแบบสุ่มตัวเลขป้องกันการลอก',
    jumpLabel: 'ทดลองทำ Precheck + Predict',
    jumpAction: 'data-demo-menu="pre"'
  },
  {
    id: 'poe',
    stepTag: 'ขั้นที่ 2 · สำรวจและค้นหา · POE (10 นาที)',
    title: 'ทำนายข้อ 4 → แบบจำลองคาน → ทดลองไม้เมตรจริง',
    file: 'activity/02_meterstick_poe.jpg',
    caption: 'นักเรียนทำนายตำแหน่งตุ้ม 50 g (Predict) บนเว็บ ครูฉายฮิสโทแกรมและเลื่อนแบบจำลองคาน จากนั้นตรวจสอบกับไม้เมตรจริง (100 g ที่ 40 cm, จุดหมุน 50 cm, 50 g ที่ 70 cm)',
    jumpLabel: 'ลองเลื่อนแบบจำลองคาน',
    jumpAction: 'data-demo-menu="pre"'
  },
  {
    id: 'fulcrum',
    stepTag: 'ขั้นที่ 2 · กติกาอุปกรณ์ใบงาน A (20 นาที)',
    title: 'กติกาเล็งจุดหมุนจากเส้นขีดอ้างอิงกึ่งกลางสันฐานรอง',
    file: 'activity/03_fulcrum_rule.jpg',
    caption: 'แท่งฐานรองประยุกต์จากกล่องบรรจุลวดเย็บกระดาษ (หนา ~1 cm) ขีดเส้นอ้างอิงสีดำกึ่งกลางสัน เพื่อควบคุมความคลาดเคลื่อนการอ่านตำแหน่งจุดหมุนของทุกกลุ่มให้เป็นมาตรฐานเดียวกัน',
    jumpLabel: 'ดูใบงาน A จริงทั้ง 8 กลุ่ม',
    jumpAction: 'data-demo-nav="menu"'
  },
  {
    id: 'kit',
    stepTag: 'ขั้นที่ 2 · ชุดอุปกรณ์จริง 8 กลุ่ม',
    title: 'ชุดทดลองสมดุลต่อการหมุนจริงในห้องเรียน ม.4',
    file: 'activity/04_equipment_kit.jpg',
    caption: 'ชุดอุปกรณ์ครบ 8 กลุ่ม: ไม้เมตร 8 อัน (ชั่งมวลจริงด้วยเครื่องชั่งสปริง 2 เครื่อง), ตุ้ม 100 g และ 50 g, ฐานรองกล่องลวดเย็บกระดาษขีดเส้นกลางสัน และเครื่องคิดเลขวิทยาศาสตร์ (ภาพปลอดข้อมูลส่วนบุคคล)',
    jumpLabel: 'ลองอัปโหลดใบงาน A 2 หน้า',
    jumpAction: 'data-demo-menu="group"'
  },
  {
    id: 'fbd',
    stepTag: 'ขั้นที่ 2–3 · จาก 2 โมเมนต์ สู่ 3 โมเมนต์ (จุดหมุนเยื้อง COM)',
    title: 'แผนภาพวัตถุอิสระ (FBD) เมื่อจุดหมุน O ไม่ตรงจุดศูนย์กลางมวล C',
    file: 'activity/05_fbd_offcenter.jpg',
    caption: 'เชื่อมโยงกรณี O = C ไปสู่ O ≠ C ที่ต้องคิดน้ำหนักไม้เมตร (Wᵣ) ร่วมด้วยในสมการ ΣM ทวน = ΣM ตาม → นักเรียนถ่ายใบงาน A 2 หน้าขึ้นเว็บให้เพื่อนโหวต 1–3 ดาวและปรับปรุงด้วยปากกาแดง',
    jumpLabel: 'ทดลองโหวตดาวหลายกลุ่ม',
    jumpAction: 'data-demo-nav="vote"'
  }
];

function demoAssetUrl(relPath) {
  const clean = String(relPath || '').replace(/^\/+/, '');
  const host = typeof location !== 'undefined' ? (location.hostname || '') : '';
  const isLocal = /^(127\.0\.0\.1|localhost)$/i.test(host) || Boolean(typeof window !== 'undefined' && window.__ML_LOCAL_BRIDGE__);
  if (!isLocal && ((typeof HAS_GAS !== 'undefined' && HAS_GAS) || /googleusercontent\.com$/i.test(host))) {
    return ML_DEMO_ASSETS_GH_BASE + clean;
  }
  return 'demo-assets/' + clean;
}

function demoWorksheetImgUrl(groupCode, pageNo) {
  const gid = ML_DEMO_GROUPS_SEED.some(g => g.groupId === groupCode) ? groupCode : 'G01';
  const pg = pageNo === 2 ? 2 : 1;
  return demoAssetUrl(`worksheets/${gid}_p${pg}.jpg`);
}

function demoWorksheetSvgDataUrl(groupCode, pageNo) {
  const seed = ML_DEMO_GROUPS_SEED.find(g => g.groupId === groupCode) || ML_DEMO_GROUPS_SEED[0];
  const title = pageNo === 1
    ? `ใบงาน A (หน้า 1/2) · กลุ่ม ${seed.groupId} · รหัสไม้เมตร ${seed.stickCode}`
    : `ใบงาน A (หน้า 2/2) · ผลการทดลองและปรับปรุง · กลุ่ม ${seed.groupId}`;
  const bodyLines = pageNo === 1
    ? [
        `1. มวลไม้เมตร = ${seed.massG} g · COM = ${seed.comCm.toFixed(1)} cm · จุดหมุน = ${seed.pivotCm} cm`,
        `2. วางตุ้ม 100 g ที่ 20 cm · สมการ: 100(${seed.pivotCm}−20) = ${seed.massG}(${seed.comCm.toFixed(1)}−${seed.pivotCm}) + 50(x−${seed.pivotCm})`,
        `3. ตำแหน่งตุ้ม 50 g ที่คำนวณได้ทางทฤษฎี: x = ${seed.calcCm} cm`,
        `จุดเด่นกลุ่มนี้: ${seed.badge}`
      ]
    : [
        `3. ผลการทดลองจริงด้วยไม้เมตร: สมดุลที่ ${seed.expCm} cm (ผลต่าง ${seed.diffCm} cm)`,
        `4–5. ${seed.summary}`,
        '6. ตรวจสอบและปรับปรุงผลงานด้วยปากกาแดง (ไม่ลบคำตอบเดิม)'
      ];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 420">
    <rect x="0" y="0" width="640" height="420" fill="#ffffff"/>
    <rect x="14" y="14" width="612" height="392" rx="12" fill="#fcfdfb" stroke="#cbd5e1" stroke-width="2"/>
    <rect x="28" y="26" width="584" height="44" rx="8" fill="#1d4ed8"/>
    <text x="44" y="53" fill="#ffffff" font-size="14" font-weight="700" font-family="Tahoma,sans-serif">${title}</text>
    <rect x="28" y="80" width="584" height="30" rx="6" fill="#eff6ff" stroke="#bfdbfe"/>
    <text x="42" y="100" fill="#1e3a8a" font-size="12" font-family="Tahoma,sans-serif">[ภาพสำรองออฟไลน์ · ใบงาน A เต็มรูปแบบโหลดจาก demo-assets/worksheets/]</text>
    <rect x="28" y="124" width="584" height="256" rx="10" fill="#f8fafc" stroke="#e2e8f0"/>
    ${bodyLines.map((ln, idx) => `<text x="44" y="${164 + idx * 46}" fill="#0f172a" font-size="13" font-family="Tahoma,sans-serif">${ln.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`).join('')}
  </svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function defaultDemoState() {
  return {
    version: 2,
    subView: 'menu', // menu (8-team Aura Board + 3 Student Menus) | vote | lesson | identify | pre | group | post | report
    targetMenu: 'pre',
    identity: {
      confirmed: false,
      studentId: '90001',
      displayFirst: 'นายสมชาย',
      displayLast: 'จำลองหนึ่ง',
      displayNo: 15,
      edited: false
    },
    board: {
      selectedGroupId: 'G01',
      presenterGroupId: null,
      maskHeader: true,
      splitOpen: false,
      splitGroupId: 'G01',
      splitScale: 1,
      zoom: null, // { title, src, scale, maskHeader }
      wrenchRevealed: false,
      showCommentsFor: 'G01'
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
      votes: {},       // { G02: { stars, comment, receipt, submittedAt }, ... }
      voteDrafts: {},  // { G02: { stars, comment }, ... }
      collapsedThumbs: {}, // thumbnails shown open by default; store collapsed groupIds here
      receivedFeedback: ML_DEMO_GROUPS_SEED[0].seedReviews.slice(0, 3)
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

function ensureDemoStateShape(parsed) {
  const base = defaultDemoState();
  if (!parsed || typeof parsed !== 'object') return base;
  parsed.board = { ...base.board, ...(parsed.board || {}), splitOpen: false, zoom: null };
  parsed.group = { ...base.group, ...(parsed.group || {}) };
  if (!parsed.group.votes || typeof parsed.group.votes !== 'object') parsed.group.votes = {};
  if (!parsed.group.voteDrafts || typeof parsed.group.voteDrafts !== 'object') parsed.group.voteDrafts = {};
  if (!parsed.group.collapsedThumbs || typeof parsed.group.collapsedThumbs !== 'object') parsed.group.collapsedThumbs = {};
  if (!Array.isArray(parsed.group.pages) || parsed.group.pages.length !== 2) parsed.group.pages = [null, null];
  if (!Array.isArray(parsed.group.receivedFeedback) || !parsed.group.receivedFeedback.length) {
    parsed.group.receivedFeedback = base.group.receivedFeedback;
  }
  parsed.version = 2;
  return parsed;
}

function loadDemoState() {
  try {
    const raw = localStorage.getItem(ML_DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.identity && parsed.pre && parsed.group && parsed.post) {
        demoState = ensureDemoStateShape(parsed);
        return demoState;
      }
    }
  } catch {}
  demoState = defaultDemoState();
  return demoState;
}

function saveDemoState() {
  try {
    // Strip transient overlay zoom before persisting so reloads land cleanly
    const toSave = { ...demoState, board: { ...demoState.board, zoom: null } };
    localStorage.setItem(ML_DEMO_STORAGE_KEY, JSON.stringify(toSave));
  } catch {
    notify('พื้นที่เก็บข้อมูลชั่วคราวในเบราว์เซอร์เต็ม แนะนำกดใช้ภาพตัวอย่างหรือล้างแคช', true);
  }
}

function resetDemoState(silent = false) {
  clearTimeout(demoQuizTimer);
  try { localStorage.removeItem(ML_DEMO_STORAGE_KEY); } catch {}
  demoState = defaultDemoState();
  demoLookupId = '90001';
  demoEditOpen = false;
  if (!silent) notify('ล้างแคชโหมดทดสอบเรียบร้อยแล้ว กลับสู่ค่าเริ่มต้นทั้ง 8 กลุ่มแล้ว');
}

function getDemoGroupPages(d, gid) {
  if (d.group.groupId === gid && (d.group.pages[0] || d.group.pages[1])) {
    return [
      d.group.pages[0] || demoWorksheetImgUrl(gid, 1),
      d.group.pages[1] || demoWorksheetImgUrl(gid, 2)
    ];
  }
  return [demoWorksheetImgUrl(gid, 1), demoWorksheetImgUrl(gid, 2)];
}

/**
 * Compute live 8-team board state by merging seeded classroom reviews with
 * any live multi-group votes cast by the evaluator in this browser session.
 */
function computeDemoBoard(d) {
  const myGid = d.group.groupId || 'G01';
  const userVotes = d.group.votes || {};
  const userVoteKeys = Object.keys(userVotes);

  const groups = ML_DEMO_GROUPS_SEED.map(seed => {
    const isMine = seed.groupId === myGid;
    const myVote = !isMine ? (userVotes[seed.groupId] || null) : null;
    const reviews = seed.seedReviews.map(r => ({ ...r, isUserVote: false }));
    if (myVote) {
      reviews.unshift({
        fromGroupId: myGid,
        stars: myVote.stars,
        comment: myVote.comment,
        receipt: myVote.receipt,
        isUserVote: true
      });
    }
    const receivedStarsTotal = reviews.reduce((sum, r) => sum + Number(r.stars || 0), 0);
    const pages = getDemoGroupPages(d, seed.groupId);
    const hasCustomUpload = isMine && Boolean(d.group.pages[0] || d.group.pages[1]);
    return {
      ...seed,
      isMine,
      myVote,
      reviews,
      receivedReviewsCount: reviews.length,
      receivedStarsTotal,
      givenReviewsCount: isMine ? userVoteKeys.length : 5,
      pages,
      hasPage1: Boolean(pages[0]),
      hasPage2: Boolean(pages[1]),
      hasCustomUpload,
      uploadStatus: 'FINALIZED'
    };
  });

  const maxStars = Math.max(0, ...groups.map(g => g.receivedStarsTotal));
  const sortedStars = [...new Set(groups.map(g => g.receivedStarsTotal))].sort((a, b) => b - a);
  const runnerStars = sortedStars[1] ?? -1;
  const topGroupIds = maxStars > 0 ? groups.filter(g => g.receivedStarsTotal === maxStars).map(g => g.groupId) : [];
  const isTie = topGroupIds.length > 1;
  const manualPresenter = d.board.presenterGroupId && groups.some(g => g.groupId === d.board.presenterGroupId)
    ? d.board.presenterGroupId
    : null;
  const effectivePresenterGroupId = manualPresenter || (topGroupIds.length === 1 ? topGroupIds[0] : null);
  const totalReviewsSubmitted = groups.reduce((s, g) => s + g.receivedReviewsCount, 0);

  groups.forEach(g => {
    g.isTop = maxStars > 0 && g.receivedStarsTotal === maxStars;
    g.isRunner = !g.isTop && runnerStars > 0 && g.receivedStarsTotal === runnerStars;
    g.isPresenter = effectivePresenterGroupId === g.groupId;
    g.starRatio = maxStars > 0 ? g.receivedStarsTotal / maxStars : 0;
  });

  return {
    groups,
    maxStars,
    topGroupIds,
    isTie,
    manualPresenter,
    effectivePresenterGroupId,
    totalReviewsSubmitted,
    userVotedCount: userVoteKeys.length,
    peerTotalCount: groups.length - 1
  };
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
  if (changed && (['menu', 'report', 'vote', 'lesson'].includes(kind) || demoState[kind]?.timedOut)) {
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
  const hasVote = Boolean(d.group.reviewReceipt || Object.keys(d.group.votes || {}).length > 0);
  const s2 = Boolean(d.group.finalized && hasVote);
  const s3 = Boolean(d.post.receipt);
  const doneCount = [s1, s2, s3].filter(Boolean).length;
  return { s1, s2, s3, hasVote, doneCount };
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

function demoImgTag(src, alt, gid, pg, extraAttrs = '') {
  const fallback = demoWorksheetSvgDataUrl(gid, pg);
  return `<img src="${esc(src)}" alt="${esc(alt)}" onerror="if(!this.dataset.fb){this.dataset.fb='1';this.src='${fallback}';}" ${extraAttrs}>`;
}

function renderDemoTopStrip(d, board) {
  const prog = demoProgressSummary(d);
  const hasAnyReport = prog.s1 || prog.s2 || prog.s3 || prog.hasVote;
  return `
    <div class="demo-bar">
      <div class="demo-bar-info">
        <span class="pill test">DEMO · ห้องทดสอบสำหรับกรรมการ</span>
        <span>จำลองห้องเรียนจริง 8 กลุ่มด้วยใบงาน A จริง · <strong>LocalStorage เท่านั้น ไม่เข้าฐานข้อมูลจริง</strong> · โหวตเพิ่มแล้ว ${board.userVotedCount}/${board.peerTotalCount} กลุ่ม</span>
      </div>
      <div class="actions">
        ${hasAnyReport ? `<button class="button lime" data-demo-nav="report" style="min-height:36px">${icon('eye')} ดูผลสอบจำลอง</button>` : ''}
        <button class="button" data-demo-action="resetDemo" style="min-height:36px">${icon('refresh')} ล้างแคช / เริ่มใหม่</button>
        <button class="button" data-action="exitDemo" style="min-height:36px">${icon('close')} ออกจากโหมดทดสอบ</button>
      </div>
    </div>

    <nav class="demo-mode-tabs" aria-label="สลับมุมมองห้องทดสอบกรรมการ">
      <button type="button" class="subtab demo-mode-tab ${d.subView === 'menu' ? 'active' : ''}" data-demo-mode="menu">
        🏆 กระดาน 8 ทีม & ดาวออร่าสด
        <span class="subtab-now-tag">👑 ${esc(board.topGroupIds[0] || 'G01')} (${board.maxStars}★)</span>
      </button>
      <button type="button" class="subtab demo-mode-tab ${d.subView === 'vote' ? 'active' : ''}" data-demo-mode="vote">
        ⭐ โหวตดาวหลายกลุ่ม (ใบงานจริง 2 หน้า)
        ${board.userVotedCount ? `<span class="subtab-now-tag">โหวตแล้ว ${board.userVotedCount}</span>` : ''}
      </button>
      <button type="button" class="subtab demo-mode-tab ${d.subView === 'group' ? 'active' : ''}" data-demo-mode="group">
        ${icon('users')} มุมมองนักเรียน: งานกลุ่ม 4 ขั้น
      </button>
      <button type="button" class="subtab demo-mode-tab ${d.subView === 'lesson' ? 'active' : ''}" data-demo-mode="lesson">
        📖 แผนการสอน 5E+POE & ภาพกิจกรรม
      </button>
    </nav>
  `;
}

function renderDemoOverlays(d, board) {
  const darkProj = mlIsDark();
  let splitHtml = '';
  if (d.board.splitOpen) {
    const sel = board.groups.find(g => g.groupId === d.board.splitGroupId) || board.groups[0];
    const scale = Math.max(1, Math.min(2.5, Number(d.board.splitScale) || 1));
    const maskOn = Boolean(d.board.maskHeader);
    splitHtml = `
      <div class="ws-fullscreen-overlay" id="demoSplitOverlay">
        <div class="ws-fs-bar">
          <div class="ws-fs-title">
            <span class="pill ${sel.isTop ? 'warn' : 'open'}" style="font-size:0.95rem;padding:6px 14px">${sel.isTop ? '👑 ' : ''}กลุ่ม ${esc(sel.groupId)} · ${esc(sel.stickCode)}</span>
            ${renderYellowStarsBadge(sel.receivedStarsTotal)}
            <div class="ws-fs-switcher">
              ${board.groups.map(g => `
                <button type="button" class="ws-switch-chip ${sel.groupId === g.groupId ? 'active' : ''} ${g.isTop ? 'aura-chip' : ''}" data-demo-split-switch="${esc(g.groupId)}">
                  ${g.isTop ? '👑' : ''}${esc(g.groupId)} <span class="ystar-chip-stars">★</span>(${g.receivedStarsTotal})
                </button>
              `).join('')}
            </div>
          </div>
          <div class="ws-fs-actions">
            <div class="zoom-toolbar" style="margin-bottom:0">
              <button type="button" class="button" data-demo-split-step="-0.25" style="min-height:34px;padding:4px 10px">−</button>
              ${[1, 1.5, 2, 2.5].map(sc => `<button type="button" class="button ${Math.abs(scale - sc) < 0.05 ? 'primary' : 'ghost'}" data-demo-split-scale="${sc}" style="min-height:34px;padding:4px 9px;font-size:0.8rem">${Math.round(sc * 100)}%</button>`).join('')}
              <button type="button" class="button" data-demo-split-step="0.25" style="min-height:34px;padding:4px 10px">+</button>
            </div>
            <button type="button" class="button ${maskOn ? 'lime' : 'ghost'}" data-demo-action="toggleDemoMask" style="min-height:36px">${maskOn ? 'ปิดแถบชื่อ: เปิด' : 'ปิดแถบชื่อ: ปิด'}</button>
            <button type="button" class="button ghost" data-action="toggleTheme" style="min-height:36px">${icon(darkProj ? 'sun' : 'moon')}</button>
            <button type="button" class="button primary" data-demo-action="closeDemoSplit" style="min-height:36px">${icon('close')} ปิดเต็มจอ (Esc)</button>
          </div>
        </div>
        <div class="demo-split-caption">
          <strong>แนวคำตอบกลุ่ม ${esc(sel.groupId)}:</strong> ${esc(sel.summary)} · <span class="muted">${maskOn ? 'แถบปิดบังข้อมูลส่วนบุคคลบนหัวใบงานเปิดอยู่ (กด "ปิดแถบชื่อ: เปิด" ด้านบนเพื่อลองเปรียบเทียบ)' : 'กำลังแสดงส่วนหัวใบงานจำลอง (ปลอดข้อมูลส่วนบุคคลจริง)'}</span>
        </div>
        <div class="ws-split-stage">
          ${[1, 2].map(pg => {
            const imgUrl = sel.pages[pg - 1];
            const showMask = maskOn && pg === 1;
            return `
              <section class="ws-split-pane">
                <div class="ws-pane-head">
                  <strong>ใบงาน A · หน้า ${pg} (${pg === 1 ? 'ด้านซ้าย · แผนภาพแรงและคำนวณ' : 'ด้านขวา · ทดลอง อธิบาย ประยุกต์ และแก้ปากกาแดง'})</strong>
                  <button type="button" class="button" data-demo-zoom-group="${esc(sel.groupId)}" data-demo-zoom-page="${pg}" style="min-height:32px;padding:4px 10px;font-size:0.8rem">🔍 ซูมเฉพาะหน้า ${pg}</button>
                </div>
                <div class="ws-pane-body ${scale > 1.01 ? 'is-zoomed' : ''}">
                  ${scale > 1.01
                    ? `<div class="ws-pane-zoom-canvas" style="width:${Math.round(scale * 100)}%;position:relative">${demoImgTag(imgUrl, `ใบงาน A กลุ่ม ${sel.groupId} หน้า ${pg}`, sel.groupId, pg, `data-demo-zoom-group="${esc(sel.groupId)}" data-demo-zoom-page="${pg}" title="แตะเพื่อซูมเฉพาะหน้านี้"`)}${showMask ? '<div class="privacy-mask-bar demo-ws-mask">ปิดบังส่วนชื่อและเลขที่สมาชิกกลุ่มบนหัวใบงาน</div>' : ''}</div>`
                    : `<div class="ws-pane-img-wrap">${demoImgTag(imgUrl, `ใบงาน A กลุ่ม ${sel.groupId} หน้า ${pg}`, sel.groupId, pg, `data-demo-zoom-group="${esc(sel.groupId)}" data-demo-zoom-page="${pg}" title="แตะเพื่อซูมเฉพาะหน้านี้"`)}${showMask ? '<div class="privacy-mask-bar demo-ws-mask">ปิดบังส่วนชื่อและเลขที่สมาชิกกลุ่มบนหัวใบงาน</div>' : ''}</div>`}
                </div>
              </section>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  let zoomHtml = '';
  if (d.board.zoom) {
    const z = d.board.zoom;
    const zScale = Math.max(1, Math.min(2.5, Number(z.scale) || 1));
    zoomHtml = `
      <div class="ws-zoom-overlay" id="demoZoomOverlay">
        <div class="ws-zoom-bar">
          <strong class="ws-zoom-title">${esc(z.title)}</strong>
          <div class="zoom-toolbar">
            <button type="button" class="button ghost" data-demo-zoom-step="-0.25" style="min-height:36px">−</button>
            ${[1, 1.5, 2, 2.5].map(sc => `<button type="button" class="button ${Math.abs(zScale - sc) < 0.05 ? 'primary' : 'ghost'}" data-demo-zoom-scale="${sc}" style="min-height:36px">${Math.round(sc * 100)}%</button>`).join('')}
            <button type="button" class="button ghost" data-demo-zoom-step="0.25" style="min-height:36px">+</button>
            ${z.canMask ? `<button type="button" class="button ${z.maskHeader ? 'lime' : 'ghost'}" data-demo-action="toggleDemoMask" style="min-height:36px">${z.maskHeader ? 'ปิดแถบชื่อ: เปิด' : 'ปิดแถบชื่อ: ปิด'}</button>` : ''}
            <button type="button" class="button lime" data-demo-action="closeDemoZoom" style="min-height:36px">${icon('close')} ปิดซูม (Esc)</button>
          </div>
        </div>
        <div class="ws-zoom-stage">
          <div class="ws-zoom-canvas" style="width:${Math.round(zScale * 100)}%">
            <img src="${esc(z.src)}" alt="${esc(z.title)}">
            ${z.maskHeader ? '<div class="privacy-mask-bar demo-ws-mask">ปิดบังส่วนชื่อและเลขที่สมาชิกกลุ่มบนหัวใบงาน</div>' : ''}
          </div>
        </div>
      </div>
    `;
  }
  return splitHtml + zoomHtml;
}

function renderDemoView() {
  if (!demoState) loadDemoState();
  syncDemoQuizzes();
  const d = demoState;
  const board = computeDemoBoard(d);
  const top = renderDemoTopStrip(d, board);
  let body = '';

  if (d.subView === 'vote') body = renderDemoVoteView(d, board);
  else if (d.subView === 'lesson') body = renderDemoLessonGuide(d, board);
  else if (d.subView === 'identify') body = renderDemoIdentify(d);
  else if (d.subView === 'pre') body = renderDemoPre(d);
  else if (d.subView === 'group') body = renderDemoGroup(d, board);
  else if (d.subView === 'post') body = renderDemoPost(d);
  else if (d.subView === 'report') body = renderDemoReport(d, board);
  else body = renderDemoMenu(d, board);

  const overlays = renderDemoOverlays(d, board);
  document.body.classList.toggle('ws-fs-open', Boolean(d.board.splitOpen || d.board.zoom));
  return `${top}${body}${overlays}${footerHtml()}`;
}

/**
 * Default /#demo landing screen:
 * IMMEDIATELY presents the Live 8-Team Golden Aura Board + 2-page Real Worksheet A Preview,
 * followed by the 3 Student Activity Menus (#demoPrimaryMenus) for full 1-period simulation.
 */
function renderDemoMenu(d, board) {
  const prog = demoProgressSummary(d);
  const id = d.identity;
  const sel = board.groups.find(g => g.groupId === d.board.selectedGroupId) || board.groups[0];
  const maskOn = Boolean(d.board.maskHeader);

  return `
    <section class="panel presenter-panel demo-live-board-panel" id="demoAuraBoardPanel">
      <div class="panel-header">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px">
            <span class="pill open">มุมมองครู & จอฉาย · ขั้นที่ 3 อธิบายและลงข้อสรุป</span>
            <span class="pill test">ใบงาน A จริง 2 หน้าครบ 8/8 กลุ่ม</span>
          </div>
          <h2>🏆 กระดานงานกลุ่มทั้ง 8 ทีม & ดาวออร่าสด (จำลองห้องเรียนจริง)</h2>
          <p>ทุกกลุ่มอัปโหลดใบงาน A จริง 2 หน้าที่มีเฉลยแตกต่างกัน · <strong>กลุ่มที่ได้ดาวเยอะที่สุดจะเปล่งแสงออร่าสีทองสว่างที่สุด 👑</strong> · ลองกดโหวตดาวให้ <strong>G03 (+3 ดาว)</strong> เพื่อดูแสงออร่าสลับกลุ่มแบบสดได้ทันที!</p>
        </div>
        <div class="actions">
          <button type="button" class="button primary" data-demo-nav="vote">⭐ ทดลองโหวตดาวหลายกลุ่ม</button>
          <button type="button" class="button ${maskOn ? 'lime' : ''}" data-demo-action="toggleDemoMask">${maskOn ? 'ปิดแถบชื่อหัวกระดาษ: เปิด' : 'ปิดแถบชื่อหัวกระดาษ: ปิด'}</button>
          ${board.isTie ? `<button type="button" class="button" data-demo-action="pickRandomDemoTop">🎲 สุ่มตัวแทนจากกลุ่มดาวสูงสุด</button>` : ''}
          ${board.effectivePresenterGroupId ? `<button type="button" class="button" data-demo-open-split="${esc(board.effectivePresenterGroupId)}">${icon('screen')} ฉาย 2 หน้าเต็มจอ (${esc(board.effectivePresenterGroupId)})</button>` : ''}
        </div>
      </div>

      <div class="panel-body">
        <div class="inline-notice aura-banner" style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
          <div>
            ${board.manualPresenter
              ? `<strong>👑 ตัวแทนพรีเซนต์ที่เลือกไว้: กลุ่ม ${esc(board.manualPresenter)}</strong> (กลุ่มดาวออร่าสูงสุดตอนนี้ ${renderYellowStarsBadge(board.maxStars, true)}: ${esc(board.topGroupIds.join(', '))})`
              : board.isTie
                ? `<strong>👑 ดาวออร่าสูงสุด ${renderYellowStarsBadge(board.maxStars, true)} เสมอกัน ${board.topGroupIds.length} กลุ่ม (${esc(board.topGroupIds.join(', '))})!</strong> — การ์ดเปล่งแสงออร่าสีทองพร้อมกัน กด “สุ่มตัวแทน” หรือเลือกฉายได้ทันที`
                : `<strong>👑 กลุ่มดาวออร่าสูงสุดตอนนี้: กลุ่ม ${esc(board.topGroupIds[0])} ${renderYellowStarsBadge(board.maxStars)}</strong> — สว่างที่สุดบนกระดานและได้รับเลือกเป็นตัวแทนนำเสนอหน้าชั้นเรียน!`}
          </div>
          <span class="muted" style="font-size:0.8rem;font-weight:700">ส่งภาพครบ 8/8 กลุ่ม · รีวิวรวม ${board.totalReviewsSubmitted} รายการ</span>
        </div>

        <div class="team-board-grid" id="demoTeamBoardGrid">
          ${board.groups.map(g => {
            const glowStyle = !g.isTop && g.starRatio >= 0.78
              ? `style="--runner-glow:${((g.starRatio - 0.5) * 0.45).toFixed(2)}"`
              : '';
            return `
              <article class="team-card ${g.isTop ? 'aura-leader' : (g.isRunner ? 'demo-runner-glow' : '')} ${g.isPresenter ? 'is-chosen' : ''} ${sel.groupId === g.groupId ? 'is-selected' : ''} has-work" data-demo-team-card="${esc(g.groupId)}" ${glowStyle}>
                ${g.isTop ? `<div class="aura-crown-ribbon">👑 ดาวสูงสุดตอนนี้!</div>` : (g.isRunner ? `<div class="demo-runner-tag">✨ รองอันดับ 1 · ลองโหวตแซงได้!</div>` : '')}
                <div class="team-card-head">
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                    <strong class="team-card-id">${esc(g.groupId)}</strong>
                    ${g.isPresenter ? `<span class="pill open">⭐ พรีเซนต์</span>` : ''}
                    ${g.isMine ? `<span class="pill test">กลุ่มของคุณ</span>` : ''}
                  </div>
                  <small class="muted" style="font-weight:700;white-space:nowrap;flex-shrink:0">${esc(g.stickCode)}</small>
                </div>
                <div class="team-star-row">${renderYellowStarsBadge(g.receivedStarsTotal)}</div>
                <div class="team-card-meta">
                  <span class="demo-physics-chip">จุดหมุน ${g.pivotCm} cm → คำนวณ ${esc(g.calcCm)} cm</span>
                  <small class="muted" style="font-size:0.74rem;line-height:1.4">${esc(g.badge)}</small>
                  <div class="team-page-chips">
                    <span class="page-chip ok">หน้า 1 ✓</span>
                    <span class="page-chip ok">หน้า 2 ✓</span>
                  </div>
                </div>
                <div class="team-card-stats">
                  <span>ได้รับ <strong>${g.receivedReviewsCount}</strong> รีวิว</span>
                  <span class="${g.myVote ? 'vote-done-tag' : 'muted'}">${g.isMine ? 'กลุ่มเรา' : (g.myVote ? `โหวตแล้ว ${'★'.repeat(g.myVote.stars)}` : 'ยังไม่โหวต')}</span>
                </div>
                <div class="team-card-actions">
                  <button type="button" class="button primary team-split-btn" data-demo-open-split="${esc(g.groupId)}">${icon('screen')} แสดง 2 ใบงานเต็มจอ</button>
                  <button type="button" class="button ${sel.groupId === g.groupId ? 'active' : ''} team-preview-btn" data-demo-select-board="${esc(g.groupId)}">${icon('eye')} ${sel.groupId === g.groupId ? 'กำลังดู 2 หน้าด้านล่าง' : 'ดูใบงาน 2 หน้า & รีวิว'}</button>
                  <button type="button" class="tiny team-pres-btn" data-demo-set-presenter="${esc(g.groupId)}">${g.isPresenter ? '✓ เลือกพรีเซนต์แล้ว' : '⭐ ตั้งพรีเซนต์'}</button>
                </div>
              </article>
            `;
          }).join('')}
        </div>

        <div class="demo-selected-stage" id="demoSelectedPreview">
          <div class="proj-selected-head" style="margin-top:20px">
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
              <h2 class="proj-accent-title" style="margin:0">ผลงานใบงาน A จริง · กลุ่ม ${esc(sel.groupId)} ${sel.isTop ? '👑' : ''}</h2>
              ${renderYellowStarsBadge(sel.receivedStarsTotal)}
              <span class="pill test">${esc(sel.badge)}</span>
            </div>
            <div class="actions">
              ${!sel.isMine ? `<button type="button" class="button lime" data-demo-nav="vote">⭐ โหวตดาวให้กลุ่ม ${esc(sel.groupId)} / กลุ่มอื่น</button>` : ''}
              <button type="button" class="button primary" data-demo-open-split="${esc(sel.groupId)}">${icon('screen')} ขยาย 2 ใบงานเต็มจอ (ซ้าย–ขวา)</button>
            </div>
          </div>
          <p class="muted" style="font-size:0.86rem;margin:6px 0 12px">
            <strong>สรุปเฉลยกลุ่ม ${esc(sel.groupId)}:</strong> ${esc(sel.summary)} · แตะที่ภาพเพื่อซูมอ่านลายมือและสมการได้ถึง 250%
          </p>

          <div class="projection-group-grid">
            ${[1, 2].map(pg => `
              <div class="upload-slot proj-group-slot">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                  <strong class="proj-group-slot-title">ใบงาน A · หน้า ${pg} (${pg === 1 ? 'ตารางข้อมูล · FBD · สมการ' : 'ทดลอง · อธิบาย · ข้อ 5–6 ปากกาแดง'})</strong>
                  <button type="button" class="tiny" data-demo-zoom-group="${esc(sel.groupId)}" data-demo-zoom-page="${pg}">🔍 ซูมหน้า ${pg}</button>
                </div>
                <div class="upload-preview-wrap proj-group-preview demo-ws-preview-wrap">
                  ${demoImgTag(sel.pages[pg - 1], `ใบงาน A จริง กลุ่ม ${sel.groupId} หน้า ${pg}`, sel.groupId, pg, `data-demo-zoom-group="${esc(sel.groupId)}" data-demo-zoom-page="${pg}" title="แตะเพื่อขยายดูความชัด"`)}
                  ${maskOn && pg === 1 ? '<div class="privacy-mask-bar demo-ws-mask">ปิดบังส่วนชื่อและเลขที่สมาชิกกลุ่มบนหัวใบงาน</div>' : ''}
                </div>
              </div>
            `).join('')}
          </div>

          <div class="demo-reviews-strip">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
              <strong>💬 ข้อเสนอแนะทางฟิสิกส์ที่กลุ่ม ${esc(sel.groupId)} ได้รับ (${sel.receivedReviewsCount} รีวิว · รวม ${sel.receivedStarsTotal} ดาวเหลือง)</strong>
              <button type="button" class="tiny" data-demo-nav="vote">ดูทุกกลุ่มและลองโหวตเพิ่ม →</button>
            </div>
            <div class="demo-review-pills">
              ${sel.reviews.slice(0, 4).map(r => `
                <div class="demo-review-item ${r.isUserVote ? 'is-user-vote' : ''}">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                    <strong>จาก ${esc(r.fromGroupId)}${r.isUserVote ? ' (โหวตของคุณ!)' : ''}</strong>
                    <span class="ystar-inline">${'★'.repeat(r.stars)}${'☆'.repeat(3 - r.stars)}</span>
                  </div>
                  <p>${esc(r.comment)}</p>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </div>
    </section>

    <div class="demo-callout-strip">
      <div>
        <strong>📖 เชื่อมโยงกับแผนการจัดการเรียนรู้ 5E + POE (60 นาที · ไม้เมตรจริง + ฐานรองกล่องลวดเย็บกระดาษ)</strong>
        <p class="muted" style="font-size:0.84rem;margin:3px 0 0">ชมภาพชุดอุปกรณ์จริง กติกาเส้นขีดกึ่งกลางสัน แผนภาพ FBD 3 โมเมนต์ และทดลองกดเฉลยประแจ 10 cm vs 20 cm ได้ในแท็บแผนการสอน</p>
      </div>
      <button type="button" class="button" data-demo-nav="lesson">📖 เปิดดูภาพกิจกรรม & แผนการสอน ${icon('arrow')}</button>
    </div>

    <div class="section-divider" style="margin-top:24px">
      <span>🎯 ทดลองระบบมุมมองนักเรียนครบ 1 คาบ (3 กิจกรรมหลัก · เหมือนหน้าจอมือถือนักเรียนจริง)</span>
      <span>ความคืบหน้า ${prog.doneCount}/3 กิจกรรม</span>
    </div>

    ${id.confirmed ? `
      <div class="inline-notice" style="margin-bottom:16px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <span>ผู้เรียนจำลองปัจจุบัน: <strong>${esc(id.displayFirst)} ${esc(id.displayLast)}</strong> (เลขที่ ${id.displayNo} · รหัส ${esc(id.studentId)} · ห้องทดสอบ)</span>
        <button class="tiny" data-demo-nav="identify" style="font-size:12px">แก้ไข / ทดลองหน้ายืนยันตัวตน</button>
      </div>
    ` : `
      <div class="inline-notice" style="margin-bottom:16px">
        <strong>ทดลองบทบาทนักเรียน:</strong> แตะ <strong>1. Precheck + Predict</strong> (ใช้รหัส 5 หลักจำลอง <code>90001</code>) → <strong>2. งานกลุ่ม</strong> (อัปโหลดใบงาน A 2 หน้า & โหวตหลายกลุ่ม) → <strong>3. Postcheck + Exit Ticket</strong> เพื่อดูตารางเปรียบเทียบก่อน–หลัง (00/01/10/11)
      </div>
    `}

    <div class="menu-grid" id="demoPrimaryMenus">
      <button class="menu-card open" data-demo-menu="pre">
        <div class="menu-card-head">
          <span class="menu-icon">${icon('book')}</span>
          <span class="pill ${prog.s1 ? 'done' : 'open'}">${prog.s1 ? 'ส่งแล้ว · ดูผลได้' : 'ขั้นที่ 1 · เปิดทดลอง'}</span>
        </div>
        <h2>1. Precheck + Predict</h2>
        <p>ก่อนเรียน 3 ข้อและทายข้อ 4 พร้อมเหตุผล มีเวลา ${mlLessonTime('PRE_OPEN')} เมื่อเปิดโจทย์ พร้อมแบบจำลองคานโต้ตอบหลังส่ง</p>
        <span class="menu-cta">${prog.s1 ? 'ดูใบยืนยันและผลสอบจำลอง' : 'เริ่มทำ Precheck + Predict'} ${icon('arrow')}</span>
      </button>

      <button class="menu-card open" data-demo-menu="group">
        <div class="menu-card-head">
          <span class="menu-icon">${icon('users')}</span>
          <span class="pill ${prog.s2 ? 'done' : 'open'}">${prog.s2 ? 'ครบทุกขั้นแล้ว' : 'ขั้นที่ 2 · เปิดทดลอง'}</span>
        </div>
        <h2>2. งานกลุ่ม (ใบงาน A จริง 2 หน้า)</h2>
        <p>ลงทะเบียนกลุ่ม ${mlLessonTime('GROUP_REGISTER')} ส่งภาพใบงาน A จริง 2 หน้า ${mlLessonTime('GROUP_UPLOAD')} โหวตดาวพร้อมกันทั้ง 8 กลุ่ม ${mlLessonTime('PEER_REVIEW')}</p>
        <span class="menu-cta">${prog.s2 ? 'ดูหลักฐานงานกลุ่มและการประเมิน' : 'เข้าทดลองงานกลุ่ม'} ${icon('arrow')}</span>
      </button>

      <button class="menu-card open" data-demo-menu="post">
        <div class="menu-card-head">
          <span class="menu-icon">${icon('check')}</span>
          <span class="pill ${prog.s3 ? 'done' : 'open'}">${prog.s3 ? 'ส่งแล้ว · ดูผลรวมได้' : 'ขั้นที่ 3 · เปิดทดลอง'}</span>
        </div>
        <h2>3. Postcheck + Exit Ticket</h2>
        <p>หลังเรียน 4 ข้อและสะท้อนการเรียนรู้ 2 ข้อ มีเวลา ${mlLessonTime('POST_OPEN')} พร้อมสรุปตารางจับคู่ก่อน–หลังทันที</p>
        <span class="menu-cta">${prog.s3 ? 'ดูผลสอบและเปรียบเทียบก่อน–หลัง' : 'เริ่มทำ Postcheck + Exit Ticket'} ${icon('arrow')}</span>
      </button>
    </div>

    <div class="inline-notice" style="margin-top:16px;font-size:13px">
      <strong>ใบงาน B บนกระดาษ · ${mlLessonTime('B_PRACTICE')}</strong> เริ่มข้อ 1 ด้วยเลขที่ของตนเอง (โจทย์แปรผันตามเลขที่ n เพื่อป้องกันการลอก) ปรึกษาเพื่อนได้ ทำให้ครบ 3 ข้อแล้วส่งคาบหน้า
    </div>

    ${(prog.s1 || prog.s2 || prog.s3 || prog.hasVote) ? `
      <div class="btn-row" style="justify-content:center;margin-top:20px">
        <button class="button primary" data-demo-nav="report">${icon('eye')} เปิดหน้ารายงานผลทดสอบจำลองฉบับเต็ม (Pre ↔ Post + งานกลุ่ม)</button>
      </div>
    ` : ''}
  `;
}

/**
 * Shared All-Groups Multi-Group Peer Voting Gallery (used both in top tab "⭐ โหวตดาวหลายกลุ่ม"
 * and in Group Step 2.3 "ประเมินกลุ่มเพื่อน").
 */
function renderDemoPeerGalleryContent(d, board, isStandalone = false) {
  const myGid = d.group.groupId || 'G01';
  const primaryTarget = myGid === 'G02' ? 'G03' : 'G02';
  d.group.peerTargetId = primaryTarget;

  return `
    <div class="peer-gallery-head">
      <div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px">
          <span class="pill open">มุมมองนักเรียน · โหวตดาวพร้อมกันทั้ง 8 กลุ่ม</span>
          <span class="pill test">กลุ่มของคุณ: ${esc(myGid)} (โหวตกลุ่มอื่นได้ ${board.peerTotalCount} กลุ่ม)</span>
        </div>
        <h1>ประเมินผลงานใบงาน A ทุกกลุ่ม & โหวตดาวสด</h1>
        <p>ตรวจใบงาน A จริงทั้ง <strong>2 หน้า</strong> ของเพื่อนหลาย ๆ กลุ่มพร้อมกันในหน้าเดียว กดให้ <strong>1–3 ดาว + เหตุผลทางฟิสิกส์</strong> แล้วสังเกตแถบผู้นำด้านล่างอัปเดตและย้ายแสงออร่าสีทองทันที!</p>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <span class="pill ${board.userVotedCount === board.peerTotalCount ? 'done' : 'open'}">คุณโหวตแล้ว ${board.userVotedCount} / ${board.peerTotalCount} กลุ่ม</span>
        <button type="button" class="button primary" data-demo-nav="menu">🏆 ดูกระดานดาวออร่าสด</button>
      </div>
    </div>

    <div class="demo-live-leader-strip ${board.isTie ? 'is-tie' : ''}">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <span class="aura-crown-ribbon">👑 ผู้นำดาวออร่าสด</span>
        <strong>${board.isTie ? `เสมอกัน: ${esc(board.topGroupIds.join(' & '))}` : `กลุ่ม ${esc(board.topGroupIds[0])}`}</strong>
        ${renderYellowStarsBadge(board.maxStars, true)}
      </div>
      <div class="demo-mini-ranks">
        ${board.groups.map(g => `
          <button type="button" class="ws-switch-chip ${g.isTop ? 'aura-chip' : ''}" data-demo-open-split="${esc(g.groupId)}" title="คลิกเพื่อดูใบงาน 2 หน้าเต็มจอของกลุ่ม ${esc(g.groupId)}">
            ${g.isTop ? '👑' : ''}${esc(g.groupId)} ★${g.receivedStarsTotal}
          </button>
        `).join('')}
      </div>
    </div>

    <div class="inline-notice" style="margin-bottom:14px;font-size:0.84rem">
      <strong>💡 ลองทดสอบการแซงอันดับดาวสด:</strong> ตอนนี้ <strong>G01</strong> นำอยู่ที่ <strong>18 ดาว</strong> และ <strong>G03</strong> ตามอยู่ที่ <strong>16 ดาว</strong> — ลองกดให้ <strong>3 ดาวแก่กลุ่ม G03</strong> ด้านล่าง เพื่อดู G03 พุ่งขึ้น <strong>19 ดาว</strong> และแย่งแสงออร่าสีทอง + มงกุฎ 👑 ไปครองทันที! (หรือให้ 2 ดาวเพื่อดูสถานะเสมอกัน)
    </div>

    <div class="peer-gallery-grid" id="demoPeerGalleryGrid">
      ${board.groups.map(g => {
        const gid = g.groupId;
        const isPrimary = gid === primaryTarget;
        const draft = (d.group.voteDrafts || {})[gid] || { stars: 0, comment: '' };
        const showInline = !d.group.collapsedThumbs?.[gid];
        const statusPill = g.isMine
          ? '<span class="pill open">กลุ่มของคุณ</span>'
          : g.myVote
            ? `<span class="pill done">✓ โหวตแล้ว ${'★'.repeat(g.myVote.stars)}</span>`
            : '<span class="pill open">ส่งครบ 2 หน้า</span>';
        return `
          <article class="peer-gallery-card ${g.isMine ? 'is-mine' : ''} ${g.myVote ? 'is-voted' : ''} ${g.isTop ? 'demo-gallery-leader' : ''}" data-demo-gallery-card="${esc(gid)}">
            <div class="peer-gallery-card-head">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <strong>กลุ่ม ${esc(gid)}</strong>
                ${g.isTop ? '<span class="pill warn">👑 ดาวสูงสุด</span>' : ''}
                ${isPrimary && !g.isMine ? '<span class="pill test">คู่หลัก</span>' : ''}
              </div>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                ${renderYellowStarsBadge(g.receivedStarsTotal, true)}
                ${statusPill}
              </div>
            </div>

            <div class="demo-gallery-summary">
              <span class="demo-physics-chip">จุดหมุน ${g.pivotCm} cm · ${g.massG} g → ${esc(g.calcCm)} cm</span>
              <span>${esc(g.badge)}</span>
            </div>

            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" class="button primary" data-demo-open-split="${esc(gid)}" style="min-height:38px;padding:6px 12px;font-size:0.82rem">${icon('screen')} ดู 2 ใบงานเต็มจอ & ซูม</button>
              <button type="button" class="button" data-demo-toggle-thumbs="${esc(gid)}" style="min-height:38px;padding:6px 10px;font-size:0.82rem">${icon('eye')} ${showInline ? 'ซ่อนภาพย่อ' : 'แสดงภาพย่อ 2 หน้า'}</button>
            </div>

            ${showInline ? `
              <div class="peer-gallery-inline-imgs">
                ${[1, 2].map(pg => `
                  <div class="peer-gallery-thumb">
                    <small class="muted">ใบงาน A · หน้า ${pg}</small>
                    ${demoImgTag(g.pages[pg - 1], `ผลงานกลุ่ม ${gid} หน้า ${pg}`, gid, pg, `data-demo-zoom-group="${esc(gid)}" data-demo-zoom-page="${pg}" title="แตะเพื่อขยายดูความชัด"`)}
                  </div>
                `).join('')}
              </div>
            ` : ''}

            ${g.isMine ? `
              <p class="muted" style="font-size:0.84rem;margin:2px 0">นี่คือกลุ่มของคุณ (${esc(myGid)}) — ระบบป้องกันไม่ให้โหวตให้กลุ่มตนเองเหมือนในห้องเรียนจริง · กดดู 2 ใบงานเต็มจอด้านบนได้</p>
            ` : g.myVote ? `
              <div class="receipt" style="margin:4px 0 0;padding:10px 12px;max-width:none;font-size:0.85rem">
                <strong>✓ ส่งดาวให้กลุ่ม ${esc(gid)} แล้ว</strong> · ${'★'.repeat(g.myVote.stars)}${'☆'.repeat(3 - g.myVote.stars)} (${g.myVote.stars} ดาว)<br>
                เหตุผล: ${esc(g.myVote.comment)}<br>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:6px;flex-wrap:wrap">
                  <small class="muted">รหัสอ้างอิง: ${esc(g.myVote.receipt)}</small>
                  <button type="button" class="tiny" data-demo-edit-vote="${esc(gid)}">ทดลองแก้ดาว/คอมเมนต์</button>
                </div>
              </div>
            ` : `
              <form class="gallery-vote-form" data-demo-vote-form="${esc(gid)}" ${isPrimary ? 'id="demoPeerReviewForm"' : ''}>
                <div class="gallery-star-row">
                  ${[1, 2, 3].map(st => `
                    <button type="button" class="gallery-star-btn ${draft.stars === st ? 'active' : ''}" data-demo-vote-group="${esc(gid)}" data-demo-vote-stars="${st}" ${isPrimary ? `data-demo-stars="${st}"` : ''}>
                      <span class="g-stars">${'★'.repeat(st)}</span>
                      <span>${st} ดาว</span>
                    </button>
                  `).join('')}
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                  <small class="muted">เหตุผลทางฟิสิกส์ให้กลุ่ม ${esc(gid)}</small>
                  <button type="button" class="tiny" data-demo-quick-comment="${esc(gid)}">เติมตัวอย่างเหตุผล</button>
                </div>
                <textarea class="field gallery-comment-input" data-demo-vote-comment="${esc(gid)}" ${isPrimary ? 'id="demoReviewComment"' : ''} rows="2" maxlength="300" placeholder="เช่น คำนวณโมเมนต์น้ำหนักไม้เมตรและวาด FBD ชัดเจน" required>${esc(draft.comment || '')}</textarea>
                <button type="submit" class="button primary" style="min-height:42px" ${isPrimary ? 'id="demoSubmitReviewBtn"' : ''}>${icon('send')} ส่งดาวให้กลุ่ม ${esc(gid)}</button>
              </form>
            `}
          </article>
        `;
      }).join('')}
    </div>

    ${isStandalone ? `
      <div class="btn-row" style="justify-content:center;margin-top:20px">
        <button type="button" class="button primary" data-demo-nav="menu">🏆 กลับดูกระดาน 8 ทีม & ดาวออร่าสด</button>
        <button type="button" class="button" data-demo-menu="group">ไปหน้างานกลุ่ม 4 ขั้นตอน (อัปโหลดภาพเอง)</button>
      </div>
    ` : ''}
  `;
}

function renderDemoVoteView(d, board) {
  return `<div class="card-box" style="max-width:1120px">${renderDemoPeerGalleryContent(d, board, true)}</div>`;
}

/**
 * Pedagogical Context + Real Classroom Activity Photos & Diagrams from Lesson Plan 5 (5E + POE)
 */
function renderDemoLessonGuide(d, board) {
  const revealed = Boolean(d.board.wrenchRevealed);
  return `
    <div class="card-box" style="max-width:1080px">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:14px">
        <div>
          <span class="pill open">บริบทนวัตกรรมและแผนการจัดการเรียนรู้ (5E + POE · 60 นาที)</span>
          <h1 style="margin-top:8px">Moment Lab Classroom · สมดุลต่อการหมุน (โมเมนต์ของแรง)</h1>
          <p class="muted" style="font-size:0.9rem;margin-top:4px">รายวิชา ฟิสิกส์ 2 (ว31202) ชั้นมัธยมศึกษาปีที่ 4 · พัฒนาโดย <strong>นายสาธิต ศิริวัชน์</strong> โรงเรียนห้องสอนศึกษา ในพระอุปถัมภ์ฯ สพม.แม่ฮ่องสอน</p>
        </div>
        <button type="button" class="button primary" data-demo-nav="menu">🏆 กลับกระดาน 8 ทีม & ดาวออร่าสด</button>
      </div>

      <div class="metrics" style="margin-top:12px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">
        <article class="metric"><div class="metric-top">รูปแบบการสอน</div><div class="metric-number" style="font-size:1.35rem;margin-top:10px">5E + POE</div><p class="metric-note">ทำนาย → สังเกต → ทดลองไม้เมตรจริง → อธิบาย</p></article>
        <article class="metric"><div class="metric-top">เวลาเรียน 1 คาบ</div><div class="metric-number">60<span>นาที</span></div><p class="metric-note">8 กลุ่ม (3–4 คน) · 4 บทบาทชัดเจน</p></article>
        <article class="metric"><div class="metric-top">ผลใช้จริง ม.4/1</div><div class="metric-number">100<span>%</span></div><p class="metric-note">ส่งใบงาน A ครบ 8/8 กลุ่ม · เฉลี่ย 11.75/12</p></article>
        <article class="metric"><div class="metric-top">การคุ้มครองข้อมูล</div><div class="metric-number" style="font-size:1.35rem;margin-top:10px">PDPA</div><p class="metric-note">จอฉายปิดแถบชื่อหัวกระดาษ · ปลอด PII</p></article>
      </div>

      <div class="section-divider"><span>ลำดับการจัดการเรียนรู้ 60 นาที — เชื่อมโยงกิจกรรมจริงกับฟีเจอร์เว็บแอป</span></div>
      <div class="demo-timeline-grid">
        <div class="demo-step-card">
          <span class="pill open">ขั้นที่ 1 · 5 นาที</span>
          <h3>สร้างความสนใจ (Engage)</h3>
          <p>ผลักประตูใกล้–ไกลบานพับ → นักเรียนยืนยันรหัส 5 หลักทำ <strong>Precheck 3 ข้อ</strong> (สุ่มตัวเลขรายบุคคลป้องกันการลอก ไม่เฉลยระหว่างทำ)</p>
          <button type="button" class="tiny" data-demo-menu="pre">ทดลองขั้นที่ 1 →</button>
        </div>
        <div class="demo-step-card">
          <span class="pill open">ขั้นที่ 2 · 30 นาที</span>
          <h3>สำรวจและค้นหา (Explore + POE)</h3>
          <p><strong>Predict ข้อ 4</strong> → ตรวจด้วยแบบจำลองคาน & ไม้เมตรจริง → ทำ <strong>ใบงาน A กลุ่ม</strong> (จุดหมุนเยื้อง COM จากผลรวมเลขที่ ÷ 3 เอาเศษ · ฐานรองกล่องลวดเย็บกระดาษขีดเส้นกลางสัน)</p>
          <button type="button" class="tiny" data-demo-menu="group">ทดลองงานกลุ่ม →</button>
        </div>
        <div class="demo-step-card">
          <span class="pill open">ขั้นที่ 3 · 10 นาที</span>
          <h3>อธิบายและลงข้อสรุป (Explain)</h3>
          <p>ถ่ายภาพ <strong>ใบงาน A 2 หน้า</strong> ขึ้นระบบ → โหวต <strong>1–3 ดาว + เหตุผลทางฟิสิกส์</strong> คู่ใบประเมินกระดาษ 12 คะแนน → กลุ่มดาวสูงสุด 👑 ฉาย 2 หน้าเต็มจอแบบปิดบังชื่อ → แก้ด้วย <strong>ปากกาแดงไม่ลบของเดิม</strong></p>
          <button type="button" class="tiny" data-demo-nav="vote">ทดลองโหวตดาว 8 กลุ่ม →</button>
        </div>
        <div class="demo-step-card">
          <span class="pill open">ขั้นที่ 4–5 · 15 นาที</span>
          <h3>ขยายความรู้ & ประเมินผล</h3>
          <p>อภิปราย <strong>ประแจ 10 cm vs 20 cm</strong> → ฝึก <strong>ใบงาน B รายบุคคล</strong> (โจทย์แปรผันตามเลขที่ n) → ทำ <strong>Postcheck 4 ข้อ + Exit Ticket 2 ข้อ</strong> เทียบผลจับคู่ก่อน–หลัง (00/01/10/11)</p>
          <button type="button" class="tiny" data-demo-menu="post">ทดลอง Postcheck →</button>
        </div>
      </div>

      <div class="section-divider"><span>ภาพกิจกรรมและสื่อการทดลองจริงจากแผนการจัดการเรียนรู้ (แตะที่ภาพเพื่อขยาย)</span></div>
      <div class="demo-activity-grid">
        ${ML_DEMO_ACTIVITY_MEDIA.map(item => `
          <article class="demo-activity-card">
            <div class="demo-activity-head">
              <span class="pill test">${esc(item.stepTag)}</span>
              <h3>${esc(item.title)}</h3>
            </div>
            <div class="demo-activity-img-wrap">
              <img src="${esc(demoAssetUrl(item.file))}" alt="${esc(item.title)}" data-demo-zoom-activity="${esc(item.id)}" title="แตะเพื่อขยายดูภาพ">
            </div>
            <p class="demo-activity-caption">${esc(item.caption)}</p>
            <div style="margin-top:auto;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <button type="button" class="tiny" data-demo-zoom-activity="${esc(item.id)}">🔍 ขยายดูภาพ</button>
              <button type="button" class="button" ${item.jumpAction} style="min-height:36px;padding:6px 12px;font-size:0.8rem">${esc(item.jumpLabel)} ${icon('arrow')}</button>
            </div>
          </article>
        `).join('')}
      </div>

      <div class="section-divider"><span>ขั้นที่ 4 ขยายความรู้ (สื่อโต้ตอบจริงบนจอฉายครู) · ประแจด้ามสั้น 10 cm vs ด้ามยาว 20 cm</span></div>
      <div class="dist-card">
        <p style="font-size:0.88rem;margin-bottom:10px">ในคาบเรียนจริง ครูฉายแผนภาพนี้ขึ้นหน้าจอชวนนักเรียนอภิปรายว่าถ้าต้องการโมเมนต์เท่าเดิม (4.0 N·m) เมื่อเพิ่มความยาวด้ามประแจเป็น 2 เท่า จะต้องออกแรงกี่นิวตัน — กรรมการสามารถกดปุ่มด้านล่างเพื่อทดลองเปิด–ซ่อนเฉลยได้ทันที</p>
        ${renderWrenchDiagram({ dark: mlIsDark(), revealed })}
        <div class="btn-row" style="justify-content:center;margin-top:12px">
          <button type="button" class="button ${revealed ? '' : 'primary'}" data-demo-action="toggleDemoWrench">
            ${revealed ? 'ซ่อนเฉลยแรงประแจยาว' : 'เปิดเฉลยแรงประแจยาว (20 N)'}
          </button>
        </div>
      </div>

      <div class="btn-row" style="justify-content:center;margin-top:20px">
        <button type="button" class="button primary" data-demo-nav="menu">🏆 กลับกระดาน 8 ทีม & ดาวออร่าสด (${esc(board.topGroupIds[0] || 'G01')} นำอยู่ ${board.maxStars}★)</button>
        <button type="button" class="button lime" data-demo-nav="vote">⭐ ทดลองโหวตดาวหลายกลุ่ม</button>
      </div>
    </div>
  `;
}

function renderDemoIdentify(d) {
  const matched = ML_DEMO_ROSTER.find(r => r.studentId === demoLookupId) || null;
  const menuNames = { pre: 'Precheck + Predict', group: 'งานกลุ่ม', post: 'Postcheck + Exit Ticket' };
  return `
    <div class="card-box">
      <button class="button" data-demo-nav="menu" style="margin-bottom:14px">${icon('back')} กลับหน้ากระดานหลัก</button>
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
          <button class="button" data-demo-nav="menu">${icon('back')} กลับหน้ากระดานหลัก</button>
          <button class="button primary" data-demo-menu="group">ไปขั้นถัดไป: 2. งานกลุ่ม ${icon('arrow')}</button>
        </div>
      </section>
    `;
  }

  const answered = ML_DEMO_PRE_ITEMS.filter(it => d.pre.answers[it.id]).length;
  return `
    <div class="student-quiz">
      <div style="margin-bottom:12px"><button class="button" data-demo-nav="menu">${icon('back')} กลับหน้ากระดานหลัก</button></div>
      <div class="quiz-sticky">
        <div>
          <h2>Precheck + Predict (4 ข้อชุดเดียว · DEMO)</h2>
          <p>${esc(id.displayFirst)} ${esc(id.displayLast)} · เลขที่ ${id.displayNo} · <span id="demoPreProg">Precheck ${answered}/3 ข้อ</span></p>
        </div>
        ${demoClockHtml(d.pre)}
      </div>
      <p class="muted">ในห้องเรียนจริง ระบบสุ่มตัวเลขตามเลขที่รายบุคคลป้องกันการลอก · หมดเวลาแล้วระบบส่งให้อัตโนมัติ (ข้อสุ่มไม่คิดคะแนน)</p>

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

function renderDemoGroup(d, board) {
  const g = d.group;
  const id = d.identity;
  if (!g.members.length) {
    g.members = [{ studentId: id.studentId, first: id.displayFirst, last: id.displayLast, no: id.displayNo, isRep: true }];
  }
  const mySeed = board.groups.find(x => x.groupId === g.groupId) || board.groups[0];
  const hasAnyVote = Boolean(g.reviewReceipt || Object.keys(g.votes || {}).length > 0);

  const steps = [
    ['register', '1. ลงทะเบียนกลุ่ม', g.registered],
    ['upload', '2. แนบใบงาน A (2 หน้า)', g.finalized],
    ['peer', '3. โหวตดาวทุกกลุ่ม (8 กลุ่ม)', hasAnyVote],
    ['feedback', '4. ข้อเสนอแนะที่ได้รับ', true]
  ];

  let stepBody = '';
  let boxMaxWidth = '900px';

  if (g.step === 'register') {
    stepBody = `
      <h1>2.1 ลงทะเบียนสมาชิกกลุ่ม (จำลอง)</h1>
      <p>ในคาบเรียนจริง แบ่งหน้าที่ 4 บทบาท (ผู้ชั่ง · ผู้วัด · ผู้คำนวณ/ตรวจสอบ · ผู้บันทึก) และนำผลรวมเลขที่สมาชิก ÷ 3 เอาเศษเพื่อกำหนดตำแหน่งจุดหมุน (เศษ 0 = 44 cm, เศษ 1 = 45 cm, เศษ 2 = 46 cm)</p>
      <div class="group-slot-grid">
        ${board.groups.map(item => `
          <button type="button" class="group-slot ${g.groupId === item.groupId ? 'selected' : ''}" data-demo-pick-group="${esc(item.groupId)}">
            <strong>${esc(item.groupId)} (${esc(item.stickCode)})</strong>
            <small>${g.groupId === item.groupId ? 'กลุ่มที่คุณเลือก' : `จุดหมุน ${item.pivotCm} cm · ★${item.receivedStarsTotal}`}</small>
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
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap">
        <div>
          <h1>2.2 แนบภาพใบงาน A จริงทั้ง 2 หน้า (กลุ่ม ${esc(g.groupId)})</h1>
          <p>กดปุ่มเติมใบงาน A จริงของกลุ่ม <strong>${esc(g.groupId)}</strong> (${esc(mySeed.badge)}) หรืออัปโหลดภาพจากเครื่องเพื่อทดสอบการบีบอัด/หมุน 90° ได้จริง (บันทึกใน LocalStorage เท่านั้น)</p>
        </div>
        <span class="pill ${g.finalized ? 'done' : 'open'}">${g.finalized ? 'ยืนยันส่งแล้ว' : (both ? 'ครบ 2 หน้า · รอยืนยัน' : 'รอแนบภาพ 2 หน้า')}</span>
      </div>

      ${!g.finalized ? `
        <div class="btn-row" style="margin-top:10px;margin-bottom:14px">
          <button class="button lime" data-demo-action="fillSampleWorksheet">${icon('camera')} เติมภาพใบงาน A จริงทั้ง 2 หน้าของกลุ่ม ${esc(g.groupId)}</button>
        </div>
      ` : ''}

      <div class="upload-grid">
        ${[1, 2].map(pg => `
          <div class="upload-slot ${g.pages[pg - 1] ? 'uploaded' : ''}">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <strong>ใบงาน A · หน้า ${pg}</strong>
              <span class="pill ${g.pages[pg - 1] ? 'done' : 'locked'}">${g.pages[pg - 1] ? 'พร้อมแล้ว' : 'ยังไม่มีภาพ'}</span>
            </div>
            <div class="upload-preview-wrap demo-ws-preview-wrap">
              ${g.pages[pg - 1]
                ? demoImgTag(g.pages[pg - 1], `ใบงาน A กลุ่ม ${g.groupId} หน้า ${pg}`, g.groupId, pg, `data-demo-zoom-group="${esc(g.groupId)}" data-demo-zoom-page="${pg}" title="แตะเพื่อขยายดูความชัด"`)
                : '<span class="muted" style="font-size:12px;padding:12px;text-align:center">เลือกภาพจากเครื่อง หรือกดปุ่มสีน้ำเงินด้านบนเพื่อเติมภาพใบงาน A จริงทั้ง 2 หน้า</span>'}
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
            ` : `
              <div class="upload-meta-row">
                <small class="muted">พร้อมแสดงบนกระดาน 8 ทีมและให้เพื่อนโหวตแล้ว</small>
                <button type="button" class="tiny" data-demo-zoom-group="${esc(g.groupId)}" data-demo-zoom-page="${pg}">🔍 ซูมดูความชัด</button>
              </div>
            `}
          </div>
        `).join('')}
      </div>

      ${g.finalized ? `
        <div class="receipt" style="max-width:none;margin:16px 0"><strong>ยืนยันส่งใบงาน A จริงครบ 2 หน้าเรียบร้อยแล้ว (DEMO)</strong><br>รหัสอ้างอิง: ${esc(g.receipt)} · เวลา: ${mlFormatTime(g.uploadedAt)}</div>
        <div class="btn-row">
          <button class="button" data-demo-action="reopenDemoGroup">${icon('edit')} แก้ไข / ลบภาพแล้วโพสใหม่</button>
          <button class="button primary" data-demo-group-step="peer">ไปขั้นถัดไป: โหวตดาวทุกกลุ่ม (8 กลุ่ม) ${icon('arrow')}</button>
        </div>
      ` : `
        <div class="btn-row"><button class="button primary" data-demo-action="finalizeDemoGroup" ${!both ? 'disabled' : ''}>${icon('send')} ยืนยันส่งใบงาน A ทั้ง 2 หน้า</button></div>
      `}
    `;
  } else if (g.step === 'peer') {
    boxMaxWidth = '1120px';
    stepBody = renderDemoPeerGalleryContent(d, board, false) + `
      <div class="btn-row" style="margin-top:18px">
        <button class="button" data-demo-nav="menu">🏆 ดูกระดาน 8 ทีม & ดาวออร่าสด</button>
        <button class="button primary" data-demo-group-step="feedback">ไปดูข้อเสนอแนะที่กลุ่ม ${esc(g.groupId)} ได้รับ ${icon('arrow')}</button>
      </div>
    `;
  } else {
    const fbList = mySeed.reviews || g.receivedFeedback;
    stepBody = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <div>
          <h1>2.4 ข้อเสนอแนะที่กลุ่ม ${esc(g.groupId)} ได้รับ (${fbList.length} รีวิว)</h1>
          <p>หลังปิดช่วงประเมินเพื่อน นักเรียนอ่านข้อเสนอแนะและแก้ไขใบงาน A บนกระดาษจริงด้วย <strong>ปากกาต่างสีโดยไม่ลบคำตอบเดิม</strong></p>
        </div>
        ${renderYellowStarsBadge(mySeed.receivedStarsTotal)}
      </div>
      ${fbList.map(fb => `
        <div class="feedback-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
            <strong>จากกลุ่ม ${esc(fb.fromGroupId)}</strong>
            <span style="color:#b77b21;font-size:16px">${'★'.repeat(fb.stars)}${'☆'.repeat(3 - fb.stars)} (${fb.stars} ดาว)</span>
          </div>
          <p style="margin-top:8px;color:var(--ink);font-size:14px">${esc(fb.comment)}</p>
        </div>
      `).join('')}
      <div class="inline-notice" style="margin-top:16px">ขั้นต่อไปในคาบเรียนจริง นักเรียนจะฝึกทำ <strong>ใบงาน B กระดาษ (ปรึกษาเพื่อนได้)</strong> แล้วจึงทำ <strong>3. Postcheck + Exit Ticket</strong></div>
      <div class="btn-row">
        <button class="button" data-demo-nav="menu">🏆 ดูกระดาน 8 ทีม & ดาวออร่าสด</button>
        <button class="button primary" data-demo-menu="post">ไปขั้นสุดท้าย: 3. Postcheck + Exit Ticket ${icon('arrow')}</button>
      </div>
    `;
  }

  return `
    <div style="margin-bottom:12px"><button class="button" data-demo-nav="menu">${icon('back')} กลับหน้ากระดานหลัก</button></div>
    <div class="subtabs">
      ${steps.map(([k, lbl, done]) => `<button class="subtab ${g.step === k ? 'active' : ''}" data-demo-group-step="${k}">${lbl} ${done && k !== 'feedback' ? '✓' : ''}</button>`).join('')}
    </div>
    <div class="card-box" style="max-width:${boxMaxWidth}">${stepBody}</div>
  `;
}

function renderDemoPost(d) {
  const id = d.identity;
  if (d.post.receipt) {
    return renderDemoReport(d, computeDemoBoard(d));
  }
  if (!d.post.identityReconfirmed) {
    return `
      <div class="card-box">
        <button class="button" data-demo-nav="menu" style="margin-bottom:14px">${icon('back')} กลับหน้ากระดานหลัก</button>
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
      <div style="margin-bottom:12px"><button class="button" data-demo-nav="menu">${icon('back')} กลับหน้ากระดานหลัก</button></div>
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

function renderDemoReport(d, board) {
  const g = demoGradeSummary(d);
  const id = d.identity;
  const selfMap = { INDEPENDENT: 'ทำได้ด้วยตนเอง', PARTIAL: 'เข้าใจบางส่วน', NEED_HELP: 'ต้องการคำแนะนำเพิ่มเติม' };
  const votesEntries = Object.entries(d.group.votes || {});
  return `
    <div style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <button class="button" data-demo-nav="menu">${icon('back')} กลับหน้ากระดานหลัก</button>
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
        <article class="metric"><div class="metric-top">งานกลุ่ม (${esc(d.group.groupId)})</div><div class="metric-number">${d.group.finalized ? '2/2' : '0/2'}<span>หน้า</span></div><p class="metric-note">โหวตเพื่อน: ${votesEntries.length} กลุ่ม · ผู้นำ: ${esc(board.topGroupIds.join(','))}</p></article>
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

      ${votesEntries.length ? `
        <div class="section-divider"><span>บันทึกการโหวตดาวให้กลุ่มเพื่อน (${votesEntries.length} กลุ่ม)</span></div>
        ${votesEntries.map(([gid, v]) => `
          <div class="feedback-card">
            <strong>กลุ่ม ${esc(d.group.groupId)} → กลุ่ม ${esc(gid)}:</strong> ${'★'.repeat(v.stars)}${'☆'.repeat(3 - v.stars)} (${v.stars} ดาว)<br>
            <span style="font-size:13px">เหตุผลที่คุณบันทึก: "${esc(v.comment)}"</span>
          </div>
        `).join('')}
      ` : ''}
    </div>
  `;
}

function submitDemoGroupVote(gid) {
  const d = demoState;
  const draft = (d.group.voteDrafts || {})[gid] || { stars: 0, comment: '' };
  const stars = Number(draft.stars || 0);
  const comment = String(draft.comment || '').trim();
  if (!stars || comment.length < 3) {
    notify(ML_ERRORS.INVALID_REVIEW, true);
    return;
  }
  const prevBoard = computeDemoBoard(d);
  const prevLeaders = prevBoard.topGroupIds.join(',');

  const receipt = 'DEMO-REV-' + Math.random().toString(36).slice(2, 10).toUpperCase();
  d.group.votes ||= {};
  d.group.votes[gid] = { stars, comment, receipt, submittedAt: Date.now() };
  delete d.group.voteDrafts[gid];
  // Sync backwards-compatible fields
  d.group.reviewStars = stars;
  d.group.reviewComment = comment;
  d.group.reviewSubmittedAt = Date.now();
  d.group.reviewReceipt = receipt;
  d.board.selectedGroupId = gid;

  const nextBoard = computeDemoBoard(d);
  const nextLeaders = nextBoard.topGroupIds.join(',');
  saveDemoState();

  if (nextLeaders !== prevLeaders && nextBoard.topGroupIds.includes(gid)) {
    if (nextBoard.isTie) {
      notify(`👑 กลุ่ม ${gid} ขึ้นมาเสมออันดับ 1 (${nextBoard.maxStars} ดาวเหลือง) กับ ${nextBoard.topGroupIds.filter(x => x !== gid).join(', ')} แล้ว! แสงออร่าสีทองติดพร้อมกัน!`);
    } else {
      notify(`🏆 กลุ่ม ${gid} แซงขึ้นเป็นดาวสูงสุด (${nextBoard.maxStars} ดาวเหลือง) แล้ว! แสงออร่าสีทองย้ายไปที่กลุ่ม ${gid} ทันที!`);
    }
  } else {
    notify(`ส่ง ${stars} ดาวให้กลุ่ม ${gid} แล้ว (รวม ${nextBoard.groups.find(x => x.groupId === gid)?.receivedStarsTotal || stars} ดาวเหลือง)`);
  }
  render();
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

  // Multi-group peer gallery comment inputs & vote forms
  document.querySelectorAll('[data-demo-vote-comment]').forEach(el => {
    const gid = el.dataset.demoVoteComment;
    el.oninput = () => {
      demoState.group.voteDrafts ||= {};
      demoState.group.voteDrafts[gid] ||= { stars: 0, comment: '' };
      demoState.group.voteDrafts[gid].comment = el.value;
      if (gid === demoState.group.peerTargetId) demoState.group.reviewComment = el.value;
      saveDemoState();
    };
  });
  document.querySelectorAll('[data-demo-vote-form]').forEach(form => {
    const gid = form.dataset.demoVoteForm;
    form.onsubmit = e => {
      e.preventDefault();
      submitDemoGroupVote(gid);
    };
  });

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

function handleDemoEscape() {
  if (view !== 'demo' || !demoState) return false;
  if (demoState.board.zoom) {
    demoState.board.zoom = null;
    render();
    return true;
  }
  if (demoState.board.splitOpen) {
    demoState.board.splitOpen = false;
    demoState.board.splitScale = 1;
    saveDemoState();
    render();
    return true;
  }
  return false;
}

function handleDemoClick(e) {
  if (view !== 'demo') return false;
  const d = demoState || loadDemoState();

  const modeBtn = e.target.closest('[data-demo-mode]');
  if (modeBtn) {
    d.subView = modeBtn.dataset.demoMode;
    d.board.splitOpen = false;
    d.board.zoom = null;
    saveDemoState();
    render();
    return true;
  }

  const navBtn = e.target.closest('[data-demo-nav]');
  if (navBtn) {
    d.subView = navBtn.dataset.demoNav;
    d.board.splitOpen = false;
    d.board.zoom = null;
    saveDemoState();
    render();
    return true;
  }

  const menuBtn = e.target.closest('[data-demo-menu]');
  if (menuBtn) {
    const m = menuBtn.dataset.demoMenu;
    d.targetMenu = m;
    d.board.splitOpen = false;
    d.board.zoom = null;
    if (!d.identity.confirmed) {
      d.subView = 'identify';
    } else {
      d.subView = m;
    }
    saveDemoState();
    render();
    return true;
  }

  // Board interactions (Select group preview / Set presenter / Open 2-page split fullscreen / Zoom)
  const selBoard = e.target.closest('[data-demo-select-board]');
  if (selBoard) {
    d.board.selectedGroupId = selBoard.dataset.demoSelectBoard;
    saveDemoState();
    render();
    const el = $('#demoSelectedPreview');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return true;
  }

  const setPres = e.target.closest('[data-demo-set-presenter]');
  if (setPres) {
    const gid = setPres.dataset.demoSetPresenter;
    d.board.presenterGroupId = d.board.presenterGroupId === gid ? null : gid;
    saveDemoState();
    notify(d.board.presenterGroupId ? `ตั้งกลุ่ม ${gid} เป็นตัวแทนพรีเซนต์หน้าห้องแล้ว` : 'กลับไปให้ระบบเลือกกลุ่มดาวสูงสุดอัตโนมัติแล้ว');
    render();
    return true;
  }

  const openSplit = e.target.closest('[data-demo-open-split]');
  if (openSplit) {
    const gid = openSplit.dataset.demoOpenSplit;
    d.board.splitGroupId = gid;
    d.board.selectedGroupId = gid;
    d.board.splitOpen = true;
    d.board.splitScale = 1;
    d.board.zoom = null;
    saveDemoState();
    render();
    return true;
  }

  const switchSplit = e.target.closest('[data-demo-split-switch]');
  if (switchSplit) {
    d.board.splitGroupId = switchSplit.dataset.demoSplitSwitch;
    d.board.selectedGroupId = d.board.splitGroupId;
    d.board.splitScale = 1;
    saveDemoState();
    render();
    return true;
  }

  const splitScaleBtn = e.target.closest('[data-demo-split-scale]');
  if (splitScaleBtn) {
    d.board.splitScale = Number(splitScaleBtn.dataset.demoSplitScale);
    render();
    return true;
  }

  const splitStepBtn = e.target.closest('[data-demo-split-step]');
  if (splitStepBtn) {
    const cur = Number(d.board.splitScale || 1);
    d.board.splitScale = Math.max(1, Math.min(2.5, Math.round((cur + Number(splitStepBtn.dataset.demoSplitStep)) * 100) / 100));
    render();
    return true;
  }

  const zoomGrp = e.target.closest('[data-demo-zoom-group]');
  if (zoomGrp) {
    const gid = zoomGrp.dataset.demoZoomGroup;
    const pg = Number(zoomGrp.dataset.demoZoomPage || 1);
    const pages = getDemoGroupPages(d, gid);
    d.board.zoom = {
      title: `ใบงาน A จริง · กลุ่ม ${gid} · หน้า ${pg}/2`,
      src: pages[pg - 1],
      scale: 1,
      canMask: pg === 1,
      maskHeader: Boolean(d.board.maskHeader && pg === 1)
    };
    render();
    return true;
  }

  const zoomAct = e.target.closest('[data-demo-zoom-activity]');
  if (zoomAct) {
    const item = ML_DEMO_ACTIVITY_MEDIA.find(x => x.id === zoomAct.dataset.demoZoomActivity);
    if (item) {
      d.board.zoom = {
        title: `${item.stepTag} · ${item.title}`,
        src: demoAssetUrl(item.file),
        scale: 1,
        canMask: false,
        maskHeader: false
      };
      render();
    }
    return true;
  }

  const zoomScaleBtn = e.target.closest('[data-demo-zoom-scale]');
  if (zoomScaleBtn && d.board.zoom) {
    d.board.zoom.scale = Number(zoomScaleBtn.dataset.demoZoomScale);
    render();
    return true;
  }

  const zoomStepBtn = e.target.closest('[data-demo-zoom-step]');
  if (zoomStepBtn && d.board.zoom) {
    const cur = Number(d.board.zoom.scale || 1);
    d.board.zoom.scale = Math.max(1, Math.min(2.5, Math.round((cur + Number(zoomStepBtn.dataset.demoZoomStep)) * 100) / 100));
    render();
    return true;
  }

  // Multi-group voting gallery actions
  const voteStarBtn = e.target.closest('[data-demo-vote-group]');
  if (voteStarBtn) {
    const gid = voteStarBtn.dataset.demoVoteGroup;
    const st = Number(voteStarBtn.dataset.demoVoteStars);
    d.group.voteDrafts ||= {};
    d.group.voteDrafts[gid] ||= { stars: 0, comment: '' };
    d.group.voteDrafts[gid].stars = st;
    if (gid === d.group.peerTargetId) d.group.reviewStars = st;
    saveDemoState();
    render();
    return true;
  }

  const quickCmt = e.target.closest('[data-demo-quick-comment]');
  if (quickCmt) {
    const gid = quickCmt.dataset.demoQuickComment;
    const seed = ML_DEMO_GROUPS_SEED.find(x => x.groupId === gid);
    if (seed) {
      d.group.voteDrafts ||= {};
      d.group.voteDrafts[gid] ||= { stars: 3, comment: '' };
      if (!d.group.voteDrafts[gid].stars) d.group.voteDrafts[gid].stars = 3;
      d.group.voteDrafts[gid].comment = seed.quickComment;
      saveDemoState();
      render();
    }
    return true;
  }

  const editVote = e.target.closest('[data-demo-edit-vote]');
  if (editVote) {
    const gid = editVote.dataset.demoEditVote;
    const old = d.group.votes?.[gid];
    if (old) {
      d.group.voteDrafts ||= {};
      d.group.voteDrafts[gid] = { stars: old.stars, comment: old.comment };
      delete d.group.votes[gid];
      if (!Object.keys(d.group.votes).length) d.group.reviewReceipt = null;
      saveDemoState();
      render();
    }
    return true;
  }

  const toggleThumbs = e.target.closest('[data-demo-toggle-thumbs]');
  if (toggleThumbs) {
    const gid = toggleThumbs.dataset.demoToggleThumbs;
    d.group.collapsedThumbs ||= {};
    d.group.collapsedThumbs[gid] = !d.group.collapsedThumbs[gid];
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
    const nextGid = pickGrp.dataset.demoPickGroup;
    d.group.groupId = nextGid;
    // Remove self-vote if switching into a group the user previously voted for
    if (d.group.votes?.[nextGid]) delete d.group.votes[nextGid];
    const seed = ML_DEMO_GROUPS_SEED.find(x => x.groupId === nextGid);
    if (seed) d.group.receivedFeedback = seed.seedReviews.slice(0, 3);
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
    } else if (act === 'toggleDemoMask') {
      d.board.maskHeader = !d.board.maskHeader;
      if (d.board.zoom && d.board.zoom.canMask) d.board.zoom.maskHeader = d.board.maskHeader;
      saveDemoState();
      notify(d.board.maskHeader ? 'เปิดแถบปิดบังชื่อสมาชิกกลุ่มบนหัวใบงานแล้ว (PDPA)' : 'ปิดแถบปิดบังชื่อชั่วคราว (ข้อมูลจำลองปลอด PII)');
      render();
    } else if (act === 'closeDemoSplit') {
      d.board.splitOpen = false;
      d.board.splitScale = 1;
      saveDemoState();
      render();
    } else if (act === 'closeDemoZoom') {
      d.board.zoom = null;
      render();
    } else if (act === 'pickRandomDemoTop') {
      const board = computeDemoBoard(d);
      if (board.topGroupIds.length) {
        const picked = board.topGroupIds[Math.floor(Math.random() * board.topGroupIds.length)];
        d.board.presenterGroupId = picked;
        d.board.selectedGroupId = picked;
        saveDemoState();
        notify(`🎲 สุ่มได้กลุ่ม ${picked} เป็นตัวแทนนำเสนอหน้าห้อง!`);
        render();
      }
    } else if (act === 'toggleDemoWrench') {
      d.board.wrenchRevealed = !d.board.wrenchRevealed;
      saveDemoState();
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
        demoWorksheetImgUrl(d.group.groupId, 1),
        demoWorksheetImgUrl(d.group.groupId, 2)
      ];
      saveDemoState();
      notify(`เติมภาพใบงาน A จริงทั้ง 2 หน้าของกลุ่ม ${d.group.groupId} แล้ว กดยืนยันส่งด้านล่างได้เลย`);
      render();
    } else if (act === 'finalizeDemoGroup') {
      if (!d.group.pages[0] || !d.group.pages[1]) return true;
      d.group.finalized = true;
      d.group.uploadedAt = Date.now();
      d.group.receipt = 'DEMO-GRP-' + Math.random().toString(36).slice(2, 10).toUpperCase();
      d.board.selectedGroupId = d.group.groupId;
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
