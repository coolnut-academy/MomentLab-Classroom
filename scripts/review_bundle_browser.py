"""Full-stack local Chromium E2E & responsive visual QA for Moment Lab Classroom V2.0.
Launches local_v2_server.mjs (real bundled HTML + real apps-script/*.gs VM + synthetic data only).
Tests viewports 320, 390, 768 (tablet), and 1440 (desktop/projector), captures screenshots for visual review.
"""
from pathlib import Path
import json
import re
import subprocess
import sys
import urllib.request
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ARTIFACTS = ROOT / '.private/render-review'
ARTIFACTS.mkdir(parents=True, exist_ok=True)

SYNTHETIC_CSV = '\n'.join([
    'student_id,first_name,last_name,student_no,classroom,active',
    '00101,สมชาย,ทดสอบหนึ่ง,1,ม.4/1,true',
    '00102,สมหญิง,ทดสอบสอง,2,ม.4/1,true',
    '00103,มานะ,ทดสอบสาม,3,ม.4/1,true',
    '00104,ชูใจ,ทดสอบสี่,4,ม.4/1,true',
    '00105,ปิติ,ทดสอบห้า,5,ม.4/1,true',
    '00106,วีระ,ทดสอบหก,6,ม.4/1,true'
])

# Valid minimal 120x80 PNG created via pure Python (zlib/struct) so canvas compression works cleanly
def write_synthetic_png(path: Path, r=40, g=110, b=85):
    import struct, zlib
    w, h = 120, 80
    raw = b''.join(b'\x00' + bytes([r, g, b]) * w for _ in range(h))
    def chunk(tag, data):
        return struct.pack('!I', len(data)) + tag + data + struct.pack('!I', zlib.crc32(tag + data) & 0xffffffff)
    ihdr = struct.pack('!IIBBBBB', w, h, 8, 2, 0, 0, 0)
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')
    path.write_bytes(png)

def post_json(url, payload):
    req = urllib.request.Request(url, data=json.dumps(payload).encode('utf-8'), headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode('utf-8'))

def check_no_overflow(page, label):
    overflow = page.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1')
    assert not overflow, f'Horizontal overflow detected at {label} ({page.viewport_size})'

def check_quiz_clock(page):
    timer = page.locator('.quiz-clock[role="timer"]')
    expect(timer).to_be_visible()
    expect(timer).to_have_text(re.compile(r'^(04:00|0[0-3]:[0-5][0-9])$'))
    return timer

def check_classroom_timeouts(browser, base_url, token):
    """Use the imported roster for a fresh round, with two independent browser contexts."""
    def teacher(action, **data):
        result = post_json(base_url + 'rpc/api', {'action': action, 'teacherToken': token, 'data': data})
        assert result['ok'], result
        return result['data']

    def expire(*pages):
        post_json(base_url + '__test/advance', {'ms': 241000})
        for page in pages:
            timer = page.locator('#quizClock').element_handle()
            assert page.locator('.student-quiz form:invalid').count() == 1
            page.clock.fast_forward(241000)
            expect(page.locator('.receipt')).to_contain_text('ส่งอัตโนมัติ')
            assert timer.text_content() == '00:00'

    session = teacher('v2_createSession', room='ม.4/1', purpose='TEST')['sessionId']
    teacher('v2_setPhase', sessionId=session, phase='PRE_OPEN')
    errors = []
    first, second = [browser.new_page(viewport={'width': 390, 'height': 844}) for _ in range(2)]
    for page in (first, second):
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.clock.install()
        page.goto(base_url)
        page.locator('[data-select-room="ม.4/1"].active-room').click()
        page.locator('[data-open-menu="pre"]').click()
        page.locator('#studentIdInput').fill('00101')
        page.locator('#lookupBtn').click()
        page.locator('#confirmIdBtn').click()
        check_quiz_clock(page)
        if page is first:
            first.locator('input[name="PRE-1"]').first.check()
            first.wait_for_function('Object.keys(preDraft.changes).length === 0')
    expect(second.locator('input[name="PRE-1"]').first).to_be_checked()
    assert first.evaluate('studentSnap.preQuiz.deadlineAt') == second.evaluate('studentSnap.preQuiz.deadlineAt')
    second.locator('#predictPosCm').fill('0')
    second.wait_for_function('Object.keys(preDraft.changes).length === 0')
    expire(first, second)
    receipt = first.evaluate('studentSnap.preReceipt')
    assert receipt == second.evaluate('studentSnap.preReceipt')
    assert receipt['source'] == 'digital_timeout' and receipt['autoFilled'] == ['PRE-2', 'PRE-3']
    dash = teacher('v2_dashboard', sessionId=session)
    assert dash['counts']['preDigitalCount'] == dash['counts']['preAutoCount'] == 1
    assert dash['students'][0]['predictPositionCm'] == 0
    second.close()

    # The confirmation screen alone must not start or expire Postcheck.
    teacher('v2_setPhase', sessionId=session, phase='POST_OPEN')
    first.locator('[data-action="goRoom"]').click()
    first.locator('[data-open-menu="post"].open').click()
    confirm = first.locator('[data-action="confirmPostIdentity"]')
    expect(confirm).to_be_visible()
    assert first.evaluate('studentSnap.postQuiz') is None
    post_json(base_url + '__test/advance', {'ms': 241000})
    assert teacher('v2_dashboard', sessionId=session)['counts']['postDigitalCount'] == 0
    confirm.click()
    check_quiz_clock(first)
    expire(first)
    assert first.evaluate('studentSnap.postReceipt.autoFilled') == ['POST-1', 'POST-2', 'POST-3', 'POST-4']
    assert teacher('v2_dashboard', sessionId=session)['counts']['postAutoCount'] == 1
    first.close()
    assert not errors, errors

