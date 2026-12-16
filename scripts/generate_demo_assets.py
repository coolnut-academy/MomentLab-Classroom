"""Generate authentic filled Worksheet A images (8 groups x 2 pages = 16 JPEGs)
from the real blank `02_ใบงาน_A_ทำอย่างไรให้สมดุล.pdf`, plus curated zero-PII
classroom activity/equipment figures from `01_แผนการจัดการเรียนรู้_สมดุลต่อการหมุน.pdf`.

Output directory: `demo-assets/worksheets/` and `demo-assets/activity/`.
Zero real student PII is used (all member numbers and demo nicknames are synthetic).
"""
from pathlib import Path
import base64
import html
import io
import sys
import pymupdf
from PIL import Image, ImageOps
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WS_PDF = ROOT / '02_ใบงาน_A_ทำอย่างไรให้สมดุล.pdf'
LP_PDF = ROOT / '01_แผนการจัดการเรียนรู้_สมดุลต่อการหมุน.pdf'
OUT_WS = ROOT / 'demo-assets' / 'worksheets'
OUT_ACT = ROOT / 'demo-assets' / 'activity'
USER_FONTS = Path.home() / 'AppData' / 'Local' / 'Microsoft' / 'Windows' / 'Fonts'

FONT_CANDIDATES = {
    'mali': USER_FONTS / 'TH Mali Grade6.ttf',
    'mali_b': USER_FONTS / 'TH Mali Grade6 Bold.ttf',
    'muffin': USER_FONTS / 'FC Muffin Regular.ttf',
    'krub': USER_FONTS / 'TH Krub.ttf',
    'baijam': USER_FONTS / 'TH Baijam.ttf',
    'sarabun': USER_FONTS / 'THSarabunNew.ttf',
}


def font_face_css() -> str:
    rules = []
    for name, path in FONT_CANDIDATES.items():
        if not path.exists():
            continue
        b64 = base64.b64encode(path.read_bytes()).decode('ascii')
        mime = 'font/otf' if path.suffix.lower() == '.otf' else 'font/ttf'
        rules.append(
            f"@font-face {{ font-family: '{name}'; src: url('data:{mime};base64,{b64}'); }}"
        )
    return '\n'.join(rules)


