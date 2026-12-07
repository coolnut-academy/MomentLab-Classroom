"""Full 30-student ม.4/2 Test-on-Product E2E runner & Curated Lesson-Plan Image Capturer.

Supports:
  - Local verification against local_v2_server.mjs:  python scripts/run_m42_product_test.py --local
  - Live production run (GitHub Pages + live GAS):   python scripts/run_m42_product_test.py --prod

Curates ONLY directly insertable lesson-plan screenshots into root `lesson-plan-images/`
(zero temp files, zero report JSON, zero preview banner, zero toast obstruction).
Temporary synthetic worksheets and telemetry report are stored separately in `.private/m42-prod-run/`.
"""
from pathlib import Path
import argparse
import base64
import csv
import json
import shutil
import statistics
import subprocess
import sys
import time
import urllib.request
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
MOCK_CSV_PATH = ROOT / '.private/ML_Students_M4_2_mock.csv'
LINKED_WEBAPP_PATH = ROOT / '.private/linked-webapp.json'
TEACHER_SECRET_PATH = ROOT / '.private/teacher-access.txt'
GH_PAGES_URL = 'https://coolnut-academy.github.io/MomentLab-Classroom/'

GROUPS_PLAN = [
    ('G01', ['94201', '94202', '94203', '94204']),
    ('G02', ['94205', '94206', '94207', '94208']),
    ('G03', ['94209', '94210', '94211', '94212']),
    ('G04', ['94213', '94214', '94215', '94216']),
    ('G05', ['94217', '94218', '94219', '94220']),
    ('G06', ['94221', '94222', '94223', '94224']),
    ('G07', ['94225', '94226', '94227']),
    ('G08', ['94228', '94229', '94230']),
]

PREDICT_REASONS_POOL = [
    'ตุ้ม 50 g เบากว่าครึ่งหนึ่ง จึงต้องแขวนห่างจุดหมุนเป็น 2 เท่า (20 cm → ตำแหน่ง 70 cm)',
    'ใช้สมการ m₁·d₁ = m₂·d₂ ได้ 100×10 = 50×d₂ ดังนั้น d₂ = 20 cm อยู่ตำแหน่ง 70 cm',
    'ฝั่งซ้ายห่าง 10 cm มวล 100 g ฝั่งขวามวล 50 g ต้องไกลกว่าสองเท่าจึงวางที่ 70 cm',
    'คิดว่าต้องวางไกลกว่า 10 cm เพราะมวลน้อยกว่า น่าจะประมาณ 65 cm',
    'วางสมมาตรที่ 60 cm เพราะระยะจากจุดหมุน 50 cm เท่ากับ 10 cm เหมือนฝั่งซ้าย',
    'มวลน้อยกว่าครึ่งหนึ่ง แขนโมเมนต์ต้องยาวขึ้นเป็น 20 cm จากจุดหมุน 50 cm คือ 70 cm',
    'น่าจะวางแถว 75 cm เพื่อให้โมเมนต์ตามเข็มพอดีกับฝั่งซ้าย',
    'น้ำหนักไม้เมตรอยู่ตรงจุดหมุน 50 cm พอดี จึงเทียบแค่ 100×10 = 50×20 ได้ที่ 70 cm',
    'เดาว่าวางที่ 80 cm เพราะตุ้ม 50 g เบามากต้องขยับไปใกล้ปลายไม้',
    'คำนวณโมเมนต์ทวนเข็ม = 0.98×0.10 = 0.098 N·m ฝั่งขวาใช้ d = 0.20 m คือ 70 cm',
]

PEER_COMMENTS_BY_FROM = {
    'G01': (3, 'วัดแขนโมเมนต์จากจุดหมุน 50 cm ถูกต้อง แสดงวิธีคิด ΣM ทวนเข็ม = ΣM ตามเข็ม และสรุปผลทดลองชัดเจน'),
    'G02': (3, 'บันทึกตำแหน่งตุ้มครบทั้ง 3 การทดลอง คำนวณหน่วย SI ถูกต้อง และอธิบายผลคลาดเคลื่อนจากแรงเสียดทานได้ดี'),
    'G03': (2, 'คำนวณตำแหน่งสมดุลถูกต้อง แต่อยากให้ระบุทิศโมเมนต์ของน้ำหนักไม้เมตรเมื่อเลื่อนจุดหมุนให้ชัดขึ้น'),
    'G04': (3, 'แผนภาพไม้เมตรชัดเจน แยกแยะตำแหน่งบนสเกลกับแขนโมเมนต์ได้ถูกต้อง ครบถ้วนทุกขั้นตอน'),
    'G05': (2, 'วิธีคำนวณถูกแล้ว ควรเพิ่มหน่วย N·m ในบรรทัดสรุปและอธิบายเหตุผลเมื่อมวลไม่เท่ากันให้ละเอียดขึ้น'),
    'G06': (3, 'เปรียบเทียบค่าทางทฤษฎีกับผลทดลองจริงได้ชัดเจน อธิบายสาเหตุที่จุดหมุนตรง COM ไม่เกิดโมเมนต์ได้ดี'),
    'G07': (3, 'เขียนสมการสมดุลต่อการหมุนครบถ้วน อ่านง่าย และสรุปเงื่อนไขสมดุลได้ตรงประเด็น'),
    'G08': (3, 'จัดตารางบันทึกผลเป็นระเบียบ คำนวณแขนโมเมนต์แม่นยำ และอธิบายทิศตามเข็ม–ทวนเข็มได้ชัดเจนมาก'),
}

EXIT_NEXT_STEPS_POOL = [
    'เข้าใจการวัดแขนโมเมนต์จากจุดหมุนแล้ว จะฝึกโจทย์ที่มีจุดหมุนเยื้องจากจุดศูนย์กลางมวลเพิ่ม',
    'ได้ทดลองจริงแล้วเห็นชัดว่าต้องเทียบโมเมนต์ไม่ใช่เทียบมวล จะทบทวนใบงาน B อีกครั้ง',
    'เข้าใจเรื่องน้ำหนักไม้เมตรมากขึ้น จะลองฝึกเปลี่ยนหน่วย cm เป็น m ให้คล่องและไม่ผิดพลาด',
    'ยังสับสนเล็กน้อยตอนมีแรงหลายแรงพร้อมกัน อยากฝึกแยกโมเมนต์ตามเข็มและทวนเข็มเพิ่มเติม',
    'แยกตำแหน่งบนสเกลกับระยะแขนโมเมนต์ได้แล้ว จะฝึกทำโจทย์ประยุกต์ในชีวิตประจำวันเพิ่ม',
    'เพื่อนช่วยแนะนำตอนใบงาน A ทำให้เข้าใจจุดผิดเดิม จะทบทวนการตั้งสมการ ΣM ทวนเข็ม = ΣM ตามเข็ม',
]


def load_mock_roster():
    with MOCK_CSV_PATH.open('r', encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))


