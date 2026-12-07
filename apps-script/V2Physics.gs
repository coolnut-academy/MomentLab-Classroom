/**
 * Moment Lab Classroom V2.0 — Server-Only Deterministic Physics & Assessment Engine.
 * IMPORTANT: Never ship answer keys, grading maps, or Predict expected answers to student clients.
 * Proposed V2 item bank — marked teacherReviewRequired=true until teacher sign-off & pilot.
 */

var ML_CONTENT_VERSION = 'ML_V2_PROPOSED_2026_12_07';
var ML_PREDICT_ALLOWED_LEFT_POS = [35, 40, 45];
var ML_PREDICT_DEFAULT_LEFT_POS = 40;
var ML_GRAVITY = 9.8;

var ML_SELF_ASSESS_OPTIONS = [
  { id: 'INDEPENDENT', label: 'ทำได้ด้วยตนเอง' },
  { id: 'PARTIAL', label: 'เข้าใจบางส่วน' },
  { id: 'NEED_HELP', label: 'ต้องการคำแนะนำเพิ่มเติม' }
];

var ML_CANONICAL_LABELS = {
  PRE_1: {
    CORRECT_ARM: 'ตอบถูก: ระยะตั้งฉากจากจุดหมุนถึงแนวแรง (d = |p − x|)',
    CONFUSED_POSITION_AS_ARM: 'ใช้ตำแหน่งบนสเกล (x) เป็นแขนโมเมนต์',
    CONFUSED_PIVOT_AS_ARM: 'ใช้ตำแหน่งจุดหมุน (p) เป็นแขนโมเมนต์',
    ADDED_POSITION_AND_PIVOT: 'นำตำแหน่งตุ้มบวกตำแหน่งจุดหมุน (x + p)',
    CONFUSED_OTHER_END_AS_ARM: 'วัดระยะจากปลายอีกฝั่ง (100 − x)',
    ALT_DISTANCE_DISTRACTOR: 'คำนวณระยะคลาดเคลื่อนแบบอื่น'
  },
  PRE_2: {
    CW: 'ตามเข็มนาฬิกา (CW)',
    CCW: 'ทวนเข็มนาฬิกา (CCW)',
    ZERO: 'ไม่เกิดโมเมนต์ของแรง',
    INSUFFICIENT: 'ข้อมูลไม่เพียงพอ (ไม่ทราบมวลไม้เมตร)'
  },
  PRE_3: {
    EQ_SUM_MOMENTS: 'ผลรวมโมเมนต์ตามเข็ม = ผลรวมโมเมนต์ทวนเข็ม',
    EQUAL_MASSES: 'เข้าใจผิด: มวลสองข้างต้องเท่ากันเสมอ',
    EQUAL_ARMS: 'เข้าใจผิด: แขนโมเมนต์สองข้างต้องเท่ากันเสมอ',
    EQUAL_FORCES: 'เข้าใจผิด: แรงทุกแรงต้องเท่ากันเสมอ'
  },
  POST_1: {
    CORRECT_ARM: 'ตอบถูก: ระยะตั้งฉากจากจุดหมุนถึงแนวแรง (d = |x − p|)',
    CONFUSED_POSITION_AS_ARM: 'ใช้ตำแหน่งบนสเกล (x) เป็นแขนโมเมนต์',
    CONFUSED_PIVOT_AS_ARM: 'ใช้ตำแหน่งจุดหมุน (p) เป็นแขนโมเมนต์',
    CONFUSED_FROM_CENTER_AS_ARM: 'วัดระยะจากกึ่งกลาง 50 cm แทนจุดหมุน 45 cm',
    ALT_DISTANCE_DISTRACTOR: 'คำนวณระยะคลาดเคลื่อนแบบอื่น'
  },
  POST_2: {
    CW: 'ตามเข็มนาฬิกา (CW)',
    CCW: 'ทวนเข็มนาฬิกา (CCW)',
    ZERO: 'ไม่เกิดโมเมนต์ของแรง',
    INSUFFICIENT: 'ข้อมูลไม่เพียงพอ (ไม่ทราบมวลไม้เมตร)'
  },
  POST_3: {
    EQ_SUM_MOMENTS: 'ผลรวมโมเมนต์ตามเข็ม = ผลรวมโมเมนต์ทวนเข็ม',
    EQUAL_MASSES: 'เข้าใจผิด: มวลสองข้างต้องเท่ากันเสมอ',
    EQUAL_ARMS: 'เข้าใจผิด: แขนโมเมนต์สองข้างต้องเท่ากันเสมอ',
    EQUAL_FORCES: 'เข้าใจผิด: แรงทุกแรงต้องเท่ากันเสมอ'
  },
  POST_4: {
    APP_CORRECT: 'ตอบถูก: 0.20 N·m ตามเข็ม และมีแนวโน้มหมุนตามเข็ม',
    APP_WRONG_DIR: 'ขนาดถูก (0.20 N·m) แต่ระบุทิศผิดเป็นทวนเข็ม',
    APP_CM_NOT_M: 'ลืมเปลี่ยนหน่วย cm เป็น m (ตอบ 20 N·m)',
    APP_PIVOT_AS_ARM: 'ใช้ตำแหน่งจุดหมุน 40 cm แทนระยะแขน 10 cm (ตอบ 0.80 N·m)'
  }
};