# 8 distinct, physically verified group solutions matching Worksheet A rules:
# Pivot rule: sum(member_nos) % 3 -> 0: 44 cm, 1: 45 cm, 2: 46 cm
# Equilibrium: 100*(p - 20) = m_r*(com - p) + 50*(x - p)
GROUPS = [
    {
        'id': 'G01',
        'num': '1',
        'stick': 'M-01',
        'font': 'mali_b',
        'ink': '#123688',
        'members_no': '1, 5, 11, 18',
        'sum_no': '35 (เศษ 2)',
        'roles': ('ต้น (1)', 'เมย์ (5)', 'ภู (11)', 'น้ำ (18)'),
        'm_r': 240,
        'com': 50.0,
        'pivot': 46,
        'predict': '75',
        'predict_reason': 'ตุ้ม 100 g หนักเป็น 2 เท่าของ 50 g แต่อยู่ฝั่งซ้ายไกลจุดหมุน ส่วนน้ำหนักไม้เมตรช่วยดึงฝั่งขวา คาดว่าตุ้ม 50 g จะอยู่ราว 75 cm',
        'calc_lines': [
            'จากเงื่อนไขสมดุลต่อการหมุน:  ΣM ทวนเข็ม  =  ΣM ตามเข็ม',
            'm₁·g·d₁  =  mᵣ·g·dᵣ  +  m₂·g·d₂   (หารด้วย g ตลอดสมการ)',
            '100 × (46 − 20)  =  240 × (50.0 − 46)  +  50 × (x − 46)',
            '2,600  =  960  +  50(x − 46)   →   50(x − 46)  =  1,640',
            'x − 46  =  1,640 ÷ 50  =  32.8 cm',
            'ดังนั้น  x  =  46 + 32.8  =  78.8 cm',
        ],
        'calc_ans': '78.8',
        'calc_red_note': '✓ ตรวจหน่วยครบ (g·cm ตัดกันลงตัว) · ทิศหมุนถูก',
        'trial1_obs': 'เอียงลงฝั่งซ้ายเล็กน้อย (ใกล้สมดุล)',
        'trial2_pos': '80.0',
        'trial2_obs': 'ไม้เมตรวางนิ่งสมดุลในแนวระดับ',
        'exp_pos': '80.0',
        'exp_diff': '1.2',
        'explain_lines': [
            'สอดคล้องใกล้เคียงมาก (ต่างกันเพียง 1.2 cm) แสดงว่าเมื่อคิดน้ำหนักไม้เมตรร่วมด้วยตามหลัก ΣM ทวน = ΣM ตาม',
            'สามารถทำนายตำแหน่งสมดุลได้จริง ความต่างเล็กน้อยเกิดจากความกว้างสันฐานรอง (~1 cm) และจุดวางกึ่งกลางตุ้มมวล',
            'เมื่อเลื่อนตุ้ม 50 g ออกไปทางขวาเพิ่มอีก 1.2 cm โมเมนต์ตามเข็มเพิ่มขึ้นจนเท่ากับโมเมนต์ทวนเข็มพอดี',
        ],
        'app_mode': 'swap_50_left',
        'app_desc': 'สลับวางตุ้ม 50 g ฝั่งซ้ายที่ 10 cm และวางตุ้ม 100 g ฝั่งขวาที่ 54.4 cm (จุดหมุนเดิม 46 cm)',
        'app_lines': [
            'กำหนดจุดหมุน O = 46 cm · วางตุ้ม 50 g ที่ 10 cm (d₁ = 36 cm ทวนเข็ม)',
            'ΣM ทวน = ΣM ตาม  →  50(46 − 10)  =  240(50 − 46) + 100(x₂ − 46)',
            '1,800  =  960 + 100(x₂ − 46)  →  100(x₂ − 46) = 840  →  x₂ = 54.4 cm',
            'สรุป: วางตุ้ม 50 g ที่ 10 cm และตุ้ม 100 g ที่ 54.4 cm ไม้เมตรสมดุล (ตรวจแล้ว ✓)',
        ],
        'app_fbd': {'p': 46, 'com': 50, 'masses': [(10, '50 g', 'L'), (54.4, '100 g', 'R')]},
        'item6_check': 'confirmed',
        'item6_red_marks': True,
        'red_strike': None,
    },
    {
        'id': 'G02',
        'num': '2',
        'stick': 'M-02',
        'font': 'muffin',
        'ink': '#1c3e8a',
        'members_no': '2, 6, 9, 14',
        'sum_no': '31 (เศษ 1)',
        'roles': ('ก้อง (2)', 'ฝ้าย (6)', 'บีม (9)', 'เจ (14)'),
        'm_r': 250,
        'com': 51.0,
        'pivot': 45,
        'predict': '68',
        'predict_reason': 'จุดศูนย์กลางมวลอยู่ที่ 51 cm อยู่ขวาของจุดหมุน 45 cm จึงมีโมเมนต์ตามเข็มช่วยตุ้ม 50 g ตุ้ม 50 g จึงไม่ต้องอยู่ไกลมาก',
        'calc_lines': [
            'เงื่อนไขสมดุล:  ΣM ทวนเข็ม  =  ΣM ตามเข็ม',
            '100 × (45 − 20)  =  250 × (51.0 − 45)  +  50 × (x − 45)',
            '100 × 25  =  250 × 6  +  50(x − 45)',
            '2,500  =  1,500  +  50(x − 45)',
            '50(x − 45)  =  1,000   →   x − 45  =  20.0 cm',
            'ดังนั้น  x  =  45 + 20.0  =  65.0 cm',
        ],
        'calc_ans': '65.0',
        'calc_red_note': 'เพิ่มลูกศรทิศ ↺ / ↻ และระบุ Wᵣ = mᵣg ตามคำแนะนำเพื่อน',
        'trial1_obs': 'เอียงลงฝั่งขวาชัดเจน (ฝั่งขวาหนักกว่า)',
        'trial2_pos': '60.0',
        'trial2_obs': 'เลื่อนเข้ามาที่ 60.0 cm แล้วสมดุล',
        'exp_pos': '60.0',
        'exp_diff': '5.0',
        'explain_lines': [
            'ค่าทดลอง (60.0 cm) น้อยกว่าค่าคำนวณ (65.0 cm) อยู่ 5.0 cm เพราะไม้เมตรอันนี้เนื้อไม้ไม่สม่ำเสมอ (COM = 51 cm)',
            'และเมื่อเล็งสันฐานรองคลาดเคลื่อนไปทางขวาเพียง ~0.5 cm แขนโมเมนต์ของไม้เมตร 250 g จะเปลี่ยนมาก',
            'จึงต้องขยับตุ้ม 50 g เข้าใกล้จุดหมุนมากขึ้นเพื่อลดโมเมนต์ตามเข็มให้กลับมาสมดุล',
        ],
        'app_mode': 'std',
        'app_desc': 'เลื่อนตุ้ม 100 g ออกไปที่ 15 cm และคำนวณวางตุ้ม 50 g ที่ 75.0 cm (จุดหมุน 45 cm)',
        'app_lines': [
            'คงจุดหมุน O = 45 cm · เลื่อนตุ้ม 100 g ไปที่ 15 cm (เพิ่มแขนโมเมนต์เป็น 30 cm)',
            'ΣM ทวน = ΣM ตาม  →  100(45 − 15)  =  250(51 − 45) + 50(x − 45)',
            '3,000  =  1,500 + 50(x − 45)  →  50(x − 45) = 1,500  →  x = 75.0 cm',
            'เหตุผล: เพิ่มแขนโมเมนต์ฝั่งซ้าย 5 cm ทำให้ต้องยืดแขนตุ้ม 50 g ฝั่งขวาออก 10 cm',
        ],
        'app_fbd': {'p': 45, 'com': 51, 'masses': [(15, '100 g', 'L'), (75.0, '50 g', 'R')]},
        'item6_check': 'revised',
        'item6_red_marks': True,
        'red_strike': None,
    },
    {
        'id': 'G03',
        'num': '3',
        'stick': 'M-03',
        'font': 'krub',
        'ink': '#193b88',
        'members_no': '3, 7, 12, 15',
        'sum_no': '37 (เศษ 1)',
        'roles': ('พีท (3)', 'มิ้น (7)', 'โอ๊ต (12)', 'แพร (15)'),
        'm_r': 240,
        'com': 50.0,
        'pivot': 45,
        'predict': '72',
        'predict_reason': 'ฝั่งซ้ายมี 100 g ห่าง 25 cm ส่วนฝั่งขวามีน้ำหนักไม้เมตรห่าง 5 cm ช่วยถ่วง คาดว่าตุ้ม 50 g ควรอยู่ประมาณ 72 cm',
        'calc_lines': [
            'ΣM ทวนเข็ม  =  ΣM ตามเข็ม',
            '100 × (45 − 20)  =  240 × (50 − 45)  +  50 × (x − 45)',
            '2,500  =  [STRIKE:1,050|1,200]  +  50(x − 45)',
            '50(x − 45)  =  [STRIKE:1,450|1,300]',
            'x − 45  =  [STRIKE:29.0|26.0] cm',
            'ดังนั้น  x  =  45 + [STRIKE:29.0 = 74.0|26.0 = 71.0] cm',
        ],
        'calc_ans': '[STRIKE:74.0|71.0]',
        'calc_red_note': 'แก้ด้วยปากกาแดงตามฟีดแบ็กเพื่อน: 240×5 = 1,200 (เดิมคูณผิด) → ตรงผลทดลอง 71.0 cm!',
        'trial1_obs': 'วางที่ 74 cm เอียงขวา → ลองเลื่อนเข้า',
        'trial2_pos': '71.0',
        'trial2_obs': 'วางที่ 71.0 cm สมดุลในแนวระดับพอดี',
        'exp_pos': '71.0',
        'exp_diff': '[STRIKE:3.0|0.0]',
        'explain_lines': [
            'ตอนแรกผลทดลอง (71.0 cm) ต่างจากที่คำนวณ (74.0 cm) 3.0 cm แต่เมื่อเพื่อนช่วยตรวจพบว่าคูณ 240 × 5 ผิด',
            'หลังคำนวณแก้ไขด้วยปากกาแดงได้ 71.0 cm ซึ่งสอดคล้องตรงกับผลการทดลองจริง 100% (ผลต่าง 0.0 cm)',
            'ยืนยันว่าเงื่อนไข ΣM ทวนเข็ม = ΣM ตามเข็ม แม่นยำมากเมื่อวัดมวลและระยะแขนโมเมนต์ถูกต้อง',
        ],
        'app_mode': 'std',
        'app_desc': 'เลื่อนตุ้ม 100 g เข้ามาที่ 25 cm ทำให้ตุ้ม 50 g ขยับเข้ามาสมดุลที่ 61.0 cm (จุดหมุน 45 cm)',
        'app_lines': [
            'คงจุดหมุน O = 45 cm · ขยับตุ้ม 100 g จาก 20 cm มาที่ 25 cm (d₁ = 20 cm)',
            '100 × (45 − 25)  =  240 × (50 − 45) + 50 × (x − 45)',
            '2,000  =  1,200 + 50(x − 45)  →  50(x − 45) = 800  →  x = 61.0 cm',
            'สรุป: ลดระยะตุ้ม 100 g ลง 5 cm จะต้องลดระยะตุ้ม 50 g ลง 10 cm เพื่อรักษาสมดุล',
        ],
        'app_fbd': {'p': 45, 'com': 50, 'masses': [(25, '100 g', 'L'), (61.0, '50 g', 'R')]},
        'item6_check': 'revised',
        'item6_red_marks': True,
        'red_strike': True,
    },
    {
        'id': 'G04',
        'num': '4',
        'stick': 'M-04',
        'font': 'mali_b',
        'ink': '#103480',
        'members_no': '4, 8, 13, 18',
        'sum_no': '43 (เศษ 1)',
        'roles': ('เต้ (4)', 'ปาล์ม (8)', 'เนย (13)', 'ออม (18)'),
        'm_r': 300,
        'com': 50.0,
        'pivot': 45,
        'predict': '65',
        'predict_reason': 'ไม้เมตรหนักถึง 300 g มีโมเมนต์ตามเข็มสูง (300×5 = 1,500) เหลือให้ตุ้ม 50 g ช่วยอีก 1,000 จึงน่าจะอยู่แถว 65 cm',
        'calc_lines': [
            'จากเงื่อนไขสมดุลต่อการหมุน:  ΣM ทวนเข็ม  =  ΣM ตามเข็ม',
            'm₁·d₁  =  mᵣ·dᵣ  +  m₂·d₂',
            '100 × (45 − 20)  =  300 × (50.0 − 45)  +  50 × (x − 45)',
            '2,500  =  1,500  +  50(x − 45)',
            '50(x − 45)  =  1,000   →   x − 45  =  20.0 cm',
            'ดังนั้น  x  =  45 + 20.0  =  65.0 cm',
        ],
        'calc_ans': '65.0',
        'calc_red_note': '✓ ตรวจสมการครบทั้งข้อ 2 และแนวคิดสร้างสรรค์ข้อ 5 แล้ว',
        'trial1_obs': 'ไม้เมตรวางนิ่งสมดุลในแนวระดับทันที!',
        'trial2_pos': '65.0',
        'trial2_obs': 'ทดสอบซ้ำอีกครั้งสมดุลตรงที่ 65.0 cm',
        'exp_pos': '65.0',
        'exp_diff': '0.0',
        'explain_lines': [
            'สอดคล้องตรงกันพอดี (ผลต่าง 0.0 cm) เพราะชั่งมวลไม้เมตรและหา COM ได้แม่นยำ เล็งเส้นขีดกึ่งกลางสันตรง 45 cm',
            'โมเมนต์ทวนเข็มจากตุ้ม 100 g (2,500 g·cm) เท่ากับผลรวมโมเมนต์ตามเข็มจากไม้เมตร (1,500) และตุ้ม 50 g (1,000)',
            'ผลรวมโมเมนต์ลัพธ์รอบจุดหมุน O จึงเป็นศูนย์ (ΣM = 0) คานไม่หมุนและหยุดนิ่งในแนวระดับ',
        ],
        'app_mode': 'both_left',
        'app_desc': 'วางตุ้มทั้งสองไว้ฝั่งซ้ายทั้งหมด! (50 g ที่ 21 cm และ 100 g ที่ 42 cm) เพื่อถ่วงน้ำหนักไม้เมตร 300 g',
        'app_lines': [
            'แนวคิดต่าง: วางตุ้มทั้ง 50 g และ 100 g ฝั่งซ้ายหมด โดยไม่ต้องมีตุ้มฝั่งขวา (ใช้แค่ Wᵣ)',
            'ฝั่งขวา (ตามเข็ม):  M ตาม  =  300 × (50 − 45)  =  1,500 g·cm',
            'ฝั่งซ้าย (ทวนเข็ม):  วาง 50 g ที่ 21 cm (d=24) และ 100 g ที่ 42 cm (d=3)',
            'ตรวจสมดุล:  M ทวน  =  50(24) + 100(3)  =  1,200 + 300  =  1,500 g·cm  =  M ตาม ✓',
        ],
        'app_fbd': {'p': 45, 'com': 50, 'masses': [(21, '50 g', 'L'), (42, '100 g', 'L')]},
        'item6_check': 'confirmed',
        'item6_red_marks': True,
        'red_strike': None,
    },
    {
        'id': 'G05',
        'num': '5',
        'stick': 'M-05',
        'font': 'baijam',
        'ink': '#1c3c82',
        'members_no': '5, 10, 14, 20',
        'sum_no': '49 (เศษ 1)',
        'roles': ('นิว (5)', 'เกรซ (10)', 'โฟกัส (14)', 'ปัน (20)'),
        'm_r': 280,
        'com': 50.5,
        'pivot': 45,
        'predict': '66',
        'predict_reason': 'ไม้เมตรมวล 280 g และ COM เยื้องไปทางขวาที่ 50.5 cm แรงไม้เมตรฝั่งขวาเยอะ คาดว่าตุ้ม 50 g อยู่ราว 66 cm',
        'calc_lines': [
            'ΣM ทวนเข็ม  =  ΣM ตามเข็ม',
            '100 × (45 − 20)  =  280 × (50.5 − 45)  +  50 × (x − 45)',
            '2,500  =  280 × 5.5  +  50(x − 45)',
            '2,500  =  1,540  +  50(x − 45)',
            '50(x − 45)  =  960   →   x − 45  =  19.2 cm',
            'ดังนั้น  x  =  45 + 19.2  =  64.2 cm',
        ],
        'calc_ans': '64.2',
        'calc_red_note': 'เติมแสดงหน่วย SI (× g = 9.8 m/s² แล้วตัด g) ตามคำแนะนำเพื่อน ✓',
        'trial1_obs': 'เอียงซ้ายเล็กน้อย ค่อย ๆ ขยับตุ้มขวาออก',
        'trial2_pos': '66.5',
        'trial2_obs': 'สมดุลในแนวระดับที่ตำแหน่ง 66.5 cm',
        'exp_pos': '66.5',
        'exp_diff': '2.3',
        'explain_lines': [
            'สอดคล้องในเกณฑ์ดี (ต่างกัน 2.3 cm) สะท้อนหลักสมดุลต่อการหมุนได้ถูกต้อง',
            'ความต่าง 2.3 cm มาจากการอ่านเครื่องชั่งสปริง (ความละเอียดขีดละ 10 g) และการหา COM ที่เป็นทศนิยม 50.5 cm',
            'หากมวลไม้เมตรจริงน้อยกว่า 280 g เล็กน้อย ตุ้ม 50 g จะต้องเลื่อนออกไปไกลขึ้นเล็กน้อยตามที่สังเกตได้จริง',
        ],
        'app_mode': 'std',
        'app_desc': 'ย้ายตุ้ม 100 g มาที่ 22 cm และวางตุ้ม 50 g ที่ 60.2 cm (จุดหมุน 45 cm)',
        'app_lines': [
            'คงจุดหมุน O = 45 cm · ขยับตุ้ม 100 g มาที่ 22 cm (d₁ = 23 cm)',
            '100 × (45 − 22)  =  280 × (50.5 − 45) + 50 × (x − 45)',
            '2,300  =  1,540 + 50(x − 45)  →  50(x − 45) = 760  →  x − 45 = 15.2',
            'ดังนั้นวางตุ้ม 50 g ที่ 60.2 cm (ลดระยะซ้าย 2 cm → ลดระยะขวา 4 cm)',
        ],
        'app_fbd': {'p': 45, 'com': 50.5, 'masses': [(22, '100 g', 'L'), (60.2, '50 g', 'R')]},
        'item6_check': 'revised',
        'item6_red_marks': True,
        'red_strike': None,
    },
    {
        'id': 'G06',
        'num': '6',
        'stick': 'M-06',
        'font': 'muffin',
        'ink': '#18377c',
        'members_no': '6, 11, 16, 21',
        'sum_no': '54 (เศษ 0)',
        'roles': ('อาร์ม (6)', 'พลอย (11)', 'แมน (16)', 'วิว (21)'),
        'm_r': 250,
        'com': 50.0,
        'pivot': 44,
        'predict': '60',
        'predict_reason': 'จุดหมุนเลื่อนมาที่ 44 cm ทำให้แขนโมเมนต์ของไม้เมตรยาวเป็น 6 cm โมเมนต์ตามเข็มสูง ตุ้ม 50 g น่าจะอยู่ใกล้ ~60 cm',
        'calc_lines': [
            'จากสมดุลต่อการหมุน:  ΣM ทวนเข็ม  =  ΣM ตามเข็ม',
            '100 × (44 − 20)  =  250 × (50.0 − 44)  +  50 × (x − 44)',
            '100 × 24  =  250 × 6  +  50(x − 44)',
            '2,400  =  1,500  +  50(x − 44)',
            '50(x − 44)  =  900   →   x − 44  =  18.0 cm',
            'ดังนั้น  x  =  44 + 18.0  =  62.0 cm',
        ],
        'calc_ans': '62.0',
        'calc_red_note': 'เพิ่มคำอธิบายเหตุผลความคลาดเคลื่อนในข้อ 4 ด้วยปากกาแดงแล้ว ✓',
        'trial1_obs': 'เอียงขวาเล็กน้อย จึงขยับตุ้ม 50 g เข้าซ้าย',
        'trial2_pos': '60.0',
        'trial2_obs': 'สมดุลในแนวระดับที่ตำแหน่ง 60.0 cm',
        'exp_pos': '60.0',
        'exp_diff': '2.0',
        'explain_lines': [
            'สอดคล้องใกล้เคียงกับค่าคำนวณ (ต่างกัน 2.0 cm) เป็นไปตามเงื่อนไข ΣM ทวนเข็ม = ΣM ตามเข็ม',
            'ผลต่างเกิดจากการวางขอบตุ้มมวลบนสเกลและแรงเสียดทานบนสันกล่องฐานรองขณะปล่อยมือ',
            'เมื่อปรับลดระยะตุ้ม 50 g เข้ามา 2 cm โมเมนต์ทั้งสองฝั่งเท่ากันและคานหยุดนิ่ง',
        ],
        'app_mode': 'std',
        'app_desc': 'เลื่อนตุ้ม 100 g ออกไปไกลขึ้นที่ 12 cm และวางตุ้ม 50 g ที่ 78.0 cm (จุดหมุน 44 cm)',
        'app_lines': [
            'คงจุดหมุน O = 44 cm · วางตุ้ม 100 g ที่ 12 cm (d₁ = 32 cm)',
            '100 × (44 − 12)  =  250 × (50 − 44) + 50 × (x − 44)',
            '3,200  =  1,500 + 50(x − 44)  →  50(x − 44) = 1,700  →  x − 44 = 34.0',
            'ดังนั้นวางตุ้ม 50 g ที่ 78.0 cm ไม้เมตรสมดุลในแนวระดับ',
        ],
        'app_fbd': {'p': 44, 'com': 50, 'masses': [(12, '100 g', 'L'), (78.0, '50 g', 'R')]},
        'item6_check': 'revised',
        'item6_red_marks': True,
        'red_strike': None,
    },
    {
        'id': 'G07',
        'num': '7',
        'stick': 'M-07',
        'font': 'krub',
        'ink': '#163578',
        'members_no': '3, 9, 18, 27',
        'sum_no': '57 (เศษ 0)',
        'roles': ('เจมส์ (3)', 'ตาล (9)', 'ไอซ์ (18)', 'ปาย (27)'),
        'm_r': 300,
        'com': 50.0,
        'pivot': 44,
        'predict': '58',
        'predict_reason': 'ไม้เมตรหนัก 300 g และห่างจุดหมุนถึง 6 cm (โมเมนต์ 1,800) เกือบถ่วงตุ้ม 100 g ได้เองแล้ว ตุ้ม 50 g จึงอยู่ใกล้จุดหมุนมาก',
        'calc_lines': [
            'ΣM ทวนเข็ม  =  ΣM ตามเข็ม',
            '100 × (44 − 20)  =  300 × (50.0 − 44)  +  50 × (x − 44)',
            '2,400  =  1,800  +  50(x − 44)',
            '50(x − 44)  =  600',
            'x − 44  =  600 ÷ 50  =  12.0 cm',
            'ดังนั้น  x  =  44 + 12.0  =  56.0 cm',
        ],
        'calc_ans': '56.0',
        'calc_red_note': 'เติมแสดงค่าระยะ d₁, dᵣ, d₂ บนแผนภาพ FBD ชัดเจนขึ้นแล้ว ✓',
        'trial1_obs': 'เอียงลงทางขวาเล็กน้อย',
        'trial2_pos': '53.0',
        'trial2_obs': 'ขยับตุ้ม 50 g มาที่ 53.0 cm แล้วสมดุลนิ่ง',
        'exp_pos': '53.0',
        'exp_diff': '3.0',
        'explain_lines': [
            'สอดคล้องในทิศทางเดียวกัน (ต่างกัน 3.0 cm) โดยตุ้ม 50 g อยู่ใกล้จุดหมุนมากตามที่คำนวณได้จริง',
            'เนื่องจากไม้เมตรมวลมาก (300 g) หาก COM คลาดเคลื่อนไปทางขวาเพียง 0.5 cm จะเกิดโมเมนต์เพิ่มถึง 150 g·cm',
            'ซึ่งเทียบเท่าการเลื่อนตุ้ม 50 g ถึง 3.0 cm พอดี จึงอธิบายความต่างได้อย่างมีเหตุผลทางฟิสิกส์',
        ],
        'app_mode': 'reverse',
        'app_desc': 'คิดย้อนกลับ: กำหนดตุ้ม 50 g ที่ 78 cm ก่อน แล้วย้อนหาตำแหน่งตุ้ม 100 g ที่ 9.0 cm',
        'app_lines': [
            'คงจุดหมุน O = 44 cm · ลองกำหนดตุ้ม 50 g ไว้ไกลที่ 78 cm (d₂ = 34 cm)',
            'ΣM ตาม  =  300(50 − 44) + 50(78 − 44)  =  1,800 + 1,700  =  3,500 g·cm',
            'ΣM ทวน  =  100(44 − a)  =  3,500  →  44 − a  =  35.0 cm',
            'ดังนั้นต้องวางตุ้ม 100 g ที่ตำแหน่ง a = 44 − 35 = 9.0 cm (ใกล้ปลายซ้าย)',
        ],
        'app_fbd': {'p': 44, 'com': 50, 'masses': [(9.0, '100 g', 'L'), (78, '50 g', 'R')]},
        'item6_check': 'revised',
        'item6_red_marks': True,
        'red_strike': None,
    },
    {
        'id': 'G08',
        'num': '8',
        'stick': 'M-08',
        'font': 'mali_b',
        'ink': '#123688',
        'members_no': '1, 8, 17, 22',
        'sum_no': '48 (เศษ 0)',
        'roles': ('บอส (1)', 'พราว (8)', 'นนท์ (17)', 'จูน (22)'),
        'm_r': 250,
        'com': 50.0,
        'pivot': 44,
        'predict': '63',
        'predict_reason': 'จุดหมุนอยู่ 44 cm ห่าง COM 6 cm น้ำหนักไม้เมตร 250 g ช่วยดึงฝั่งขวา จึงคาดว่าตุ้ม 50 g จะอยู่ราว 63 cm',
        'calc_lines': [
            'เงื่อนไขสมดุลต่อการหมุน:  ΣM ทวนเข็ม  =  ΣM ตามเข็ม',
            'm₁·d₁  =  mᵣ·dᵣ  +  m₂·d₂',
            '100 × (44 − 20)  =  250 × (50.0 − 44)  +  50 × (x − 44)',
            '2,400  =  1,500  +  50(x − 44)',
            '50(x − 44)  =  900   →   x − 44  =  18.0 cm',
            'ดังนั้น  x  =  44 + 18.0  =  62.0 cm',
        ],
        'calc_ans': '62.0',
        'calc_red_note': '✓ ตรวจทานครบทุกขั้นตอน ผลทดลองตรงกับทฤษฎีเป๊ะ (0.0 cm)',
        'trial1_obs': 'ไม้เมตรวางนิ่งสมดุลในแนวระดับทันที',
        'trial2_pos': '62.0',
        'trial2_obs': 'ทดสอบซ้ำที่ 62.0 cm สมดุลเช่นเดิม',
        'exp_pos': '62.0',
        'exp_diff': '0.0',
        'explain_lines': [
            'สอดคล้องตรงกัน 100% (ผลต่าง 0.0 cm) เมื่อวางจุดหมุนตรงเส้นขีดกึ่งกลางสันที่ 44 cm และวางตุ้ม 50 g ที่ 62.0 cm',
            'เพราะผลรวมโมเมนต์ทวนเข็ม (100 × 24 = 2,400 g·cm) เท่ากับผลรวมโมเมนต์ตามเข็มของไม้เมตรและตุ้ม 50 g',
            '(250 × 6 + 50 × 18 = 1,500 + 900 = 2,400 g·cm) คานจึงอยู่ในสมดุลต่อการหมุน',
        ],
        'app_mode': 'std',
        'app_desc': 'วางตุ้ม 100 g ที่ 10 cm และวางตุ้ม 50 g ที่ 82.0 cm (คงจุดหมุนเดิมที่ 44 cm)',
        'app_lines': [
            'คงจุดหมุน O = 44 cm · วางตุ้ม 100 g ที่ 10 cm (d₁ = 34 cm)',
            '100 × (44 − 10)  =  250 × (50 − 44) + 50 × (x − 44)',
            '3,400  =  1,500 + 50(x − 44)  →  50(x − 44) = 1,900  →  x − 44 = 38.0',
            'ดังนั้นวางตุ้ม 50 g ที่ 82.0 cm จะได้สมดุลใหม่บนจุดหมุนเดิม ✓',
        ],
        'app_fbd': {'p': 44, 'com': 50, 'masses': [(10, '100 g', 'L'), (82.0, '50 g', 'R')]},
        'item6_check': 'confirmed',
        'item6_red_marks': True,
        'red_strike': None,
    },
]


