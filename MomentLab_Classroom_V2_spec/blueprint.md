# Moment Lab Classroom V2.0 — Product & Technical Blueprint

วันที่: 7 ธันวาคม 2569 | สถานะ: ข้อกำหนดสำหรับพัฒนา ไม่ใช่ผลทดสอบหรือผลการเรียนจริง
Repository: https://github.com/coolnut-academy/MomentLab-Classroom
Baseline ที่ตรวจจาก GitHub: `main`, commit `cdf3c3da91e28036b4b68d9faeab9f11ff9d1670` (1 พ.ย. 2569)

## 0. ขอบเขตและลำดับอำนาจของข้อกำหนด

- อัปเกรด MomentCheck เดิมให้เป็น **Moment Lab Classroom V2.0** ไม่สร้างแอปใหม่จากศูนย์ ไม่เปลี่ยน stack HTML/CSS/Vanilla JS + Google Apps Script + Sheets + Drive + Python build + Node test/Chromium
- เอกสารชุดนี้แทนแนวทางเดิมใน `blueprint.md` ที่ใช้ชื่อเดิมและใบงานแบบ A/B เก่า เฉพาะส่วน workflow/webapp ที่เปลี่ยน; ห้ามนำเงื่อนไขเก่าเรื่องการบ้าน ใบงาน A รายบุคคล หรือ B ทำโดยห้ามปรึกษา มาปะปน
- แผน 01 ฉบับตรวจทานสุดท้ายเป็นฐานทางฟิสิกส์และการจัดกิจกรรมกลุ่ม ไม่ใช่ข้อกำหนด UX ล่าสุด โดยเฉพาะข้อ 1.3–1.4, 2.1–2.5, 3.1–3.6, 4–5, ภาคผนวก ค/ง/ซ และระบบคะแนนท้ายคาบ ต้องปรับเอกสารภายหลังเมื่อแอปผ่าน pilot และครูยืนยันเครื่องมือวัด
- ไม่อ้างว่า V2 ถูกติดตั้งหรือทดสอบแล้ว ไม่สัญญาคะแนน คศ.3 ไม่สร้างผลลัพธ์นักเรียนสมมติเป็นข้อมูลจริง
- ใช้คำ **โมเมนต์ของแรง (Moment of Force)** ใน UI/โจทย์/เอกสาร ห้ามใช้ศัพท์ทอร์กหรือชื่อเครื่องมือเดิมใน UI ใหม่; ภาษาไทยเป็นหลัก อ่านง่ายบนมือถือและจอโปรเจกเตอร์
- ไม่เพิ่มการบ้าน ไม่เพิ่มเครื่องมือประเมินนอกเหนือจากสามเมนูและใบงานกระดาษ A/B กับใบประเมินเพื่อน; แบบจำลองช่วยอธิบาย ไม่แทนการทดลองจริง
- ห้ามแก้ Word 01–03 ในงาน implement นี้; ส่ง contract เครื่องมือและหลักฐานสำหรับปรับ Word หลังผ่าน pilot

## 1. Baseline ที่ตรวจจาก source จริง

| ตำแหน่ง | ของเดิม | การต่อยอด |
|---|---|---|
| `web/body.html`, `web/app.js`, `web/base.css`, `web/extra.css`, `web/icons.html` | หน้า join ด้วยชื่อ/ห้อง/เลขที่, quiz 3 ข้อ 180 วินาที, teacher + projector, local draft และ receipt | รักษาธีม/layout ที่ใช้งานดี เพิ่ม room cards, เมนู 3 ปุ่ม, state ตาม phase, identity และงานกลุ่ม |
| `web/beam.js` | ภาพประกอบคาน ไม่ใช่ physics simulator | เพิ่ม renderer ตามโจทย์จริงและ simulation เฉพาะที่จำเป็น |
| `apps-script/Code.gs` | `api`, `status/join/snapshot/submit`, `login/dashboard/start/close/review/archive/paper/resetSeat/newSession/export/logout`; teacher token, lock, receipt, session แยกห้อง | รักษาหลัก server-authoritative และ idempotency, เพิ่ม V2 endpoints/storage/state |
| `MC_Sessions`, `MC_Students`, `MC_Submissions`, `MC_Config`, `MC_Audit` | เก็บ recordId + JSON, newSession ใช้ UUID ไม่ลบประวัติ, ไม่แยก tab ต่อรอบ | เก็บ legacy แบบ read-only; V2 มีทะเบียนกลางและ tab ตามรอบ; migration แบบไม่ทำลายข้อมูล |
| `web/app.js` schedule | polling ~3.5–4.1 วินาทีเมื่อหน้า active | ลด polling, หยุดเมื่อส่งเสร็จ/hidden, manual refresh ครู |
| `scripts/build.py`, `scripts/bundle_apps_script.py`, `scripts/deploy.py`, `scripts/classrooms.test.mjs` | build/รวมไฟล์/ตรวจ account/ทดสอบแยกห้อง | รักษา workflow, เพิ่ม fixtures/test V2 |
| `.gitignore` | ไม่ track `apps-script/Content.gs`, `apps-script/Secrets.gs`, `.private/teacher-access.txt`, root `Code.gs` | ไฟล์จริงอาจอยู่ในเครื่องเจ้าของเท่านั้น; ห้ามเดา secret และห้าม commit ไฟล์ private |
| `index.html`, `OPEN_CLASSROOM.url`, `DEPLOYMENT.md` | launcher ชี้ GAS โรงเรียน; ไม่ยืนยัน source production ตรง GitHub | คง URL production จนกว่าจะตรวจและได้รับอนุมัติ; preview/staging ไม่ redirect production |

ข้อจำกัด: ยังไม่รัน repository, ไม่ได้ตรวจทะเบียน/Sheets/Drive จริงหรือเว็บหลังล็อกอินโรงเรียน; อ่านไฟล์ private ใน GitHub ไม่ได้. ก่อนแก้ให้ audit local HEAD/diff/ไฟล์จริงและจดความต่างใน progress.md. เอกสารนี้ไม่อนุญาตให้ deploy production หรือแก้ข้อมูลจริงอัตโนมัติ.