def main():
    img1 = ARTIFACTS / 'synthetic-page1.png'
    img2 = ARTIFACTS / 'synthetic-page2.png'
    write_synthetic_png(img1, 35, 105, 82)
    write_synthetic_png(img2, 70, 125, 90)

    proc = subprocess.Popen(
        ['node', str(ROOT / 'scripts/local_v2_server.mjs')],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding='utf-8'
    )
    try:
        ready_line = proc.stdout.readline().strip()
        if not ready_line:
            raise RuntimeError('Local V2 server failed to start: ' + proc.stderr.read())
        info = json.loads(ready_line)
        base_url = info['url']
        teacher_code = info['teacherCode']

        results = []
        with sync_playwright() as p:
            use_chrome = sys.platform == 'win32' and not Path(p.chromium.executable_path).exists()
            browser = p.chromium.launch(channel='chrome' if use_chrome else None)

            # ----------------------------------------------------------------
            # PART A: Full E2E Teacher + Student + Group + Peer + Post + Projector (1440 & 390)
            # ----------------------------------------------------------------
            t_ctx = browser.new_context(viewport={'width': 1440, 'height': 960})
            s_ctx = browser.new_context(viewport={'width': 390, 'height': 844})
            t_page = t_ctx.new_page()
            s_page = s_ctx.new_page()
            errors = []
            t_page.on('pageerror', lambda e: errors.append('teacher:' + str(e)))
            s_page.on('pageerror', lambda e: errors.append('student:' + str(e)))

            # 1. Teacher logs in, imports synthetic roster via dry-run preview -> commit, creates round
            t_page.goto(base_url, wait_until='networkidle')
            assert t_page.locator('#envBanner').is_visible()
            assert 'Moment Lab Classroom' in t_page.locator('.topbar').inner_text()
            check_no_overflow(t_page, 'home-1440')
            t_page.screenshot(path=str(ARTIFACTS / 'v2-home-1440.png'), full_page=True)

            t_page.locator('#teacherEntry').click()
            t_page.locator('#teacherSecretInput').fill(teacher_code)
            t_page.locator('#teacherLoginBtn').click()
            t_page.locator('.subtab[data-teacher-tab="roster"]').wait_for()
            t_page.locator('.subtab[data-teacher-tab="roster"]').click()
            t_page.locator('#rosterCsvInput').fill(SYNTHETIC_CSV)
            t_page.locator('[data-action="previewRoster"]').click()
            t_page.locator('[data-action="commitRoster"]').wait_for()
            t_page.locator('[data-action="commitRoster"]').click()
            t_page.wait_for_timeout(300)

            t_page.locator('.page-heading [data-action="openCreateSession"]').click()
            t_page.locator('#csSubmitBtn').wait_for()
            assert t_page.locator('#csPurpose').count() == 0, '3-mode purpose dropdown should be removed'
            assert t_page.locator('#csPreviewDiagram svg').is_visible()
            assert 'Precheck + Predict รวม 4 นาที' in t_page.locator('#createSessionForm').inner_text()
            assert 'Postcheck + Exit Ticket รวม 4 นาที' in t_page.locator('#createSessionForm').inner_text()
            t_page.locator('#csSubmitBtn').click()
            t_page.locator('#activity1Control').wait_for()
            assert t_page.evaluate('[dashboard.session.phase, dashboard.session.purpose]') == ['OPEN_ALL', 'REAL']
            assert t_page.evaluate('[dashboard.session.preDurationMs, dashboard.session.postDurationMs]') == [240000, 240000]
            assert t_page.locator('.activity-tab').count() == 3, 'Expected 3 clean Activity tabs for Teacher'
            assert t_page.locator('.teacher-timer-box, [data-clock], #teacherGuidelineStrip').count() == 0, 'No shared countdown on the teacher panel'
            t_page.wait_for_timeout(200)
            check_no_overflow(t_page, 'teacher-open-all-1440')

            # 2. Student opens room on mobile 390px, tests Hamburger Drawer & Font Size Adjuster, verifies 3 primary menus
            s_page.goto(base_url, wait_until='networkidle')
            check_no_overflow(s_page, 'student-rooms-390')
            s_page.screenshot(path=str(ARTIFACTS / 'v2-student-rooms-390.png'), full_page=True)

            # Test Hamburger drawer, Theme Toggle (Light white <-> Night pure black) & Font Size control
            base_font_px = s_page.evaluate('parseFloat(getComputedStyle(document.documentElement).fontSize)')
            assert s_page.evaluate('getComputedStyle(document.body).backgroundColor') == 'rgb(255, 255, 255)', 'Light mode must be pure white'
            s_page.locator('#themeToggleBtn').click()
            assert s_page.evaluate('document.documentElement.dataset.theme') == 'dark'
            assert s_page.evaluate('getComputedStyle(document.body).backgroundColor') == 'rgb(0, 0, 0)', 'Night mode must be pure black'
            s_page.locator('#themeToggleBtn').click()
            assert s_page.evaluate('document.documentElement.dataset.theme') == 'light'
            s_page.locator('#menuToggleBtn').click()
            s_page.locator('#navDrawer:not(.hidden)').wait_for()
            s_page.screenshot(path=str(ARTIFACTS / 'v2-drawer-390.png'), full_page=True)
            s_page.locator('[data-font-preset="2"]').click()
            larger_font_px = s_page.evaluate('parseFloat(getComputedStyle(document.documentElement).fontSize)')
            assert larger_font_px > base_font_px + 1, f'Expected font scale increase: {base_font_px} -> {larger_font_px}'
            s_page.locator('[data-font-preset="1"]').click()  # restore normal scale for clean layout assertions
            s_page.locator('[data-action="closeDrawer"]').click()
            s_page.locator('#navDrawer.hidden').wait_for(state='attached')

            s_page.locator('[data-select-room="ม.4/1"]').click()
            s_page.locator('#studentPrimaryMenus').wait_for()
            assert s_page.locator('#studentPrimaryMenus .menu-card').count() == 3
            check_no_overflow(s_page, 'student-menus-390')
            s_page.screenshot(path=str(ARTIFACTS / 'v2-student-menus-390.png'), full_page=True)

            # 3. Student opens Precheck directly in OPEN_ALL (no waiting on teacher to open PRE_OPEN!)
            s_page.locator('[data-open-menu="pre"].open').click()
            s_page.locator('#studentIdInput').fill('00101')
            s_page.locator('#lookupBtn').click()
            s_page.locator('[data-action="toggleEditDisplay"]').wait_for()
            s_page.screenshot(path=str(ARTIFACTS / 'v2-student-confirm-390.png'), full_page=True)
            s_page.locator('[data-action="toggleEditDisplay"]').click()
            s_page.locator('#editFirst').fill('สมชายแก้ไข')
            s_page.locator('#confirmIdBtn').click()

            # 4. Precheck + Predict starts immediately with 4-min individual clock!
            s_page.locator('#preQuizForm').wait_for()
            expect(s_page.locator('.quiz-sticky .pill')).to_have_text('4 ข้อ รวม 4 นาที')
            timer = check_quiz_clock(s_page)
            initial_time = timer.inner_text()
            pre_attempt = s_page.evaluate('[studentSnap.preQuiz.attemptId, studentSnap.preQuiz.deadlineAt]')
            assert all(pre_attempt)
            assert s_page.locator('.predict-svg-wrap svg').is_visible()
            # Ensure NO answer key text leaked into bundle HTML, student DOM, or student network snapshot!
            s_html = s_page.content()
            for forbidden in ['CORRECT_ARM', 'EQ_SUM_MOMENTS', 'APP_CORRECT', 'correctCanonicalId', teacher_code]:
                assert forbidden not in s_html, f'Server-only key leaked in page HTML: {forbidden}'
            snap_json = s_page.evaluate('JSON.stringify(studentSnap)')
            app_html = s_page.locator('#app').inner_html()
            for forbidden in ['CORRECT_ARM', 'EQ_SUM_MOMENTS', 'APP_CORRECT', 'expectedPosCm', 'expectedArmCm', 'correctCanonicalId', 'solutionSteps']:
                assert forbidden not in snap_json, f'Key leaked in studentSnap RPC payload: {forbidden}'
                assert forbidden not in app_html, f'Key leaked in student #app DOM: {forbidden}'

            # Fill Q1-Q3 + Q4 Predict
            for qid in ['PRE-1', 'PRE-2', 'PRE-3']:
                s_page.locator(f'input[name="{qid}"]').first.check()
            s_page.locator('#predictPosCm').fill('70')
            s_page.locator('#predictReason').fill('แขนโมเมนต์ฝั่งขวาต้องเป็นสองเท่าของฝั่งซ้าย')
            check_no_overflow(s_page, 'student-pre-quiz-390')
            s_page.screenshot(path=str(ARTIFACTS / 'v2-student-prequiz-390.png'), full_page=True)

            # Cold reload (F5) mid-quiz: preserve the answers and original deadline.
            expect(timer).not_to_have_text(initial_time)
            assert timer.inner_text() < initial_time
            s_page.reload(wait_until='networkidle')
            s_page.locator('[data-select-room="ม.4/1"]').click()
            s_page.locator('[data-open-menu="pre"]').click()
            s_page.locator('#predictPosCm').wait_for()
            assert s_page.locator('#predictPosCm').input_value() == '70'
            check_quiz_clock(s_page)
            assert s_page.evaluate('[studentSnap.preQuiz.attemptId, studentSnap.preQuiz.deadlineAt]') == pre_attempt

            # Submit Precheck + Predict -> receipt + zero score reveal + return to menu!
            s_page.locator('#submitPreBtn').click()
            s_page.locator('.receipt').wait_for()
            rec_text = s_page.locator('.stage').inner_text()
            assert 'PRE-' in rec_text
            assert 'กลับหน้าเมนู' in rec_text
            s_page.screenshot(path=str(ARTIFACTS / 'v2-student-pre-receipt-390.png'), full_page=True)
            s_page.locator('[data-action="goRoom"]').click()
            s_page.locator('#studentPrimaryMenus').wait_for()

            # 5. Teacher refreshes dashboard & inspects sanitized Projector Q4 + Simulator (still in OPEN_ALL, zero phase buttons!)
            t_page.locator('[data-action="refresh"]').first.click()
            t_page.wait_for_timeout(300)
            t_page.screenshot(path=str(ARTIFACTS / 'v2-teacher-dashboard-1440.png'), full_page=True)

            t_page.locator('#activity1Control [data-action="projectPredict"]').click()
            t_page.locator('.projection').wait_for()
            # Assert ZERO student PII on projector!
            proj_text = t_page.locator('.projection').inner_text()
            assert 'สมชาย' not in proj_text and '00101' not in proj_text, 'PII leaked on projector!'
            t_page.locator('[data-proj-step="4"]').click()
            t_page.locator('#projSimSlider').wait_for()
            check_no_overflow(t_page, 'projector-predict-1440')
            t_page.screenshot(path=str(ARTIFACTS / 'v2-projector-predict-1440.png'), full_page=True)
            # Test precision -1 stepper to tilt beam CCW and inspect vertical hanging physics visually
            for _ in range(10):
                t_page.locator('[data-sim-step="-1"]').click()
            t_page.wait_for_timeout(150)
            t_page.screenshot(path=str(ARTIFACTS / 'v2-projector-sim-tilted-1440.png'), full_page=True)
            t_page.locator('[data-action="resetSim"]').click()
            t_page.locator('[data-action="goTeacher"]').click()
            t_page.locator('#activity1Control').wait_for()

            # 6. Group Work in OPEN_ALL: Register -> Immediate 2-Page Upload -> Auto-switch to Peer Review!
            t_page.locator('.subtab[data-teacher-tab="groups"]').click()
            t_page.locator('#activity2Control').wait_for()

            s_page.locator('[data-open-menu="group"].open').click()
            s_page.locator('[data-pick-group="G01"]').wait_for()
            s_page.locator('[data-pick-group="G01"]').click()
            s_page.locator('#peerMemberId').fill('00102')
            s_page.locator('#addMemberBtn').click()
            s_page.wait_for_timeout(250)
            assert 'สมหญิง' in s_page.locator('.member-chip-list').inner_text()
            s_page.locator('[data-action="saveGroupRegister"]').click()
            s_page.locator('input[data-upload-page="1"]').wait_for(state='attached')

            # Register & upload G02 via backend API so G01 has a real peer work to review!
            t_tok = t_page.evaluate('teacherToken')
            sess_id = t_page.evaluate('selectedSessionId')
            c2 = post_json(base_url + 'rpc/api', {'action': 'v2_confirmIdentity', 'data': {'room': 'ม.4/1', 'studentId': '00104'}})['data']
            post_json(base_url + 'rpc/api', {'action': 'v2_registerGroup', 'data': {'sessionId': sess_id, 'studentId': '00104', 'claimToken': c2['claimToken'], 'groupId': 'G02', 'memberIds': ['00104', '00105']}})

            # Upload G02 pages via API
            import base64
            png_b64 = base64.b64encode(img2.read_bytes()).decode('ascii')
            for pg in [1, 2]:
                post_json(base_url + 'rpc/apiUpload', {'action': 'v2_uploadGroupPage', 'data': {'sessionId': sess_id, 'studentId': '00104', 'claimToken': c2['claimToken'], 'page': pg, 'mimeType': 'image/png', 'base64Data': png_b64, 'uploadKey': f'g2-p{pg}-0001'}})
            post_json(base_url + 'rpc/api', {'action': 'v2_finalizeGroup', 'data': {'sessionId': sess_id, 'studentId': '00104', 'claimToken': c2['claimToken']}})

            # Student G01 uploads both pages via browser file input and canvas compression.
            s_page.locator('input[data-upload-page="1"]').set_input_files(str(img1))
            s_page.wait_for_timeout(450)
            # Test 90-degree rotation BEFORE finalize (swaps 120x80 landscape -> 80x120 portrait!)
            s_page.locator('[data-rotate-page="1"][data-rotate-dir="1"]').wait_for()
            s_page.locator('[data-rotate-page="1"][data-rotate-dir="1"]').click()
            s_page.wait_for_timeout(500)
            rot_dims = s_page.evaluate('''() => {
              const img = document.querySelector('.upload-slot img');
              return img ? [img.naturalWidth, img.naturalHeight] : null;
            }''')
            assert rot_dims and rot_dims[1] > rot_dims[0], f'Expected rotated portrait image, got {rot_dims}'
            s_page.locator('input[data-upload-page="2"]').set_input_files(str(img2))
            s_page.wait_for_timeout(450)
            # Test deleting Page 2 BEFORE finalize (e.g. blurry/wrong photo), verify finalize disables, then re-upload!
            s_page.locator('[data-delete-page="2"]').wait_for()
            s_page.locator('[data-delete-page="2"]').click()
            s_page.locator('#confirmDeletePageBtn').wait_for()
            s_page.locator('#confirmDeletePageBtn').click()
            s_page.wait_for_timeout(400)
            assert s_page.locator('[data-action="finalizeGroupUpload"]').is_disabled(), 'Finalize must disable after deleting page 2'
            s_page.locator('input[data-upload-page="2"]').set_input_files(str(img2))
            s_page.wait_for_timeout(450)
            check_no_overflow(s_page, 'student-group-upload-390')
            s_page.screenshot(path=str(ARTIFACTS / 'v2-student-group-upload-390.png'), full_page=True)
            s_page.locator('[data-action="finalizeGroupUpload"]').click()
            # In OPEN_ALL, finalizing auto-switches to Tab 2 (Peer Review); verify Tab 1 still has GRP receipt & self-reopen!
            s_page.locator('[data-group-tab="upload"]').wait_for()
            s_page.locator('[data-group-tab="upload"]').click()
            s_page.locator('.receipt').wait_for()
            first_receipt = s_page.locator('.receipt').inner_text()
            assert 'GRP-' in first_receipt
            # Test self-reopen AFTER finalize + cold reload persistence!
            s_page.locator('[data-action="reopenGroupUpload"]').wait_for()
            s_page.screenshot(path=str(ARTIFACTS / 'v2-student-group-finalized-390.png'), full_page=True)
            s_page.locator('[data-action="reopenGroupUpload"]').click()
            s_page.locator('#confirmReopenGroupBtn').wait_for()
            s_page.locator('#confirmReopenGroupBtn').click()
            s_page.locator('[data-delete-page="1"]').wait_for()
            # Cold browser reload (F5) must preserve unlocked edit state from backend!
            s_page.reload()
            s_page.wait_for_timeout(350)
            s_page.locator('[data-select-room="ม.4/1"]').click()
            s_page.locator('[data-open-menu="group"]').wait_for()
            s_page.locator('[data-open-menu="group"]').click()
            s_page.locator('[data-delete-page="1"]').wait_for()
            # Delete page 1 after reload, re-upload clean photo, and re-finalize -> auto-opens Peer Review!
            s_page.locator('[data-delete-page="1"]').click()
            s_page.locator('#confirmDeletePageBtn').wait_for()
            s_page.locator('#confirmDeletePageBtn').click()
            s_page.wait_for_timeout(350)
            s_page.locator('input[data-upload-page="1"]').set_input_files(str(img1))
            s_page.wait_for_timeout(450)
            s_page.locator('[data-action="finalizeGroupUpload"]').click()

            # 7. Peer Review Gallery (all 8 groups visible & ratable on ONE page!) + Fullscreen 2-page zoom + Multi-group voting!
            t_page.locator('#activity2Control [data-action="refreshBoard"]').click()
            s_page.locator('#peerGalleryGrid').wait_for()
            assert s_page.locator('#peerGalleryGrid .peer-gallery-card').count() == 8, 'Expected all 8 groups on 1 page'
            # Open fullscreen 2-page split viewer directly from G02 card
            s_page.locator('[data-gallery-split="G02"]').click()
            s_page.locator('#peerSplitOverlay').wait_for()
            s_page.locator('#peerSplitOverlay .ws-split-pane img').first.wait_for()
            s_page.locator('#peerSplitOverlay [data-peer-split-scale="1.5"]').click()
            s_page.locator('#peerSplitOverlay [data-action="closePeerSplit"]').click()
            s_page.locator('#peerSplitOverlay').wait_for(state='detached')
            # Test inline card preview + zoom modal on G02
            s_page.locator('[data-gallery-preview="G02"]').click()
            s_page.locator('[data-gallery-zoom="G02"][data-gallery-zoom-page="1"]').wait_for()
            s_page.locator('[data-gallery-zoom="G02"][data-gallery-zoom-page="1"]').click()
            s_page.locator('#modalZoomFrame').wait_for()
            s_page.locator('[data-modal-zoom-scale="1.5"]').click()
            assert s_page.locator('#modalZoomLabel').inner_text().strip() == '150%'
            s_page.locator('#modal [data-action="dismiss"]').first.click()
            # Rate G02 (3 stars) right on G02's card
            s_page.locator('[data-gallery-star-group="G02"][data-gallery-stars="3"]').click()
            s_page.locator('[data-gallery-comment="G02"]').fill('วิธีคำนวณสมดุลโมเมนต์และเหตุผลครบถ้วนชัดเจน')
            s_page.screenshot(path=str(ARTIFACTS / 'v2-student-peer-review-390.png'), full_page=True)
            s_page.locator('[data-gallery-vote-form="G02"] button[type="submit"]').click()
            s_page.locator('[data-gallery-card="G02"] .receipt').wait_for()
            assert 'REV-' in s_page.locator('[data-gallery-card="G02"] .receipt').inner_text()
            # Rate a SECOND group (G03, 2 stars) right on the SAME page!
            s_page.locator('[data-gallery-star-group="G03"][data-gallery-stars="2"]').click()
            s_page.locator('[data-gallery-comment="G03"]').fill('อธิบายทิศการหมุนและระยะแขนโมเมนต์เข้าใจง่าย')
            s_page.locator('[data-gallery-vote-form="G03"] button[type="submit"]').click()
            s_page.locator('[data-gallery-card="G03"] .receipt').wait_for()
            assert 'REV-' in s_page.locator('[data-gallery-card="G03"] .receipt').inner_text()
            assert 'โหวตแล้ว 2 / 7 กลุ่ม' in s_page.locator('.peer-gallery-head').inner_text()

            # Teacher refreshes 8-Team Live Aura Board (.aura-leader & bright yellow stars on G02!) & Modal Zoom + Fullscreen 2-Page Split!
            t_page.locator('#activity2Control [data-action="refreshBoard"]').click()
            t_page.locator('#presenterSummaryPanel .team-card.aura-leader').wait_for()
            aura_txt = t_page.locator('#presenterSummaryPanel .team-card.aura-leader').inner_text()
            assert 'G02' in aura_txt and '(ได้ 3 ดาวเหลือง)' in aura_txt, f'Expected clear yellow star label, got: {aura_txt}'
            t_page.screenshot(path=str(ARTIFACTS / 'v2-teacher-8team-aura-1440.png'), full_page=True)

            # Test Teacher Modal Image Viewer -> Clickable Zoom -> 1-Click Jump to Fullscreen 2-Page Split!
            t_page.locator('[data-board-view-img="G01"]').click()
            t_page.locator('[data-teacher-modal-zoom="1"]').first.wait_for()
            t_page.locator('[data-modal-open-split="G01"]').click()
            t_page.locator('#wsFullscreenOverlay').wait_for()
            t_page.locator('#wsFullscreenOverlay .ws-split-pane img').nth(1).wait_for()
            t_page.locator('#wsFullscreenOverlay .privacy-mask-bar').first.wait_for()
            t_page.screenshot(path=str(ARTIFACTS / 'v2-projector-split-2page-1440.png'), full_page=False)
            t_page.locator('#wsFullscreenOverlay [data-proj-zoom-page="1"]').first.click()
            t_page.locator('#wsZoomOverlay').wait_for()
            t_page.locator('#wsZoomOverlay [data-ws-zoom-scale="2"]').click()
            t_page.screenshot(path=str(ARTIFACTS / 'v2-projector-zoom-1440.png'), full_page=False)
            t_page.locator('#wsZoomOverlay [data-action="closeWsZoom"]').click()
            t_page.locator('#wsZoomOverlay').wait_for(state='detached')

            # Teacher deletes ONLY Page 2 of FINALIZED G01 directly from Fullscreen Split Viewer!
            # Page 1 stays intact; student refreshes, sees Page 2 missing, uploads ONLY Page 2 & re-finalizes!
            t_page.locator('#wsFullscreenOverlay [data-quick-delete-group="G01"][data-quick-delete-page="2"]').click()
            t_page.locator('#confirmQuickDeletePageBtn').wait_for()
            t_page.locator('#confirmQuickDeletePageBtn').click()
            t_page.wait_for_timeout(350)
            assert 'ยังไม่มีภาพหน้า 2' in t_page.locator('#wsFullscreenOverlay').inner_text()
            assert t_page.locator('#wsFullscreenOverlay .ws-split-pane img').count() == 1

            s_page.locator('[data-action="goRoom"]').first.click()
            s_page.locator('[data-open-menu="group"]').click()
            s_page.locator('input[data-upload-page="2"]').wait_for(state='attached')
            assert 'ครูได้ลบภาพใบงาน A หน้า 2 ของกลุ่ม G01 เพื่อให้ถ่ายส่งใหม่' in s_page.locator('body').inner_text()
            assert s_page.locator('[data-action="finalizeGroupUpload"]').is_disabled(), 'Finalize must wait for page 2 retake'
            s_page.locator('input[data-upload-page="2"]').set_input_files(str(img2))
            s_page.wait_for_timeout(450)
            s_page.locator('[data-action="finalizeGroupUpload"]').click()
            s_page.locator('[data-group-tab="upload"]').wait_for()
            s_page.locator('[data-group-tab="upload"]').click()
            s_page.locator('.receipt').wait_for()
            assert 'GRP-' in s_page.locator('.receipt').inner_text()

            # Teacher clicks Refresh inside Fullscreen Split Viewer -> Page 2 reappears immediately!
            t_page.locator('#wsFullscreenOverlay [data-action="refreshBoard"]').click()
            t_page.locator('#wsFullscreenOverlay .ws-split-pane img').nth(1).wait_for()

            # Close split back to Projector 8-Team Aura Wall & verify golden aura card on Projector (zero PII!)
            t_page.locator('#wsFullscreenOverlay [data-action="toggleSplitFullscreen"]').click()
            t_page.locator('#wsFullscreenOverlay').wait_for(state='detached')
            t_page.locator('#projectorTeamBoard .team-card.aura-leader').wait_for()
            t_page.screenshot(path=str(ARTIFACTS / 'v2-projector-8team-aura-1440.png'), full_page=True)
            t_page.locator('[data-action="goTeacher"]').click()
            t_page.locator('#activity2Control').wait_for()

            # Also verify legacy table [data-project-group="G01"] still opens Projector preview cleanly with privacy mask
            t_page.locator('[data-project-group="G01"]').click()
            t_page.locator('.privacy-mask-bar').first.wait_for()
            t_page.screenshot(path=str(ARTIFACTS / 'v2-projector-group-mask-1440.png'), full_page=True)
            t_page.locator('[data-action="goTeacher"]').click()
            t_page.locator('#activity2Control').wait_for()

            # 8. Activity 3 Tab: Wrench SVG on Projector (keeps OPEN_ALL!) + Postcheck 1-click identity gate -> 4-min timer + Paired Outcomes + Save/Archive!
            t_page.locator('.subtab[data-teacher-tab="outcomes"]').click()
            t_page.locator('#activity3Control').wait_for()
            t_page.locator('[data-action="openWrenchProjector"]').click()
            t_page.locator('[data-action="toggleWrenchReveal"]').wait_for()
            assert 'ใบงาน B · 5 นาที' in t_page.locator('.projection').inner_text()
            t_page.locator('[data-action="toggleWrenchReveal"]').click()
            t_page.wait_for_timeout(200)
            assert t_page.locator('.huge-time, [data-clock], [data-timer-action]').count() == 0, 'Projector must not display countdown timers'
            t_page.screenshot(path=str(ARTIFACTS / 'v2-projector-wrench-1440.png'), full_page=True)
            t_page.locator('[data-action="goTeacher"]').click()
            t_page.locator('#activity3Control').wait_for()
            assert t_page.evaluate('dashboard.session.phase') == 'OPEN_ALL', 'Wrench projector must keep OPEN_ALL active'

            s_page.locator('[data-action="goRoom"]').first.click()
            s_page.locator('[data-open-menu="post"].open').wait_for()
            s_page.locator('[data-open-menu="post"]').click()
            # Identity confirmation gate protects the 4-minute Postcheck timer from accidental starts!
            s_page.locator('[data-action="confirmPostIdentity"]').wait_for()
            assert s_page.evaluate('studentSnap.postQuiz') is None
            assert s_page.locator('.quiz-clock').count() == 0
            s_page.locator('[data-action="confirmPostIdentity"]').click()
            s_page.locator('#postQuizForm').wait_for()
            expect(s_page.locator('.quiz-sticky .pill')).to_have_text('6 ข้อ รวม 4 นาที')
            check_quiz_clock(s_page)
            for qid in ['POST-1', 'POST-2', 'POST-3', 'POST-4']:
                s_page.locator(f'input[name="{qid}"]').first.check()
            s_page.locator('input[name="EXIT-5"]').first.check()
            s_page.locator('#exitNextStep').fill('เข้าใจแขนโมเมนต์มากขึ้น จะฝึกโจทย์ที่มีน้ำหนักไม้เมตรเพิ่ม')
            check_no_overflow(s_page, 'student-post-390')
            s_page.screenshot(path=str(ARTIFACTS / 'v2-student-post-390.png'), full_page=True)
            s_page.locator('#submitPostBtn').click()
            s_page.locator('.receipt').wait_for()
            assert 'POST-' in s_page.locator('.receipt').inner_text()

            # Teacher refreshes & inspects Paired Outcomes + Save/Archive panel
            t_page.locator('#activity3Control [data-action="refresh"]').click()
            t_page.wait_for_timeout(300)
            assert 'PRE-1 ↔ POST-1' in t_page.locator('.content').inner_text()
            t_page.locator('#saveArchivePanel').wait_for()
            t_page.screenshot(path=str(ARTIFACTS / 'v2-teacher-outcomes-1440.png'), full_page=True)

            # Archive round -> 1 safety confirm -> verify ARCHIVED read-only state + archived scores & fullscreen 2-page viewing!
            t_page.locator('#saveArchivePanel [data-jump-phase="ARCHIVED"]').click()
            t_page.locator('#confirmJumpArchiveBtn').wait_for()
            t_page.locator('#confirmJumpArchiveBtn').click()
            t_page.wait_for_timeout(300)
            assert 'ARCHIVED · เก็บถาวรแล้ว' in t_page.locator('.teacher-session-bar').inner_text()
            assert t_page.locator('#studentScoresArchivePanel').is_visible()
            # Re-open an archived group's 2-page fullscreen viewer (must work smoothly with ZERO SESSION_ARCHIVED error!)
            t_page.locator('.subtab[data-teacher-tab="groups"]').click()
            t_page.locator('[data-present-split="G01"]').click()
            t_page.locator('#wsFullscreenOverlay .ws-split-pane img').nth(1).wait_for()
            t_page.locator('#wsFullscreenOverlay [data-action="toggleSplitFullscreen"]').click()
            t_page.locator('#wsFullscreenOverlay').wait_for(state='detached')
            t_page.locator('[data-action="goTeacher"]').click()

            t_ctx.close()
            s_ctx.close()

            # ----------------------------------------------------------------
            # PART B: Multi-viewport Responsive Checks (320, 390, 768 tablet, 1440)
            # ----------------------------------------------------------------
            for width, height in [(320, 740), (390, 844), (768, 1024), (1440, 960)]:
                vp_ctx = browser.new_context(viewport={'width': width, 'height': height})
                pg = vp_ctx.new_page()
                vp_errs = []
                pg.on('pageerror', lambda e: vp_errs.append(str(e)))
                pg.goto(base_url, wait_until='networkidle')
                check_no_overflow(pg, f'rooms-{width}')
                # Check touch targets >= 44px on room cards
                min_h = pg.locator('.room-card').first.evaluate('el => el.getBoundingClientRect().height')
                assert min_h >= 44, f'Room card height too small at {width}: {min_h}'
                if width in (320, 768):
                    pg.screenshot(path=str(ARTIFACTS / f'v2-rooms-{width}.png'), full_page=True)
                pg.locator('[data-select-room="ม.4/1"]').click()
                pg.locator('#studentPrimaryMenus').wait_for()
                assert pg.locator('#studentPrimaryMenus .menu-card').count() == 3
                check_no_overflow(pg, f'menus-{width}')
                if width in (320, 768):
                    pg.screenshot(path=str(ARTIFACTS / f'v2-menus-{width}.png'), full_page=True)
                assert not vp_errs, vp_errs
                results.append({
                    'viewport': [width, height],
                    'rooms': 'PASS',
                    'threePrimaryMenus': 'PASS',
                    'touchTargetsGe44px': True,
                    'horizontalOverflow': False,
                    'pageErrors': vp_errs
                })
                vp_ctx.close()

            # ----------------------------------------------------------------
            # PART C: Evaluator Sandbox Mode (#demo) — Zero Backend RPC & Clear Cache
            # ----------------------------------------------------------------
            d_ctx = browser.new_context(viewport={'width': 390, 'height': 844})
            d_page = d_ctx.new_page()
            d_page.clock.install()
            d_errs = []
            d_page.on('pageerror', lambda e: d_errs.append(str(e)))
            d_page.goto(base_url, wait_until='networkidle')
            d_page.locator('#enterDemoBtn').wait_for()
            d_page.locator('#enterDemoBtn').click()
            d_page.locator('#demoPrimaryMenus').wait_for()

            # Track EVERY network request from this point forward: Demo mode MUST send ZERO /rpc/ calls!
            rpc_calls_during_demo = []
            d_page.on('request', lambda req: rpc_calls_during_demo.append(req.url) if '/rpc/' in req.url else None)

            # 0. Verify Live 8-Team Golden Aura Board & Real 2-Page Worksheet A visible IMMEDIATELY on /#demo!
            d_page.locator('#demoTeamBoardGrid').wait_for()
            assert d_page.locator('#demoTeamBoardGrid .team-card').count() == 8
            assert d_page.locator('[data-demo-team-card="G01"].aura-leader').count() == 1
            assert d_page.locator('#demoSelectedPreview img').count() == 2
            d_page.wait_for_function('Array.from(document.querySelectorAll("#demoSelectedPreview img")).every(i => i.complete && i.naturalWidth > 100)')
            check_no_overflow(d_page, 'demo-board-landing-390')

            # Open fullscreen side-by-side 2-page viewer + toggle privacy mask + Esc close
            d_page.locator('[data-demo-open-split="G01"]').first.click()
            d_page.locator('#demoSplitOverlay').wait_for()
            assert d_page.locator('#demoSplitOverlay .privacy-mask-bar').count() == 1
            d_page.locator('#demoSplitOverlay [data-demo-action="toggleDemoMask"]').click()
            assert d_page.locator('#demoSplitOverlay .privacy-mask-bar').count() == 0
            d_page.locator('#demoSplitOverlay [data-demo-action="toggleDemoMask"]').click()
            d_page.keyboard.press('Escape')
            d_page.locator('#demoSplitOverlay').wait_for(state='detached')

            # Check 5E+POE Lesson Guide & 5 real lab activity photos + interactive Wrench
            d_page.locator('[data-demo-mode="lesson"]').click()
            d_page.locator('.demo-activity-grid img').nth(4).wait_for()
            d_page.wait_for_function('Array.from(document.querySelectorAll(".demo-activity-grid img")).every(i => i.complete && i.naturalWidth > 100)')
            d_page.locator('[data-demo-action="toggleDemoWrench"]').click()
            assert '20 N' in d_page.locator('#app').inner_text()
            check_no_overflow(d_page, 'demo-lesson-390')
            d_page.locator('[data-demo-mode="menu"]').click()
            d_page.locator('#demoPrimaryMenus').wait_for()

            # 1. Precheck + Predict -> Identity -> Submit -> Immediate real score & simulator!
            d_page.locator('[data-demo-menu="pre"]').click()
            d_page.locator('[data-demo-action="confirmDemoId"]').wait_for()
            d_page.locator('[data-demo-action="confirmDemoId"]').click()
            d_page.locator('#demoPreForm').wait_for()
            d_page.locator('input[name="DEMO-PRE-1"][value="B"]').check()
            d_page.locator('input[name="DEMO-PRE-2"][value="A"]').check()
            d_page.locator('input[name="DEMO-PRE-3"][value="C"]').check()
            d_page.locator('#demoPredictPos').fill('70')
            d_page.locator('#demoPredictReason').fill('แขนโมเมนต์ฝั่งขวาต้องยาวเป็นสองเท่า')
            d_page.locator('#demoSubmitPreBtn').click()
            d_page.locator('#demoSimSlider').wait_for()
            assert 'คะแนนดิบ 3 / 3 ข้อ' in d_page.locator('#app').inner_text()
            check_no_overflow(d_page, 'demo-pre-result-390')

            # 2. Group Workspace (register + add peer + real 2-page Worksheet A + multi-group live voting & aura overtake + feedback)
            d_page.locator('[data-demo-menu="group"]').click()
            d_page.locator('[data-demo-add-peer="90002"]').click()
            d_page.locator('[data-demo-action="saveDemoGroup"]').click()
            d_page.locator('[data-demo-action="fillSampleWorksheet"]').click()
            d_page.locator('[data-demo-rotate-page="1"][data-demo-rotate-dir="1"]').click()
            d_page.wait_for_timeout(300)
            d_page.locator('[data-demo-action="finalizeDemoGroup"]').click()
            d_page.locator('[data-demo-group-step="peer"]').first.click()
            # Vote for G02 (primary pair) AND vote 3 stars for G03 to overtake G01 (16+3=19 > 18)!
            d_page.locator('[data-demo-stars="3"]').click()
            d_page.locator('#demoReviewComment').fill('อธิบายเงื่อนไขสมดุลโมเมนต์และน้ำหนักไม้เมตรชัดเจนมาก')
            d_page.locator('#demoSubmitReviewBtn').click()
            d_page.locator('[data-demo-gallery-card="G02"] .receipt').wait_for()
            assert 'DEMO-REV-' in d_page.locator('[data-demo-gallery-card="G02"] .receipt').inner_text()
            d_page.locator('[data-demo-vote-group="G03"][data-demo-vote-stars="3"]').click()
            d_page.locator('[data-demo-quick-comment="G03"]').click()
            d_page.locator('[data-demo-vote-form="G03"] button[type="submit"]').click()
            d_page.locator('[data-demo-gallery-card="G03"] .receipt').wait_for()
            # Verify G03 now holds the brightest Golden Aura Leader crown on the 8-team board!
            d_page.locator('[data-demo-mode="menu"]').click()
            assert d_page.locator('[data-demo-team-card="G03"].aura-leader').count() == 1
            assert d_page.locator('[data-demo-team-card="G01"].aura-leader').count() == 0
            d_page.locator('[data-demo-mode="group"]').click()
            d_page.locator('[data-demo-group-step="feedback"]').first.click()
            assert 'G08' in d_page.locator('.feedback-card').first.inner_text()

            # 3. Postcheck + Exit Ticket -> Immediate Paired Report!
            d_page.locator('[data-demo-menu="post"]').click()
            d_page.locator('[data-demo-action="confirmDemoPostId"]').click()
            d_page.locator('#demoPostForm').wait_for()
            d_page.locator('input[name="DEMO-POST-1"][value="C"]').check()
            d_page.locator('input[name="DEMO-POST-2"][value="B"]').check()
            d_page.locator('input[name="DEMO-POST-3"][value="A"]').check()
            d_page.locator('input[name="DEMO-POST-4"][value="A"]').check()
            d_page.locator('input[name="DEMO-EXIT-5"][value="INDEPENDENT"]').check()
            d_page.locator('#demoExitNext').fill('ทดสอบครบทุกขั้นตอน ระบบทำงานชัดเจนและเข้าใจง่าย')
            d_page.locator('#demoSubmitPostBtn').click()
            d_page.locator('.data-table').wait_for()
            report_text = d_page.locator('#app').inner_text()
            assert 'PRE-1 ↔ POST-1' in report_text
            assert '11' in report_text
            check_no_overflow(d_page, 'demo-report-390')
            d_page.screenshot(path=str(ARTIFACTS / 'v2-demo-report-390.png'), full_page=True)

            # Cold reload in Demo mode: LocalStorage retains results!
            d_page.reload(wait_until='networkidle')
            d_page.locator('.data-table').wait_for()
            assert d_page.evaluate('Boolean(localStorage.getItem("ml-v2-demo-sandbox-v1"))') is True

            # Click Reset / Clear Cache -> LocalStorage cleared cleanly!
            d_page.locator('[data-demo-action="resetDemo"]').first.click()
            d_page.locator('#demoPrimaryMenus').wait_for()
            assert d_page.evaluate('localStorage.getItem("ml-v2-demo-sandbox-v1")') is None

            # Advance the browser clock only. Partial Precheck and blank Postcheck
            # both get receipts, with guessed answers excluded from learning scores.
            d_page.locator('[data-demo-menu="pre"]').click()
            d_page.locator('[data-demo-action="confirmDemoId"]').click()
            check_quiz_clock(d_page)
            d_page.locator('input[name="DEMO-PRE-1"][value="B"]').check()
            d_page.locator('#demoPredictPos').fill('0')
            d_page.clock.fast_forward(215000)
            expect(d_page.locator('#demoQuizClock')).to_have_class(re.compile(r'\burgent\b'))
            d_page.clock.fast_forward(26000)
            d_page.locator('#demoSimSlider').wait_for()
            pre = d_page.evaluate('demoState.pre')
            assert pre['timedOut'] and pre['receipt'] and pre['predictPositionCm'] == '0'
            assert pre['answers']['DEMO-PRE-1'] == 'B' and pre['predictReason'] == ''
            assert pre['guessed'] == ['DEMO-PRE-2', 'DEMO-PRE-3']
            assert d_page.evaluate('demoGradeSummary(demoState).preScore') is None
            d_page.locator('[data-demo-nav="menu"]').click()
            d_page.locator('[data-demo-menu="post"]').click()
            assert d_page.locator('.quiz-clock').count() == 0
            d_page.locator('[data-demo-action="confirmDemoPostId"]').click()
            check_quiz_clock(d_page)
            d_page.locator('[data-demo-nav="menu"]').click()
            d_page.clock.fast_forward(241000)
            post = d_page.evaluate('demoState.post')
            assert post['timedOut'] and post['receipt'] and len(post['guessed']) == 4
            assert post['nextStep'] == post['selfAssess'] == ''
            assert d_page.evaluate('demoGradeSummary(demoState).postScore') is None

            # Assert ZERO database RPC calls were made during the ENTIRE demo session!
            assert len(rpc_calls_during_demo) == 0, f'Demo mode unexpectedly called backend RPC: {rpc_calls_during_demo}'
            assert not d_errs, d_errs
            d_ctx.close()

            check_classroom_timeouts(browser, base_url, t_tok)
            browser.close()
            assert not errors, errors

        report = {
            'environment': 'Local Chromium (Playwright) against real bundled Code.fixture.gs HTML + real apps-script/*.gs VM; synthetic fixtures only; no school calls',
            'e2eJourney': {
                'teacherLoginAndRosterImport': 'PASS',
                'createRoundWithPredictPreview': 'PASS',
                'studentLeadingZeroIdAndDisplayEdit': 'PASS',
                'precheckAndPredictWithReloadDraftPersistence': 'PASS',
                'individualCountdownAndDemoTimeout': 'PASS',
                'classroomSharedDeadlineAndAutoSubmission': 'PASS',
                'zeroKeyLeakInStudentDom': 'PASS',
                'projectorSanitizedPredictAndSimulator': 'PASS',
                'groupRegisterAndTwoPageImageUpload': 'PASS',
                'peerReviewAndProjectorPrivacyMask': 'PASS',
                'postcheckExitAndPairedOutcomes': 'PASS',
                'archiveReadOnly': 'PASS',
                'evaluatorDemoLocalStorageOnlyAndClearCache': 'PASS'
            },
            'responsiveViewports': results
        }
        (ARTIFACTS / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
        print(json.dumps(report, ensure_ascii=False, indent=2))
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()

if __name__ == '__main__':
    main()