def format_hand_text(raw: str) -> str:
    """Convert `[STRIKE:old|new]` markers into authentic red-pen strikethrough + correction."""
    out = []
    i = 0
    while i < len(raw):
        start = raw.find('[STRIKE:', i)
        if start == -1:
            out.append(html.escape(raw[i:]))
            break
        out.append(html.escape(raw[i:start]))
        end = raw.find(']', start)
        if end == -1:
            out.append(html.escape(raw[start:]))
            break
        inner = raw[start + 8:end]
        old, new = inner.split('|', 1)
        out.append(
            f'<span class="strike-old">{html.escape(old)}</span>'
            f'<span class="red-fix"> {html.escape(new)}</span>'
        )
        i = end + 1
    return ''.join(out)


def fbd_svg_page1(g: dict) -> str:
    """Hand-drawn pen style Free-Body Diagram inside Box 2 (500 x 80 pt)."""
    p = g['pivot']
    com = g['com']
    x_ans = float(g['calc_ans'].split('|')[-1].rstrip(']'))
    ink = g['ink']
    red = '#c81e1e'
    left_x, right_x = 34, 466
    span = right_x - left_x
    to_x = lambda cm: left_x + (cm / 100.0) * span
    by = 34
    px = to_x(p)
    cx = to_x(com)
    m1x = to_x(20)
    m2x = to_x(x_ans)
    d1 = p - 20
    dr = round(com - p, 1)
    d2 = round(x_ans - p, 1)
    return f'''<svg viewBox="0 0 500 80" width="500" height="80" xmlns="http://www.w3.org/2000/svg">
      <!-- Meter stick bar -->
      <rect x="{left_x}" y="{by - 4}" width="{span}" height="8" rx="2" fill="#f8fafc" stroke="{ink}" stroke-width="1.6"/>
      <text x="{left_x - 3}" y="{by + 3}" font-size="8.5" text-anchor="end" fill="{ink}">0</text>
      <text x="{right_x + 4}" y="{by + 3}" font-size="8.5" text-anchor="start" fill="{ink}">100</text>
      <!-- Fulcrum triangle O -->
      <polygon points="{px},{by + 4} {px - 7},{by + 18} {px + 7},{by + 18}" fill="none" stroke="{ink}" stroke-width="1.6"/>
      <circle cx="{px}" cy="{by}" r="2.3" fill="{ink}"/>
      <text x="{px - 2}" y="{by - 8}" font-size="9" font-weight="700" text-anchor="end" fill="{ink}">O ({p})</text>
      <!-- Upward normal reaction R -->
      <line x1="{px}" y1="{by - 4}" x2="{px}" y2="{by - 22}" stroke="{ink}" stroke-width="1.4"/>
      <polygon points="{px},{by - 25} {px - 3},{by - 19} {px + 3},{by - 19}" fill="{ink}"/>
      <text x="{px + 4}" y="{by - 18}" font-size="8.5" fill="{ink}">R</text>
      <!-- Weight 1: 100 g at 20 cm -->
      <line x1="{m1x}" y1="{by + 4}" x2="{m1x}" y2="{by + 26}" stroke="{ink}" stroke-width="1.7"/>
      <polygon points="{m1x},{by + 30} {m1x - 3.2},{by + 23} {m1x + 3.2},{by + 23}" fill="{ink}"/>
      <text x="{m1x}" y="{by + 40}" font-size="9" font-weight="700" text-anchor="middle" fill="{ink}">W₁=100g (20 cm)</text>
      <!-- Meter stick COM weight Wr -->
      <circle cx="{cx}" cy="{by}" r="2.5" fill="{red}"/>
      <line x1="{cx}" y1="{by + 4}" x2="{cx}" y2="{by + 25}" stroke="{red}" stroke-width="1.7"/>
      <polygon points="{cx},{by + 29} {cx - 3.2},{by + 22} {cx + 3.2},{by + 22}" fill="{red}"/>
      <text x="{cx + 4}" y="{by - 7}" font-size="8.5" font-weight="700" fill="{red}">C ({com})</text>
      <text x="{cx}" y="{by + 39}" font-size="8.8" font-weight="700" text-anchor="middle" fill="{red}">Wᵣ={g['m_r']}g</text>
      <!-- Weight 2: 50 g at x -->
      <line x1="{m2x}" y1="{by + 4}" x2="{m2x}" y2="{by + 25}" stroke="{ink}" stroke-width="1.7"/>
      <polygon points="{m2x},{by + 29} {m2x - 3.2},{by + 22} {m2x + 3.2},{by + 22}" fill="{ink}"/>
      <text x="{m2x}" y="{by + 39}" font-size="9" font-weight="700" text-anchor="middle" fill="{ink}">W₂=50g (x={x_ans})</text>
      <!-- Lever arm dashed brackets -->
      <line x1="{m1x}" y1="{by - 15}" x2="{px - 4}" y2="{by - 15}" stroke="{ink}" stroke-width="1" stroke-dasharray="3 2"/>
      <text x="{(m1x + px) / 2}" y="{by - 18}" font-size="8.8" text-anchor="middle" fill="{ink}">d₁={d1} cm ↺</text>
      <line x1="{px + 4}" y1="{by - 15}" x2="{m2x}" y2="{by - 15}" stroke="{ink}" stroke-width="1" stroke-dasharray="3 2"/>
      <text x="{(px + m2x) / 2 + 12}" y="{by - 18}" font-size="8.8" text-anchor="middle" fill="{ink}">dᵣ={dr}, d₂={d2} cm ↻</text>
    </svg>'''