## 2. ผู้ใช้และ Workflow หนึ่งคาบ

ห้อง ม.4/1 (30), ม.4/3 (30), ม.4/4 (39), ม.4/5 (39) เป็นค่าตั้งต้นจาก repo เดิม; จำนวนจริงให้มาจากทะเบียน/รายชื่อผู้เข้าเรียนและครูยืนยัน (ห้ามสมมติว่ามาครบ). ห้องเป้าหมาย คศ.3 ม.4/1 จำนวน 30 คน แบ่ง 8 กลุ่ม กลุ่มละ 3–4 คน. ห้องอื่นปรับจำนวนกลุ่มได้.

### 2.1 นักเรียน

หน้าแรก: เลือกห้องด้วย card/button → เข้าหน้าห้อง มี **สามปุ่มเท่านั้น**

1. **Precheck + Predict** (ตรวจสอบความรู้เดิมและคาดการณ์ก่อนทดลอง): รหัสนักเรียน 5 หลัก → แสดงชื่อ นามสกุล เลขที่ ห้อง → ยืนยัน/แก้ไขข้อมูลแสดงผล → ตอบ 4 ข้อชุดเดียว → ส่งครั้งเดียว ได้ receipt → เก็บมือถือ ไม่เฉลย ไม่แสดงผลถูกผิด
2. **งานกลุ่ม**: ตัวแทนเข้าด้วยรหัสตนเอง → เลือกกลุ่ม/ลงทะเบียนสมาชิก (พิมพ์เพียงรหัสเพื่อน ดึงชื่อ นามสกุล เลขที่จากทะเบียน และยืนยัน/แก้ข้อมูลแสดงผล) → ทำใบงาน A กระดาษและทดลองจริง → แนบภาพ 2 หน้า → ยืนยันส่ง → ประเมินกลุ่มที่ได้รับมอบหมายด้วยดาว+เหตุผล (มีใบประเมินกระดาษด้วย) → อ่าน feedback → แก้ใบงานจริงด้วยปากกาต่างสี ไม่ลบคำตอบเดิม
3. **Postcheck + Exit Ticket** (ตรวจสอบความเข้าใจและสะท้อนผลหลังเรียน): หลังส่ง B กระดาษ (นักเรียนปรึกษาเพื่อนได้) เปิดมือถือ → กรอกรหัสและยืนยันข้อมูลอีกครั้ง → ตอบด้วยตนเอง 4 ข้อสั้น + ประเมินตนเอง 1 ข้อ + สะท้อนสั้น 1 ข้อ → ส่ง → เก็บมือถือ → ครูถามตอบทั้งห้องและปิดคาบ ไม่ต้องรู้คะแนนในคาบ

เมนูที่ปิดแสดงสถานะชัดเจน กดไม่ได้จริงฝั่ง server; นักเรียนย้อนกลับหน้าเลือกห้องได้โดยไม่ทิ้ง draft ของรอบเดิม. หลังส่งมีปุ่มกลับหน้าเมนู ไม่ติดหน้า receipt ตลอดคาบ. ไม่เพิ่มเมนู B ออนไลน์ (B เป็นกระดาษ).

### 2.2 ครู

ล็อกอินครูตามระบบเดิมที่ยืนยันฝั่ง server → เลือกห้อง/รอบ → เปิดรอบใหม่หรือดูประวัติ → ตรวจโจทย์ Predict และอุปกรณ์ก่อนเปิดรับ → ปุ่มขั้นถัดไป พร้อม manual refresh และปิดรับก่อนหมดเวลา → dashboard รายข้อ และรายบุคคล (เฉพาะครู) → projector เฉพาะภาพรวม → ค้างข้อ 4 เต็มจอ → เปิดเฉลยทางทฤษฎีโดยครูควบคุม → ทดลองจริง → งานกลุ่ม/โหวต → พักออนไลน์ทำ B → เปิด post → ปิดรับ → ถามตอบ → archive → ดูผล/ส่งออก.

Projector ไม่เผยชื่อ เลขที่ รหัสนักเรียน คะแนนรายคน หรือ token/secret. หากฉายผลงานกลุ่มให้มีมุมมองที่ปิดบังข้อมูลส่วนบุคคลบนใบงาน (ถ่ายส่วนผลงาน/ปิดชื่อก่อนถ่าย หรือ crop/mask ที่ครูยืนยัน). ชื่อไฟล์ภาพไม่ใช้ชื่อจริง.

### 2.3 Timeline 60 นาที (เป้าหมายสำหรับ pilot ไม่รับประกัน)

| 5E | เวลา | กิจกรรม |
|---|---|---|
| 1 สร้างความสนใจ | 00–05 | 00–02 ประตู/เป้าหมาย; 02–05 Precheck ข้อ 1–3 (เข้าระบบเตรียมพร้อมก่อนเริ่ม แต่ห้ามตอบล่วงหน้า) |
| 2 สำรวจและค้นหา | 05–35 | 05–08 Predict ข้อ 4 + ส่ง 4 ข้อ + เก็บมือถือ; 08–10 Dashboard และเลือกประเด็นช่วย; 10–16 ครูคำนวณคำตอบทางทฤษฎี แสดงแบบจำลอง/ทดลองจริง แล้วเปรียบเทียบและอธิบายผล; 16–35 ใบงาน A ทดลองจริง; ตัวแทนลงทะเบียนกลุ่มขณะเตรียมอุปกรณ์ ไม่ให้คนทั้งกลุ่มหยุดรอ |
| 3 อธิบายและลงข้อสรุป | 35–45 | 35–37 อัปโหลด 2 ภาพ; 37–40 ประเมินเพื่อน; 40–43 นำเสนอ/อภิปราย; 43–45 แก้ใบงาน A |
| 4 ขยายความรู้ | 45–50 | 45–47 ประแจ/คานงัด; 47–50 เริ่ม B |
| 5 ประเมินผล | 50–60 | 50–53 ทำ B ต่อและส่ง; 53–58 Postcheck + Exit Ticket ออนไลน์; 58–60 ถามตอบและปิดคาบ |

