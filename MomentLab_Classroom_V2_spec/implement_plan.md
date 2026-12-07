# Moment Lab Classroom V2.0 — Implementation Plan

Read `blueprint.md` first. This file defines execution order, acceptance gates and evidence. Maintain `progress.md` after every completed milestone. Work on the existing local repository; do not overwrite user changes. Development and tests are authorized; production deploy, live school-data writes, destructive migration, access-policy change, remote push and Word edits are not authorized by this specification.

## Phase 0 — Audit, baseline, safe workspace

- [ ] Verify repository remote, branch, HEAD, `git status --short`, existing changes and local config. Baseline reference is cdf3c3d, but the actual working tree may be newer. Do not reset, clean, force checkout, stash or overwrite user changes automatically. Use a safe feature branch/worktree if it does not disturb the user.
- [ ] Read all tracked source, README/DEPLOYMENT/build/deploy/test scripts; inspect existing private files locally without printing contents. Check `.gitignore`, production URL/account and current schema. Record availability of Content.gs, Secrets.gs, private bundle without revealing values.
- [ ] Map existing actions/state and reusable UI. Identify current tests and expected old behavior; run baseline tests when possible and log actual commands/exit codes. A missing private file is a blocker, not a PASS; build synthetic fixtures to make tests independent of actual answer keys.
- [ ] Separate dev/mock, staging and production configuration. Keep production IDs in private properties; no real student information in tests. Make `git diff --check` part of each phase. Preserve legacy tabs MC_* and previous deployment; no network writes to school.
- [ ] Record architecture decisions and actual availability in progress.md; reconcile implementation plan to local state, not blindly replace existing code. If critical private inputs missing, continue safe UI/backend/test work with synthetic fixtures; flag production build BLOCKED.

Gate: baseline audited, current changes preserved, no secrets in output; commands and failures recorded.

## Phase 1 — Storage V2, identity and rounds

1. Define config/schema constants, data adapters (mock in tests, GAS production), validation/error helpers, server clock and locking. Legacy read-only adapter if needed; no legacy mutation. Implement schema initialization with dry-run/explicit owner execution; support rollback and partial creation recovery.
2. Implement ML_Students import preview/commit; string IDs, unique active room+no; do not manufacture real roster. Implement lookup/confirm with rate limits, room and roster verification, optional classroom join PIN, server-issued claim token. Preserve master snapshot and display correction; record discrepancy. No full roster public API.
3. Implement `createSession`, `listSessions`, `getSession`, archive, active pointer and 3 tabs per round, default cap 10. Make creation idempotent; no overwrite when cap reached. Test rollback on partial creation. Freeze roster, predict parameters, content version at opening. Session archive readable only by teacher.
4. Implement phase guards and separate timers, gate all student endpoints. Only teacher may start/close, pause between activities; old or closed session writes rejected. Teacher reset claim with audit; receipt lookup remains read-only.
5. Extend existing teacher shell and student room cards/menu 3 buttons, student ID confirmation/edit display flow. Verify browser reload/session switch preserves correct state and does not leak previous claim. Student receipt returns to menu; no more than 3 primary student menus.

Gate: identity cannot be bypassed by changing client room/no; new round starts at 0 and old evidence persists; 10-round cap; new session tabs and roster snapshots correct; no production data used.

## Phase 2 — Precheck + Predict and projector

1. Create question engine module with versioned deterministic seeds; no actual key in frontend. Compare local private question bank vs latest physics plan. Use proposed generators from blueprint only where valid; record version and teacher-review flag. Generate canonical choices/distractor categories independent of display shuffle; Q1–2 number variation by roster no, Q3 common, Q4 same spec by classroom/date and locked session, no answer in public question payload.
2. Add unit tests for all n 1–39, allowed seeds and pivots (including sign/direction, options distinct, one correct option, unit conversions, x in feasible range). Verify example x=70 cm at p=50/a=40; a=35→80, a=45→60. Render SVG from shared spec; ensure actual scale increases left to right and positions match numeric parameters.
3. Student quiz one flow 4 questions, section pre/predict, one submit, reason field, timer and durable receipt, local draft and pending retry. No feedback until teacher closes. Handle empty/partial/missing explicitly; no fake completed answers on timeout. Teacher can adjust duration before start. Preserve old quiz as legacy read-only view if necessary.
4. Dashboard shows count, % denominators, per-item canonical distribution and correctness after close, Q4 histogram and teacher-only reason/identity. Projector aggregate only, full-screen locked Q4, teacher-controlled stepwise solution. Add minimal interactive simulation using same model; real measurement distinct from theory.
5. Teacher intervention notes and paper fallback record workflow, with audit and source. No automatically counted paper scores unless actual answers entered and verified.

Gate: independent calculation checks, student bundle/network response contains no key; no early feedback; same Q4 on teacher/student, deterministic reload; deadline and receipt tests; mobile input and projector visual review.

## Phase 3 — Group workspace and peer assessment

