# Master Implementation Prompt — Moment Lab Classroom V2.0

Use the following prompt with an AI coding agent (Codex / VS Code / Antigravity / Cursor) opened at the root of the existing `coolnut-academy/MomentLab-Classroom` repository. Place the three specification files in the repository root, or provide their exact paths. Do not overwrite any existing old blueprint without retaining a backup/versioned copy. The agent should read the attached files, not infer their content from the prompt alone.

---

You are the lead full-stack engineer and QA owner for **Moment Lab Classroom V2.0**, an upgrade of the existing Google Apps Script classroom web application in this workspace (`coolnut-academy/MomentLab-Classroom`). Your task is to implement the complete V2 requirements in the existing codebase, not merely propose a plan or create a mock UI.

## Mandatory first steps

1. Read `blueprint.md`, `implement_plan.md` and `progress.md` **in full**. The V2 requirements in these files take precedence over older workflow documents, old UI labels and assumptions. Preserve existing physics/educational intent and legacy data. If the files are in a subdirectory, locate and read the actual V2 versions.
2. Audit the actual repository (`git status`, HEAD, branch, file tree, source files, build scripts, README, DEPLOYMENT, tests and private-file availability). Reference remote baseline `cdf3c3da91e28036b4b68d9faeab9f11ff9d1670`, but trust verified local source for the implementation. Do not reset or discard user changes. Record the audit and blockers in `progress.md` before modifying code.
3. Identify reusable code and missing components. Establish safe mocked test configuration; inspect ignored private source only locally if present, never print or commit secrets or real student information. If private files are missing, implement and test with synthetic fixtures, mark production build as blocked and document what the owner must supply. Do not invent answer keys for the old private quiz or fake successful deployment.
4. Execute `implement_plan.md` phase by phase. Implement working backend and frontend, persistence, error handling, actual tests, and integration. Update `progress.md` after each meaningful change or test. Keep moving on safe work without asking for confirmation of routine implementation details. For proposed/configurable defaults use blueprint values and clearly record assumptions; escalate only real blockers, ambiguous scoring requiring teacher approval, unsafe operations, and live-data/deployment permissions.

## Critical scope

- Retain HTML/CSS/Vanilla JS, Google Apps Script, Sheets and Drive. Reuse working UI/teacher login/server clock/receipt logic. Do not introduce Firebase, Supabase, Next.js, external paid services or a new repository.
- Thai-first student workflow: choose classroom, then exactly 3 primary buttons: **Precheck + Predict**, **งานกลุ่ม**, **Postcheck + Exit Ticket**. Student identity uses 5-digit student ID verified against server roster/room/active round. Display details editable without changing stable identity/master roster. Teacher opens phase gates; no early quiz/review access.
- First activity is one 4-item quiz: Q1–3 precheck, Q4 shared locked Predict (daily/session seed, teacher preview/override before opening). Submit all together, no answer reveal. Teacher dashboard aggregate and private per-student view; projector only aggregate, pinned shared Q4 diagram, teacher-controlled step-by-step theoretical calculation and simulation for comparison with real experiment. Keep answer keys server-only.
- A group: representative confirms members by ID, uploads 2 readable worksheet images, assigned peer rating 1–3 stars + comment matching paper rubric; prevent duplicates, self review and cross-room access; feedback and actual revision preserved. B is paper individual practice with peer consultation, not online and not independent assessment. End activity is online Postcheck + Exit Ticket, individual, paired items 1–3, extra application and reflection; no immediate score required; oral closing after submissions.
- Google Sheets school database: V2 roster/settings/sessions/audit, separate response/group/review tabs per round; default cap 10, preserve archived/legacy. No clean/delete of real data. Filter by selected room/session; use stable student ID, idempotency, lock and durable receipts. Restrict uploads/exports in Drive, no public student data or link-sharing. Use Script Properties/private config for sensitive configuration.
- Do not create or alter the teacher's Word documents 01–03. After code/testing create `document_alignment.md` as the contract for later document updates. Use correct Thai physics term โมเมนต์ของแรง throughout visible UI.

## Quality and verification requirements

- Implement deterministic question generation and independent physics test oracle, including all allowed roster numbers and Predict seeds. Validate all answer options, units, moment direction and accessible diagrams. Preserve raw answers, version and parameters. Treat proposed question bank and rubric as teacher-review pending, not as a settled official grading system.
- Implement all relevant acceptance tests in `implement_plan.md`. Run unit, integration and browser tests; test concurrent submissions and uploads, session archive/limit, room isolation, phase/deadline, duplicate retries, privacy, pairing and exports. Use only synthetic data for local tests. Verify mobile 320/390 and desktop/projector 1440 layouts with real rendering screenshots, not just code inspection.
- Keep `progress.md` accurate: command/exit code, environment, actual result, test evidence path, failed cases and next actions. Do not mark unexecuted tests PASS; distinguish mocked, staging and real classroom performance. Fix regressions before proceeding. Document limitations if staging or pilot cannot be executed in this environment.
- Verify build scripts and private production bundle. Never include answer key, teacher password, tokens, student roster/answers, actual sheet/folder IDs or live image data in public source, test snapshots or logs. Check git diff and build output. Keep legacy data and backup/rollback path intact.

## Boundaries

You may edit the local project and run non-destructive local tests. **Do not deploy to school production, push/force-push remotely, change file sharing, overwrite/delete school data, migrate live records or change Google access policy without explicit approval.** Do not run load tests against production; only use an explicitly authorized staging environment. Do not use any real student information as test data. Do not overwrite existing user changes. If live config/credentials or roster are absent, document the blocker and use local fixtures.

## Completion response

Return a concise summary in Thai: phases completed, changed files, commands/tests actually run with PASS/FAIL/BLOCKED, remaining issues, security and data-handling checks, exact local run/build steps, and the manual staging/production steps still requiring approval. Do not claim all work complete unless acceptance gates actually pass. Continue implementation within the current coding-agent task; if context/window limits interrupt work, persist the exact next step in progress.md, so another agent can resume safely.

Start now with Phase 0, then implement the remaining phases. Do not stop at a new planning document when safe implementation is possible.
