/**
 * Moment Lab Classroom V2.0 — Cartoon-Realistic Physics Lab SVG & Exact Lever Simulation.
 * Scale strictly linear 0–100 cm left->right. Hanging masses always hang vertically along gravity
 * from their exact rotated attachment point on the tilted meter stick.
 */

function beam(light = true) {
  const dark = !light;
  const bg = dark ? '#0b0f17' : '#ffffff';
  const rulerFill = 'url(#heroWoodGrad)';
  const labelColor = dark ? '#ffffff' : '#0f172a';
  const accent = dark ? '#38bdf8' : '#1d4ed8';
  const cordCol1 = dark ? '#93c5fd' : '#1e3a8a';
  const cordCol2 = dark ? '#7dd3fc' : '#0369a1';
  return `<div class="beam-visual ${light ? '' : 'banner-beam'}" aria-hidden="true"><svg viewBox="0 0 460 226">
    <defs>
      <linearGradient id="heroWoodGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fef3c7"/><stop offset="50%" stop-color="#f6d58e"/><stop offset="100%" stop-color="#dfa952"/></linearGradient>
      <linearGradient id="heroMass1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#2563eb"/><stop offset="100%" stop-color="#1d4ed8"/></linearGradient>
      <linearGradient id="heroMass2" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0ea5e9"/><stop offset="100%" stop-color="#0284c7"/></linearGradient>
    </defs>
    <rect x="0" y="0" width="460" height="226" rx="18" fill="${bg}"/>
    <circle cx="230" cy="108" r="88" fill="none" stroke="${accent}" stroke-opacity="${dark ? '.22' : '.12'}" stroke-width="1.5"/>
    <circle cx="230" cy="108" r="118" fill="none" stroke="${accent}" stroke-opacity="${dark ? '.12' : '.07'}" stroke-width="1"/>
    <g class="beam-rotor">
      <rect x="66" y="96" width="328" height="16" rx="6" fill="${rulerFill}" stroke="#9a6418" stroke-width="1.4"/>
      <path d="M84 96v7m18-7v5m18-5v7m18-7v5m18-5v7m18-7v5m18-5v7m18-7v5m18-5v7m18-7v5m18-5v7m18-7v5m18-5v7m18-7v5m18-5v7m18-7v5m18-5v7" stroke="#5c390b" stroke-width="1.2" opacity=".8"/>
      <line x1="126" y1="112" x2="126" y2="148" stroke="${cordCol1}" stroke-width="2.2"/>
      <rect x="102" y="148" width="48" height="32" rx="8" fill="url(#heroMass1)" stroke="${dark ? '#93c5fd' : '#1e40af'}" stroke-width="1.5"/>
      <text x="126" y="169" fill="#ffffff" font-size="11" font-weight="700" text-anchor="middle" font-family="Prompt,sans-serif">100 g</text>
      <line x1="334" y1="112" x2="334" y2="152" stroke="${cordCol2}" stroke-width="2.2"/>
      <rect x="313" y="152" width="42" height="26" rx="8" fill="url(#heroMass2)" stroke="${dark ? '#7dd3fc' : '#0369a1'}" stroke-width="1.5"/>
      <text x="334" y="169" fill="#ffffff" font-size="11" font-weight="700" text-anchor="middle" font-family="Prompt,sans-serif">50 g</text>
      <path d="M126 76h98m12 0h98" stroke="${accent}" stroke-width="1.6" stroke-dasharray="4 4"/>
      <text x="175" y="68" fill="${labelColor}" font-size="12" font-weight="700" text-anchor="middle" font-family="Prompt,sans-serif">d₁</text>
      <text x="285" y="68" fill="${labelColor}" font-size="12" font-weight="700" text-anchor="middle" font-family="Prompt,sans-serif">d₂</text>
    </g>
    <polygon points="230,112 212,158 248,158" fill="${dark ? '#2563eb' : '#1e40af'}" stroke="${accent}" stroke-width="1.6"/>
    <rect x="196" y="158" width="68" height="10" rx="5" fill="${dark ? '#38bdf8' : '#0f172a'}"/>
    <circle cx="230" cy="104" r="5" fill="#ffffff" stroke="${accent}" stroke-width="2.5"/>
    <text x="230" y="205" fill="${labelColor}" text-anchor="middle" font-size="11" font-weight="600" font-family="Prompt,sans-serif">โมเมนต์ของแรง · สมดุลต่อการหมุน (ΣM ทวนเข็ม = ΣM ตามเข็ม)</text>
  </svg></div>`;
}