def fbd_svg_page2_item5(g: dict) -> str:
    """Compact FBD inside Section 5 box (500 x 45 pt) with zero label overlap."""
    spec = g['app_fbd']
    p = spec['p']
    com = spec['com']
    ink = g['ink']
    red = '#c81e1e'
    left_x, right_x = 34, 466
    span = right_x - left_x
    to_x = lambda cm: left_x + (cm / 100.0) * span
    by = 18
    px = to_x(p)
    cx = to_x(com)
    parts = [
        f'<rect x="{left_x}" y="{by - 3}" width="{span}" height="6" rx="2" fill="#f8fafc" stroke="{ink}" stroke-width="1.4"/>',
        f'<polygon points="{px},{by + 3} {px - 5},{by + 13} {px + 5},{by + 13}" fill="none" stroke="{ink}" stroke-width="1.4"/>',
        f'<text x="{px - 6}" y="{by - 6}" font-size="8.6" font-weight="700" text-anchor="end" fill="{ink}">O={p} cm</text>',
        f'<circle cx="{cx}" cy="{by}" r="2.2" fill="{red}"/>',
        f'<line x1="{cx}" y1="{by + 3}" x2="{cx}" y2="{by + 15}" stroke="{red}" stroke-width="1.5"/>',
        f'<polygon points="{cx},{by + 18} {cx - 2.6},{by + 12} {cx + 2.6},{by + 12}" fill="{red}"/>',
        # Place red Wr label cleanly ABOVE the bar to the right of C so it never collides with nearby right-side masses!
        f'<text x="{cx + 5}" y="{by - 6}" font-size="8.4" font-weight="700" text-anchor="start" fill="{red}">C={com} (Wᵣ={g["m_r"]}g)</text>',
    ]
    for pos, label, side in spec['masses']:
        mx = to_x(pos)
        parts.append(f'<line x1="{mx}" y1="{by + 3}" x2="{mx}" y2="{by + 17}" stroke="{ink}" stroke-width="1.5"/>')
        parts.append(f'<polygon points="{mx},{by + 20} {mx - 2.6},{by + 14} {mx + 2.6},{by + 14}" fill="{ink}"/>')
        anchor = 'middle'
        tx = mx
        if abs(mx - px) < 28 and side == 'L':
            tx = mx - 6
            anchor = 'end'
        elif abs(mx - cx) < 26 and side == 'R':
            tx = mx + 6
            anchor = 'start'
        parts.append(f'<text x="{tx}" y="{by + 26}" font-size="8.5" font-weight="700" text-anchor="{anchor}" fill="{ink}">{label} ({pos} cm)</text>')
    return f'<svg viewBox="0 0 500 45" width="500" height="45" xmlns="http://www.w3.org/2000/svg">{"".join(parts)}</svg>'


