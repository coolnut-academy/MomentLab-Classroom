# Moment Lab Classroom V2.0 — Progress Log

Created: 2026-12-07 | Baseline inspected locally: `main` / `cdf3c3da91e28036b4b68d9faeab9f11ff9d1670` | Working branch: `feat/moment-lab-v2` (uncommitted; no remote push; no production deploy)

**Status:** LOCAL V2 IMPLEMENTATION & AUTOMATED/BROWSER QA COMPLETE (SYNTHETIC FIXTURES). Staging GAS/Drive load tests, real classroom timing pilot, teacher sign-off on proposed question bank/rubric, and production deployment remain **BLOCKED / NOT AUTHORIZED**. All legacy `MC_*` compatibility preserved; Word documents 01–03 untouched.

## Phase tracker

| Phase | Status | Evidence / blockers |
|---|---|---|
| 0 Audit and safe workspace | PASS | Local HEAD `cdf3c3d` verified, safe branch `feat/moment-lab-v2` created, private files verified present (unexposed), baseline tests passed |
| 1 Identity, storage, rounds | PASS | `V2Storage.gs` + `Code.gs` + frontend room/menu/identity implemented; `ID-01..03`, `SES-01..03` & E2E PASS (real school roster pending approved setup) |
| 2 Precheck + Predict | PASS | `V2Physics.gs` + `V2Classroom.gs` + SVG `beam.js` + projector implemented; `QUIZ-01..03` & visual SVG review PASS (item bank `ML_V2_PROPOSED_2026_12_07` flagged `teacherReviewRequired=true`) |
| 3 Group and peer review | BLOCKED | Local mocked VM + Chromium E2E PASS (`GRP-01`, `GRP-02 [mocked]`, `GRP-03`, 16 uploads, no lock during Drive I/O, private fetch); real **staging** GAS/Drive 16-photo rehearsal BLOCKED (no authorized staging sandbox) |
| 4 Postcheck + Exit Ticket | PASS | Local software gate PASS (`POST-01`, `POST-02`, `EXP-01`, paired `00/01/10/11` oracle, formula-safe CSV, anonymized export); 5-min classroom pilot & teacher rubric sign-off pending before production |
| 5 Integration and UX | PASS | Teacher Control Center, sanitized Projector, `build.py`/`bundle_apps_script.py` (fail-closed + `--fixture`), `README.md`, `DEPLOYMENT.md`, Chromium E2E at 320/390/768/1440 px & `PRIV-01` PASS; zero stale `MomentCheck` / `ทอร์ก` |
| 6 QA and rehearsal | BLOCKED | All local mocked unit/integration/privacy/browser tests PASS (19/19 Node + Chromium E2E); staging GAS latency/quota (`PERF-01 [staging]`, `GRP-02 [staging]`), physical classroom pilot (`CLASS-01`, `CLASS-02`), and live backup/restore (`RELEASE-01`) BLOCKED pending sandbox & teacher approval |
| 7 Document alignment | PASS | `document_alignment.md` created from verified V2 workflow; Word 01–03 intentionally untouched |
| Production deployment | NOT AUTHORIZED | Explicit teacher approval, staging rehearsal, and pilot gate required |

Allowed status: NOT STARTED / IN PROGRESS / PASS / FAIL / BLOCKED / NOT AUTHORIZED. Phase PASS only after gate met; report partial pass per test. Do not mark a phase PASS merely because code compiles or tests were written.

## Baseline findings (remote source inspection only)

- Existing Vanilla JS + GAS + Google Sheets/Drive; 4 rooms; 3-question 180-second quiz; teacher dashboard, projector, server timer, claim/receipt, session creation without deletion. Existing MC_* tabs hold JSON records; legacy must survive.
- Frontend polling approximately 3.5–4.1s; backend reads whole legacy tables before filtering. Need more efficient V2 selected-tab access.
- Public repo lacks ignored Content.gs, Secrets.gs, .private teacher note, root Code.gs. Verify locally; do not infer or expose contents. README says deployed school URL requires Google sign-in when anonymous; deployed code not verified.
- Current plan 01 has B independent/no peer help, old pre 3 + separate Predict; latest requirement supersedes: A group, B practice with peer help, one pre+predict flow, independent online post+exit. Word remains untouched until pilot and rubric approval.

## Decision register