Precheck/Predict เป็น quiz เดียว 4 ข้อ ไม่ต้องล็อกอินสองรอบ. เสนอให้ครูเปิดทั้งชุดหนึ่งครั้งเมื่อถึงนาที 2, นักเรียนทำ Q1–3 ก่อน Q4 ตามลำดับ; UI แบ่ง section ชัดเจน, สามารถให้ครูปลด Q4 ที่นาที 5 ผ่าน control เดิมหาก pilot พบว่าจำเป็น แต่ไม่เพิ่มรอบ login/submit. Deadline รวมช่วง 02–08 (ประมาณ 6 นาที ปรับได้ก่อนเริ่ม); ครูไม่อ่านสถิติ Q1–3 ในนาที 4 ถ้ายังไม่ส่ง. ห้ามเฉลย Q1–3 หรือ Q4 ก่อนปิดรับ Q4. ครูอาจสรุปคำตอบทางทฤษฎีก่อน Observe ตามที่ผู้ใช้ต้องการ แต่ต้องให้เด็กเปรียบเทียบผลสังเกตกับการคาดการณ์เดิมและอธิบายหลังสังเกต (ไม่ถือการคำนวณก่อนทดลองเป็นขั้น Explain ที่สมบูรณ์). รอบ POE กลุ่มดำเนินตาม Predict → Observe → Explain จริง.

หากเวลาไม่พอ: ตัดโหวตเพิ่มเติมก่อน จำกัดการนำเสนอหนึ่งกลุ่ม ไม่ตัดการทดลองหลักหรือการประเมินอิสระหลังเรียน; อัปโหลดไม่ทันใช้ภาพในเครื่อง+ใบจริง; หากระบบล้มใช้กระดาษสำรองที่ครูเตรียมไว้ ไม่สร้างข้อมูลออนไลน์แทนผลจริง. ทดสอบเวลา B 6 นาทีและ post 5 นาทีด้วยผู้เรียนจริงก่อนล็อกแผน.

## 3. Identity, สิทธิ์ และความเป็นส่วนตัว

- ทะเบียน `ML_Students`: `student_id` string 5 digits (รักษา leading zero), `first_name`, `last_name`, `student_no`, `classroom`, `active`, `updated_at`. Unique student_id; unique classroom+student_no สำหรับ active roster; import CSV/Sheet ครูเท่านั้น ตรวจซ้ำ/ช่องว่าง/รูปแบบก่อนเขียน พร้อม dry-run preview. ไม่สร้างทะเบียนจริงจากข้อมูลเดา.
- ตรวจรหัสกับห้องและรอบที่ครูเปิดฝั่ง server ทุกครั้ง ไม่รับห้อง/เลขที่/ชื่อเป็นหลักฐานตัวตนจาก client. `student_id` คงที่; room และ roster seat อ้าง roster snapshot ประจำรอบ. รหัสผิด/ต่างห้อง/ไม่ active แจ้งข้อความทั่วไปโดยไม่เปิดข้อมูลคนอื่น. ไม่ส่งทะเบียนทั้งห้องให้ browser.
- นักเรียนแก้ชื่อ/นามสกุล/เลขที่สำหรับ **display snapshot ในรอบ** ได้ (เลขที่กรอกต้องอยู่ในช่วงของห้อง; ถ้าซ้ำแจ้งเตือนและบันทึก discrepancy ให้ครูตรวจ; ห้ามใช้เลขที่แก้เป็น key). ไม่แก้ master roster หรือห้อง/rหัสเอง. เก็บ original roster snapshot + display correction + audit. ครูตรวจแก้ภายหลังได้โดยไม่เปลี่ยนคำตอบ.
- สมาชิกกลุ่มดึงข้อมูลด้วยรหัสทีละคนหลังตัวแทนยืนยันตัวตน; จำกัด lookup เฉพาะห้อง/รอบและ rate limit. ห้ามเปิด API ค้นหาชื่อ/รายชื่อสาธารณะ.
- รหัส 5 หลักไม่ใช่ authentication ที่แข็งแรง: ใช้รหัสเข้าคาบที่ครูแสดงในห้องเป็น gate แบบเปิด/ปิดได้ (แนะนำเปิดใน production), claim token แบบสุ่มและหมดอายุผูก session+student_id+device, reset claim โดยครูเมื่อย้ายเครื่อง, throttle lookup/login แบบ server-side. ถ้าองค์กรบังคับ Google account login ให้คงไว้และตรวจ access policy จริง; อย่าขยายเป็น anonymous เพื่อความสะดวกโดยพลการ.
- Teacher login ใช้ verifier ฝั่ง server, token expiry, rate limiting; secret/Sheet ID/Drive folder ID เก็บใน Script Properties หรือ local private config, ไม่ hardcode ใน source ใหม่/HTML/log/public repo. ตรวจสิทธิ์จริงและ manifest โดยไม่เปลี่ยน access เอง. ไม่เผยรหัสครู คำตอบ หรือ PII ใน progress.md/fixtures/commit.
- Roster, answers, uploaded images และ exports อยู่ในบัญชีโรงเรียน/โฟลเดอร์จำกัดสิทธิ์. ห้าม anyone-with-link บนใบงานจริง. ส่งภาพผ่าน endpoint ที่ตรวจ role/room/session/group; ครู/กลุ่มที่มีสิทธิ์ดูเท่านั้น. ไม่ใช้ลิงก์ public Drive เป็นทางลัด. เก็บเท่าที่จำเป็น; retention และการอนุญาตใช้ภาพให้ครูกำหนดตามนโยบายโรงเรียน.

## 4. รอบการจัดกิจกรรมและฐานข้อมูล

ใช้ Google Sheets เดียวของโรงเรียน (ตั้งค่าผ่าน Script Properties); ไม่เพิ่ม DB ภายนอก. **แยก tab ต่อรอบ** ตามความต้องการใหม่ โดย default V2 ไม่เกิน 10 รอบรวมทุกห้อง (เสนอเป็น configurable cap; ครูยืนยันว่าต้องการนับรวม/ต่อห้องก่อนเพิ่ม limit; ไม่ลบรอบเก่าเมื่อเต็ม). เปิดรับเพียงหนึ่งรอบทั้งระบบในค่าเริ่มต้นตามบริบทครูคนเดียว; คงการเลือกดูรอบเก่าของแต่ละห้องได้. ไม่อ่านข้อมูลทุก tab ทุก poll. 