def render_worksheet_pngs(browser, ws_dir: Path, students_by_id: dict):
    """Render realistic synthetic Thai Worksheet A pages (Page 1 & Page 2) for G01..G08 using Chromium."""
    ws_dir.mkdir(parents=True, exist_ok=True)
    ctx = browser.new_context(viewport={'width': 900, 'height': 1200}, device_scale_factor=1)
    page = ctx.new_page()
    paths = {}

    for idx, (gid, member_ids) in enumerate(GROUPS_PLAN):
        member_line = ', '.join(
            f"{students_by_id[sid]['first_name']} (เลขที่ {students_by_id[sid]['student_no']})"
            for sid in member_ids
        )
        exp_pos = [70.0, 69.8, 70.2, 70.0, 69.9, 70.1, 70.0, 69.7][idx]
        p1_html = f"""<!doctype html><html lang="th"><head><meta charset="utf-8">
        <style>
          body{{margin:0;padding:36px;background:#ffffff;font-family:"IBM Plex Sans Thai","Leelawadee UI",Tahoma,sans-serif;color:#0f172a}}
          .sheet{{border:2px solid #334155;border-radius:12px;padding:28px;background:#fff;min-height:1080px;box-sizing:border-box}}
          .hdr{{background:#f1f5f9;border:1.5px solid #475569;border-radius:10px;padding:14px 18px;margin-bottom:22px}}
          .hdr h1{{margin:0 0 6px;font-size:22px;color:#0f172a}}
          .hdr p{{margin:2px 0;font-size:14px;color:#334155}}
          h2{{font-size:18px;color:#1d4ed8;border-bottom:2px solid #cbd5e1;padding-bottom:6px;margin:20px 0 12px}}
          table{{width:100%;border-collapse:collapse;margin:12px 0;font-size:15px}}
          th,td{{border:1.5px solid #64748b;padding:10px 12px;text-align:center}}
          th{{background:#f1f5f9;color:#0f172a}}
          .hand{{color:#1d4ed8;font-size:17px;font-weight:600;line-height:1.8}}
          .box{{border:1.5px dashed #3b82f6;border-radius:10px;padding:16px;background:#f8fafc;margin-top:14px}}
        </style></head><body><div class="sheet">
          <div class="hdr">
            <h1>ใบงาน A (หน้า 1/2) · กิจกรรมทดลองเรื่อง โมเมนต์ของแรงและสมดุลต่อการหมุน</h1>
            <p><strong>ห้อง:</strong> ม.4/2 (ชุดข้อมูลจำลอง) &nbsp;|&nbsp; <strong>กลุ่ม:</strong> {gid}</p>
            <p><strong>สมาชิกกลุ่ม:</strong> {member_line}</p>
          </div>
          <h2>1. แผนภาพการจัดอุปกรณ์ทดลองไม้เมตร (สเกล 0–100 cm)</h2>
          <svg viewBox="0 0 760 190" width="100%" style="background:#ffffff;border:1.5px solid #cbd5e1;border-radius:8px">
            <rect x="60" y="65" width="640" height="18" rx="4" fill="#f6d58e" stroke="#9a6418" stroke-width="2"/>
            <polygon points="380,83 364,125 396,125" fill="#1d4ed8"/>
            <text x="380" y="145" text-anchor="middle" font-size="14" font-weight="700" fill="#0f172a">จุดหมุน = COM = 50 cm</text>
            <line x1="316" y1="83" x2="316" y2="128" stroke="#1d4ed8" stroke-width="2.5"/>
            <rect x="286" y="128" width="60" height="32" rx="6" fill="#1d4ed8"/>
            <text x="316" y="149" text-anchor="middle" font-size="14" fill="#fff" font-weight="700">100 g</text>
            <text x="316" y="55" text-anchor="middle" font-size="13" fill="#0f172a">40 cm (d₁=10 cm)</text>
            <line x1="508" y1="83" x2="508" y2="128" stroke="#0369a1" stroke-width="2.5"/>
            <rect x="478" y="128" width="60" height="32" rx="6" fill="#0369a1"/>
            <text x="508" y="149" text-anchor="middle" font-size="14" fill="#fff" font-weight="700">50 g</text>
            <text x="508" y="55" text-anchor="middle" font-size="13" fill="#0f172a">{exp_pos:.1f} cm (d₂≈20 cm)</text>
          </svg>
          <h2>2. ตารางบันทึกผลการทดลอง (g = 9.8 m/s²)</h2>
          <table>
            <thead><tr><th>การทดลอง</th><th>มวลซ้าย (g)</th><th>ตำแหน่งซ้าย (cm)</th><th>d₁ (m)</th><th>มวลขวา (g)</th><th>ตำแหน่งขวาจริง (cm)</th><th>d₂ (m)</th></tr></thead>
            <tbody class="hand">
              <tr><td>ครั้งที่ 1</td><td>100</td><td>40.0</td><td>0.10</td><td>50</td><td>{exp_pos:.1f}</td><td>{(exp_pos-50)/100:.3f}</td></tr>
              <tr><td>ครั้งที่ 2</td><td>100</td><td>35.0</td><td>0.15</td><td>50</td><td>80.0</td><td>0.300</td></tr>
              <tr><td>ครั้งที่ 3</td><td>150</td><td>40.0</td><td>0.10</td><td>100</td><td>65.0</td><td>0.150</td></tr>
            </tbody>
          </table>
          <h2>3. การคำนวณตรวจสอบเงื่อนไขสมดุลต่อการหมุน</h2>
          <div class="box hand">
            • โมเมนต์ทวนเข็มนาฬิกา: M<sub>ทวน</sub> = F₁ × d₁ = (0.100 × 9.8) × 0.10 = 0.098 N·m<br>
            • โมเมนต์ตามเข็มนาฬิกา: M<sub>ตาม</sub> = F₂ × d₂ = (0.050 × 9.8) × {(exp_pos-50)/100:.3f} = {0.050*9.8*(exp_pos-50)/100:.4f} N·m<br>
            • เปรียบเทียบค่าทางทฤษฎี (70.0 cm) กับค่าทดลองจริง ({exp_pos:.1f} cm) พบว่าใกล้เคียงกันมาก
          </div>
        </div></body></html>"""

        p2_html = f"""<!doctype html><html lang="th"><head><meta charset="utf-8">
        <style>
          body{{margin:0;padding:36px;background:#ffffff;font-family:"IBM Plex Sans Thai","Leelawadee UI",Tahoma,sans-serif;color:#0f172a}}
          .sheet{{border:2px solid #334155;border-radius:12px;padding:28px;background:#fff;min-height:1080px;box-sizing:border-box}}
          .hdr{{background:#f1f5f9;border:1.5px solid #475569;border-radius:10px;padding:14px 18px;margin-bottom:22px}}
          .hdr h1{{margin:0 0 6px;font-size:22px;color:#0f172a}}
          .hdr p{{margin:2px 0;font-size:14px;color:#334155}}
          h2{{font-size:18px;color:#1d4ed8;border-bottom:2px solid #cbd5e1;padding-bottom:6px;margin:22px 0 12px}}
          .hand{{color:#1d4ed8;font-size:17px;font-weight:600;line-height:1.9}}
          .box{{border:1.5px dashed #3b82f6;border-radius:10px;padding:18px;background:#f8fafc;margin-top:12px}}
        </style></head><body><div class="sheet">
          <div class="hdr">
            <h1>ใบงาน A (หน้า 2/2) · สรุปแนวคิดและวิเคราะห์กรณีจุดหมุนไม่ตรง COM</h1>
            <p><strong>ห้อง:</strong> ม.4/2 (ชุดข้อมูลจำลอง) &nbsp;|&nbsp; <strong>กลุ่ม:</strong> {gid}</p>
            <p><strong>สมาชิกกลุ่ม:</strong> {member_line}</p>
          </div>
          <h2>4. กรณีเลื่อนจุดหมุนออกจากศูนย์กลางมวล (เช่น จุดหมุนที่ 40 cm, COM ที่ 50 cm)</h2>
          <div class="box hand">
            • น้ำหนักของไม้เมตรกระทำลงที่จุดศูนย์กลางมวล (50 cm) ซึ่งอยู่ทางขวาของจุดหมุน 40 cm<br>
            • จึงเกิดโมเมนต์ของแรงจากน้ำหนักไม้เมตรในทิศ <strong>ตามเข็มนาฬิกา</strong> โดยมีแขนโมเมนต์ d = |50 − 40| = 10 cm (0.10 m)<br>
            • การคำนวณสมดุลจึงต้องนำโมเมนต์จากน้ำหนักไม้เมตรมารวมในสมการด้วยทุกครั้ง
          </div>
          <h2>5. ข้อสรุปของกลุ่ม {gid}</h2>
          <div class="box hand">
            1) แขนโมเมนต์ (d) ต้องวัดระยะตั้งฉากจากจุดหมุนไปยังแนวแรง ไม่ใช่ตัวเลขตำแหน่งบนสเกลไม้เมตร<br>
            2) คานจะอยู่ในสภาวะสมดุลต่อการหมุนเมื่อ <strong>ΣM<sub>ทวนเข็ม</sub> = ΣM<sub>ตามเข็ม</sub></strong><br>
            3) วัตถุที่มีมวลไม่เท่ากันสามารถสมดุลกันได้ หากวัตถุที่มวลน้อยกว่ามีแขนโมเมนต์ยาวกว่าในสัดส่วนผกผัน
          </div>
          <h2>6. ข้อสังเกตจากการทดลองจริง</h2>
          <div class="box hand">
            ค่าที่วัดได้จริง ({exp_pos:.1f} cm) อาจคลาดเคลื่อนจากค่าทางทฤษฎี (70.0 cm) เล็กน้อยประมาณ ±0.2 cm เนื่องจากความฝืดที่จุดรองรับและตำแหน่งจุดศูนย์กลางมวลจริงของไม้เมตรแต่ละอัน
          </div>
        </div></body></html>"""

        p1_path = ws_dir / f'{gid}_page1.png'
        p2_path = ws_dir / f'{gid}_page2.png'
        page.set_content(p1_html, wait_until='load')
        page.screenshot(path=str(p1_path))
        page.set_content(p2_html, wait_until='load')
        page.screenshot(path=str(p2_path))
        paths[gid] = (p1_path, p2_path)

    ctx.close()
    return paths