| ID | Decision | State |
|---|---|---|
| D01 | Existing stack/repo; three primary student menus; student ID and display confirmation | LOCKED user requirement — implemented & verified |
| D02 | Group A 2 pages, group upload/peer review, B paper assisted, post+exit online, oral close | LOCKED user requirement — implemented & verified |
| D03 | One new round creates 3 tabs; default cap 10 total; one active round across rooms | IMPLEMENTED default (configurable via `ML_MAX_SESSIONS` / `ML_Settings`); confirm before production |
| D04 | Q1–3 pre/post matched; Q4 shared Predict, separate post4; four post items + two reflection | IMPLEMENTED (`ML_V2_PROPOSED_2026_12_07`, `teacherReviewRequired=true`); teacher review and timing pilot needed |
| D05 | Roster stable ID, display corrections isolated; optional classroom PIN and rate limit | IMPLEMENTED (`ML_PIN_REQUIRED` configurable); confirm production access policy |
| D06 | A 12/9 and existing B 10/7 as practice; no new K/P pass rule from post automatically | PRESERVED — no automatic pass rules hardcoded; pending final rubric approval |
| D07 | 5–30–10–5–10 minutes, phase sub-times per blueprint (6m pre+predict, 5m post configurable) | IMPLEMENTED defaults; physical pilot required |
| D08 | Preserve legacy, no school writes/remote push/deploy/Word edits without approval | ENFORCED throughout |

## Environment audit (completed during Phase 0)

- Actual repository/branch/HEAD: `https://github.com/coolnut-academy/MomentLab-Classroom`, base `main` at `cdf3c3da91e28036b4b68d9faeab9f11ff9d1670` (`upload v1`); working on safe local feature branch `feat/moment-lab-v2` (uncommitted; no remote push).
- Existing uncommitted user work and preservation strategy: Only untracked `MomentLab_Classroom_V2_spec/` present. Preserved untouched; `KH3_DOCUMENTS_V9_3Q_3MIN/` and Word files untouched; `main` untouched.
- Node/Python/browser versions: Node `v26.3.1`, npm `11.16.0`, Python `3.14.6`, Playwright installed with Chromium `151.0.7922.34`.
- Private files present? (yes/no only, no contents): `apps-script/Content.gs` = yes (`MC_CONTENT`, version `V9-Q0-3Q3MIN-DRAFT-02`, 3 items); `apps-script/Secrets.gs` = yes (salt/hash vars); `.private/teacher-access.txt` = yes; `.private/deployment.json` = yes; `.private/linked-webapp.json` = yes (`accessStatus: GOOGLE_SIGN_IN_REQUIRED`); root `Code.gs` = yes.
- Current baseline commands and results:
  - `node --test scripts/classrooms.test.mjs` → exit 0, 5/5 PASS
  - `node scripts/review_bundle.mjs` → exit 0, PASS
  - `python scripts/review_bundle_browser.py` → exit 0, PASS (1440/390/320 px, 0 page errors)
- Staging available and explicitly authorized? (yes/no): no (local mocked/synthetic dev & browser QA only; no school Sheet/Drive writes or GAS deployment authorized).
- Differences vs blueprint baseline: Local HEAD matched `cdf3c3d`. Removed V1 hardcoded Sheet/Drive IDs from tracked `apps-script/Code.gs`; V2 now resolves IDs via `PropertiesService.getScriptProperties()` first, then optional private bundle `ML_PRIVATE_CONFIG`, failing closed with `NOT_CONFIGURED` otherwise. Manifest `appsscript.json` access policy untouched.

## Execution history (append after every meaningful change)