def build_page1_html(bg_data_uri: str, g: dict, fonts_css: str) -> str:
    r1, r2, r3, r4 = g['roles']
    calc_y = [598, 619, 639.5, 660, 681, 701.5]
    calc_html = ''.join(
        f'<div class="hand line" style="left:52px;top:{calc_y[i]}px">{format_hand_text(ln)}</div>'
        for i, ln in enumerate(g['calc_lines'])
    )
    return f'''<!doctype html>
<html lang="th"><head><meta charset="utf-8"><style>
{fonts_css}
* {{ box-sizing: border-box; margin: 0; padding: 0; }}
body {{ width: 595.4px; height: 841.8px; overflow: hidden; background: #fff; }}
.page {{
  position: relative;
  width: 595.4px;
  height: 841.8px;
  background: url("{bg_data_uri}") 0 0 / 595.4px 841.8px no-repeat;
}}
.hand {{
  position: absolute;
  font-family: '{g["font"]}', 'mali_b', 'sarabun', sans-serif;
  color: {g["ink"]};
  font-size: 14px;
  font-weight: 600;
  line-height: 1.25;
  white-space: nowrap;
  transform: rotate(-0.22deg);
}}
.hand.sm {{ font-size: 12.6px; }}
.hand.center {{ text-align: center; transform: translateX(-50%) rotate(-0.2deg); }}
.hand.wrap {{ white-space: normal; line-height: 1.38; }}
.hand.line {{ font-size: 13.5px; }}
.strike-old {{
  text-decoration: line-through;
  text-decoration-color: #c81e1e;
  text-decoration-thickness: 1.8px;
  color: {g["ink"]};
  opacity: 0.72;
}}
.red-fix {{
  color: #c81e1e;
  font-weight: 700;
}}
.red-note {{
  position: absolute;
  font-family: '{g["font"]}', 'mali', sans-serif;
  color: #c81e1e;
  font-size: 11.4px;
  font-weight: 700;
  transform: rotate(-0.4deg);
}}
.fbd-box {{
  position: absolute;
  left: 47px;
  top: 497px;
  width: 500px;
  height: 80px;
}}
.fbd-box text {{ font-family: '{g["font"]}', 'mali', sans-serif; }}
</style></head>
<body><div class="page">
  <!-- Header fields (y=100..138 -> covered cleanly by privacy mask bar!) -->
  <div class="hand center" style="left:156px;top:99px;font-weight:700">{html.escape(g["num"])}</div>
  <div class="hand" style="left:244px;top:99px">{html.escape(g["members_no"])}</div>
  <div class="hand center" style="left:476px;top:99px;font-weight:700">{html.escape(g["stick"])}</div>

  <div class="hand sm center" style="left:126px;top:120px">{html.escape(r1)}</div>
  <div class="hand sm center" style="left:189px;top:120px">{html.escape(r2)}</div>
  <div class="hand sm center" style="left:317px;top:120px">{html.escape(r3)}</div>
  <div class="hand sm center" style="left:401px;top:120px">{html.escape(r4)}</div>
  <div class="hand sm center" style="left:495px;top:121px;font-size:11.6px">{html.escape(g["sum_no"])}</div>

  <!-- Table 1: Data & prediction -->
  <div class="hand center" style="left:424px;top:283px;font-weight:700">{g["m_r"]}</div>
  <div class="hand center" style="left:516px;top:283px">g</div>

  <div class="hand center" style="left:424px;top:305px;font-weight:700">{g["com"]:.1f}</div>
  <div class="hand center" style="left:516px;top:305px">cm</div>

  <div class="hand center" style="left:424px;top:327px;font-weight:700">{g["pivot"]}</div>
  <div class="hand center" style="left:516px;top:327px">cm</div>

  <div class="hand center" style="left:424px;top:372px;font-weight:700">{html.escape(g["predict"])}</div>
  <div class="hand center" style="left:516px;top:372px">cm</div>

  <!-- Prediction reason -->
  <div class="hand sm wrap" style="left:50px;top:418px;width:498px">{html.escape(g["predict_reason"])}</div>

  <!-- Section 2: Free-body diagram -->
  <div class="fbd-box">{fbd_svg_page1(g)}</div>

  <!-- Section 2: Equations & calculation -->
  {calc_html}
  <div class="red-note" style="left:52px;top:725px">{html.escape(g["calc_red_note"])}</div>

  <!-- Final calculated answer -->
  <div class="hand center" style="left:336px;top:764px;font-size:15px;font-weight:700">{format_hand_text(g["calc_ans"])}</div>
  <div class="hand center" style="left:454px;top:764px;font-size:15px;font-weight:700">cm</div>
</div></body></html>'''