### 4.1 Tabs กลาง

| Tab | schema หลัก |
|---|---|
| `ML_Settings` | schema_version, active_session_id, max_sessions, config_version |
| `ML_Students` | roster ตาม §3 |
| `ML_Sessions` | session_id UUID, round_no monotonic, label, room, purpose `TEST/PILOT/REAL`, phase, roster_count, present_count (nullable ครูยืนยัน), created_at, archived_at, phase_deadline, content_version, seed, predict_spec_json, roster_snapshot_version, tab_name, group_count, config_json |
| `ML_Audit` | event_id, session_id, actor_role, action, entity_key (ไม่ใส่ secret), timestamp, detail_minimal |

### 4.2 Tab ต่อรอบ (3 tabs ต่อหนึ่งรอบ + optional audit กลาง)

- `R001_Responses`: 1 แถว/รหัสนักเรียนใน roster snapshot. Fields: session_id, student_id, roster_first/last/no, display_first/last/no, room, roster_status, attendance_status, pre_item_version/parameters/answers JSON, pre_correct_q1..3, pre_submitted_at, pre_receipt, predict_position_cm, predict_reason, predict_spec_id, post_item_version/parameters/answers JSON, post_correct_q1..4, post_submitted_at, post_receipt, self_assess, next_step, pre/post_source (digital/paper/manual verified), attempt_status, updated_at. `null` ไม่ใช่ 0. แยกคะแนนจากคำตอบต้นฉบับ; หาก timeout/ไม่ส่ง ระบุ missing; ไม่ให้ศูนย์โดยอัตโนมัติ.
- `R001_Groups`: group_id/group_no, representative_student_id, member_ids, member_display_snapshot, target_group_id, registration_status, pre_revision_file_ids[2], uploaded_at, receipt, upload_status, optional revision_file_ids, teacher_note. เก็บภาพก่อน feedback เป็น immutable; ภาพหลังแก้เป็น optional ครูเก็บกระดาษจริงก่อน ไม่เพิ่มงานนักเรียน.
- `R001_Reviews`: review_id, from_group_id, to_group_id, stars (1..3), comment, representative_id, submitted_at, receipt, source, status. Unique session+from+to. ไม่เก็บ draft เป็น review ที่ส่งแล้ว.
- Drive: โฟลเดอร์จำกัดสิทธิ์ต่อรอบ `R001_<room-safe>` ภาพตั้งชื่อ group/page/version; export แยกจากภาพ; ห้ามทำ public.
- เวอร์ชันและ parameters ของโจทย์พร้อมเฉลยที่ตรวจแล้วเก็บ server-side ตามรอบ เพื่อให้คำนวณผลรอบเก่าได้โดยไม่พึ่งโจทย์ปัจจุบัน. ไม่ส่งเฉลยใน payload นักเรียน.

### 4.3 Create/close/archive

ครูตั้งชื่อรอบ ห้อง purpose จำนวนกลุ่ม เวลา เลือก/สุ่มโจทย์ Predict และ preview → ยืนยัน → ปิด/เก็บรอบเดิมอย่างชัดเจนถ้าไม่ได้อยู่ในช่วงรับคำตอบ (ถ้ากำลัง live ให้ปิดก่อน) → สร้าง UUID+round_no+3 tabs+roster snapshot และ metadata → validate schema → switch active pointer เป็นขั้นสุดท้าย. สร้างภายใต้ lock; retry ใช้ request id เดิม; หากสร้างไม่ครบ บันทึก FAILED/INCOMPLETE และกู้คืนได้โดยไม่ชี้ active ไปผิดรอบ. Dashboard เริ่ม 0; history filter room/purpose/date; ไม่ใช้ clear/delete. ไม่ reuse round number. ดู archived แบบ read-only; export ได้; ไม่แก้คำตอบย้อนหลังโดยปริยาย. Legacy `MC_*` ไม่เปลี่ยนชื่อ/ลบ/เขียนทับ. เปิด session ใหม่แล้ว reject คำตอบเก่าแม้ token ยังอยู่ (ยกเว้นคืน receipt เดิมโดยไม่เขียนข้อมูล).

## 5. State machine และ API contract

สถานะ: `PREP` → `PRE_OPEN` → `PRE_CLOSED`/`DEMO` → `GROUP_REGISTER` (ลงทะเบียนระหว่างทำ A) → `GROUP_UPLOAD` → `PEER_REVIEW` → `GROUP_DISCUSS` → `B_PRACTICE` → `POST_OPEN` → `POST_CLOSED` → `ARCHIVED`. สามารถใช้ enum ย่อยตาม implementation แต่ต้องรักษา gate เหล่านี้. ครูควบคุม transition; deadline จาก server เป็น authoritative; close ก่อนกำหนดได้. ไม่มีการย้อน phase ที่เปิดให้แก้คำตอบที่ส่งแล้ว; หากต้องซ่อมข้อมูลให้ครูใช้ recovery/audit หรือเริ่มรอบใหม่. Timer ของแต่ละ quiz แยกกัน (pre+predict ~6 นาที, post ~5 นาที); client sync serverNow; expire แล้วห้ามรับคำตอบใหม่; receipt retry เดิมได้. ช่วงกลุ่มเปิดให้ลงทะเบียนและอัปโหลดตาม phase, peer review หลังอัปโหลดหรือ fallback paper; การส่งที่ขาดให้แสดง pending/partial ไม่บล็อกทั้งห้อง.