| Date/time | Phase | Change / files | Actual test command and result | Evidence path | Remaining issue |
|---|---|---|---|---|---|
| 2026-12-07 | Spec | Remote repo and current plan inspected; spec prepared | No tests run | `blueprint.md`, `implement_plan.md` | Implement not started |
| 2026-12-07 | Phase 0 | Full local codebase/git/env audit; created branch `feat/moment-lab-v2`; verified private file presence without exposing values | `node --test scripts/classrooms.test.mjs` (0, 5/5 PASS); `node scripts/review_bundle.mjs` (0, PASS); `python scripts/review_bundle_browser.py` (0, 3 viewports PASS) | `.private/render-review/report.json` | Staging not authorized |
| 2026-12-07 | Phase 1–4 (Backend) | Created `apps-script/V2Storage.gs`, `apps-script/V2Physics.gs` (opaque `O1..O4` student choice IDs), `apps-script/V2Classroom.gs`, `apps-script/V2Config.example.gs`; upgraded `apps-script/Code.gs`; created `scripts/mock_gas_v2.mjs` & `scripts/v2.test.mjs` | `node --test scripts/v2.test.mjs scripts/classrooms.test.mjs` (exit 0, 18/18 PASS) | `scripts/v2.test.mjs` | Frontend UI & browser QA pending |
| 2026-12-07 | Phase 5 (Frontend & Build) | Upgraded `web/icons.html`, `web/body.html`, `web/beam.js` (Predict SVG + simulator), `web/v2.css`, `web/v2-client.js` (canvas compressor, drafts), `web/app.js`; upgraded `scripts/build.py`, `scripts/bundle_apps_script.py` (fail-closed + `--fixture`), `scripts/deploy.py`, `scripts/review_bundle.mjs`, `scripts/local_v2_server.mjs`, `scripts/review_bundle_browser.py`; expanded `scripts/v2.test.mjs` | `python scripts/bundle_apps_script.py --fixture` (0); `node scripts/review_bundle.mjs --fixture` (0); `python scripts/bundle_apps_script.py` (0); `node scripts/review_bundle.mjs` (0); `node --test scripts/v2.test.mjs scripts/classrooms.test.mjs` (0, 19/19 PASS); initial `python scripts/review_bundle_browser.py` failed on 2 strict Playwright locators + `expectedPosCm` check scope (fixed) → PASS (0) | `.private/render-review/report.json`, `.private/render-review/v2-*.png` | Visual inspection found Predict SVG label overlap near pivot (`100 g` box & pivot label) |
| 2026-12-07 | Phase 6–7 (Visual Fix, Privacy & Docs) | Fixed Predict SVG vertical layout in `web/beam.js` (zero overlap for all `a ∈ {35,40,45}`); added `scripts/privacy_audit.mjs`; updated `README.md`, `DEPLOYMENT.md`; wrote `document_alignment.md`; rebuilt fixture + private bundles and re-verified screenshots visually | `python scripts/bundle_apps_script.py --fixture` (0); `python scripts/bundle_apps_script.py` (0); `node scripts/review_bundle.mjs --fixture` (0); `node scripts/review_bundle.mjs` (0); `python scripts/review_bundle_browser.py` (0, 4 viewports PASS, visual overlap resolved); `node scripts/privacy_audit.mjs` (0, PASS); `git diff --check` (0) | `.private/render-review/v2-projector-predict-1440.png`, `.private/render-review/v2-student-prequiz-390.png`, `document_alignment.md` | Staging GAS/Drive load test & physical classroom rehearsal blocked pending owner authorization |
| 2026-12-07 | Account Migration & Roster Prep | Switched target owner config to `satitsiriwach@gmail.com` per explicit user instruction (`.private/v2-config.json`, `.private/linked-webapp.json`, `deployment-account.json`, `OPEN_CLASSROOM.url`, `web/app.js`, `DEPLOYMENT.md`); ignored `*.xlsx` in `.gitignore`; added 1-click CSV file loader in Teacher Roster tab; created `scripts/convert_roster_xlsx.py` to convert `student 2.2569.xlsx` into private `.private/ML_Students_2_2569_import.csv` & `.xlsx` (137 students: 4/1=30, 4/3=30, 4/4=38, 4/5=39; 4/2 excluded); rebuilt single-file root `Code.gs` & `index.html` | `python scripts/convert_roster_xlsx.py` (0, 137 valid); mock VM CSV preview/commit + 4-room session check (0, 137/137 PASS, 0 errors); `python scripts/bundle_apps_script.py` + `review_bundle.mjs` (0); `node --test scripts/v2.test.mjs scripts/classrooms.test.mjs` (0, 19/19 PASS); `node scripts/privacy_audit.mjs` (0, PASS); `python scripts/review_bundle_browser.py` (0) | `.private/ML_Students_2_2569_import.csv`, `.private/ML_Students_2_2569_ready.xlsx`, `Code.gs` | Teacher to paste single-file `Code.gs` into Apps Script, verify Drive folder is Restricted, run `setupV2(false)`, deploy New Version, and import generated CSV/XLSX |
| 2026-12-07 | Evaluator Demo Sandbox | Added client-only Evaluator Sandbox Mode (`web/v2-demo.js`, wired into `web/app.js`, `web/v2.css`, `scripts/build.py`) accessible from Home `#rooms` via "ทดสอบระบบ" card; simulates full student workflow (identity `90001`..`90004`, Precheck+Predict with immediate sample grading & beam simulator, mock group register/2-page SVG or local upload/1–3 star rating+comment/feedback, Postcheck+Exit Ticket & paired `00/01/10/11` report) stored strictly in `localStorage` with clear-cache button and ZERO database RPC calls; rebuilt single-file root `Code.gs` | `python scripts/bundle_apps_script.py` + `review_bundle.mjs` (0); `node --test scripts/v2.test.mjs scripts/classrooms.test.mjs` (0, 19/19 PASS); `node scripts/privacy_audit.mjs` (0, PASS); Playwright E2E incl. Demo zero-RPC & clear-cache check | `.private/render-review/v2-demo-report-390.png`, `.private/render-review/v2-home-1440.png` | Paste updated root `Code.gs` and Deploy → New version in Apps Script |
| 2026-12-07 | Liquid Glass Blue UI, Mobile UX & Cartoon-Lab Sim | Upgraded entire UI to Blue/White/Sky iOS Liquid Glass (`web/v2.css`) with modern Thai fonts (`Prompt` + `IBM Plex Sans Thai`), student font-size controls (`ก-`/`ก+` + 4 presets persisted in `localStorage`), portrait-first Hamburger slide-over drawer (`web/body.html`, `web/app.js`), pre-finalize 90° left/right image rotation (`rotateDataUrl90` in `web/v2-client.js`, Group Upload + Demo), cartoon-realistic physics lab SVG (`web/beam.js`: exact 0–100 cm scale + true vertically-hanging brass weights on tilted beam + `±1 cm` steppers), and GitHub Pages readiness (`.nojekyll`, `#demo` stays on GitHub Pages); rebuilt single-file `Code.gs` & `index.html` | `python scripts/bundle_apps_script.py` + `review_bundle.mjs` (0); `node --test scripts/v2.test.mjs scripts/classrooms.test.mjs` (0, 19/19 PASS); `node scripts/privacy_audit.mjs` (0, PASS); Playwright E2E incl. Hamburger drawer, font scaling, 90° image rotation & tilted simulator visual audit | `.private/render-review/v2-home-1440.png`, `.private/render-review/v2-drawer-390.png`, `.private/render-review/v2-projector-sim-tilted-1440.png` | Visually verify new screenshots; teacher to paste updated root `Code.gs`, Deploy New version, and authorize git commit/push for GitHub Pages |
| 2026-12-07 | GitHub Pages Direct Hosting (`doPost` Bridge) | Removed `location.replace(DEPLOYED_URL)` redirect from `web/app.js`; added dual-transport `fetch` CORS-simple POST (`text/plain`) in `web/app.js` + `doPost(e)` JSON/upload bridge in `apps-script/Code.gs`; rebuilt `index.html` and single-file root `Code.gs`; added `doPost` test in `scripts/v2.test.mjs` | `python scripts/bundle_apps_script.py` + `review_bundle.mjs` (0); `node --test scripts/v2.test.mjs scripts/classrooms.test.mjs` (0, 20/20 PASS); `node scripts/privacy_audit.mjs` (0, PASS); `python scripts/review_bundle_browser.py` (0, PASS) | `index.html`, `Code.gs`, `scripts/v2.test.mjs` | Teacher to paste updated root `Code.gs` + Deploy New version (Who has access: Anyone), then commit & push `index.html` to `main` for GitHub Pages |

