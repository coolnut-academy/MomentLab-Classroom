"""Convert teacher's Excel roster (student 2.2569.xlsx) into validated ML_Students CSV & XLSX files.
- Filters strictly to taught rooms: ม.4/1, ม.4/3, ม.4/4, ม.4/5 (excludes ม.4/2).
- Preserves 5-digit student_id as Text ('@') with zero loss of leading zeros.
- Writes outputs strictly inside gitignored `.private/` and prints ONLY aggregate counts (zero PII).
"""
from pathlib import Path
from datetime import datetime, timezone
import csv
import re
import zipfile
import xml.etree.ElementTree as ET
import openpyxl
from openpyxl.styles import Font, PatternFill

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'student 2.2569.xlsx'
OUT_CSV = ROOT / '.private/ML_Students_2_2569_import.csv'
OUT_XLSX = ROOT / '.private/ML_Students_2_2569_ready.xlsx'

ALLOWED_ROOMS = {'ม.4/1': 30, 'ม.4/3': 30, 'ม.4/4': 39, 'ม.4/5': 39}

def read_xlsx_rows(path: Path):
    with zipfile.ZipFile(path) as z:
        ns = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
        sst = []
        if 'xl/sharedStrings.xml' in z.namelist():
            for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', ns):
                sst.append(''.join(t.text or '' for t in si.findall('.//m:t', ns)))

        def col_idx(ref):
            n = 0
            for ch in ''.join(c for c in ref if c.isalpha()):
                n = n * 26 + (ord(ch.upper()) - 64)
            return n - 1

        root = ET.fromstring(z.read('xl/worksheets/sheet1.xml'))
        rows = []
        for row in root.findall('.//m:sheetData/m:row', ns):
            cells = {}
            for c in row.findall('m:c', ns):
                ci = col_idx(c.attrib.get('r', ''))
                t = c.attrib.get('t', '')
                v = c.find('m:v', ns)
                isel = c.find('m:is', ns)
                if t == 's' and v is not None and v.text is not None:
                    val = sst[int(v.text)]
                elif t == 'inlineStr' and isel is not None:
                    val = ''.join(x.text or '' for x in isel.findall('.//m:t', ns))
                elif v is not None and v.text is not None:
                    val = v.text
                else:
                    val = ''
                cells[ci] = val.strip()
            if cells:
                rows.append([cells.get(i, '') for i in range(max(cells.keys()) + 1)])
        return rows

def main():
    if not SRC.exists():
        raise SystemExit(f'Source Excel file not found: {SRC.name}')

    raw_rows = read_xlsx_rows(SRC)
    cur_room = None
    students = []
    seen_ids = set()
    seen_seats = set()
    skipped_rooms = {}
    now_iso = datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')

    for r in raw_rows:
        joined = ' '.join(r)
        m = re.search(r'ม\.\s*4\s*/\s*(\d+)', joined)
        if m and ('รายชื่อ' in joined or 'ชั้น' in joined):
            cur_room = f'ม.4/{m.group(1)}'
            continue

        c0 = r[0] if len(r) > 0 else ''
        c1 = r[1] if len(r) > 1 else ''
        if not (cur_room and re.fullmatch(r'\d+', c0) and re.fullmatch(r'\d+', c1)):
            continue

        if cur_room not in ALLOWED_ROOMS:
            skipped_rooms[cur_room] = skipped_rooms.get(cur_room, 0) + 1
            continue

        seat_no = int(c0)
        student_id = c1.zfill(5)
        if not re.fullmatch(r'\d{5}', student_id):
            raise SystemExit(f'Invalid student_id length in {cur_room} seat {seat_no}')
        if seat_no < 1 or seat_no > ALLOWED_ROOMS[cur_room]:
            raise SystemExit(f'Seat out of range in {cur_room}: {seat_no}')

        prefix = (r[2] if len(r) > 2 else '').strip()
        fname = (r[3] if len(r) > 3 else '').strip()
        lname = (r[4] if len(r) > 4 else '').strip()
        if not fname or not lname:
            raise SystemExit(f'Missing name field in {cur_room} seat {seat_no}')

        full_first = f'{prefix}{fname}' if prefix else fname
        if student_id in seen_ids:
            raise SystemExit(f'Duplicate student_id detected in {cur_room} seat {seat_no}')
        if (cur_room, seat_no) in seen_seats:
            raise SystemExit(f'Duplicate seat detected in {cur_room} seat {seat_no}')
        seen_ids.add(student_id)
        seen_seats.add((cur_room, seat_no))

        students.append({
            'student_id': student_id,
            'first_name': full_first,
            'last_name': lname,
            'student_no': seat_no,
            'classroom': cur_room,
            'active': True,
            'updated_at': now_iso
        })

    OUT_CSV.parent.mkdir(parents=True, exist_ok=True)

    # 1. Write UTF-8 BOM CSV ready for Teacher Dashboard -> ทะเบียน & ส่งออก (Dry-Run -> Commit)
    with OUT_CSV.open('w', encoding='utf-8-sig', newline='') as f:
        w = csv.writer(f)
        w.writerow(['student_id', 'first_name', 'last_name', 'student_no', 'classroom', 'active'])
        for s in students:
            w.writerow([s['student_id'], s['first_name'], s['last_name'], s['student_no'], s['classroom'], 'true'])

    # 2. Write clean XLSX with exact ML_Students tab ready for direct Google Sheets File -> Import
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = 'ML_Students'
    headers = ['student_id', 'first_name', 'last_name', 'student_no', 'classroom', 'active', 'updated_at']
    ws.append(headers)
    header_fill = PatternFill(start_color='164D42', end_color='164D42', fill_type='solid')
    header_font = Font(color='FFFFFF', bold=True)
    for col_i in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_i)
        cell.fill = header_fill
        cell.font = header_font
    ws.freeze_panes = 'A2'

    for row_i, s in enumerate(students, start=2):
        ws.append([s['student_id'], s['first_name'], s['last_name'], s['student_no'], s['classroom'], True, s['updated_at']])
        ws.cell(row=row_i, column=1).number_format = '@'

    widths = [14, 24, 24, 12, 12, 10, 26]
    for i, w_val in enumerate(widths, start=1):
        ws.column_dimensions[openpyxl.utils.get_column_letter(i)].width = w_val
    wb.save(OUT_XLSX)

    summary = {}
    for s in students:
        summary[s['classroom']] = summary.get(s['classroom'], 0) + 1
    print('Roster conversion PASS (zero PII printed):')
    print('  Total students:', len(students))
    print('  Counts by room:', summary)
    print('  Excluded rooms:', skipped_rooms or 'none present')
    print('  CSV output:', OUT_CSV.relative_to(ROOT))
    print('  XLSX output:', OUT_XLSX.relative_to(ROOT))

if __name__ == '__main__':
    main()