เสนอ API V2 names (ปรับตามโค้ดเดิมได้, ต้องมี typed request/response doc):
- public minimal: `rooms/status`, `lookupStudent`, `confirmIdentity`, `studentSnapshot`, `submitPre`, `registerGroup`, `uploadGroupPage`, `finalizeGroup`, `getAssignedPeer`, `submitReview`, `getFeedback`, `submitPost`. ทุก action ตรวจ session/phase/room/claim/role server-side; nonces/receipt สำหรับ write.
- teacher: `login/logout`, `listSessions`, `createSession`, `getSession`, `setPhase`, `closePhase`, `previewPredict`, `dashboard`, `projection`, `export`, `resetClaim`, `recordPaperFallback`, `importRosterPreview/Commit`, `recordIntervention`, `archive`. Teacher only; read archive ไม่เปิดรับ. Projection endpoint ส่ง sanitized aggregate เท่านั้น ไม่พึ่ง CSS ซ่อน PII.
- response `{ok:true,data:{...}}` หรือ `{ok:false,code,...}` ไม่ส่ง raw stack/secret. Status error เช่น INVALID_ROOM, INVALID_STUDENT, SESSION_CHANGED, NOT_OPEN, DEADLINE_PASSED, DUPLICATE, BUSY, STORAGE_UNCONFIRMED, UPLOAD_FAILED; localized Thai.
- ใช้ LockService เฉพาะ critical writes (validate active+phase+unique+write); ไม่ถือ lock ระหว่างประมวลผลภาพ/อ่านหลายไฟล์นาน ๆ; idempotency key + durable receipt ตรวจซ้ำ payload เดิม คืน receipt เดิมแม้ปิดแล้ว, payload เปลี่ยน reject; ไม่แสดงสำเร็จก่อน storage ยืนยัน. Sheet write ใช้ batch `setValues`, อ่านเฉพาะ range/tab ที่ต้องการ; ตั้ง validation กัน formula injection (`=`, `+`, `-`, `@` ใน text) และ escape HTML. หลีกเลี่ยงการใช้ `getDataRange` ทุก poll.

## 6. ข้อสอบและฟิสิกส์ — server-generated, deterministic

### 6.1 Precheck (Q1–3) + Predict (Q4) ชุดเดียว

ใช้เลขที่ **จาก roster snapshot** ในการสร้างโจทย์รายบุคคล ไม่ใช้เลขที่ display ที่แก้ได้. Seed per session + student_id + item/version; reload/retry ได้โจทย์และลำดับตัวเลือกเดิม. ข้อ 1–2 เปลี่ยนตัวเลขตามเลขที่, Q3 เหมือนกัน, Q4 เหมือนกันทั้งห้อง/รอบ ไม่ใช้ random client. ห้าม feedback ก่อนปิดรับทั้งหมด. คำถามจาก private Content.gs ต้องตรวจเทียบกับแผนฉบับล่าสุด; ตัวอย่างสูตรด้านล่างเป็น **สเปกใหม่ที่เสนอ** ไม่ใช่การถอดข้อสอบ private เดิม. ใช้ choices 4 ตัวเลือกที่ไม่ซ้ำกัน, สลับ canonical choice id แบบ stable. ตรวจทุกเลขที่ 1–39 และทุก seed ที่อนุญาต. ไม่มี confidence รายข้อเพื่อประหยัดเวลา (ถ้าครูต้องการเก็บระดับความมั่นใจรวมให้เป็น optional และทดสอบเวลา; ไม่บังคับเพิ่ม).

| ID | โจทย์/คำตอบ | เหตุผล |
|---|---|---|
| PRE-1 | ไม้เมตรแนวระดับ จุดหมุน 50 cm, ตุ้มตำแหน่ง `5+n` cm (n=1..39); d=`45−n` cm. distractors จากตำแหน่ง x, pivot, x+p (ตรวจไม่ซ้ำ; ถ้าซ้ำ generate replacement ที่สมเหตุผล) | ตำแหน่งไม่ใช่แขนโมเมนต์; แนวแรงน้ำหนักแนวดิ่ง |
| PRE-2 | สเกลเพิ่มซ้าย→ขวา COM=50 cm, p=50±(5+n mod 8) cm, สลับฝั่งด้วย parity; ถ้า COM ขวาจุดหมุน → ตามเข็ม; COM ซ้าย → ทวนเข็ม; choices ตาม/ทวน/ไม่เกิด/ข้อมูลไม่พอ | วัดผลของน้ำหนักไม้เมตรเมื่อจุดหมุนเยื้อง |
| PRE-3 | เงื่อนไขสมดุลต่อการหมุน: ผลรวมโมเมนต์ตามเข็ม = ทวนเข็ม หรือผลรวมเชิงพีชคณิตเป็นศูนย์ (ให้มีคำตอบถูกเพียงหนึ่งตัวเลือก); distractors มวลเท่ากัน, แขนเท่ากัน, ทุกแรงเท่ากัน | วัดหลักการ ไม่สับสนสมดุลกลทั้งหมด |
| PREDICT-4 | ภาพไม้เมตรแนวระดับ 0–100, p=COM=50 cm, ตุ้ม 100g ที่ a, หาตำแหน่ง x ของ 50g; `x=50+2(50−a)`. ตอบตัวเลข cm + เหตุผลสั้น ไม่แสดงถูกผิด | เก็บความคิดก่อนเห็นผล ไม่รวมคะแนน Precheck |

Predict daily seed ใช้ Asia/Bangkok + classroom/date; ครูเลือก preview/override ก่อนเปิดรอบได้ และ lock spec เป็น snapshot เมื่อเปิด; ผู้เข้าวันเดียวกันในรอบเดียวกันเห็นตรงกันเสมอ. ค่าที่อนุญาตเริ่มต้น a∈{35,40,45} → x∈{80,70,60}. Default reference a=40, x=70 ตามแผนเดิม. ไม่สุ่มค่าที่ทำให้วางตุ้มไม่ได้จริง. หากจุดศูนย์กลางมวลไม้เมตรจริงไม่เท่ากับ 50 cm ให้ใช้ไม้เมตรที่วัดแล้วใกล้ค่าดังกล่าวหรืออธิบายว่าเป็นแบบจำลองอุดมคติ และใช้ตำแหน่งจริงพร้อมคำนวณใหม่อย่างเปิดเผย ไม่บังคับผลจริงเท่าทฤษฎี. ครูยืนยันความเป็นไปได้ก่อนเปิด.