1. Register group during A: representative ID verified, member lookup limited to same session/room, uniqueness per student and group, group sizes config, group mapping. Pre-create group slots. Confirm participant data. Correct display snapshot without rewriting identity. Teacher can resolve duplicate membership before finalization with audit.
2. Implement upload page 1/2 from camera/gallery with preview/compression/legibility, authenticated endpoint separate from 24KB JSON cap, size/MIME checks, retry and durable receipts, staged partial status. Finalize only after both persisted; idempotency, restricted Drive access and private fetch with room/session/group checks. Immutable initial image evidence; no anonymous share links. Test mock and staging with synthetic worksheet images (no names).
3. Implement required assignment G1→G2 … G8→G1; actual group count configurable. Allow teacher remap missing groups. Group paper rubric + matching online stars/comment, 1..3, no self-review, one required review each, optional others only if enabled. Paper fallback if upload or review fails. Feedback visible to correct group; no ranking. Teacher can show sanitized work and select group to present.
4. Keep original upload, review, timestamps, optional teacher later revision image; no required upload of revision during lesson. Confirm flow 35–37 upload, 37–40 review, 40–45 presentation/revision. Do not hold script lock during long file operations; test race and retry.

Gate: 8 groups x 2 photos (16 uploads) and 8 reviews in staging; images readable, files private, duplicate/self/cross-room review rejected; partial and fallback paths work; no block due to one missing group.

## Phase 4 — Postcheck + Exit Ticket

1. Student menu 3 gated until B submitted/teacher phase changes; re-confirm student identity, no duplicate login prompts after confirmation in same action. Four short items + two reflection fields (config/versioned), same construct/format Q1–3 pre/post, independent Q4 application. Use the proposed bank pending teacher signoff. No new homework or online B.
2. Implement post timer, server grading, missing states and receipt. Do not reveal answer key/score immediately; after close teacher can view and choose whether to show aggregate. Save reflection separately; no scoring for reflection/Predict.
3. Implement paired outcomes on stable student_id/session_id; use valid paired records only, same denominator before/after per item, counts of 00/01/10/11, missing and paper source, percent point change. Do not compare PRE total 3 against POST total 4. Keep post4 independent application separate. No claim of individual mastery from assisted B.
4. Implement export private raw plus anonymized summary. Include content versions/parameters, source flags, room/purpose/date, group/review and teacher intervention evidence. Escape CSV formula injection and HTML. Confirm export archived selected session exactly.

Gate: score oracle verified, pairing works despite changed display name/number, no cross-session mixing, no score leak; 5-minute pilot target pending real rehearsal. Teacher approves item bank/rubric before production.

## Phase 5 — Teacher Control Center, integration and UX

- [ ] Single teacher workflow: choose room/round → create/preview → open pre → close/projector/Q4 → group register/upload → reviews → discussion → B pause → post → close → archive/export. Current status and next action visible; confirm high-impact phase changes. Reuse teacher token, expiry and rate-limit; no route that bypasses server checks. Active vs archived context clearly distinct; archived read-only.
- [ ] Dashboard supports manual refresh and optional light polling; stop student after receipt, pause hidden tab, cache non-authoritative reads with invalidation. No repeated historical full-table scans. Preserve user draft across poll and network failures. Error text Thai and actionable, loading/empty/missing shown clearly. Projector no PII, not simply CSS hiding private payload.
- [ ] Responsive tests at 320, 390, tablet and 1440, Chrome/Chromium and mobile browser where available. Use existing styling; contrast/focus/touch targets, no horizontal scroll, timer readable. Preview marked synthetic. All three menus work from one room card without unexpected navigation.
- [ ] Update README, DEPLOYMENT and build scripts to match source. `index.html` regenerated; GAS bundled output private. Keep build reproducible with fixture config; production build fail closed if keys missing. Verify bundle output and no secret in HTML. No automatic production deployment. Document account, environment setup, backup, restore and rollback steps without real IDs/secret values.

Gate: full local E2E with synthetic data; generated artifact verified; no stale MomentCheck branding in visible V2 UI; no regressions in old supported behavior. If legacy module intentionally removed from V2 active UI, document compatibility and verify legacy data readable.

## Phase 6 — QA, load rehearsal and release gates

Use actual executed tests, not just test definitions. Record command, date, commit, environment, expected/actual, result PASS/FAIL/BLOCKED and evidence file (synthetic/redacted). Do not label mocked latency as actual GAS latency. If no staging credentials, mark staging BLOCKED and deliver runnable test instructions; never use school production as an improvised test target.