/** Pure physics computation for the beam simulator (SI units, g = 9.8 m/s²). */
function computeBeamSim(spec, rightPosCm) {
  const pivot = Number(spec?.pivotCm ?? 50);
  const leftPos = Number(spec?.leftPosCm ?? 40);
  const m1g = Number(spec?.leftMassG ?? 100);
  const m2g = Number(spec?.rightMassG ?? 50);
  const x = Number(rightPosCm);
  const d1Cm = pivot - leftPos;
  const d2Cm = x - pivot;
  const g = 9.8;
  const f1N = (m1g / 1000) * g;
  const f2N = (m2g / 1000) * g;
  const mCcwNm = f1N * (d1Cm / 100);
  const mCwNm = f2N * (d2Cm / 100);
  const netNm = mCcwNm - mCwNm; // + CCW, - CW
  const balanced = Math.abs(netNm) < 1e-4;
  // In SVG rotate(+deg) is clockwise; netNm > 0 (CCW) tilts left side down -> negative deg
  const tiltDeg = balanced ? 0 : Math.max(-10, Math.min(10, -netNm * 115));
  const tendency = balanced
    ? 'สมดุลต่อการหมุน! (ΣM ทวนเข็ม = ΣM ตามเข็ม)'
    : netNm > 0
      ? 'เอียงทวนเข็มนาฬิกา (ฝั่งซ้ายมีโมเมนต์มากกว่า)'
      : 'เอียงตามเข็มนาฬิกา (ฝั่งขวามีโมเมนต์มากกว่า)';
  return {
    d1Cm: Math.round(d1Cm * 10) / 10,
    d2Cm: Math.round(d2Cm * 10) / 10,
    f1N: Math.round(f1N * 1000) / 1000,
    f2N: Math.round(f2N * 1000) / 1000,
    mCcwNm: Math.round(mCcwNm * 10000) / 10000,
    mCwNm: Math.round(mCwNm * 10000) / 10000,
    netNm: Math.round(netNm * 10000) / 10000,
    balanced,
    tiltDeg: Math.round(tiltDeg * 100) / 100,
    tendency
  };
}

/**
 * Cartoon-realistic physics lab SVG renderer for Predict Q4 & Beam Simulator.
 * - Strictly accurate 0–100 cm linear scale left -> right
 * - Hanging weights ALWAYS hang straight down vertically from exact rotated hook points
 * - NEVER reveals solution position unless opts.revealPosCm is explicitly provided
 */