ภาพโจทย์ข้อ 4 สร้างจาก `predict_spec` เดียวกันทั้งมือถือ/จอครู/เฉลย/แบบจำลอง/exports. SVG accessible: scale, pivot, center of mass, mass label, position; ไม่วาง 50g ในตำแหน่งเฉลยก่อน lock. หลังปิดรับครูฉาย histogram แบบไม่เผยรายบุคคล, กดค้างโจทย์เต็มจอ; แสดงวิธีคำนวณทีละบรรทัดเมื่อครูกด ไม่ auto reveal. ตัวอย่าง 100×10=50×d → d=20 cm → x=70 cm (ใช้ g ร่วมกันตัดได้; ถ้าใช้สมการ M=Fd ให้แปลง kg, m และหน่วย N·m ถูกต้อง). Simulation เฉพาะเคสคานจริง: เลื่อน x, แสดง M สองทิศและแนวโน้ม, balance เมื่อผลรวมเท่ากัน, ไม่อ้างว่า model คือผลทดลอง. ใช้ปุ่ม reset ไปที่ spec ของรอบ. ห้ามมีตำแหน่งเฉลย/keys ใน student frontend bundle.

### 6.2 ใบงาน A (กลุ่ม) และ B (รายบุคคล ปรึกษาได้)

A เดิม 2 หน้า A4, 12 คะแนน (ผ่าน 9), กลุ่มทดลองไม้เมตรจริง: วาง 100g ที่ 20 cm, จุดหมุน p ที่ครูกำหนดจากเลขที่สมาชิกและตรวจความเป็นไปได้ก่อนพิมพ์, ชั่งมวล/วัด COM จริง, คาดการณ์/คำนวณ/ทดลอง/อธิบาย/ทางเลือก, feedback/revision. ไม่ต้องทำ worksheet generator ใน V2; รองรับ upload และ evidence. โมเมนต์ signed ถ้า CCW เป็นบวกสำหรับแรงน้ำหนักแนวดิ่ง `M=-mg(x-p)` เมื่อ x,p เป็นเมตร. ในการสอนใช้ผลรวมขนาดโมเมนต์แต่ละทิศเท่ากันตามแผน; ห้ามปน convention. ตัวอย่าง m=280g COM50 p45: `100(45−20)=280(50−45)+50(x−45)` → x=67 cm; ตรวจจริงก่อนใช้. สมการทั่วไป x=p−[100(a−p)+m_meter(c−p)]/50 โดยมวลกรัมและตำแหน่งเซนติเมตร; ถ้า x ไม่อยู่ในช่วงวางได้ให้ครูปรับ p/โจทย์ก่อนสอน ไม่บันทึกผลปลอม.

B เดิม 1 A4 เต็ม 10 คะแนน (ผ่าน 7) มี d, คำนวณโมเมนต์และแนวโน้ม, ความหมาย/เงื่อนไข. ล่าสุดเปลี่ยนเป็น **ฝึกประยุกต์ใช้รายบุคคลแต่ปรึกษากันได้** ใช้ช่วง 47–53. คะแนน B เป็นผลฝึก ไม่ใช่หลักฐานความสามารถโดยอิสระ. ไม่เพิ่ม homework. ครูต้องยืนยันว่า B เดิมทำทัน 6 นาทีหรือย่อ/ปรับ rubric ภายหลัง. ไม่ hardcode ระบบคะแนน K1/K2/P2 ใหม่หรือสรุปว่าผ่านจาก B อย่างอิสระ.

### 6.3 Postcheck + Exit Ticket (เสนอชุดทดสอบ V2)

4 ข้อวัดความรู้/ประยุกต์ + 2 reflection สั้น ในประมาณ 5 นาทีรวม login/ส่ง; Q1–3 วัด construct เดียวกับ PRE-1..3 และ response format เทียบได้. ไม่ต้องเฉลยหรือแสดงคะแนนในคาบ. ครูถามตอบหลังปิดรับแล้ว และให้ feedback จริงในคาบนี้/คาบถัดไปตามผล. ข้อ 4 เพิ่มประยุกต์ใช้เพื่อแยกจาก B ที่ปรึกษาได้; ไม่เทียบกับ Predict Q4 เป็น pre/post gain.

| ID | รูปแบบที่เสนอ | เกณฑ์ตรวจ |
|---|---|---|
| POST-1 | pivot 45 cm, ตุ้ม 50+n cm, ไม้เมตรแนวระดับ; MC 4 choices | d=5+n cm; คู่ PRE-1 |
| POST-2 | COM=50 cm; mirror ฝั่ง pivot ของ PRE-2 และเปลี่ยน offset ที่ยังอยู่ในช่วง 5–12 cm | ทิศจากตำแหน่ง COM เทียบจุดหมุน; คู่ PRE-2 |
| POST-3 | เลือกเงื่อนไขสมดุลต่อการหมุนในสถานการณ์ใหม่ | ผลรวมโมเมนต์สองทิศเท่ากัน; คู่ PRE-3 |
| POST-4 | MC สั้น: ไม้เมตรหนัก 2.0 N, COM=50 cm, p=40 cm; โมเมนต์จากตุ้มรวม 0.12 N·m ทวนเข็ม; ถามขนาดโมเมนต์จากน้ำหนักไม้เมตรและแนวโน้มหมุน | 0.20 N·m ตามเข็ม; ผลรวมตามมากกว่า 0.12. ใช้ choices คู่ขนาด+ทิศ (ไม่ซ้ำ) ไม่ใช้โจทย์ B เดิมตรง ๆ |
| EXIT-5 | เลือก 3 ระดับ: ทำได้ด้วยตนเอง / เข้าใจบางส่วน / ต้องการคำแนะนำ | ไม่คิดคะแนน |
| EXIT-6 | เขียนสั้น ๆ เรื่องที่ยังไม่เข้าใจหรือสิ่งที่จะฝึกต่อ (ไม่เกิน 140 ตัวอักษร) | ไม่คิดคะแนน; อนุญาตตอบว่าไม่มีข้อสงสัยและระบุสิ่งที่จะฝึก |