| Test ID | Required scenario / expected result |
|---|---|
| ID-01 | Valid 5-digit ID including leading zero; wrong/unknown/inactive/other-room rejected; no roster leakage |
| ID-02 | Editable display name/no; master unchanged, pairing by stable ID; discrepancy recorded |
| ID-03 | Teacher-only endpoints, expired token, rate limit, changed device reset; student cannot access private dashboard/export |
| SES-01 | Create 10 test rounds, tab names monotonic, fresh zero counts, correct room, archive selected old round unchanged; cap rejects 11th |
| SES-02 | Parallel create/retry and partial failure, no duplicate tabs or active pointer corruption; old session submit rejected |
| SES-03 | All phases gated, post cannot start early, no edits after close; timer uses serverNow; same receipt retry after close |
| QUIZ-01 | All n 1–39 and allowed seeds: correct d/direction, unique options, valid Q4 positions; compare with independent oracle |
| QUIZ-02 | Reload retains same params/order; Q4 identical per round and different room/round only as configured; no early key in frontend/response |
| QUIZ-03 | Submit 30 learners concurrently; unique accepted receipts, row count exact; duplicate request unchanged, changed payload rejected; deadline/partial handling |
| GRP-01 | Eight groups and all present IDs assigned at most once; cross-room/duplicate/invalid membership rejected |
| GRP-02 | 16 synthetic images persisted once, retry/partial/finalize works, Drive permissions private; wrong role/group file access rejected |
| GRP-03 | 8 required peer reviews, no self review, duplicate rejected, optional disabled by default, remap absent groups; correct feedback recipients |
| POST-01 | Identity re-confirmation, answers/reflect saved, submit 30 concurrently, no score reveal before teacher close |
| POST-02 | Known paired fixture: 00/01/10/11 counts sum to n; before/after same denominator; absent/missing/changed display handled; no PRE vs POST totals comparison |
| EXP-01 | Export round-only correct records/params/timestamps, UTF-8 Thai, no spreadsheet formula injection; anonymized summary excludes identity |
| NET-01 | Simulate offline/timeouts/BUSY/reload while write pending; no duplicates or fake receipt; fallback paper path |
| PRIV-01 | Inspect public repo/bundle/responses/logs/screenshots for answer keys, IDs/PII, secret or public links; no leaks |
| UI-01 | 3 menus, teacher phase control, projector Q4, group upload, reviews, post, exit; at 320/390/tablet/1440; visually inspect screenshots |
| PERF-01 | Mocked concurrent 30 and stress 39; record CPU/logic separately; staging real GAS test 30/39 measure p50/p95/max, errors/retries, quota and lock waits |
| PERF-02 | 1 vs 10 rounds: selected tab only for active data, verify calls/query patterns; no historical full scans each poll |
| CLASS-01 | Rehearse actual workflow with teacher/devices; 6-minute pre+predict, 19-minute A, 2-minute upload, 3-minute review, 6-minute B, 5-minute post; record timings and bottlenecks |
| CLASS-02 | Real ruler COM and positions feasible, spring scale shared across groups, physical experiment compared to theory; fallback printed materials ready |
| RELEASE-01 | Backup legacy, staging restore, account verification, manual production deploy/rollback runbook reviewed; no school writes before owner approval |

Suggested staging performance target (proposal not guarantee): 30/30 submissions ultimately acknowledged once without missing/duplicates within quiz window; 39-client stress no data loss; active teacher refresh responds within practical teaching tolerance, e.g. p95 ≤5s target to validate, report actual; 16 image uploads fit 2-minute slot or activate planned paper fallback. If not achievable, optimize reads/locks/image size or adjust teaching choreography before production. Do not hide errors by increasing timeouts blindly. Real load test needs explicit sandbox approval.

## Phase 7 — Document alignment (no Word edits yet)

Generate `document_alignment.md` as a handoff after verified app workflow. Include actual screenshots/redacted test samples marked TEST, exact timer settings, student sequence, question templates and answer keys in private handoff only, scoring contract, paired analysis formula/denominators, exports schema, fallback workflow and what is unresolved. Map changes:
- 01 §7 steps 1.3–1.4 identity + 4Q flow; no dashboard before submission. Step 2 shared Q4 + calculation/model/real observation/Explain. Step 3 registration/upload/reviews. Step 4–5 B assisted, post/exit online and oral closure. §8 media, §9 measurement, §10 eight indicators, appendix C/A/B and evidence tables as applicable. Preserve group A and official goals unless teacher changes.
- 02 learning outcome indicator 1: distinguish B assisted practice from independent post; raw paired results; rubric approval needed for claims of K1/K2/P2. Do not assume all 30 passed.
- 03 outcome indicators 2–4: A physical/group evidence, paper/digital feedback, B work, post/exit reflection and source; no fabricated evidence.
- No changing Word, no inserting mock grades as real, no rewriting head 1–6. Teacher will approve final questions, scoring, pilot and document revisions separately.

## Final deliverables and release decision

1. Working V2 source in feature workspace, readable diffs, no secret/PII commits; build instructions and fixture templates.
2. Executed automated tests + local browser QA; staging/pilot reports only if actually run; unresolved items explicit.
3. Updated README/DEPLOYMENT, private config setup and recovery steps; `document_alignment.md`.
4. Updated `progress.md` with phase status, exact commands/evidence, risk decisions, blockers and next action. Report changes, not promises. Do not commit/push/deploy without authorization; do not overwrite school data or Word.