function renderPredictDiagram(spec, opts = {}) {
  if (!spec) return '';
  const dark = Boolean(opts.dark);
  const uid = 'sim' + Math.random().toString(36).slice(2, 7);
  const pivotCm = Number(spec.pivotCm ?? 50);
  const comCm = Number(spec.comCm ?? 50);
  const leftPosCm = Number(spec.leftPosCm ?? 40);
  const leftMassG = Number(spec.leftMassG ?? 100);
  const rightMassG = Number(spec.rightMassG ?? 50);
  const revealPosCm = opts.revealPosCm != null && Number.isFinite(Number(opts.revealPosCm))
    ? Number(opts.revealPosCm)
    : null;
  const simulate = Boolean(opts.simulate && revealPosCm != null);

  const leftX = 50;
  const rightX = 590;
  const span = rightX - leftX; // 540 px -> 5.4 px per cm
  const toX = cm => leftX + (cm / 100) * span;
  const beamY = 104;
  const pivotX = toX(pivotCm);
  const comX = toX(comCm);
  const m1X = toX(leftPosCm);
  const m2X = revealPosCm != null ? toX(revealPosCm) : null;

  let tiltDeg = 0;
  let simInfo = null;
  if (simulate) {
    simInfo = computeBeamSim(spec, revealPosCm);
    tiltDeg = simInfo.tiltDeg;
  } else if (revealPosCm != null) {
    simInfo = computeBeamSim(spec, revealPosCm);
  }
  const rad = tiltDeg * Math.PI / 180;
  const rotPoint = (x, y) => {
    const dx = x - pivotX;
    const dy = y - beamY;
    return {
      x: Math.round((pivotX + dx * Math.cos(rad) - dy * Math.sin(rad)) * 10) / 10,
      y: Math.round((beamY + dx * Math.sin(rad) + dy * Math.cos(rad)) * 10) / 10
    };
  };

  const bgTop = dark ? '#0a0d14' : '#ffffff';
  const bgBot = dark ? '#0a0d14' : '#ffffff';
  const border = dark ? '#334155' : '#cbd5e1';
  const textMain = dark ? '#ffffff' : '#0f172a';
  const textMuted = dark ? '#cbd5e1' : '#334155';
  const accent = dark ? '#38bdf8' : '#1d4ed8';
  const balanceColor = dark ? '#4ade80' : '#15803d';

  // Build crystal-clear ruler scale ticks (5 cm minor, 10 cm major with bold readable numbers)
  let ticks = '';
  for (let cm = 0; cm <= 100; cm += 5) {
    const x = toX(cm);
    const major = cm % 10 === 0;
    ticks += `<line x1="${x}" y1="${beamY - 10}" x2="${x}" y2="${beamY - (major ? 1 : 4)}" stroke="#5c390b" stroke-width="${major ? 1.6 : 1}"/>`;
    ticks += `<line x1="${x}" y1="${beamY + 10}" x2="${x}" y2="${beamY + (major ? 3 : 6)}" stroke="#5c390b" stroke-width="${major ? 1.2 : 0.8}" opacity=".65"/>`;
    if (major) {
      ticks += `<text x="${x}" y="${beamY - 16}" fill="${textMain}" font-size="10.5" font-weight="700" text-anchor="middle" font-family="Prompt,Tahoma,sans-serif">${cm}</text>`;
    }
  }

  // Exact vertically-hanging cartoon lab weight helper (gravity straight down!)
  function renderHangingWeight(hookPt, massG, posCm, colorId, strokeCol, forceN, isTall) {
    const w = isTall ? 46 : 42;
    const h = isTall ? 34 : 26;
    const cordLen = Math.max(46, 174 - hookPt.y);
    const topY = Math.round(hookPt.y + cordLen);
    const botY = topY + h;
    return `
      <circle cx="${hookPt.x}" cy="${hookPt.y}" r="3.5" fill="#fff" stroke="${strokeCol}" stroke-width="2"/>
      <line x1="${hookPt.x}" y1="${hookPt.y + 3}" x2="${hookPt.x}" y2="${topY - 4}" stroke="${dark ? '#bae6fd' : '#1e3a8a'}" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M${hookPt.x - 4} ${topY - 4} a4 4 0 0 1 8 0" fill="none" stroke="${strokeCol}" stroke-width="2"/>
      <rect x="${hookPt.x - w / 2}" y="${topY}" width="${w}" height="${h}" rx="8" fill="url(#${colorId})" stroke="${strokeCol}" stroke-width="1.6"/>
      <rect x="${hookPt.x - w / 2 + 5}" y="${topY + 4}" width="${w - 10}" height="4" rx="2" fill="#ffffff" opacity=".32"/>
      <text x="${hookPt.x}" y="${topY + h / 2 + 5}" fill="#ffffff" font-size="12" font-weight="700" text-anchor="middle" font-family="Prompt,Tahoma,sans-serif">${massG} g</text>
      <line x1="${hookPt.x}" y1="${botY + 3}" x2="${hookPt.x}" y2="${botY + 17}" stroke="${strokeCol}" stroke-width="2"/>
      <polygon points="${hookPt.x},${botY + 21} ${hookPt.x - 4.5},${botY + 14} ${hookPt.x + 4.5},${botY + 14}" fill="${strokeCol}"/>
      <text x="${hookPt.x}" y="${botY + 33}" fill="${textMain}" font-size="10.5" font-weight="700" text-anchor="middle" font-family="Prompt,Tahoma,sans-serif">${posCm} cm</text>
      ${forceN != null ? `<text x="${hookPt.x}" y="${botY + 46}" fill="${textMuted}" font-size="9.5" text-anchor="middle" font-family="Prompt,Tahoma,sans-serif">F = ${forceN.toFixed(2)} N</text>` : ''}
    `;
  }

  const h1 = rotPoint(m1X, beamY + 10);
  const f1N = (leftMassG / 1000) * 9.8;
  const leftWeightSvg = renderHangingWeight(h1, leftMassG, leftPosCm, `${uid}_m1`, '#1d4ed8', simulate ? f1N : null, true);

  let rightWeightSvg = '';
  let armGuidesSvg = '';
  let tendencyArcSvg = '';

  if (m2X != null) {
    const h2 = rotPoint(m2X, beamY + 10);
    const f2N = (rightMassG / 1000) * 9.8;
    rightWeightSvg = renderHangingWeight(h2, rightMassG, revealPosCm, `${uid}_m2`, '#0284c7', simulate ? f2N : null, false);
    const d1 = pivotCm - leftPosCm;
    const d2 = Math.round((revealPosCm - pivotCm) * 10) / 10;
    const d1LabelX = Math.min((m1X + pivotX) / 2, pivotX - 42);
    const d2LabelX = Math.max((pivotX + m2X) / 2, pivotX + 42);
    armGuidesSvg = `
      <line x1="${m1X}" y1="${beamY - 38}" x2="${pivotX - 4}" y2="${beamY - 38}" stroke="${accent}" stroke-width="1.8" stroke-dasharray="4 3"/>
      <rect x="${d1LabelX - 33}" y="${beamY - 56}" width="66" height="16" rx="8" fill="${dark ? '#1e293b' : '#dbeafe'}"/>
      <text x="${d1LabelX}" y="${beamY - 44}" fill="${accent}" font-size="10.5" font-weight="700" text-anchor="middle" font-family="Prompt,sans-serif">d₁ = ${d1} cm</text>
      <line x1="${pivotX + 4}" y1="${beamY - 38}" x2="${m2X}" y2="${beamY - 38}" stroke="${dark ? '#38bdf8' : '#0369a1'}" stroke-width="1.8" stroke-dasharray="4 3"/>
      <rect x="${d2LabelX - 33}" y="${beamY - 56}" width="66" height="16" rx="8" fill="${dark ? '#1e293b' : '#e0f2fe'}"/>
      <text x="${d2LabelX}" y="${beamY - 44}" fill="${dark ? '#7dd3fc' : '#0369a1'}" font-size="10.5" font-weight="700" text-anchor="middle" font-family="Prompt,sans-serif">d₂ = ${d2} cm</text>
    `;
    if (simulate && simInfo) {
      if (simInfo.balanced) {
        tendencyArcSvg = `
          <rect x="${pivotX - 66}" y="22" width="132" height="24" rx="12" fill="${balanceColor}" opacity=".18" stroke="${balanceColor}" stroke-width="1.4"/>
          <text x="${pivotX}" y="38" fill="${balanceColor}" font-size="11.5" font-weight="700" text-anchor="middle" font-family="Prompt,sans-serif">✓ สมดุลต่อการหมุน!</text>
        `;
      } else if (simInfo.netNm > 0) {
        tendencyArcSvg = `
          <path d="M ${pivotX - 28} ${beamY - 4} A 30 30 0 0 0 ${pivotX - 18} ${beamY + 22}" fill="none" stroke="#2563eb" stroke-width="2.5" stroke-linecap="round"/>
          <polygon points="${pivotX - 15},${beamY + 25} ${pivotX - 23},${beamY + 20} ${pivotX - 15},${beamY + 16}" fill="#2563eb"/>
          <rect x="${pivotX - 78}" y="22" width="156" height="24" rx="12" fill="#2563eb" opacity=".15" stroke="#2563eb" stroke-width="1.2"/>
          <text x="${pivotX}" y="38" fill="${dark ? '#93c5fd' : '#1d4ed8'}" font-size="11" font-weight="700" text-anchor="middle" font-family="Prompt,sans-serif">↺ แนวโน้มหมุนทวนเข็ม</text>
        `;
      } else {
        tendencyArcSvg = `
          <path d="M ${pivotX + 28} ${beamY - 4} A 30 30 0 0 1 ${pivotX + 18} ${beamY + 22}" fill="none" stroke="#0284c7" stroke-width="2.5" stroke-linecap="round"/>
          <polygon points="${pivotX + 15},${beamY + 25} ${pivotX + 23},${beamY + 20} ${pivotX + 15},${beamY + 16}" fill="#0284c7"/>
          <rect x="${pivotX - 78}" y="22" width="156" height="24" rx="12" fill="#0284c7" opacity=".15" stroke="#0284c7" stroke-width="1.2"/>
          <text x="${pivotX}" y="38" fill="${dark ? '#7dd3fc' : '#0369a1'}" font-size="11" font-weight="700" text-anchor="middle" font-family="Prompt,sans-serif">↻ แนวโน้มหมุนตามเข็ม</text>
        `;
      }
    }
  } else {
    const zoneStart = toX(58);
    const zoneEnd = toX(96);
    const zoneMid = (zoneStart + zoneEnd) / 2;
    rightWeightSvg = `
      <rect x="${zoneStart}" y="${beamY + 68}" width="${zoneEnd - zoneStart}" height="56" rx="12" fill="${dark ? '#0ea5e922' : '#e0f2feaa'}" stroke="#0284c7" stroke-width="1.8" stroke-dasharray="6 4"/>
      <text x="${zoneMid}" y="${beamY + 92}" fill="${dark ? '#7dd3fc' : '#0369a1'}" font-size="12.5" font-weight="700" text-anchor="middle" font-family="Prompt,Tahoma,sans-serif">แขวนตุ้ม ${rightMassG} g ที่ตำแหน่งใด?</text>
      <text x="${zoneMid}" y="${beamY + 111}" fill="${textMuted}" font-size="11" text-anchor="middle" font-family="Prompt,Tahoma,sans-serif">ตำแหน่ง x = ? cm (ฝั่งขวาของจุดหมุน)</text>
    `;
  }

  const titleText = `แผนภาพไม้เมตร 0–100 ซม. จุดหมุนและจุดศูนย์กลางมวลที่ ${pivotCm} ซม. แขวนตุ้ม ${leftMassG} กรัม ที่ ${leftPosCm} ซม. ถามตำแหน่งแขวนตุ้ม ${rightMassG} กรัม`;

  return `<div class="predict-svg-wrap ${dark ? 'dark' : ''}">
    <svg viewBox="0 0 640 296" role="img" aria-label="${titleText}">
      <title>${titleText}</title>
      <defs>
        <linearGradient id="${uid}_bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${bgTop}"/><stop offset="100%" stop-color="${bgBot}"/></linearGradient>
        <linearGradient id="${uid}_wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fef9c3"/><stop offset="48%" stop-color="#f7d78c"/><stop offset="100%" stop-color="#dfa84e"/></linearGradient>
        <linearGradient id="${uid}_m1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#2563eb"/><stop offset="100%" stop-color="#1e40af"/></linearGradient>
        <linearGradient id="${uid}_m2" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0ea5e9"/><stop offset="100%" stop-color="#0369a1"/></linearGradient>
      </defs>

      <rect x="4" y="4" width="632" height="288" rx="18" fill="url(#${uid}_bg)" stroke="${border}" stroke-width="1.5"/>
      <text x="24" y="25" fill="${textMuted}" font-size="11" font-weight="600" font-family="Prompt,Tahoma,sans-serif">สเกลไม้เมตร (cm) เพิ่มจากซ้าย → ขวา</text>
      <text x="616" y="25" fill="${accent}" font-size="11" font-weight="700" text-anchor="end" font-family="Prompt,Tahoma,sans-serif">จุดหมุน = COM = ${pivotCm} cm</text>
      ${tendencyArcSvg}

      <!-- Lab metal fulcrum stand with integrated label badge (zero text collision!) -->
      <polygon points="${pivotX},${beamY + 10} ${pivotX - 13},${beamY + 42} ${pivotX + 13},${beamY + 42}" fill="${dark ? '#2563eb' : '#1d4ed8'}" stroke="${dark ? '#7dd3fc' : '#0f172a'}" stroke-width="1.6"/>
      <rect x="${pivotX - 44}" y="${beamY + 42}" width="88" height="20" rx="8" fill="${dark ? '#1e293b' : '#0f172a'}" stroke="${accent}" stroke-width="1.4"/>
      <text x="${pivotX}" y="${beamY + 55.5}" fill="#ffffff" font-size="10" font-weight="700" text-anchor="middle" font-family="Prompt,Tahoma,sans-serif">จุดหมุน ${pivotCm} cm</text>

      <!-- Tilted cartoon wooden meter stick -->
      <g class="predict-beam-rotor" transform="rotate(${tiltDeg} ${pivotX} ${beamY})">
        <rect x="${leftX - 10}" y="${beamY - 10}" width="${span + 20}" height="20" rx="6" fill="url(#${uid}_wood)" stroke="#9a6418" stroke-width="1.5"/>
        <rect x="${leftX - 6}" y="${beamY - 8}" width="${span + 12}" height="3" rx="1.5" fill="#ffffff" opacity=".45"/>
        ${ticks}
        <!-- Center of mass / pivot pin -->
        <circle cx="${comX}" cy="${beamY}" r="5.5" fill="${simulate && simInfo?.balanced ? balanceColor : '#ffffff'}" stroke="${accent}" stroke-width="2.4"/>
      </g>

      <!-- Arm guides (shown horizontally above beam) -->
      ${armGuidesSvg}

      <!-- Vertically hanging lab weights (always straight down along gravity!) -->
      ${leftWeightSvg}
      ${rightWeightSvg}

      <text x="320" y="281" fill="${textMuted}" font-size="10.5" font-weight="500" text-anchor="middle" font-family="Prompt,Tahoma,sans-serif">${simulate && simInfo ? simInfo.tendency + ' · มุมเอียงจำลองเพื่อเทียบกับการทดลองจริง' : 'แผนภาพจำลองสเกลจริง 0–100 cm · ตุ้มน้ำหนักแขวนแนวดิ่งตามแรงโน้มถ่วง'}</text>
    </svg>
  </div>`;
}