## Test matrix (from `implement_plan.md`)

| Test ID | Environment | Commit | Result | Actual evidence / numbers | Follow-up |
|---|---|---|---|---|---|
| ID-01 | Local Node VM (`v2.test.mjs`) | `feat/moment-lab-v2` (uncommitted over `cdf3c3d`) | PASS | Leading-zero `"00001"` accepted; wrong PIN, inactive `"00030"`, other-room `"40001"`, invalid formats rejected with zero roster leakage | Re-verify on staging with real PIN policy |
| ID-02 | Local Node VM + Chromium E2E | `feat/moment-lab-v2` | PASS | Master `ML_Students` unchanged after display edit; duplicate display seat flagged in `display_discrepancy`; pairing stable on `student_id` | — |
| ID-03 | Local Node VM (`v2.test.mjs`) | `feat/moment-lab-v2` | PASS | Teacher-only endpoints reject invalid/expired tokens; login rate-limited after 5 fails; device claim locked (`CLAIM_TAKEN`) & reset by teacher (`v2_resetClaim`) | — |
| SES-01 | Local Node VM (`v2.test.mjs`) | `feat/moment-lab-v2` | PASS | Created 10 rounds (`R001`..`R010`), 3 tabs/round, zero initial counts, old rounds archived read-only; 11th rejected with `SESSION_CAP_REACHED` | Confirm default cap 10 with teacher |
| SES-02 | Local Node VM (`v2.test.mjs`) | `feat/moment-lab-v2` | PASS | Idempotent `requestId` create retry; simulated partial tab creation (`R002_Groups`) kept `active_session_id` intact & recovered cleanly; monotonic `R003`; old session submit rejected (`SESSION_CHANGED`) | — |
| SES-03 | Local Node VM (`v2.test.mjs`) | `feat/moment-lab-v2` | PASS | Cannot skip to `POST_OPEN` from `PREP`; cannot reopen closed quizzes; server deadline rejects late submit (`DEADLINE_PASSED`); exact receipt retry works after close | — |
| QUIZ-01 | Local Node VM independent oracle (`v2.test.mjs`) | `feat/moment-lab-v2` | PASS | All `n=1..39` (PRE-1..3, POST-1..4), all Predict seeds (`a=35→80, 40→70, 45→60`), SI net moment `<1e-12`, Worksheet A example (`x=67 cm`), 4 strictly distinct options for every `n` | Teacher review & approval of proposed Thai wording |
| QUIZ-02 | Local Node VM + Chromium E2E | `feat/moment-lab-v2` | PASS | Reload retains identical stems & choice order; shared Q4 identical across learners; student payload uses opaque `O1..O4`; zero answer keys/solutions in client DOM/RPC/projection | — |
| QUIZ-03 | Local Node VM (`v2.test.mjs`) | `feat/moment-lab-v2` | PASS | 30/30 (`ม.4/1`) & 39/39 (`ม.4/4`) unique receipts, exact counts, duplicate idempotent retry OK, changed payload rejected (`SUBMISSION_CONFLICT`) | Validate real GAS lock latency on staging |
| GRP-01 | Local Node VM + Chromium E2E | `feat/moment-lab-v2` | PASS | 8 groups (30 learners) registered uniquely; cross-group duplicate member rejected (`DUPLICATE_GROUP_MEMBER`) | — |
| GRP-02 | Local Node VM + Chromium E2E / Staging | `feat/moment-lab-v2` | BLOCKED (Staging) / PASS (Local) | Local: 16 synthetic uploads persisted once, JPEG/PNG/WebP magic bytes verified, lock NEVER held during Drive I/O, files private (`PRIVATE`), pre-revision immutable after finalize, unauthorized peer image rejected (`ACCESS_DENIED`). Staging GAS/Drive 2-min rehearsal not run (no sandbox) | Run 16-photo rehearsal on approved staging |
| GRP-03 | Local Node VM + Chromium E2E | `feat/moment-lab-v2` | PASS | 8 circular reviews (`G01→G02..G08→G01`), self-review rejected, unassigned rejected by default, duplicate rejected, absent group remap verified, feedback gated until `GROUP_DISCUSS` | — |
| POST-01 | Local Node VM + Chromium E2E | `feat/moment-lab-v2` | PASS | Identity re-confirm, 30/30 concurrent Postcheck+Exit submits, zero score reveal on submit | 5-min timing rehearsal in classroom pilot |
| POST-02 | Local Node VM (`v2.test.mjs`) | `feat/moment-lab-v2` | PASS | Known 6-learner paired fixture verified exact `00/01/10/11` summing to `pairedN=4`, identical before/after denominator, display edit invariance, `POST-4` & raw Pre/3 vs Post/4 kept separate, `null→N/A` when `n=0` | — |
| EXP-01 | Local Node VM (`v2.test.mjs`) | `feat/moment-lab-v2` | PASS | Round-only UTF-8 BOM CSV + JSON; spreadsheet formula prefixes (`=`, `+`, `@`) neutralized with `'`; anonymized summary verified zero student IDs/names | — |
| NET-01 | Local Node VM + Chromium E2E | `feat/moment-lab-v2` | PASS | Simulated `BUSY` lock rejected cleanly and retried with same `submissionKey` without duplicate; cold reload (`F5`) preserved quiz draft; unscored paper fallback kept `null` (never `0`) | — |
| PRIV-01 | Local `privacy_audit.mjs` + `review_bundle.mjs` + E2E | `feat/moment-lab-v2` | PASS | Zero secrets, zero hardcoded school storage IDs in tracked source/HTML/docs, zero answer keys in client bundle/DOM, zero `setSharing`/`ANYONE_WITH_LINK`, zero `MomentCheck`/`ทอร์ก` in V2 UI | — |
| UI-01 | Local Chromium 151 Playwright (`review_bundle_browser.py`) | `feat/moment-lab-v2` | PASS | Full E2E + responsive checks at `320×740`, `390×844`, `768×1024`, `1440×960`: 0 horizontal overflow, 0 page errors, touch targets ≥ 44px; screenshots visually inspected (Predict SVG overlap caught & fixed) | Test on real student phones (iOS Safari / Android Chrome) |
| PERF-01 | Local Node VM / Staging | `feat/moment-lab-v2` | BLOCKED (Staging) / PASS (Mocked) | Mocked CPU/logic: 30 learners + 39 stress completed in 68ms total (NOT GAS latency). Real staging GAS p50/p95/max & lock waits not measured | Run load test on approved staging sandbox |
| PERF-02 | Local Node VM (`v2.test.mjs`) | `feat/moment-lab-v2` | PASS | With 10 rounds (`R001..R010`), active dashboard + projection + student snapshot read ONLY `R010_*` tabs (0 reads on `R001..R009`) | — |
| CLASS-01 | Physical classroom | — | BLOCKED | Not executed; requires teacher & student devices | Rehearse 60-min timings with teacher |
| CLASS-02 | Physical lab equipment | — | BLOCKED | Not executed; requires actual meter sticks, masses, spring scales, and printed fallback sheets | Verify real ruler COM & feasibility before teaching |
| RELEASE-01 | School account / staging | — | BLOCKED | Not executed; live Sheet backup/restore & school deploy require explicit owner authorization | Follow `DEPLOYMENT.md` §4–5 after approval |

