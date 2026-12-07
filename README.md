# Moment Lab Classroom V2.0

เว็บแอปพลิเคชันสำหรับห้องเรียนฟิสิกส์เรื่อง **โมเมนต์ของแรงและสมดุลต่อการหมุน** (ฟิสิกส์ 2 ม.4) พัฒนาต่อยอดจากโค้ดฐานเดิมบน HTML/CSS/Vanilla JS + Google Apps Script + Google Sheets + Google Drive โดยยังคงข้อมูลรุ่นเดิม (`MC_*`) แบบอ่านอย่างเดียวครบถ้วน

## โครงสร้างหลักของ V2.0

- **ฝั่งนักเรียน (3 เมนูหลักต่อห้องเรียน):**
  1. **Precheck + Predict:** ยืนยันตัวตนด้วยรหัสนักเรียน 5 หลัก (รักษารูปแบบเลข 0 นำหน้า) ตรวจ/แก้ไขข้อมูลแสดงผลเฉพาะรอบได้โดยไม่เปลี่ยนทะเบียนหลัก ทำข้อสอบ 4 ข้อชุดเดียว (Q1–3 สุ่มพารามิเตอร์ตามเลขที่ในทะเบียนแบบ deterministic + Q4 Predict โจทย์เดียวกันทั้งห้องล็อกประจำรอบ) ส่งครั้งเดียวพร้อม receipt และไม่เฉลยระหว่างทำ
  2. **งานกลุ่ม (ใบงาน A):** ตัวแทนลงทะเบียนสมาชิกด้วยรหัส 5 หลัก แนบภาพใบงาน A หน้า 1 และหน้า 2 (บีบอัดฝั่งเบราว์เซอร์ อัปโหลดผ่าน `apiUpload` แยกจากข้อจำกัด 24KB เก็บแบบ private ใน Drive) ประเมินกลุ่มเพื่อนตามวงรอบ (1–3 ดาว + เหตุผล 1 ข้อ ตามเกณฑ์ใบประเมินกระดาษ) และอ่านข้อเสนอแนะเพื่อปรับปรุงใบงานจริงด้วยปากกาต่างสี
  3. **Postcheck + Exit Ticket:** เปิดหลังฝึกใบงาน B กระดาษ (ซึ่งปรึกษาเพื่อนได้) ยืนยันตัวตนอีกครั้ง ทำ 4 ข้อสั้น + ประเมินตนเอง 1 ข้อ + สะท้อนผลสั้น 1 ข้อ โดยไม่ประกาศคะแนนทันทีในคาบ
- **ฝั่งครูและจอฉาย (Teacher Control Center & Sanitized Projector):**
  - ล็อกอินครูยืนยันฝั่งเซิร์ฟเวอร์ (rate limit + token expiry), บริหารรอบกิจกรรมแยกแท็บต่อรอบ (`R001_Responses`, `R001_Groups`, `R001_Reviews`) ค่าเริ่มต้นสูงสุด 10 รอบ (ไม่ลบรอบเก่าอัตโนมัติ)
  - ควบคุม phase gate, ปรับคู่ประเมินกลุ่มที่ขาด, บันทึกกระดาษสำรองและการช่วยเหลือรายบุคคล
  - จอฉาย (`v2_projection`) ส่งเฉพาะข้อมูลสรุปแบบไม่ระบุตัวตน (ไม่มีชื่อ เลขที่ รหัส หรือคะแนนรายบุคคล) พร้อมค้างโจทย์ข้อ 4 เต็มจอ เฉลยทีละขั้นที่ครูควบคุม แบบจำลองคานเชิงทฤษฎี และแถบปิดบังหัวใบงานกลุ่ม
  - วิเคราะห์ผลเปรียบเทียบก่อน–หลังแบบจับคู่ `(session_id, student_id)` เฉพาะคู่ `PRE-1↔POST-1`, `2↔2`, `3↔3` ด้วยตัวหารเดียวกันและตาราง `00/01/10/11` (แยก `POST-4` และไม่เทียบคะแนนรวม Pre/3 กับ Post/4) พร้อมส่งออกไฟล์ Raw และ Anonymized (UTF-8 CSV ป้องกัน formula injection + JSON)

## โครงสร้างไฟล์