def build_page2_html(bg_data_uri: str, g: dict, fonts_css: str) -> str:
    exp_lines_y = [294, 313, 332]
    exp_html = ''.join(
        f'<div class="hand sm" style="left:50px;top:{exp_lines_y[i]}px">{html.escape(ln)}</div>'
        for i, ln in enumerate(g['explain_lines'])
    )
    app_lines_y = [478, 497, 516, 535]
    app_html = ''.join(
        f'<div class="hand sm" style="left:50px;top:{app_lines_y[i]}px">{format_hand_text(ln)}</div>'
        for i, ln in enumerate(g['app_lines'])
    )
    first_try_val = '74.0' if g['id'] == 'G03' else g['calc_ans']
    check_x = 56 if g['item6_check'] == 'revised' else 229
    check_note = (
        'แก้ไขจุดคูณและผลต่างด้วยปากกาแดง (ไม่ลบของเดิม) ตรงผลทดลองแล้ว'
        if g['id'] == 'G03'
        else ('ปรับปรุงเพิ่มรายละเอียดตามข้อเสนอแนะเพื่อนด้วยปากกาแดงแล้ว'
              if g['item6_check'] == 'revised'
              else 'ตรวจทานสมการ หน่วย และทิศโมเมนต์ซ้ำด้วยปากกาแดงครบถ้วนแล้ว')
    )
    return f'''<!doctype html>
<html lang="th"><head><meta charset="utf-8"><style>
{fonts_css}
* {{ box-sizing: border-box; margin: 0; padding: 0; }}
body {{ width: 595.4px; height: 841.8px; overflow: hidden; background: #fff; }}
.page {{
  position: relative;
  width: 595.4px;
  height: 841.8px;
  background: url("{bg_data_uri}") 0 0 / 595.4px 841.8px no-repeat;
}}
.hand {{
  position: absolute;
  font-family: '{g["font"]}', 'mali_b', 'sarabun', sans-serif;
  color: {g["ink"]};
  font-size: 13.8px;
  font-weight: 600;
  line-height: 1.24;
  white-space: nowrap;
  transform: rotate(-0.2deg);
}}
.hand.sm {{ font-size: 12.5px; }}
.hand.center {{ text-align: center; transform: translateX(-50%) rotate(-0.2deg); }}
.strike-old {{
  text-decoration: line-through;
  text-decoration-color: #c81e1e;
  text-decoration-thickness: 1.8px;
  color: {g["ink"]};
  opacity: 0.72;
}}
.red-fix {{ color: #c81e1e; font-weight: 700; }}
.red-check {{
  position: absolute;
  color: #c81e1e;
  font-family: '{g["font"]}', 'mali', sans-serif;
  font-weight: 700;
  font-size: 18px;
  line-height: 1;
}}
.red-note {{
  position: absolute;
  color: #c81e1e;
  font-family: '{g["font"]}', 'mali', sans-serif;
  font-weight: 700;
  font-size: 11.4px;
}}
.fbd5-box {{
  position: absolute;
  left: 47px;
  top: 414px;
  width: 500px;
  height: 46px;
}}
.fbd5-box text {{ font-family: '{g["font"]}', 'mali', sans-serif; }}
</style></head>
<body><div class="page">
  <!-- Header Page 2 -->
  <div class="hand center" style="left:406px;top:29px;font-weight:700">{html.escape(g["num"])}</div>
  <div class="hand center" style="left:502px;top:29px;font-weight:700">{html.escape(g["stick"])}</div>

  <!-- Table 3: Trials -->
  <div class="hand center" style="left:201px;top:135px;font-weight:700">{html.escape(first_try_val)}</div>
  <div class="hand center" style="left:294px;top:135px">cm</div>
  <div class="hand sm" style="left:328px;top:136px">{html.escape(g["trial1_obs"])}</div>

  <div class="hand center" style="left:201px;top:155px;font-weight:700">{html.escape(g["trial2_pos"])}</div>
  <div class="hand center" style="left:294px;top:155px">cm</div>
  <div class="hand sm" style="left:328px;top:156px">{html.escape(g["trial2_obs"])}</div>

  <!-- Table: Experimental summary -->
  <div class="hand center" style="left:406px;top:216px;font-weight:700">{html.escape(g["exp_pos"])}</div>
  <div class="hand center" style="left:514px;top:216px">cm</div>

  <div class="hand center" style="left:406px;top:237px;font-weight:700">{format_hand_text(g["exp_diff"])}</div>
  <div class="hand center" style="left:514px;top:237px">cm</div>

  <!-- Section 4: Explanation -->
  {exp_html}

  <!-- Section 5: Application FBD + equations -->
  <div class="fbd5-box">{fbd_svg_page2_item5(g)}</div>
  {app_html}

  <!-- Section 6: Red-pen verification / revision -->
  <div class="red-check" style="left:{check_x}px;top:614px">✓</div>
  <div class="red-note" style="left:282px;top:597px">✓ {html.escape(check_note)}</div>
</div></body></html>'''


