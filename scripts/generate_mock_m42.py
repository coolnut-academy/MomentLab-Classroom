"""Generate 30 synthetic mock students for ม.4/2 (test-on-product classroom).
- Uses 5-digit mock student IDs: 94201 .. 94230 (zero collision with real 17xxx-19xxx or demo 90001-90004).
- Uses respectful synthetic Thai names verified to have zero collision with real roster names.
- Outputs UTF-8 BOM CSV and clean XLSX into gitignored `.private/` for Teacher Roster Import (merge).
"""
from pathlib import Path
from datetime import datetime, timezone
import csv
import openpyxl
from openpyxl.styles import Font, PatternFill

ROOT = Path(__file__).resolve().parents[1]
REAL_CSV = ROOT / '.private/ML_Students_2_2569_import.csv'
OUT_CSV = ROOT / '.private/ML_Students_M4_2_mock.csv'
OUT_XLSX = ROOT / '.private/ML_Students_M4_2_mock.xlsx'

MOCK_STUDENTS_M42 = [
    ('94201', 'นายกิตติภพ', 'ทดลองวิทย์', 1),
    ('94202', 'นายชนาธิป', 'คานสมดุล', 2),
    ('94203', 'นายณัฐพงศ์', 'จำลองฟิสิกส์', 3),
    ('94204', 'นายธนกฤต', 'สาธิตการเรียน', 4),
    ('94205', 'นายปวริศ', 'โมเมนต์แรง', 5),
    ('94206', 'นายพีรพัฒน์', 'ไม้เมตรตรง', 6),
    ('94207', 'นายภูริณัฐ', 'ศูนย์กลางมวล', 7),
    ('94208', 'นายรชต', 'แขนโมเมนต์', 8),
    ('94209', 'นายวริทธิ์', 'สมดุลหมุน', 9),
    ('94210', 'นายศุภกร', 'ทดลองระบบ', 10),
    ('94211', 'นายสรวิชญ์', 'วัดระยะจริง', 11),
    ('94212', 'นายอัครวินท์', 'แนวแรงดิ่ง', 12),
    ('94213', 'นายอิทธิพล', 'จุดหมุนนิ่ง', 13),
    ('94214', 'นายเอกภพ', 'มวลมาตรฐาน', 14),
    ('94215', 'นายธีรภัทร', 'สเกลเมตริก', 15),
    ('94216', 'นางสาวกมลชนก', 'จำลองห้องเรียน', 16),
    ('94217', 'นางสาวขนิษฐา', 'สาธิตวิทย์', 17),
    ('94218', 'นางสาวชนิกานต์', 'คิดวิเคราะห์', 18),
    ('94219', 'นางสาวณิชาภัทร', 'ทวนเข็มนาฬิกา', 19),
    ('94220', 'นางสาวธัญชนก', 'ตามเข็มนาฬิกา', 20),
    ('94221', 'นางสาวนภัสสร', 'ทดลองคานไม้', 21),
    ('94222', 'นางสาวปภาวรินท์', 'แรงโน้มถ่วง', 22),
    ('94223', 'นางสาวพิชญธิดา', 'สมดุลกลศาสตร์', 23),
    ('94224', 'นางสาวภัทรวดี', 'บันทึกการทดลอง', 24),
    ('94225', 'นางสาวมินตรา', 'วัดแขนแรง', 25),
    ('94226', 'นางสาวรินรดา', 'ตั้งฉากแนวแรง', 26),
    ('94227', 'นางสาววรัญญา', 'สะท้อนการคิด', 27),
    ('94228', 'นางสาวศิริประภา', 'ประเมินเพื่อน', 28),
    ('94229', 'นางสาวสุพิชชา', 'เรียนรู้เชิงรุก', 29),
    ('94230', 'นางสาวอภิญญา', 'สาธิตบทเรียน', 30),
]

def main():
    assert len(MOCK_STUDENTS_M42) == 30
    real_ids = set()
    real_names = set()
    if REAL_CSV.exists():
        with REAL_CSV.open('r', encoding='utf-8-sig', newline='') as f:
            for r in csv.DictReader(f):
                real_ids.add(r['student_id'].strip())
                real_names.add((r['first_name'].strip(), r['last_name'].strip()))

    seen_ids = set()
    seen_nos = set()
    for sid, first, last, no in MOCK_STUDENTS_M42:
        assert len(sid) == 5 and sid.isdigit(), f'Invalid 5-digit ID: {sid}'
        assert sid not in seen_ids, f'Duplicate mock ID: {sid}'
        assert sid not in real_ids, f'Collision with real student ID: {sid}'
        assert (first, last) not in real_names, f'Collision with real name: {first} {last}'
        assert 1 <= no <= 30 and no not in seen_nos, f'Invalid/duplicate seat: {no}'
        seen_ids.add(sid)
        seen_nos.add(no)

    OUT_CSV.parent.mkdir(parents=True, exist_ok=True)
    with OUT_CSV.open('w', encoding='utf-8-sig', newline='') as f:
        w = csv.writer(f)
        w.writerow(['student_id', 'first_name', 'last_name', 'student_no', 'classroom', 'active'])
        for sid, first, last, no in MOCK_STUDENTS_M42:
            w.writerow([sid, first, last, no, 'ม.4/2', 'true'])

    now_iso = datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = 'ML_Students_M4_2_mock'
    headers = ['student_id', 'first_name', 'last_name', 'student_no', 'classroom', 'active', 'updated_at']
    ws.append(headers)
    fill = PatternFill(start_color='1D63ED', end_color='1D63ED', fill_type='solid')
    font = Font(color='FFFFFF', bold=True)
    for ci in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=ci)
        cell.fill = fill
        cell.font = font
    ws.freeze_panes = 'A2'
    for ri, (sid, first, last, no) in enumerate(MOCK_STUDENTS_M42, start=2):
        ws.append([sid, first, last, no, 'ม.4/2', True, now_iso])
        ws.cell(row=ri, column=1).number_format = '@'
    wb.save(OUT_XLSX)

    print(f'Generated {len(MOCK_STUDENTS_M42)} mock students for ม.4/2 (IDs {MOCK_STUDENTS_M42[0][0]}..{MOCK_STUDENTS_M42[-1][0]}), 0 collisions with real roster.')
    print('  CSV:', OUT_CSV.relative_to(ROOT))
    print('  XLSX:', OUT_XLSX.relative_to(ROOT))

if __name__ == '__main__':
    main()