class ApiClient:
    def __init__(self, mode, gas_url, local_base_url=''):
        self.mode = mode
        self.gas_url = gas_url
        self.local_base_url = local_base_url
        self.latencies = []
        self.errors = []

    def call(self, action, data=None, token='', endpoint='api', retries=4):
        last_err = None
        for attempt in range(retries):
            t0 = time.perf_counter()
            try:
                if self.mode == 'local':
                    url = self.local_base_url + ('rpc/apiUpload' if endpoint == 'apiUpload' else 'rpc/api')
                    payload = {'action': action, 'data': data or {}, 'teacherToken': token}
                    headers = {'Content-Type': 'application/json'}
                else:
                    url = self.gas_url
                    payload = {'endpoint': endpoint, 'action': action, 'data': data or {}, 'teacherToken': token}
                    headers = {'Content-Type': 'text/plain;charset=utf-8'}
                req = urllib.request.Request(
                    url,
                    data=json.dumps(payload, ensure_ascii=False).encode('utf-8'),
                    headers=headers,
                    method='POST'
                )
                with urllib.request.urlopen(req, timeout=60) as resp:
                    body = json.loads(resp.read().decode('utf-8'))
                dt_ms = round((time.perf_counter() - t0) * 1000, 1)
                self.latencies.append({'action': action, 'endpoint': endpoint, 'ms': dt_ms, 'ok': body.get('ok')})
                if body.get('ok'):
                    return body['data']
                code = body.get('code')
                if code in ('BUSY', 'SERVICE_UNAVAILABLE') and attempt < retries - 1:
                    time.sleep(0.8 * (attempt + 1))
                    continue
                self.errors.append({'action': action, 'code': code, 'dataKeys': list((data or {}).keys())})
                raise RuntimeError(f'API {action} failed with code={code}')
            except Exception as exc:
                last_err = exc
                if attempt < retries - 1 and ('BUSY' in str(exc) or 'timed out' in str(exc).lower() or 'HTTP Error' in str(exc)):
                    time.sleep(1.0 * (attempt + 1))
                    continue
                raise
        raise last_err


def choose_pre_answers(pre_quiz, seat_no):
    ans = {}
    for q in pre_quiz['items']:
        qid = q['questionId']
        choices = q['choices']
        if qid == 'PRE-1':
            correct_text = f'{45 - seat_no} cm'
            want_correct = (seat_no % 2 == 1) or (seat_no % 5 == 0)
        elif qid == 'PRE-2':
            correct_text = 'ทิศตามเข็มนาฬิกา' if (seat_no % 2 == 1) else 'ทิศทวนเข็มนาฬิกา'
            want_correct = (seat_no % 3 != 0)
        else:
            correct_text = 'ผลรวมขนาดของโมเมนต์'
            want_correct = (seat_no % 2 == 0) or (seat_no % 7 == 0)

        match = next((c for c in choices if correct_text in c['text']), None)
        wrong = [c for c in choices if c != match]
        chosen = match if (want_correct and match) else wrong[seat_no % len(wrong)]
        ans[qid] = chosen['choiceId']
    pred_pool = [70, 70, 70, 60, 70, 65, 70, 75, 70, 80]
    pos_cm = pred_pool[(seat_no - 1) % len(pred_pool)]
    reason = PREDICT_REASONS_POOL[(seat_no - 1) % len(PREDICT_REASONS_POOL)]
    return ans, pos_cm, reason