def generate_worksheets():
    OUT_WS.mkdir(parents=True, exist_ok=True)
    doc = pymupdf.open(str(WS_PDF))
    bgs = []
    for pno in range(2):
        pix = doc[pno].get_pixmap(dpi=192)
        buf = pix.tobytes('png')
        bgs.append('data:image/png;base64,' + base64.b64encode(buf).decode('ascii'))
    doc.close()

    fonts_css = font_face_css()
    with sync_playwright() as p:
        use_chrome = sys.platform == 'win32' and not Path(p.chromium.executable_path).exists()
        browser = p.chromium.launch(channel='chrome' if use_chrome else None)
        ctx = browser.new_context(viewport={'width': 596, 'height': 842}, device_scale_factor=2)
        page = ctx.new_page()

        for g in GROUPS:
            for pno, html_str in [(1, build_page1_html(bgs[0], g, fonts_css)), (2, build_page2_html(bgs[1], g, fonts_css))]:
                page.set_content(html_str, wait_until='load')
                page.evaluate('document.fonts.ready')
                raw_png = page.screenshot(clip={'x': 0, 'y': 0, 'width': 595.4, 'height': 841.8})
                img = Image.open(io.BytesIO(raw_png)).convert('RGB')
                # Crisp readable resolution ~1020x1442, ~110-150 KB JPEG
                img = img.resize((1020, 1442), Image.Resampling.LANCZOS)
                out_path = OUT_WS / f'{g["id"]}_p{pno}.jpg'
                img.save(out_path, 'JPEG', quality=84, optimize=True, progressive=True)
                print(f'Wrote {out_path.relative_to(ROOT)} ({out_path.stat().st_size // 1024} KB)')
        browser.close()