- `apps-script/V2Storage.gs`: สกีมา V2 (`ML_Settings`, `ML_Students`, `ML_Sessions`, `ML_Audit`, แท็บต่อรอบ), นำเข้าทะเบียนแบบ dry-run/commit, ยืนยันตัวตน/claim/rate-limit, วงจรรอบ 10 รอบ และสรุป legacy `MC_*` แบบอ่านอย่างเดียว
- `apps-script/V2Physics.gs`: เครื่องมือสร้างโจทย์และตรวจคำตอบเฉพาะฝั่งเซิร์ฟเวอร์ (deterministic seed, opaque choice IDs `O1..O4`, Predict Q4 spec, สูตรตรวจความเป็นไปได้ใบงาน A) — *ชุดคำถาม V2 เป็นข้อเสนอที่รอครูอนุมัติและทดสอบเวลา (pilot) ก่อนใช้จริง*
- `apps-script/V2Classroom.gs`: การส่ง Pre/Post แบบ idempotent, งานกลุ่ม, `apiUpload` แนบภาพ private (ไม่ถือ ScriptLock ระหว่างเขียน Drive), ประเมินเพื่อน, ผลจับคู่ก่อน–หลัง, จอฉายแบบ sanitize และส่งออกรายงาน
- `apps-script/Code.gs`: entry points (`doGet`, `api`, `apiUpload`, `setupV2`, `setup`) และชั้นรองรับ legacy V1
- `apps-script/V2Config.example.gs`: ตัวอย่างการตั้งค่า Script Properties (ไม่มี secret หรือ ID จริง)
- `web/`: ต้นฉบับหน้าจอ (`body.html`, `icons.html`, `base.css`, `extra.css`, `v2.css`, `beam.js`, `v2-client.js`, `app.js`)
- `scripts/`:
  - `build.py`: ประกอบ `index.html` (หรือ `--preview` สำหรับพรีวิวข้อมูลสมมติ)
  - `bundle_apps_script.py`: ประกอบ `Code.gs` ไฟล์เดียว (fail-closed เมื่อขาดไฟล์ private; รองรับ `--fixture` สำหรับทดสอบโดยไม่พึ่งไฟล์ private)
  - `mock_gas_v2.mjs`, `v2.test.mjs`, `classrooms.test.mjs`: ชุดทดสอบ backend, physics oracle, concurrency และ legacy regression
  - `local_v2_server.mjs`, `review_bundle.mjs`, `review_bundle_browser.py`: ตรวจสอบ bundle, ความเป็นส่วนตัว และ E2E/Responsive บน Chromium (320/390/768/1440 px)

## คำสั่งประกอบไฟล์และทดสอบในเครื่อง (Local Dev & QA)

ไม่มีการเขียนข้อมูลไปยังบัญชีหรือฐานข้อมูลโรงเรียนในคำสั่งทดสอบเหล่านี้:

```powershell
# 1. ประกอบไฟล์ทดสอบแบบ Fixture (ไม่พึ่งไฟล์ private)
python scripts/bundle_apps_script.py --fixture

# 2. ตรวจสอบ HTML, ไวยากรณ์ JS และ privacy/secret leaks
node scripts/review_bundle.mjs --fixture

# 3. รันชุดทดสอบ V2 backend + Physics Oracle + Legacy regression
node --test scripts/v2.test.mjs scripts/classrooms.test.mjs

# 4. รันการทดสอบเบราว์เซอร์ E2E + Responsive (320/390/768/1440 px)
python scripts/review_bundle_browser.py

# 5. (เฉพาะเครื่องเจ้าของที่มีไฟล์ private ครบ) ประกอบ Code.gs สำหรับวางใน Apps Script
python scripts/bundle_apps_script.py
node scripts/review_bundle.mjs
```

## ข้อกำหนดความปลอดภัยและการติดตั้ง

ดูขั้นตอนการตั้งค่า Script Properties, staging, การสำรอง/กู้คืน และ rollback runbook อย่างละเอียดใน [DEPLOYMENT.md](DEPLOYMENT.md) และเอกสารเชื่อมโยงการปรับแผนการสอนใน [document_alignment.md](document_alignment.md) (ไม่มีการแก้ไขไฟล์ Word 01–03 โดยอัตโนมัติ)