เสนอเก็บ binary correct ต่อข้อ 1–4 และคะแนนดิบ Post 0–4 เพื่อ diagnostics; PRE 0–3; PREDICT และ reflection ไม่คิดคะแนน. อย่ากำหนดผ่านเกณฑ์ คศ.3/K1/K2/P2 โดยอัตโนมัติจาก 4 ข้อนี้. Q3 วัดเงื่อนไขสมดุล ไม่ได้วัดนิยาม M=Fd ทั้งหมด; Q4 MC วัดคำตอบประยุกต์ ไม่ยืนยันวิธีทำแบบละเอียดโดยลำพัง. หากครูต้องการหลักฐานอิสระที่กว้างขึ้น ให้ปรับข้อคำถาม/เกณฑ์ก่อน final และทดสอบ 5 นาที ไม่เพิ่มเครื่องมืออีก. เก็บ B วิธีทำแยกเป็นหลักฐานฝึก. ไม่บวกคะแนน A/B/Post ซ้ำ. ให้ teacher review ข้อสอบจริงและ rubric ก่อนล็อกเอกสาร 01–03.

## 7. Group workspace และ peer feedback

- ตั้งกลุ่ม G01..G08 สำหรับ 4/1; สมาชิก 3–4 ตามจริง (ปรับ allowed sizes ต่อห้อง), ตัวแทนต้องอยู่ในกลุ่ม. Register group idempotent; สมาชิกหนึ่งคนอยู่ได้กลุ่มเดียวต่อรอบ; ครูแก้ roster กลุ่มก่อน finalize โดย audit. ไม่บังคับกรอกชื่อซ้ำ; ดึงจาก roster และให้ยืนยัน display snapshot.
- อัปโหลด A หน้า 1/2 แยก slot: camera/gallery, preview, retake, compress client ก่อนส่ง (เสนอ JPEG/WebP ที่อ่านลายมือได้ long side 1600–2000 px, เป้าหมาย ≤1 MB ต่อภาพ, hard limit 2 MB/ภาพหลังยืนยัน pilot). API แยก upload endpoint/route เพราะ `api` เดิมจำกัด JSON 24KB; ใช้ base64/form blob ตาม GAS ที่ทดสอบแล้ว, ตรวจ mime/size/magic bytes, ป้องกัน malformed/file id spoof. Upload ทีละภาพพร้อม progress/retry, finalize เมื่อทั้งสอง slot ยืนยัน, ไม่ orphan file หรือ overwrite pre-revision หลักฐานเดิม; cleanup orphan เฉพาะ staging/ที่ครูยืนยัน. ไม่ใช้ลิงก์ Drive สาธารณะ.
- Assignment วงรอบ: G1→G2 ... G8→G1 (ตามจำนวนกลุ่มที่มีจริง); กรณีกลุ่มขาดให้ครูกำหนด mapping ใหม่ก่อนเปิด โดยไม่มี self-review และทุกกลุ่มได้ feedback หนึ่งครั้งถ้าเป็นไปได้. Required 8 reviews สำหรับ 8 กลุ่ม (ไม่บังคับ 56). เพิ่ม review อื่นได้เมื่อครูเปิด optional mode; default ปิด. Unique from/to, 1–3 ดาว, comment มีเหตุผล 1 ข้อ; ใช้กระดาษภาคผนวก ซ แล้วคัดข้อความเดียวกันเข้าระบบ. 3 ดาวถูกต้องและอธิบายชัด, 2 ถูกบางส่วนต้องเพิ่มเหตุผล, 1 ควรตรวจแก้หลักการ/วิธีคิด. ไม่คิดคะแนนเก็บ/ไม่จัดอันดับนักเรียน. ปิด peer window แล้วแสดง feedback ของกลุ่มตน; ครูเลือกฉายผลงานและอภิปราย. เก็บ A หลังแก้ด้วยปากกาต่างสีเป็นหลักฐานจริง; optional ครูอัปโหลดภาพหลังคาบ ไม่เพิ่มงานใน 60 นาที.
- หากไม่ส่งภาพ/อินเทอร์เน็ตช้า ให้กลุ่มแลกใบงานจริงและบันทึก review กระดาษ; ครูบันทึก fallback หลังคาบตามข้อมูลจริงพร้อม source flag; ห้ามเติมดาว/ข้อความสมมติ. สถานะ uploaded/partial/paper fallback/missing แยกชัดเจน.

## 8. Dashboard / projector / export

Teacher dashboard: เลือก room + session (active default, archived เลือกดูได้); show phase/timer/present vs roster/ready/submitted/missing; Q1–3 distribution ตาม canonical misconception/ความถูกต้อง (ไม่รวมตัวเลขดิบคนละโจทย์เป็นตัวเลือกเดียวกันโดยไม่มี mapping), denominator ต่อข้อและ source. Q4 distribution ตามตำแหน่งที่คาดการณ์ + reason รายคนเฉพาะครู; ไม่แสดงคำตอบถูก/ผิดก่อนปิดรับ. ครูดูรายบุคคลที่ต้องช่วยและบันทึกประเด็น/วิธีช่วย/ตรวจซ้ำ optional หลังคาบ; ห้ามเปิดข้อมูลรายบุคคลบน projector.

Projector: phase/timer/count, aggregate เฉพาะห้องรอบที่เลือก, Q4 โจทย์เต็มจอ persistent + reveal แบบครูควบคุม; หลังปิดรับ post จะแสดง aggregate ได้ตามครูเลือก (default ไม่ประกาศคะแนน); ไม่ reload จนหน้ากระโดด. Group view เลือกภาพ anonymized, review counts, ไม่จัดอันดับดาว.

Outcomes: paired by `(session_id,student_id)` เท่านั้น ใช้เฉพาะ PRE-1↔POST-1, 2↔2, 3↔3; รายข้อ denominator = ผู้มีคำตอบประเมินได้ครบทั้งคู่, แสดง paired n / pre-only / post-only / missing / paper verified. แสดง before%/after% และ change เป็น **จุดร้อยละ** ไม่ใช้คะแนน 3 เทียบคะแนน 4 หรือ B10. transition counts 00,01,10,11 และตรวจผลรวมเท่ากับ paired n. รายงาน raw pre 0–3, post 0–4 แยก; post4 และ reflection ไม่ปะปน gain. เก็บ raw responses + parameters + content version เพื่อ audit. ไม่อ้าง causal proof จากก่อน–หลังเพียงครั้งเดียว. ถ้า denominator 0 แสดง N/A ไม่แสดง 0%. ไม่แสดง mock ใน production; ข้อมูล TEST/PILOT ต้องเห็น label ชัดเจนและไม่รวม REAL. 