def save_jpg(img: Image.Image, out_path: Path, max_w: int = 1100, quality: int = 84):
    img = img.convert('RGB')
    if img.width > max_w:
        h = round(img.height * (max_w / img.width))
        img = img.resize((max_w, h), Image.Resampling.LANCZOS)
    img.save(out_path, 'JPEG', quality=quality, optimize=True, progressive=True)
    print(f'Wrote {out_path.relative_to(ROOT)} ({img.width}x{img.height}, {out_path.stat().st_size // 1024} KB)')


def stack_vertical(images: list[Image.Image], gap: int = 16, pad: int = 18, bg=(255, 255, 255)) -> Image.Image:
    target_w = min(1100, max(im.width for im in images))
    resized = []
    for im in images:
        im = im.convert('RGB')
        if im.width != target_w:
            h = round(im.height * (target_w / im.width))
            im = im.resize((target_w, h), Image.Resampling.LANCZOS)
        resized.append(im)
    total_h = sum(im.height for im in resized) + gap * (len(resized) - 1) + pad * 2
    canvas = Image.new('RGB', (target_w + pad * 2, total_h), bg)
    y = pad
    for im in resized:
        canvas.paste(im, (pad, y))
        y += im.height + gap
    return canvas


def extract_activity_images():
    """Extract & compose zero-PII activity/equipment figures from lesson plan PDF."""
    OUT_ACT.mkdir(parents=True, exist_ok=True)
    doc = pymupdf.open(str(LP_PDF))

    def get_img(page_num: int, img_index_1based: int) -> Image.Image:
        xref = doc[page_num - 1].get_images(full=True)[img_index_1based - 1][0]
        base = doc.extract_image(xref)
        return Image.open(io.BytesIO(base['image'])).convert('RGB')

    # 1. Engage: Door push near vs far from hinge (Page 5, img 1)
    save_jpg(get_img(5, 1), OUT_ACT / '01_door_engage.jpg', max_w=1080)

    # 2. Explore POE: Real meter-stick verification photos top + side (Page 9, imgs 2 & 3)
    save_jpg(stack_vertical([get_img(9, 2), get_img(9, 3)], gap=14, pad=14), OUT_ACT / '02_meterstick_poe.jpg', max_w=1080)

    # 3. Fulcrum Center-Line Rule Diagram (Page 11, img 1)
    save_jpg(ImageOps.expand(get_img(11, 1), border=14, fill='white'), OUT_ACT / '03_fulcrum_rule.jpg', max_w=1080)

    # 4. Real Lab Equipment Kit + Off-center Meter-Stick Setup (Page 11, imgs 2, 3, 4)
    save_jpg(stack_vertical([get_img(11, 2), get_img(11, 3), get_img(11, 4)], gap=12, pad=14), OUT_ACT / '04_equipment_kit.jpg', max_w=1080)

    # 5. FBD Comparison O=C vs O!=C + 3-Moment FBD (Page 10 img 1 + Page 15 img 1)
    save_jpg(stack_vertical([get_img(10, 1), get_img(15, 1)], gap=18, pad=18), OUT_ACT / '05_fbd_offcenter.jpg', max_w=1040)

    doc.close()


if __name__ == '__main__':
    generate_worksheets()
    extract_activity_images()
    print('Done generating all demo worksheet & activity assets.')