/** Pure-JS deterministic 32-bit FNV-1a hash (works identically in GAS V8 and Node). */
function mlHash32_(str) {
  var s = String(str || '');
  var h = 2166136261;
  for (var i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic PRNG (Mulberry32) from string seed. */
function mlPrng_(seedStr) {
  var a = mlHash32_(seedStr) || 1;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic Fisher-Yates shuffle returning a new array. */
function mlShuffleSeeded_(arr, seedStr) {
  var copy = arr.slice();
  var rnd = mlPrng_(seedStr);
  for (var i = copy.length - 1; i > 0; i--) {
    var j = Math.floor(rnd() * (i + 1));
    var tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Signed moment of a downward gravitational force (CCW positive, CW negative):
 * M = -m * g * (x - p) with m in kg, x & p in m, g in m/s^2.
 */
function mlSignedMomentNm_(massGrams, posCm, pivotCm, g) {
  var grav = g || ML_GRAVITY;
  var mKg = Number(massGrams) / 1000;
  var dxM = (Number(posCm) - Number(pivotCm)) / 100;
  return -mKg * grav * dxM;
}

/**
 * Build deterministic Predict Q4 spec (shared across room for one round).
 * Default allowed positions a in {35, 40, 45} -> x in {80, 70, 60} cm.
 */
function mlBuildPredictSpec_(opts) {
  opts = opts || {};
  var room = String(opts.room || 'ม.4/1');
  var dateStr = String(opts.dateStr || mlBangkokDateStr_());
  var seed = String(opts.seed || (room + '|' + dateStr));
  var pivotCm = 50;
  var comCm = 50;
  var leftMassG = 100;
  var rightMassG = 50;
  var leftPosCm;

  if (opts.leftPosCm !== null && opts.leftPosCm !== undefined && opts.leftPosCm !== '') {
    leftPosCm = Number(opts.leftPosCm);
    if (!Number.isFinite(leftPosCm) || leftPosCm < 26 || leftPosCm > 47) {
      fail_('INVALID_PREDICT_SPEC');
    }
  } else {
    var idx = mlHash32_('PREDICT-4|' + seed) % ML_PREDICT_ALLOWED_LEFT_POS.length;
    leftPosCm = ML_PREDICT_ALLOWED_LEFT_POS[idx];
  }

  var leftArmCm = pivotCm - leftPosCm;
  var rightArmCm = (leftMassG / rightMassG) * leftArmCm;
  var expectedPosCm = pivotCm + rightArmCm;

  // Ensure physically feasible placement on a 0–100 cm meter stick with margin
  if (expectedPosCm < 55 || expectedPosCm > 95) {
    fail_('INVALID_PREDICT_SPEC');
  }

  var specId = 'PRED4-' + mlHash32_(seed + '|' + leftPosCm).toString(16).slice(0, 8).toUpperCase();
  var stem = 'ไม้เมตรสม่ำเสมอวางในแนวระดับ สเกล 0–100 cm เพิ่มจากซ้ายไปขวา จุดหมุนและจุดศูนย์กลางมวลอยู่ที่ตำแหน่ง '
    + pivotCm + ' cm แขวนตุ้มมวล ' + leftMassG + ' g ที่ตำแหน่ง ' + leftPosCm
    + ' cm หากต้องการแขวนตุ้มมวล ' + rightMassG
    + ' g ทางด้านขวาเพื่อให้ไม้เมตรอยู่ในสมดุลต่อการหมุน ควรแขวนที่ตำแหน่งใดบนสเกลไม้เมตร (cm) พร้อมอธิบายเหตุผลสั้น ๆ';

  return {
    specId: specId,
    version: ML_CONTENT_VERSION,
    seed: seed,
    room: room,
    dateStr: dateStr,
    scaleMinCm: 0,
    scaleMaxCm: 100,
    pivotCm: pivotCm,
    comCm: comCm,
    leftMassG: leftMassG,
    leftPosCm: leftPosCm,
    rightMassG: rightMassG,
    stem: stem,
    // Server-only fields stripped before sending to students:
    leftArmCm: leftArmCm,
    expectedArmCm: rightArmCm,
    expectedPosCm: expectedPosCm,
    feasible: true
  };
}

/** Public Predict Q4 spec — NEVER contains expectedPosCm or expectedArmCm! */
function mlPublicPredictSpec_(spec) {
  if (!spec) return null;
  return {
    specId: spec.specId,
    version: spec.version,
    scaleMinCm: spec.scaleMinCm,
    scaleMaxCm: spec.scaleMaxCm,
    pivotCm: spec.pivotCm,
    comCm: spec.comCm,
    leftMassG: spec.leftMassG,
    leftPosCm: spec.leftPosCm,
    rightMassG: spec.rightMassG,
    stem: spec.stem
  };
}

/** Teacher-only stepwise theoretical calculation for Predict Q4 (never sent during PRE_OPEN). */
function mlPredictSolutionSteps_(spec) {
  if (!spec) return [];
  var d1Cm = spec.pivotCm - spec.leftPosCm;
  var d2Cm = (spec.leftMassG / spec.rightMassG) * d1Cm;
  var xCm = spec.pivotCm + d2Cm;
  var f1N = (spec.leftMassG / 1000) * ML_GRAVITY;
  var f2N = (spec.rightMassG / 1000) * ML_GRAVITY;
  var mCcwNm = f1N * (d1Cm / 100);
  return [
    {
      step: 1,
      title: 'ระบุจุดหมุน แขนโมเมนต์ และผลของน้ำหนักไม้เมตร',
      detail: 'จุดหมุนและจุดศูนย์กลางมวลอยู่ที่ ' + spec.pivotCm + ' cm ดังนั้นน้ำหนักไม้เมตรไม่เกิดโมเมนต์ของแรงรอบจุดหมุน · ตุ้ม ' + spec.leftMassG + ' g อยู่ซ้ายจุดหมุนเป็นระยะ d₁ = ' + spec.pivotCm + ' − ' + spec.leftPosCm + ' = ' + d1Cm + ' cm (' + (d1Cm / 100).toFixed(2) + ' m) ก่อให้เกิดโมเมนต์ทวนเข็มนาฬิกา'
    },
    {
      step: 2,
      title: 'ตั้งสมการเงื่อนไขสมดุลต่อการหมุน (ΣM ทวนเข็ม = ΣM ตามเข็ม)',
      detail: 'แบบตัดค่า g ร่วมกัน: m₁·d₁ = m₂·d₂ → ' + spec.leftMassG + ' × ' + d1Cm + ' = ' + spec.rightMassG + ' × d₂ · แบบหน่วย SI (g = 9.8 m/s²): F₁ = ' + f1N.toFixed(2) + ' N, M ทวนเข็ม = ' + f1N.toFixed(2) + ' × ' + (d1Cm / 100).toFixed(2) + ' = ' + mCcwNm.toFixed(3) + ' N·m'
    },
    {
      step: 3,
      title: 'คำนวณแขนโมเมนต์ d₂ ของตุ้ม ' + spec.rightMassG + ' g',
      detail: 'd₂ = (' + spec.leftMassG + ' × ' + d1Cm + ') / ' + spec.rightMassG + ' = ' + d2Cm + ' cm (' + (d2Cm / 100).toFixed(2) + ' m) · ตรวจหน่วย SI: F₂ = ' + f2N.toFixed(2) + ' N → d₂ = ' + mCcwNm.toFixed(3) + ' / ' + f2N.toFixed(2) + ' = ' + (d2Cm / 100).toFixed(2) + ' m'
    },
    {
      step: 4,
      title: 'หาตำแหน่งบนสเกลไม้เมตร (วัดจากจุดหมุนไปทางขวา)',
      detail: 'ตำแหน่ง x = ' + spec.pivotCm + ' + ' + d2Cm + ' = ' + xCm + ' cm (หมายเหตุ: ค่านี้เป็นคำตอบทางทฤษฎีแบบอุดมคติ ให้นักเรียนเปรียบเทียบกับผลการทดลองจริงด้วยไม้เมตร)'
    }
  ];
}

/** Helper to guarantee 4 strictly distinct numeric cm choices for PRE-1 and POST-1. */
function mlBuildDistinctArmChoices_(correctCm, candidates, fallbackPool) {
  var used = {};
  used[String(correctCm)] = true;
  var out = [{
    canonicalId: 'CORRECT_ARM',
    valueCm: correctCm,
    text: correctCm + ' cm'
  }];

  candidates.forEach(function (cand) {
    if (out.length >= 4) return;
    if (cand.valueCm > 0 && !used[String(cand.valueCm)]) {
      used[String(cand.valueCm)] = true;
      out.push({
        canonicalId: cand.canonicalId,
        valueCm: cand.valueCm,
        text: cand.valueCm + ' cm'
      });
    }
  });

  for (var i = 0; i < fallbackPool.length && out.length < 4; i++) {
    var fb = fallbackPool[i];
    if (fb.valueCm > 0 && !used[String(fb.valueCm)]) {
      used[String(fb.valueCm)] = true;
      out.push({
        canonicalId: fb.canonicalId || 'ALT_DISTANCE_DISTRACTOR',
        valueCm: fb.valueCm,
        text: fb.valueCm + ' cm'
      });
    }
  }

  return out;
}

/**
 * Generate deterministic Precheck (Q1–Q3) + Predict (Q4) for one student using ROSTER seat number.
 * Returns full server object INCLUDING answer keys; ALWAYS pass through mlStripQuizKeys_() before returning to students!
 */
function mlGeneratePreQuiz_(session, studentId, rosterNo) {
  var n = Number(rosterNo);
  if (!Number.isInteger(n) || n < 1 || n > 39) fail_('INVALID_STUDENT');
  var baseSeed = session.session_id + '|' + studentId + '|' + ML_CONTENT_VERSION;

  // PRE-1: pivot=50 cm, mass at x = 5 + n cm (left of pivot), d = 45 - n cm
  var pre1Pivot = 50;
  var pre1Pos = 5 + n;
  var pre1Arm = pre1Pivot - pre1Pos; // 45 - n
  var pre1RawChoices = mlBuildDistinctArmChoices_(
    pre1Arm,
    [
      { canonicalId: 'CONFUSED_POSITION_AS_ARM', valueCm: pre1Pos },
      { canonicalId: 'CONFUSED_PIVOT_AS_ARM', valueCm: pre1Pivot },
      { canonicalId: 'ADDED_POSITION_AND_PIVOT', valueCm: pre1Pos + pre1Pivot }
    ],
    [
      { canonicalId: 'CONFUSED_OTHER_END_AS_ARM', valueCm: 100 - pre1Pos },
      { canonicalId: 'ALT_DISTANCE_DISTRACTOR', valueCm: pre1Arm + 10 },
      { canonicalId: 'ALT_DISTANCE_DISTRACTOR', valueCm: pre1Arm + 5 },
      { canonicalId: 'ALT_DISTANCE_DISTRACTOR', valueCm: Math.max(2, pre1Arm - 5) }
    ]
  );
  var pre1Choices = mlShuffleSeeded_(pre1RawChoices, baseSeed + '|PRE-1');

  // PRE-2: COM=50 cm, scale left->right, offset = 5 + (n mod 8), odd n -> pivot left (CW), even n -> pivot right (CCW)
  var pre2Com = 50;
  var pre2Offset = 5 + (n % 8);
  var pre2Pivot = (n % 2 === 1) ? (pre2Com - pre2Offset) : (pre2Com + pre2Offset);
  var pre2Correct = (pre2Com > pre2Pivot) ? 'CW' : 'CCW';
  var pre2RawChoices = [
    { canonicalId: 'CW', text: 'ทิศตามเข็มนาฬิกา' },
    { canonicalId: 'CCW', text: 'ทิศทวนเข็มนาฬิกา' },
    { canonicalId: 'ZERO', text: 'ไม่เกิดโมเมนต์ของแรงจากน้ำหนักไม้เมตร' },
    { canonicalId: 'INSUFFICIENT', text: 'ไม่สามารถระบุทิศได้เพราะไม่ทราบมวลของไม้เมตร' }
  ];
  var pre2Choices = mlShuffleSeeded_(pre2RawChoices, baseSeed + '|PRE-2');

  // PRE-3: Common rotational equilibrium condition
  var pre3RawChoices = [
    { canonicalId: 'EQ_SUM_MOMENTS', text: 'ผลรวมขนาดของโมเมนต์ของแรงในทิศตามเข็มนาฬิกาเท่ากับผลรวมขนาดของโมเมนต์ของแรงในทิศทวนเข็มนาฬิกา' },
    { canonicalId: 'EQUAL_MASSES', text: 'มวลของวัตถุที่แขวนทั้งสองข้างของจุดหมุนต้องมีค่าเท่ากันเสมอ' },
    { canonicalId: 'EQUAL_ARMS', text: 'ระยะจากจุดหมุนถึงตำแหน่งแขวนวัตถุทั้งสองข้างต้องเท่ากันเสมอ' },
    { canonicalId: 'EQUAL_FORCES', text: 'แรงทุกแรงที่กระทำต่อไม้เมตรต้องมีขนาดเท่ากันและมีทิศตรงข้ามกันเสมอ' }
  ];
  var pre3Choices = mlShuffleSeeded_(pre3RawChoices, baseSeed + '|PRE-3');

  var predictSpec = session.predict_spec || mlBuildPredictSpec_({ room: session.room, seed: session.seed });

  return {
    version: ML_CONTENT_VERSION,
    teacherReviewRequired: true,
    rosterNoUsed: n,
    items: [
      {
        questionId: 'PRE-1',
        section: 'PRE',
        construct: 'MOMENT_ARM',
        stem: 'วางไม้เมตรในแนวระดับ โดยมีจุดหมุนอยู่ที่ตำแหน่ง ' + pre1Pivot + ' cm (สเกล 0–100 cm เพิ่มจากซ้ายไปขวา) เมื่อแขวนตุ้มน้ำหนักในแนวดิ่งที่ตำแหน่ง ' + pre1Pos + ' cm แขนโมเมนต์ของแรงน้ำหนักตุ้มนี้รอบจุดหมุนมีค่าเท่าใด',
        params: { pivotCm: pre1Pivot, posCm: pre1Pos, rosterNo: n },
        choices: pre1Choices,
        correctCanonicalId: 'CORRECT_ARM',
        correctValueCm: pre1Arm
      },
      {
        questionId: 'PRE-2',
        section: 'PRE',
        construct: 'RULER_WEIGHT_DIRECTION',
        stem: 'ไม้เมตรสม่ำเสมอวางในแนวระดับ (สเกล 0–100 cm เพิ่มจากซ้ายไปขวา) มีจุดศูนย์กลางมวลที่ตำแหน่ง ' + pre2Com + ' cm หากวางจุดหมุนไว้ที่ตำแหน่ง ' + pre2Pivot + ' cm แล้วปล่อยมือ น้ำหนักของไม้เมตรจะก่อให้เกิดโมเมนต์ของแรงรอบจุดหมุนในทิศใด',
        params: { comCm: pre2Com, pivotCm: pre2Pivot, offsetCm: pre2Offset, rosterNo: n },
        choices: pre2Choices,
        correctCanonicalId: pre2Correct
      },
      {
        questionId: 'PRE-3',
        section: 'PRE',
        construct: 'ROTATIONAL_EQUILIBRIUM',
        stem: 'ข้อใดกล่าวถึงเงื่อนไขที่ทำให้คานอยู่ในสภาวะสมดุลต่อการหมุนได้ถูกต้องที่สุด',
        params: { common: true },
        choices: pre3Choices,
        correctCanonicalId: 'EQ_SUM_MOMENTS'
      }
    ],
    predict: predictSpec
  };
}

/**
 * Generate deterministic Postcheck (Q1–Q4) + Exit Ticket (5–6) using ROSTER seat number.
 * Paired constructs: PRE-1<->POST-1, PRE-2<->POST-2, PRE-3<->POST-3. POST-4 is independent application.
 */
function mlGeneratePostQuiz_(session, studentId, rosterNo) {
  var n = Number(rosterNo);
  if (!Number.isInteger(n) || n < 1 || n > 39) fail_('INVALID_STUDENT');
  var baseSeed = session.session_id + '|' + studentId + '|' + ML_CONTENT_VERSION + '|POST';

  // POST-1: pivot=45 cm, mass at x = 50 + n cm (right of pivot), d = 5 + n cm
  var post1Pivot = 45;
  var post1Pos = 50 + n;
  var post1Arm = post1Pos - post1Pivot; // 5 + n
  var post1RawChoices = mlBuildDistinctArmChoices_(
    post1Arm,
    [
      { canonicalId: 'CONFUSED_POSITION_AS_ARM', valueCm: post1Pos },
      { canonicalId: 'CONFUSED_PIVOT_AS_ARM', valueCm: post1Pivot },
      { canonicalId: 'CONFUSED_FROM_CENTER_AS_ARM', valueCm: n }
    ],
    [
      { canonicalId: 'ALT_DISTANCE_DISTRACTOR', valueCm: 100 - post1Pos },
      { canonicalId: 'ALT_DISTANCE_DISTRACTOR', valueCm: post1Arm + 10 },
      { canonicalId: 'ALT_DISTANCE_DISTRACTOR', valueCm: post1Arm + 5 }
    ]
  );
  var post1Choices = mlShuffleSeeded_(post1RawChoices, baseSeed + '|POST-1');

  // POST-2: COM=50 cm, mirrored pivot side vs PRE-2, shifted offset in [5, 12] cm
  var post2Com = 50;
  var post2Offset = 5 + ((n + 3) % 8);
  var post2Pivot = (n % 2 === 1) ? (post2Com + post2Offset) : (post2Com - post2Offset);
  var post2Correct = (post2Com > post2Pivot) ? 'CW' : 'CCW';
  var post2RawChoices = [
    { canonicalId: 'CW', text: 'ทิศตามเข็มนาฬิกา' },
    { canonicalId: 'CCW', text: 'ทิศทวนเข็มนาฬิกา' },
    { canonicalId: 'ZERO', text: 'ไม่เกิดโมเมนต์ของแรงจากน้ำหนักไม้เมตร' },
    { canonicalId: 'INSUFFICIENT', text: 'ไม่สามารถระบุทิศได้เพราะไม่ทราบมวลของไม้เมตร' }
  ];
  var post2Choices = mlShuffleSeeded_(post2RawChoices, baseSeed + '|POST-2');

  // POST-3: Rotational equilibrium in a new context
  var post3RawChoices = [
    { canonicalId: 'EQ_SUM_MOMENTS', text: 'ผลรวมขนาดโมเมนต์ของแรงทิศตามเข็มนาฬิกาเท่ากับผลรวมขนาดโมเมนต์ของแรงทิศทวนเข็มนาฬิกา' },
    { canonicalId: 'EQUAL_MASSES', text: 'มวลรวมของตุ้มน้ำหนักฝั่งซ้ายและฝั่งขวาต้องเท่ากันเสมอ' },
    { canonicalId: 'EQUAL_ARMS', text: 'ระยะห่างจากจุดหมุนถึงจุดแขวนตุ้มน้ำหนักทั้งสองฝั่งต้องเท่ากันเสมอ' },
    { canonicalId: 'EQUAL_FORCES', text: 'แรงดึงของตุ้มน้ำหนักทุกตัวต้องมีขนาดเท่ากันเสมอ' }
  ];
  var post3Choices = mlShuffleSeeded_(post3RawChoices, baseSeed + '|POST-3');

  // POST-4: Independent application — ruler weight 2.0 N, COM=50 cm, p=40 cm, masses give 0.12 N·m CCW
  // d = 10 cm = 0.10 m -> M_ruler = 2.0 * 0.10 = 0.20 N·m CW (> 0.12 N·m CCW -> tends to rotate CW)
  var post4RawChoices = [
    { canonicalId: 'APP_CORRECT', text: '0.20 N·m ทิศตามเข็มนาฬิกา และไม้เมตรมีแนวโน้มหมุนตามเข็มนาฬิกา' },
    { canonicalId: 'APP_WRONG_DIR', text: '0.20 N·m ทิศทวนเข็มนาฬิกา และไม้เมตรมีแนวโน้มหมุนทวนเข็มนาฬิกา' },
    { canonicalId: 'APP_CM_NOT_M', text: '20 N·m ทิศตามเข็มนาฬิกา และไม้เมตรมีแนวโน้มหมุนตามเข็มนาฬิกา' },
    { canonicalId: 'APP_PIVOT_AS_ARM', text: '0.80 N·m ทิศตามเข็มนาฬิกา และไม้เมตรมีแนวโน้มหมุนตามเข็มนาฬิกา' }
  ];
  var post4Choices = mlShuffleSeeded_(post4RawChoices, baseSeed + '|POST-4');

  return {
    version: ML_CONTENT_VERSION,
    teacherReviewRequired: true,
    rosterNoUsed: n,
    items: [
      {
        questionId: 'POST-1',
        section: 'POST',
        construct: 'MOMENT_ARM',
        stem: 'ไม้เมตรวางในแนวระดับ โดยมีจุดหมุนอยู่ที่ตำแหน่ง ' + post1Pivot + ' cm (สเกล 0–100 cm เพิ่มจากซ้ายไปขวา) เมื่อแขวนตุ้มน้ำหนักในแนวดิ่งที่ตำแหน่ง ' + post1Pos + ' cm แขนโมเมนต์ของแรงน้ำหนักตุ้มนี้รอบจุดหมุนมีค่าเท่าใด',
        params: { pivotCm: post1Pivot, posCm: post1Pos, rosterNo: n },
        choices: post1Choices,
        correctCanonicalId: 'CORRECT_ARM',
        correctValueCm: post1Arm
      },
      {
        questionId: 'POST-2',
        section: 'POST',
        construct: 'RULER_WEIGHT_DIRECTION',
        stem: 'ไม้เมตรสม่ำเสมอวางในแนวระดับ (สเกล 0–100 cm เพิ่มจากซ้ายไปขวา) มีจุดศูนย์กลางมวลที่ตำแหน่ง ' + post2Com + ' cm เมื่อเลื่อนจุดหมุนมาไว้ที่ตำแหน่ง ' + post2Pivot + ' cm แล้วปล่อยมือ น้ำหนักของไม้เมตรจะก่อให้เกิดโมเมนต์ของแรงรอบจุดหมุนในทิศใด',
        params: { comCm: post2Com, pivotCm: post2Pivot, offsetCm: post2Offset, rosterNo: n },
        choices: post2Choices,
        correctCanonicalId: post2Correct
      },
      {
        questionId: 'POST-3',
        section: 'POST',
        construct: 'ROTATIONAL_EQUILIBRIUM',
        stem: 'เมื่อแขวนตุ้มน้ำหนักหลายขนาดบนไม้เมตรทั้งสองข้างของจุดหมุนแล้วไม้เมตรวางนิ่งอยู่ในแนวระดับ ข้อใดอธิบายเงื่อนไขของสมดุลต่อการหมุนได้ถูกต้อง',
        params: { common: true },
        choices: post3Choices,
        correctCanonicalId: 'EQ_SUM_MOMENTS'
      },
      {
        questionId: 'POST-4',
        section: 'POST',
        construct: 'APPLICATION',
        stem: 'ไม้เมตรสม่ำเสมอหนัก 2.0 N มีจุดศูนย์กลางมวลที่ตำแหน่ง 50 cm วางบนจุดหมุนที่ตำแหน่ง 40 cm (สเกลเพิ่มจากซ้ายไปขวา) ถ้าตุ้มน้ำหนักที่แขวนอยู่ก่อให้เกิดโมเมนต์ของแรงรวม 0.12 N·m ในทิศทวนเข็มนาฬิกา โมเมนต์ของแรงเนื่องจากน้ำหนักไม้เมตรมีค่าเท่าใด และไม้เมตรมีแนวโน้มหมุนในทิศใด',
        params: { weightN: 2.0, comCm: 50, pivotCm: 40, externalCcwNm: 0.12 },
        choices: post4Choices,
        correctCanonicalId: 'APP_CORRECT'
      }
    ],
    exitTicket: {
      selfAssessOptions: ML_SELF_ASSESS_OPTIONS,
      nextStepMaxLen: 140
    }
  };
}

/** Strip ALL answer keys, canonical tags, and grading fields before sending quiz payload to a student browser! */
function mlPublicPreQuizPayload_(fullQuiz, predictUnlocked) {
  return {
    version: fullQuiz.version,
    items: fullQuiz.items.map(function (item) {
      return {
        questionId: item.questionId,
        section: item.section,
        stem: item.stem,
        choices: item.choices.map(function (c, idx) {
          return {
            choiceId: 'O' + (idx + 1),
            displayLetter: ['ก', 'ข', 'ค', 'ง'][idx],
            text: c.text
          };
        })
      };
    }),
    predictUnlocked: predictUnlocked !== false,
    predict: mlPublicPredictSpec_(fullQuiz.predict)
  };
}

function mlPublicPostQuizPayload_(fullQuiz) {
  return {
    version: fullQuiz.version,
    items: fullQuiz.items.map(function (item) {
      return {
        questionId: item.questionId,
        section: item.section,
        stem: item.stem,
        choices: item.choices.map(function (c, idx) {
          return {
            choiceId: 'O' + (idx + 1),
            displayLetter: ['ก', 'ข', 'ค', 'ง'][idx],
            text: c.text
          };
        })
      };
    }),
    exitTicket: fullQuiz.exitTicket
  };
}

/**
 * Resolve student-submitted opaque choice IDs ('O1'..'O4') to canonical misconception/answer IDs strictly server-side.
 * Allows partial/missing answers if allowPartial=true, rejects unknown option IDs.
 */
function mlResolveCanonicalAnswers_(fullQuiz, submittedAnswers, allowPartial) {
  if (!submittedAnswers || typeof submittedAnswers !== 'object' || Array.isArray(submittedAnswers)) {
    fail_('INVALID_ANSWERS');
  }
  var canonical = {};
  var rawOpaque = {};
  fullQuiz.items.forEach(function (item) {
    var val = submittedAnswers[item.questionId];
    if (val === undefined || val === null || val === '') {
      if (!allowPartial) fail_('INVALID_ANSWERS');
      canonical[item.questionId] = null;
      rawOpaque[item.questionId] = null;
      return;
    }
    var strVal = String(val).trim();
    var m = /^O([1-4])$/.exec(strVal);
    if (m) {
      var idx = Number(m[1]) - 1;
      var ch = item.choices[idx];
      if (!ch) fail_('INVALID_ANSWERS');
      canonical[item.questionId] = ch.canonicalId;
      rawOpaque[item.questionId] = strVal;
      return;
    }
    fail_('INVALID_ANSWERS');
  });
  return { canonical: canonical, opaque: rawOpaque };
}

/** Server-only grading for Precheck Q1–Q3 (Predict Q4 is NOT scored). */
function mlGradePre_(fullQuiz, canonicalAnswers) {
  var q1 = canonicalAnswers['PRE-1'] || null;
  var q2 = canonicalAnswers['PRE-2'] || null;
  var q3 = canonicalAnswers['PRE-3'] || null;
  var c1 = q1 ? (q1 === fullQuiz.items[0].correctCanonicalId ? 1 : 0) : null;
  var c2 = q2 ? (q2 === fullQuiz.items[1].correctCanonicalId ? 1 : 0) : null;
  var c3 = q3 ? (q3 === fullQuiz.items[2].correctCanonicalId ? 1 : 0) : null;
  var allGraded = c1 !== null && c2 !== null && c3 !== null;
  return {
    pre_correct_q1: c1,
    pre_correct_q2: c2,
    pre_correct_q3: c3,
    pre_raw_score: allGraded ? (c1 + c2 + c3) : null
  };
}

/** Server-only grading for Postcheck Q1–Q4 (Exit-5 & Exit-6 are NOT scored). */
function mlGradePost_(fullQuiz, canonicalAnswers) {
  var q1 = canonicalAnswers['POST-1'] || null;
  var q2 = canonicalAnswers['POST-2'] || null;
  var q3 = canonicalAnswers['POST-3'] || null;
  var q4 = canonicalAnswers['POST-4'] || null;
  var c1 = q1 ? (q1 === fullQuiz.items[0].correctCanonicalId ? 1 : 0) : null;
  var c2 = q2 ? (q2 === fullQuiz.items[1].correctCanonicalId ? 1 : 0) : null;
  var c3 = q3 ? (q3 === fullQuiz.items[2].correctCanonicalId ? 1 : 0) : null;
  var c4 = q4 ? (q4 === fullQuiz.items[3].correctCanonicalId ? 1 : 0) : null;
  var allGraded = c1 !== null && c2 !== null && c3 !== null && c4 !== null;
  return {
    post_correct_q1: c1,
    post_correct_q2: c2,
    post_correct_q3: c3,
    post_correct_q4: c4,
    post_raw_score: allGraded ? (c1 + c2 + c3 + c4) : null
  };
}

/**
 * General Worksheet A physical equilibrium calculator (blueprint §6.2):
 * x = p - [m1*(a - p) + m_meter*(c - p)] / m2
 */
function mlWorksheetAEquilibrium_(params) {
  var p = Number(params.pivotCm);
  var a = Number(params.leftPosCm != null ? params.leftPosCm : 20);
  var m1 = Number(params.leftMassG != null ? params.leftMassG : 100);
  var m2 = Number(params.rightMassG != null ? params.rightMassG : 50);
  var mMeter = Number(params.meterMassG);
  var c = Number(params.comCm != null ? params.comCm : 50);
  if (!Number.isFinite(p) || !Number.isFinite(a) || !Number.isFinite(m1) || !Number.isFinite(m2) || m2 <= 0 || !Number.isFinite(mMeter) || !Number.isFinite(c)) {
    fail_('INVALID_REQUEST');
  }
  var x = p - (m1 * (a - p) + mMeter * (c - p)) / m2;
  var feasible = x >= 2 && x <= 98 && Math.abs(x - p) >= 2;
  var netMomentCheck = mlSignedMomentNm_(m1, a, p) + mlSignedMomentNm_(mMeter, c, p) + mlSignedMomentNm_(m2, x, p);
  return {
    pivotCm: p,
    leftPosCm: a,
    leftMassG: m1,
    rightMassG: m2,
    meterMassG: mMeter,
    comCm: c,
    expectedPosCm: Math.round(x * 100) / 100,
    feasible: feasible,
    netMomentNm: Math.round(netMomentCheck * 1e9) / 1e9
  };
}