def choose_post_answers(post_quiz, seat_no):
    ans = {}
    for q in post_quiz['items']:
        qid = q['questionId']
        choices = q['choices']
        if qid == 'POST-1':
            correct_text = f'{5 + seat_no} cm'
            want_correct = (seat_no not in (14, 27))
        elif qid == 'POST-2':
            correct_text = 'ทิศทวนเข็มนาฬิกา' if (seat_no % 2 == 1) else 'ทิศตามเข็มนาฬิกา'
            want_correct = (seat_no not in (9, 18, 27))
        elif qid == 'POST-3':
            correct_text = 'ผลรวมขนาดโมเมนต์'
            want_correct = (seat_no not in (14, 22))
        else:
            correct_text = '0.20 N·m ทิศตามเข็มนาฬิกา'
            want_correct = (seat_no not in (6, 14, 18, 22, 27))

        match = next((c for c in choices if correct_text in c['text']), None)
        wrong = [c for c in choices if c != match]
        chosen = match if (want_correct and match) else wrong[seat_no % len(wrong)]
        ans[qid] = chosen['choiceId']

    if seat_no in (14, 27):
        self_assess = 'NEED_HELP'
    elif seat_no % 4 == 0:
        self_assess = 'PARTIAL'
    else:
        self_assess = 'INDEPENDENT'
    next_step = EXIT_NEXT_STEPS_POOL[(seat_no - 1) % len(EXIT_NEXT_STEPS_POOL)]
    return ans, self_assess, next_step


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--local', action='store_true', help='Run against local_v2_server.mjs')
    parser.add_argument('--prod', action='store_true', help='Run against LIVE production (GitHub Pages + Apps Script)')
    parser.add_argument('--out', default='', help='Curated images output folder (default: root lesson-plan-images/)')
    args = parser.parse_args()
    if not args.local and not args.prod:
        args.local = True

    mode = 'prod' if args.prod else 'local'
    # Curated root folder contains ONLY ready-to-insert lesson-plan PNGs!
    images_dir = Path(args.out) if args.out else (
        ROOT / 'lesson-plan-images' if mode == 'prod' else ROOT / '.private/m42-local-curated'
    )
    meta_dir = ROOT / ('.private/m42-prod-run' if mode == 'prod' else '.private/m42-local-run')
    if images_dir.exists():
        shutil.rmtree(images_dir)
    images_dir.mkdir(parents=True, exist_ok=True)
    meta_dir.mkdir(parents=True, exist_ok=True)

    roster = load_mock_roster()
    assert len(roster) == 30, f'Expected 30 mock students, got {len(roster)}'
    students_by_id = {r['student_id']: r for r in roster}

    proc = None
    try:
        if mode == 'local':
            proc = subprocess.Popen(
                ['node', str(ROOT / 'scripts/local_v2_server.mjs')],
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8'
            )
            ready = proc.stdout.readline().strip()
            if not ready:
                raise RuntimeError('Failed to start local_v2_server.mjs: ' + proc.stderr.read())
            info = json.loads(ready)
            web_url = info['url']
            teacher_code = info['teacherCode']
            api = ApiClient('local', '', info['url'])
        else:
            gas_url = json.loads(LINKED_WEBAPP_PATH.read_text(encoding='utf-8'))['url']
            teacher_code = TEACHER_SECRET_PATH.read_text(encoding='utf-8').splitlines()[0].strip()
            web_url = GH_PAGES_URL
            api = ApiClient('prod', gas_url)
            rooms_status = api.call('v2_roomsStatus')
            room_names = [r['classroom'] for r in rooms_status['rooms']]
            if 'ม.4/2' not in room_names:
                raise SystemExit('LIVE GAS missing ม.4/2: ' + str(room_names))
            print('Pre-flight LIVE GAS OK — rooms:', room_names, flush=True)

        bugs = []
        screenshots = []
        page_errors = []
        console_errors = []

        def set_theme(pg, theme):
            pg.evaluate(f'''() => {{
              currentTheme = mlApplyTheme("{theme}");
              render();
            }}''')
            pg.wait_for_timeout(150)
            expected_bg = 'rgb(0, 0, 0)' if theme == 'dark' else 'rgb(255, 255, 255)'
            actual_bg = pg.evaluate('getComputedStyle(document.body).backgroundColor')
            if actual_bg != expected_bg:
                bugs.append(f'Theme {theme} expected body bg {expected_bg}, got {actual_bg}')

        def snap(pg, filename, desc, full_page=True, max_height=0):
            pg.evaluate('const t = document.getElementById("toast"); if (t) { t.style.transition = "none"; t.classList.remove("show"); t.style.opacity = "0"; }')
            ov = pg.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1')
            if ov:
                bugs.append(f'Horizontal overflow on {filename} ({pg.viewport_size})')
            path = images_dir / filename
            if max_height > 0:
                doc_h = pg.evaluate('document.documentElement.scrollHeight')
                w = pg.viewport_size['width']
                pg.screenshot(path=str(path), full_page=True, clip={'x': 0, 'y': 0, 'width': w, 'height': min(doc_h, max_height)})
            else:
                pg.screenshot(path=str(path), full_page=full_page)
            screenshots.append({'file': filename, 'desc': desc, 'viewport': pg.viewport_size, 'overflow': ov})
            print(f'  [SHOT] {filename} — {desc}', flush=True)

        with sync_playwright() as p:
            browser = p.chromium.launch()
            print('Rendering 16 realistic Thai Worksheet A images (G01..G08)...', flush=True)
            ws_paths = render_worksheet_pngs(browser, meta_dir / 'worksheets', students_by_id)

            # Desktop 1440@1.5x & Mobile 390@2x for ultra-crisp print/Word sharpness!
            t_ctx = browser.new_context(viewport={'width': 1440, 'height': 960}, device_scale_factor=1.5, locale='th-TH')
            s_ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='th-TH')
            t_page = t_ctx.new_page()
            s_page = s_ctx.new_page()
            t_page.set_default_timeout(65000)
            s_page.set_default_timeout(65000)
            t_page.on('pageerror', lambda e: page_errors.append('teacher: ' + str(e)))
            s_page.on('pageerror', lambda e: page_errors.append('student: ' + str(e)))
            t_page.on('console', lambda m: console_errors.append('teacher: ' + m.text) if m.type == 'error' else None)
            s_page.on('console', lambda m: console_errors.append('student: ' + m.text) if m.type == 'error' else None)

            # ------------------------------------------------------------------
            # 1. HOME SCREEN (LIGHT PURE-WHITE & NIGHT PURE-BLACK) + TEACHER LOGIN
            # ------------------------------------------------------------------
            print('Step 1: Home screens (Light & Night) + Teacher login...', flush=True)
            t_page.goto(web_url, wait_until='networkidle')
            t_page.locator('[data-select-room="ม.4/2"]').wait_for()
            t_page.locator('.connection-dot:not(.off)').wait_for(timeout=30000)
            set_theme(t_page, 'light')
            snap(t_page, '01_home_rooms_light.png', 'หน้าแรกเลือกห้องเรียน (โหมดสว่าง พื้นขาว คมชัด)')
            set_theme(t_page, 'dark')
            snap(t_page, '02_home_rooms_night.png', 'หน้าแรกเลือกห้องเรียน (โหมดกลางคืน พื้นดำสนิท ตัวอักษรขาว)')
            set_theme(t_page, 'light')

            t_page.locator('#teacherEntry').click()
            t_page.locator('#teacherSecretInput').fill(teacher_code)
            t_page.locator('#teacherLoginBtn').click()
            t_page.locator('.subtab[data-teacher-tab="roster"]').wait_for()
            t_page.locator('.subtab[data-teacher-tab="roster"]').click()

            existing_m42_roster = t_page.evaluate('sessionsMeta?.rosterCountsByRoom?.["ม.4/2"] || 0')
            if existing_m42_roster != 30:
                t_page.locator('#rosterCsvFile').set_input_files(str(MOCK_CSV_PATH))
                t_page.wait_for_timeout(300)
                t_page.locator('[data-action="previewRoster"]').click()
                t_page.locator('[data-action="commitRoster"]').wait_for()
                t_page.locator('[data-action="commitRoster"]').click()
                t_page.locator('[data-action="commitRoster"]').wait_for(state='detached', timeout=65000)
                t_page.wait_for_function('() => !polling && sessionsMeta?.rosterCountsByRoom?.["ม.4/2"] === 30', timeout=65000)

            counts_by_room = t_page.evaluate('sessionsMeta.rosterCountsByRoom')
            print('  Live rosterCountsByRoom:', counts_by_room, flush=True)
            if mode == 'prod':
                for r_name, r_exp in [('ม.4/1', 30), ('ม.4/2', 30), ('ม.4/3', 30), ('ม.4/4', 38), ('ม.4/5', 39)]:
                    if counts_by_room.get(r_name) != r_exp:
                        bugs.append(f'Room {r_name} roster mismatch: {counts_by_room}')

            # ------------------------------------------------------------------
            # 2. CREATE FRESH ม.4/2 ROUND (VERIFYING FAST NEW CODE.GS + 60s TIMEOUT!)
            # ------------------------------------------------------------------
            print('Step 2: Creating fresh ม.4/2 TEST round (measuring createSession latency)...', flush=True)
            t_page.locator('.page-heading [data-action="openCreateSession"]').click()
            t_page.locator('#csRoom').wait_for()
            t_page.locator('#csRoom').select_option('ม.4/2')
            t_page.locator('#csPreviewDiagram svg').wait_for(timeout=30000)
            t_page.locator('#csPurpose').select_option('TEST')
            t_page.locator('#csLabel').fill('โมเมนต์ของแรง · คาบ 1 (ม.4/2)')
            t_page.locator('#csPreMin').fill('15')
            t_page.locator('#csPostMin').fill('15')
            t_page.locator('#csPredictA').select_option('40')
            t0_create = time.perf_counter()
            t_page.locator('#csSubmitBtn').click()
            t_page.locator('[data-next-phase="PRE_OPEN"]').wait_for(timeout=65000)
            create_ms = round((time.perf_counter() - t0_create) * 1000, 1)
            t_page.locator('.subtab[data-teacher-tab="overview"]').click()
            t_page.wait_for_function('() => !polling && Boolean(dashboard)', timeout=30000)
            session_id = t_page.evaluate('selectedSessionId')
            teacher_token = t_page.evaluate('teacherToken')
            print(f'  Created session_id={session_id} in {create_ms} ms!', flush=True)

            # ------------------------------------------------------------------
            # 3. PRE_OPEN — ALL 30 MOCK STUDENTS COMPLETE PRECHECK + PREDICT
            # ------------------------------------------------------------------
            print('Step 3: PRE_OPEN & all 30 mock students...', flush=True)
            t_page.locator('[data-next-phase="PRE_OPEN"]').click()
            t_page.locator('#confirmPhaseBtn').click()
            t_page.locator('[data-next-phase="PRE_CLOSED"]').wait_for()

            s_page.goto(web_url, wait_until='networkidle')
            set_theme(s_page, 'light')
            s_page.locator('[data-select-room="ม.4/2"].active-room').wait_for(timeout=30000)
            s_page.locator('[data-select-room="ม.4/2"]').click()
            s_page.locator('[data-open-menu="pre"].open').wait_for()
            snap(s_page, '03_student_3menus_mobile.png', 'หน้าเมนู 3 กิจกรรมหลักฝั่งนักเรียน (ขณะเปิด Precheck + Predict)')

            s_page.locator('[data-open-menu="pre"]').click()
            s_page.locator('#studentIdInput').fill('94201')
            s_page.locator('#lookupBtn').click()
            s_page.locator('#confirmIdBtn').wait_for()
            snap(s_page, '04_student_id_confirm_mobile.png', 'หน้าจอยืนยันตัวตนด้วยรหัสนักเรียน 5 หลัก (94201 จำลอง)')
            s_page.locator('#confirmIdBtn').click()
            s_page.locator('#preQuizForm').wait_for()

            snap_json = s_page.evaluate('JSON.stringify(studentSnap)')
            for forbidden in ['CORRECT_ARM', 'EQ_SUM_MOMENTS', 'expectedPosCm', 'correctCanonicalId']:
                if forbidden in snap_json:
                    bugs.append(f'CRITICAL PRIVACY LEAK: {forbidden}')

            s1_quiz = s_page.evaluate('studentSnap.preQuiz')
            s1_ans, s1_pos, s1_reason = choose_pre_answers(s1_quiz, 1)
            for qid, cid in s1_ans.items():
                s_page.locator(f'input[name="{qid}"][value="{cid}"]').check()
            s_page.locator('#predictPosCm').fill(str(s1_pos))
            s_page.locator('#predictReason').fill(s1_reason)
            snap(s_page, '05_student_precheck_predict_mobile.png', 'แบบทดสอบ Precheck 3 ข้อ + Predict ข้อ 4 พร้อมแผนภาพไม้เมตร (พื้นขาว คมชัด)')

            s_page.locator('#submitPreBtn').click()
            s_page.locator('.receipt').wait_for()
            snap(s_page, '06_student_pre_receipt_mobile.png', 'ใบยืนยันส่ง Precheck + Predict จากเซิร์ฟเวอร์ (ไม่เฉลยระหว่างทำ)')

            claims = {'94201': s_page.evaluate('studentClaim.claimToken')}
            for st in roster[1:]:
                sid = st['student_id']
                seat = int(st['student_no'])
                conf = api.call('v2_confirmIdentity', {
                    'room': 'ม.4/2', 'studentId': sid, 'deviceId': f'm42-v2-dev-{seat:02d}'
                })
                tok = conf['claimToken']
                claims[sid] = tok
                st_snap = api.call('v2_studentSnapshot', {
                    'sessionId': session_id, 'studentId': sid, 'claimToken': tok
                })
                ans, pos_cm, reason = choose_pre_answers(st_snap['preQuiz'], seat)
                res = api.call('v2_submitPre', {
                    'sessionId': session_id, 'studentId': sid, 'claimToken': tok,
                    'submissionKey': f'm42-pre-{sid}-{session_id[:8]}',
                    'answers': ans, 'predictPositionCm': pos_cm, 'predictReason': reason
                })
                assert res.get('accepted') and res.get('receipt')
                if seat % 10 == 0:
                    print(f'  Precheck submitted: {seat}/30...', flush=True)

            t_page.locator('[data-next-phase="PRE_CLOSED"]').click()
            t_page.locator('#confirmPhaseBtn').click()
            t_page.locator('[data-next-phase="DEMO"]').wait_for()
            api.call('v2_updateConfig', {'sessionId': session_id, 'presentCount': 30}, teacher_token)
            t_page.locator('.page-heading [data-action="refresh"]').click()
            t_page.wait_for_function('() => !polling && dashboard?.counts?.preDigitalCount === 30 && dashboard?.counts?.presentCount === 30', timeout=60000)
            # Frame neatly through Predict Simulator (exact bottom of left column so Word text stays crisp!)
            left_bottom = t_page.evaluate('''() => {
              const col = document.querySelector('.main-grid > div');
              return col ? Math.ceil(col.getBoundingClientRect().bottom + window.scrollY + 32) : 1800;
            }''')
            snap(t_page, '07_teacher_precheck_dashboard_light.png', 'แดชบอร์ดครูหลังปิด Precheck (30/30 คน, การกระจายแนวคิด 3 ข้อ + ฮิสโทแกรม + แบบจำลองคาน)', max_height=left_bottom)

            # ------------------------------------------------------------------
            # 4. DEMO & SANITIZED PROJECTOR (LIGHT PURE-WHITE & NIGHT PURE-BLACK!)
            # ------------------------------------------------------------------
            print('Step 4: Sanitized Projector views (Light white & Night pure black)...', flush=True)
            t_page.locator('[data-next-phase="DEMO"]').click()
            t_page.locator('[data-next-phase="GROUP_REGISTER"]').wait_for()
            t_page.locator('[data-action="projectPredict"]').click()
            t_page.locator('.projection').wait_for()

            proj_text = t_page.locator('.projection').inner_text()
            for pii in ['94201', 'กิตติภพ', 'ทดลองวิทย์', '94230', 'อภิญญา']:
                if pii in proj_text:
                    bugs.append(f'CRITICAL PII LEAK on Projector: {pii}')

            # Precheck dist in Light Mode (pure white)
            set_theme(t_page, 'light')
            t_page.locator('[data-proj-mode="PRE_DIST"]').click()
            t_page.locator('.projection-bars').wait_for()
            snap(t_page, '08_projector_pre_dist_light.png', 'จอฉายสาธารณะ: ภาพรวมแนวคิด Precheck (โหมดสว่าง พื้นขาว ไม่ระบุชื่อ)')

            # Predict Step 4 + Balanced beam in Light Mode (pure white — prints beautifully in Word!)
            t_page.locator('[data-proj-mode="PREDICT"]').click()
            t_page.locator('[data-proj-step="4"]').wait_for()
            t_page.locator('[data-proj-step="4"]').click()
            t_page.locator('#projSimSlider').wait_for()
            t_page.wait_for_timeout(200)
            snap(t_page, '09_projector_predict_light.png', 'จอฉายสาธารณะ: โจทย์ Predict ข้อ 4 + เฉลยทีละขั้น 1–4 + คานสมดุล (โหมดสว่าง พื้นขาว)')

            # Predict Step 4 + Balanced beam in Night Mode (TRUE PURE BLACK #000000!)
            set_theme(t_page, 'dark')
            snap(t_page, '10_projector_predict_night.png', 'จอฉายสาธารณะ: โจทย์ Predict ข้อ 4 + เฉลยทีละขั้น 1–4 + คานสมดุล (โหมดกลางคืน พื้นดำสนิท)')

            # Tilted beam at 60 cm in Night Mode (pure black!)
            for _ in range(10):
                t_page.locator('[data-sim-step="-1"]').click()
            t_page.wait_for_timeout(200)
            snap(t_page, '11_projector_beam_tilted_night.png', 'จอฉายสาธารณะ: แบบจำลองคานเอียงเมื่อวางตุ้มที่ 60 cm (โหมดกลางคืน พื้นดำสนิท)')
            t_page.locator('[data-action="resetSim"]').click()
            set_theme(t_page, 'light')
            t_page.locator('[data-action="goTeacher"]').click()
            t_page.locator('[data-next-phase="GROUP_REGISTER"]').wait_for()

            # ------------------------------------------------------------------
            # 5. GROUP WORKSPACE: 8 GROUPS (30 STUDENTS) + 16 DRIVE UPLOADS + 8 PEER REVIEWS
            # ------------------------------------------------------------------
            print('Step 5: Group Register (8 groups) + 16 Drive uploads + 8 Peer Reviews...', flush=True)
            t_page.locator('[data-next-phase="GROUP_REGISTER"]').click()
            t_page.locator('[data-next-phase="GROUP_UPLOAD"]').wait_for()

            s_page.locator('[data-action="goRoom"]').first.click()
            s_page.locator('[data-open-menu="group"].open').wait_for()
            s_page.locator('[data-open-menu="group"]').click()
            s_page.locator('[data-pick-group="G01"]').wait_for()
            s_page.locator('[data-pick-group="G01"]').click()
            for exp_cnt, teammate_id in [(2, '94202'), (3, '94203'), (4, '94204')]:
                s_page.locator('#peerMemberId').fill(teammate_id)
                s_page.locator('#addMemberBtn').click()
                s_page.wait_for_function(f'() => document.querySelectorAll(".member-chip").length === {exp_cnt}', timeout=30000)
            snap(s_page, '12_student_group_register_mobile.png', 'หน้าจอลงทะเบียนกลุ่มใบงาน A ด้วยรหัส 5 หลัก (กลุ่ม G01)')
            s_page.locator('[data-action="saveGroupRegister"]').click()
            s_page.locator('.inline-notice:has-text("ลงทะเบียนกลุ่ม G01 แล้ว")').wait_for()

            for gid, members in GROUPS_PLAN[1:]:
                rep = members[0]
                api.call('v2_registerGroup', {
                    'sessionId': session_id, 'studentId': rep, 'claimToken': claims[rep],
                    'groupId': gid, 'memberIds': members
                })

            t_page.locator('[data-next-phase="GROUP_UPLOAD"]').click()
            t_page.locator('[data-next-phase="PEER_REVIEW"]').wait_for()

            s_page.locator('[data-action="goRoom"]').first.click()
            s_page.locator('[data-open-menu="group"]').click()
            s_page.locator('input[data-upload-page="1"]').wait_for(state='attached')
            p1_g01, p2_g01 = ws_paths['G01']
            s_page.locator('input[data-upload-page="1"]').set_input_files(str(p1_g01))
            s_page.locator('[data-rotate-page="1"][data-rotate-dir="1"]').wait_for(timeout=60000)
            s_page.locator('input[data-upload-page="2"]').set_input_files(str(p2_g01))
            s_page.locator('[data-rotate-page="2"][data-rotate-dir="1"]:not([disabled])').wait_for(timeout=60000)
            s_page.locator('[data-action="finalizeGroupUpload"]:not([disabled])').wait_for(timeout=60000)
            snap(s_page, '13_student_group_upload_mobile.png', 'หน้าจอแนบภาพใบงาน A ทั้ง 2 หน้า พร้อมตัวอย่างและปุ่มหมุนภาพ 90°')
            s_page.locator('[data-action="finalizeGroupUpload"]').click()
            s_page.locator('.receipt').wait_for()

            for gid, members in GROUPS_PLAN[1:]:
                rep = members[0]
                p1, p2 = ws_paths[gid]
                for pg_num, img_path in [(1, p1), (2, p2)]:
                    b64 = base64.b64encode(img_path.read_bytes()).decode('ascii')
                    api.call('v2_uploadGroupPage', {
                        'sessionId': session_id, 'studentId': rep, 'claimToken': claims[rep],
                        'page': pg_num, 'mimeType': 'image/png', 'base64Data': b64,
                        'uploadKey': f'm42-{gid}-p{pg_num}-{session_id[:6]}'
                    }, endpoint='apiUpload')
                api.call('v2_finalizeGroup', {
                    'sessionId': session_id, 'studentId': rep, 'claimToken': claims[rep]
                })
                print(f'  Uploaded & finalized {gid}', flush=True)

            t_page.locator('[data-next-phase="PEER_REVIEW"]').click()
            t_page.locator('#confirmPhaseBtn').click()
            t_page.locator('[data-next-phase="GROUP_DISCUSS"]').wait_for()

            s_page.locator('[data-action="goRoom"]').first.click()
            s_page.locator('[data-open-menu="group"]').click()
            s_page.locator('[data-action="loadPeerImages"]').wait_for()
            s_page.locator('[data-action="loadPeerImages"]').click()
            s_page.wait_for_function('() => document.querySelectorAll(".upload-preview-wrap img").length >= 2', timeout=60000)
            s_page.wait_for_timeout(300)
            g1_stars, g1_comment = PEER_COMMENTS_BY_FROM['G01']
            s_page.locator(f'[data-pick-stars="{g1_stars}"]').click()
            s_page.locator('#reviewComment').fill(g1_comment)
            snap(s_page, '14_student_peer_review_mobile.png', 'หน้าจอประเมินผลงานกลุ่มเพื่อน (G01 → G02 ดูภาพ 2 หน้า + ให้ 1–3 ดาว + เหตุผล)')
            s_page.locator('#submitReviewBtn').click()
            s_page.locator('.receipt').wait_for()

            for idx in range(1, len(GROUPS_PLAN)):
                from_gid, members = GROUPS_PLAN[idx]
                to_gid = GROUPS_PLAN[(idx + 1) % len(GROUPS_PLAN)][0]
                rep = members[0]
                stars, comment = PEER_COMMENTS_BY_FROM[from_gid]
                api.call('v2_submitReview', {
                    'sessionId': session_id, 'studentId': rep, 'claimToken': claims[rep],
                    'toGroupId': to_gid, 'stars': stars, 'comment': comment,
                    'submissionKey': f'm42-rev-{from_gid}-{to_gid}-{session_id[:6]}'
                })

            t_page.locator('[data-next-phase="GROUP_DISCUSS"]').click()
            t_page.locator('#confirmPhaseBtn').click()
            t_page.locator('[data-next-phase="B_PRACTICE"]').wait_for()

            s_page.locator('[data-action="goRoom"]').first.click()
            s_page.locator('[data-open-menu="group"]').click()
            s_page.locator('.feedback-card').wait_for()
            snap(s_page, '15_student_peer_feedback_mobile.png', 'หน้าจออ่านข้อเสนอแนะจากเพื่อนเพื่อแก้ใบงาน A ด้วยปากกาต่างสี')

            t_page.locator('.page-heading [data-action="refresh"]').click()
            t_page.wait_for_function('() => !polling && dashboard?.counts?.reviewsSubmitted === 8', timeout=60000)
            t_page.locator('.subtab[data-teacher-tab="groups"]').click()
            t_page.wait_for_timeout(250)
            snap(t_page, '16_teacher_groups_dashboard_light.png', 'แดชบอร์ดครูแท็บงานกลุ่ม (8 กลุ่ม 30 คน ส่งครบ 2 หน้า + รีวิวครบวงรอบ)')

            t_page.locator('[data-project-group="G01"]').click()
            t_page.wait_for_function('() => document.querySelectorAll(".projection .upload-preview-wrap img").length >= 2', timeout=60000)
            t_page.wait_for_timeout(300)
            set_theme(t_page, 'light')
            snap(t_page, '17_projector_group_masked_light.png', 'จอฉายผลงานกลุ่ม G01 พร้อมแถบปิดบังชื่อสมาชิกบนหัวกระดาษ (โหมดสว่าง พื้นขาว)')
            t_page.locator('[data-action="goTeacher"]').click()
            t_page.locator('[data-next-phase="B_PRACTICE"]').wait_for()

            # ------------------------------------------------------------------
            # 6. B_PRACTICE -> POST_OPEN -> ALL 30 STUDENTS POSTCHECK + EXIT -> PAIRED OUTCOMES -> ARCHIVE
            # ------------------------------------------------------------------
            print('Step 6: B_PRACTICE -> POST_OPEN -> All 30 students Postcheck + Exit Ticket...', flush=True)
            t_page.locator('[data-next-phase="B_PRACTICE"]').click()
            t_page.locator('[data-next-phase="POST_OPEN"]').wait_for()
            t_page.locator('[data-next-phase="POST_OPEN"]').click()
            t_page.locator('#confirmPhaseBtn').click()
            t_page.locator('[data-next-phase="POST_CLOSED"]').wait_for()

            s_page.locator('[data-action="goRoom"]').first.click()
            s_page.locator('[data-open-menu="post"].open').wait_for()
            s_page.locator('[data-open-menu="post"]').click()
            s_page.locator('[data-action="confirmPostIdentity"]').wait_for()
            s_page.locator('[data-action="confirmPostIdentity"]').click()
            s_page.locator('#postQuizForm').wait_for()
            s1_post_quiz = s_page.evaluate('studentSnap.postQuiz')
            s1_pans, s1_sa, s1_ns = choose_post_answers(s1_post_quiz, 1)
            for qid, cid in s1_pans.items():
                s_page.locator(f'input[name="{qid}"][value="{cid}"]').check()
            s_page.locator(f'input[name="EXIT-5"][value="{s1_sa}"]').check()
            s_page.locator('#exitNextStep').fill(s1_ns)
            snap(s_page, '18_student_postcheck_exit_mobile.png', 'แบบทดสอบ Postcheck 4 ข้อ + Exit Ticket 2 ข้อ (ฝั่งนักเรียน พื้นขาว)')
            s_page.locator('#submitPostBtn').click()
            s_page.locator('.receipt').wait_for()

            for st in roster[1:]:
                sid = st['student_id']
                seat = int(st['student_no'])
                tok = claims[sid]
                st_snap = api.call('v2_studentSnapshot', {
                    'sessionId': session_id, 'studentId': sid, 'claimToken': tok
                })
                pans, sa, ns = choose_post_answers(st_snap['postQuiz'], seat)
                res = api.call('v2_submitPost', {
                    'sessionId': session_id, 'studentId': sid, 'claimToken': tok,
                    'submissionKey': f'm42-post-{sid}-{session_id[:8]}',
                    'answers': pans, 'selfAssess': sa, 'nextStep': ns
                })
                assert res.get('accepted') and res.get('receipt')
                if seat % 10 == 0:
                    print(f'  Postcheck submitted: {seat}/30...', flush=True)

            t_page.locator('[data-next-phase="POST_CLOSED"]').click()
            t_page.locator('#confirmPhaseBtn').click()
            t_page.locator('[data-next-phase="ARCHIVED"]').wait_for()

            api.call('v2_recordIntervention', {
                'sessionId': session_id,
                'studentId': '94214',
                'note': 'ยังใช้ตำแหน่งบนสเกลแทนระยะจากจุดหมุนในข้อ 1',
                'strategy': 'ซักถามทบทวนการวัดแขนโมเมนต์จากจุดหมุนบนไม้เมตรจริงรายบุคคลหลังคาบ',
                'followUp': 'ติดตามตรวจความเข้าใจในคาบถัดไป'
            }, teacher_token)

            t_page.locator('.page-heading [data-action="refresh"]').click()
            t_page.wait_for_function('() => !polling && dashboard?.counts?.postDigitalCount === 30', timeout=60000)
            t_page.locator('.subtab[data-teacher-tab="outcomes"]').click()
            t_page.wait_for_timeout(300)
            # Frame neatly through POST-1..4 distributions + top 6 EXIT-6 items so Word text stays super crisp!
            outcomes_bottom = t_page.evaluate('''() => {
              const chips = document.querySelectorAll('.member-chip');
              const anchor = chips.length >= 6 ? chips[5] : document.querySelector('.dist-list');
              return anchor ? Math.ceil(anchor.getBoundingClientRect().bottom + window.scrollY + 28) : 2100;
            }''')
            snap(t_page, '19_teacher_paired_outcomes_light.png', 'ผลเปรียบเทียบรายข้อแบบจับคู่ 00/01/10/11 (n=30), POST-4 แยกต่างหาก และ Exit Ticket', max_height=outcomes_bottom)

            # Verify Export zero PII + Archive cleanly + verify dropdown badge says · ARCHIVED (not ★ ACTIVE!)
            exp = api.call('v2_exportRound', {'sessionId': session_id, 'saveToDrive': False}, teacher_token)
            anon_str = json.dumps(exp['anonymizedSummaryJson'], ensure_ascii=False) + exp['anonymizedSummaryCsv']
            for pii in ['94201', 'กิตติภพ', 'ทดลองวิทย์', '94230', 'อภิญญา']:
                if pii in anon_str:
                    bugs.append(f'CRITICAL PII LEAK in Anonymized Export: {pii}')

            t_page.locator('[data-next-phase="ARCHIVED"]').click()
            t_page.locator('#confirmPhaseBtn').click()
            t_page.locator('.teacher-topbar-card.archived-banner').wait_for(timeout=60000)
            picker_opt = t_page.locator('#sessionPicker option:checked').inner_text()
            if '★ ACTIVE' in picker_opt:
                bugs.append(f'Archived session dropdown still shows ★ ACTIVE: {picker_opt}')

            final_dash = api.call('v2_dashboard', {'sessionId': session_id}, teacher_token)
            t_ctx.close()
            s_ctx.close()
            browser.close()

        all_ms = [x['ms'] for x in api.latencies]
        upload_ms = [x['ms'] for x in api.latencies if x['endpoint'] == 'apiUpload']
        report = {
            'mode': mode,
            'webUrl': web_url,
            'imagesDir': str(images_dir),
            'sessionId': session_id,
            'tabName': final_dash['session']['tabName'],
            'createSessionMs': create_ms,
            'counts': final_dash['counts'],
            'pairedOutcomes': final_dash['pairedOutcomes'],
            'latencyStatsMs': {
                'totalCalls': len(all_ms),
                'p50': round(statistics.median(all_ms), 1) if all_ms else 0,
                'p95': round(sorted(all_ms)[int(len(all_ms) * 0.95)], 1) if all_ms else 0,
                'max': round(max(all_ms), 1) if all_ms else 0,
                'uploadCount': len(upload_ms),
                'uploadAvgMs': round(statistics.mean(upload_ms), 1) if upload_ms else 0,
                'uploadMaxMs': round(max(upload_ms), 1) if upload_ms else 0,
            },
            'screenshotsCount': len(screenshots),
            'screenshots': screenshots,
            'bugsFound': bugs,
            'pageErrors': page_errors,
            'consoleErrors': console_errors,
            'apiErrors': api.errors,
        }
        (meta_dir / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
        print('\n=== CURATED TEST SUMMARY ===')
        print(json.dumps({
            'mode': mode,
            'tabName': report['tabName'],
            'createSessionMs': create_ms,
            'counts': report['counts'],
            'paired': [(p['pairId'], p['pairedN'], p['beforePct'], p['afterPct'], p['changePp'], p['transitions']) for p in report['pairedOutcomes']['pairedItems']],
            'latencyStatsMs': report['latencyStatsMs'],
            'imagesDir': str(images_dir),
            'screenshotsCount': len(screenshots),
            'bugsFound': bugs,
            'pageErrors': page_errors,
            'consoleErrors': console_errors,
            'apiErrors': api.errors
        }, ensure_ascii=False, indent=2))
        if bugs or page_errors:
            sys.exit(1)
    finally:
        if proc:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except Exception:
                proc.kill()


if __name__ == '__main__':
    main()