## Production readiness (only locally verified items checked)

- [x] Exact source/build and private config reviewed; no secrets/PII in public artifacts
- [ ] Teacher signs off question bank, group workflow and scoring/assessment interpretation
- [ ] Roster imported with preview/validation into approved environment
- [x] Mock tests and browser QA executed and verified
- [ ] Approved staging GAS/Drive load test executed, 30/39 learners, 16 images, 8 reviews
- [ ] Real classroom rehearsal and physical feasibility verified; fallback ready
- [ ] Legacy backup/restore and deployment rollback verified; school account confirmed
- [x] Document alignment handoff complete; Word edits separately authorized
- [ ] Teacher explicitly approves production deploy (do not treat this file as approval)

## Open blockers / next action

1. **Teacher content & rubric review:** Review `ML_V2_PROPOSED_2026_12_07` items in `apps-script/V2Physics.gs`, default 10-round cap, Room PIN default, and `document_alignment.md`.
2. **Staging sandbox rehearsal:** Provision an approved sandbox Sheet + Drive folder, set Script Properties (`ML_SPREADSHEET_ID`, `ML_DRIVE_FOLDER_ID`), run `setupV2(true)` then `setupV2(false)`, and execute staging `PERF-01` (30/39 learners) and `GRP-02` (16 images in 2 min).
3. **Physical classroom pilot (`CLASS-01`, `CLASS-02`):** Verify timings, ruler COM, and printed fallbacks; only after pilot sign-off proceed with Word 01–03 updates and authorized production deploy (`RELEASE-01`).
4. **Git commit/push:** All V2 changes currently live uncommitted on local branch `feat/moment-lab-v2` (`main` untouched at `cdf3c3d`) awaiting explicit owner authorization.