Export: CSV/JSON UTF-8 (และสรุปพิมพ์ได้) สำหรับ roster/answers/scoring per item/pairs/group membership/group uploads/reviews/exit reflection/interventions พร้อม manifest session/version/denominator/timestamps; teacher-only, export selected round ไม่ export ทุกห้องโดย default. CSV sanitize formula injection. สำหรับรายงาน 01–03 แยก anonymized evidence report กับ raw private export; ไม่อ้างว่าสร้างรายงาน Word อัตโนมัติหรือคะแนนวิทยฐานะ. หลักฐานสอดคล้อง 8 ตัวชี้วัดด้าน 1 และ 4 ตัวชี้วัดด้าน 2 ต้องพิจารณาจากการสอนจริง ไม่ทำ checkbox รับรองเกณฑ์อัตโนมัติ.

## 9. Performance, reliability และ deployment

- คาด 10 รอบ × 30–39 คน ข้อมูลไม่มาก แต่ GAS quotas/latency/concurrent requests และ Drive uploads ต้องทดสอบ. ลด polling: lobby 5–10s มี jitter/backoff, quiz ใช้ local clock + status เบา ๆ, หลัง receipt หยุด polling (ผู้เรียนกลับ menu เมื่อครูเรียก), teacher manual refresh + optional 10s เฉพาะ active. `visibilitychange` pause และ resume ด้วย refresh; ไม่เรียก snapshot ที่อ่านทั้งอดีตทุกครั้ง. ไม่ promise real-time ระดับ millisecond.
- Cache roster/version/active pointer/summary ที่ invalidation ชัด; ห้ามใช้ cache เป็นแหล่ง truth สำหรับ deadline/receipt/duplicate; ไม่ cache PII เกินจำเป็น. จำกัด read range ต่อ round; validate active/phase ที่ critical writes, `LockService` และ batch writes. Backoff เมื่อ BUSY; pending submit local draft scoped session/student/phase, ไม่แสดง saved ก่อน receipt. Network failure มี retry ด้วย key เดิม, ไม่สร้าง duplicate. เก็บ draft เท่าที่จำเป็นและลบเมื่อออกจากรอบ/เสร็จ; ไม่เก็บ token/PII บนเครื่องร่วมเกินจำเป็น.
- UX มือถือ 320/390 px, tablet และ desktop 1440; ตัวอักษรไทยอ่านง่าย, contrast, touch ≥44px, focus/keyboard, accessible diagrams, loading/error state, timer server sync, no disruptive rerender ทำ input หาย. คงธีมเดิมขาว/เขียวและจอฉายดีอยู่แล้ว. เปิดผ่าน GAS bridge; preview fixture ใช้ชื่อสมมติและ banner TEST ONLY, ไม่ fallback mock เป็น production.
- ตรวจ account และ deploy source เดิมใน local ก่อน build. `apps-script/Content.gs`, `Secrets.gs` และไฟล์รวม private อาจขาด; ให้ใช้ fixture synthetic เพื่อ test หรือขอครูจัดหาไฟล์จริงโดยไม่ส่ง secret ผ่าน chat/log. แก้ builder/test ให้ไม่พึ่งไฟล์ private สำหรับ test; production build ต้อง fail closed หาก config/keys ไม่ครบ. Root Code.gs bundle ต้อง gitignored. ไม่ commit roster/answers/Drive IDs/credentials; ใช้ templates/example config ไม่มี secret. ถ้าไฟล์ production เดิมไม่ตรง source ให้บันทึก diff และไม่ overwrite จนเจ้าของยืนยัน.
- ไม่ deploy/เขียน Sheet/Drive โรงเรียนโดยอัตโนมัติ. Test แบบ mocked ก่อน, staging แยก Sheet/Drive ของ sandbox ที่ครูอนุญาต, load test 30 และ stress 39 clients; ห้ามทดสอบกับ REAL session. Backup/export legacy ก่อน migration และทดลอง restore. Production deploy เป็น new version ในบัญชีโรงเรียนหลังครูอนุมัติเท่านั้น; มี rollback ไป version เดิมและไม่ลบ V2 data. 

## 10. Decisions / acceptance

**ล็อกตามผู้ใช้:** 3 เมนู, รหัสนักเรียนและยืนยัน/แก้ข้อมูล, ห้อง/รอบแยก, 4 ข้อต้นคาบ (Q4 shared), dashboard+ค้างโจทย์+ครูคำนวณ+ทดลองจริง, A กลุ่ม upload + review กระดาษและเว็บ + นำเสนอ, B เดี่ยวปรึกษาได้, post+exit ออนไลน์, ถามตอบหลังส่ง, ไม่มีการบ้าน, รอบเก่าไม่หาย.

**รายละเอียดที่ผู้จัดทำสเปกเสนอเพื่อ implement/pilot:** cap 10 รวม, 3 tabs ต่อรอบ, phase gate และ optional room code, สูตร Q1–2/POST ตัวอย่าง, 4+2 post, 6/5 นาที, วิธีนับ denominator, upload caps. ยืนยันกับครูก่อน freeze content/rubric/production. ไม่ต้องหยุด implement ส่วนที่ไม่เสี่ยงเพียงเพราะรายละเอียดเหล่านี้ยังต้องยืนยัน; ทำเป็น config ที่เปลี่ยนได้และบันทึกไว้. 

Definition of Done: ตาม `implement_plan.md`; all acceptance tests ที่เกี่ยวข้องผ่านจริง (ไม่ใช่เพียงสร้าง test file), production readiness รายการที่ยัง BLOCKED ต้องไม่ถูกติ๊กผ่าน; ส่ง `progress.md` พร้อมหลักฐาน test และ `document_alignment.md` (สร้างระหว่าง phase 7) ก่อนแตะ Word.
