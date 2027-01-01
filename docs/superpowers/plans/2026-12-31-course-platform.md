# Course Platform Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** A premium course of 48 lessons with a lesson player, daily page, review, account, pricing and an admin dashboard.

**Architecture:** Course content is JSON in `content/course`, bundled into one generated file imported by a server-only loader. Progress, review cards, access requests and staff live in Postgres behind row-level security; only the server writes. Pages are server components that decide access before any lesson content is rendered; the lesson player is a client component that marks practice in the browser and saves progress through small API routes.

**Tech Stack:** Next.js 16.5, React 19, TypeScript, Tailwind 4, Zod 4, Supabase (local in Docker), Vitest, Playwright. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-31-course-platform-design.md`

## Global Constraints

- Read `AGENTS.md` and the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code.
- Premium lesson content (steps, answers, model answers, phrases) reaches only learners with access: never in a page, response, prefetch or client bundle for anyone else.
- Staff pages and actions check `staff` on the server every time and answer 404 to others. Every staff write is recorded in `admin_audit`.
- One learner never reads or changes another's rows. The browser's Supabase roles get `SELECT` on their own rows at most; the server writes with the service key and always filters by user.
- Never promise a score. Writing and speaking are "Not scored". No streaks or pressure. The disclaimer stays on every page.
- WCAG 2.2 AA, touch targets at least 44 px, light and dark, 390 px wide, reduced motion respected, French marked `lang="fr"`.
- Never log learner text, emails, tokens or keys.
- Follow the existing visual language in `app/globals.css` (panel, note, btn, skill colours; maple red only for NCLC 7 and warnings).
- Commands are prefixed with `. ~/.nvm/nvm.sh; nvm use 24 >/dev/null;`. Never use `--remote`, `--linked`, `db push`, `db reset` or `config push`. New migrations are applied locally with `npx supabase migration up`.

## Review Focus

1. A learner without premium opens a premium lesson by address, by API, or through a prefetch: nothing of it arrives.
2. A lesson is left half done, the connection drops, another device opens it: it resumes at the right step and no answer is lost.
3. A lesson file changes after a learner started it (steps added or removed): the player still opens and progress stays sensible.
4. A device has no French voice: listening steps still work, with the text and a note.
5. A staff member is removed from `staff` while a dashboard page is open: the next action is refused.

---

### Task 1: Course content, loader and bundle

**Files:**
- Exists (written with this plan, adopt and test): `content/course/schema.ts`, `content/course/course.json`, `content/course/GUIDE.md`, `scripts/check-course.ts`
- Create: `scripts/build-course.ts`, `content/course/bundle.json` (generated, committed), `lib/course/content.ts`, `lib/course/content.test.ts`, `content/course/schema.test.ts`, `lib/course/answers.ts`, `lib/course/answers.test.ts`
- Modify: `package.json` (`course:check`, `course:build`, and both in `build`), `.github/workflows/ci.yml` if content checks are listed there

**Interfaces:**
- Produces, in `lib/course/content.ts` (server-only):
  - `course: { title: string; modules: Module[] }` where `Module = { id; title; summary; skill; level; free; lessons: LessonInfo[] }` and `LessonInfo = { id; kind: "lesson" | "checkpoint"; title; goal; moduleId; written: boolean; minutes: number | null; markedSteps: number }`. Each module's lessons end with its checkpoint (`title: "Checkpoint"`, goal built from the module title).
  - `getLesson(id: string): (LessonInfo & { steps: Step[]; phrases: { fr: string; en: string }[] }) | undefined`, undefined when unknown or not written.
  - `lessonOrder: string[]`, every lesson id in course order.
- Produces, in `lib/course/answers.ts` (browser-safe, pure):
  - `checkTyped(given: string, accepted: string[]): "right" | "accents" | "wrong"`. Ignores case, leading and trailing spaces, repeated spaces, final punctuation, and treats `'` and `’` alike. `"accents"` when it matches only after removing accents.
  - `checkDictation(given: string, text: string): { right: boolean; words: { word: string; ok: boolean }[] }`, comparing word by word with the same leniency, punctuation ignored.
  - `shuffled<T>(items: T[], seed: string): T[]`, the same order for the same seed, and never the original order when there are 3 or more different items.

- [ ] **Step 1: Tests first.** Schema: one valid lesson of every step type passes; duplicate step id, a gap with two `___`, a checkpoint with an explain step, a lesson with 5 marked steps each fail with a readable message. Answers: `checkTyped(" Suis. ", ["suis"])` is right; `"etais"` against `["étais"]` is accents; `"l’ai"` equals `"l'ai"`; dictation marks the one wrong word; `shuffled` is stable per seed. Loader: an unwritten lesson has `written: false` and `getLesson` gives undefined; `lessonOrder` has 60 ids starting `m01-l1` and ending `m12-check`.
- [ ] **Step 2:** Run `npx vitest run --project unit content/course lib/course`. Expected: FAIL.
- [ ] **Step 3: Implement.** `scripts/build-course.ts` validates like `check-course.ts` and writes `bundle.json` as `{ course, lessons: { [id]: LessonFile } }` with sorted keys, so the output is stable. `--check` exits 1 when the committed bundle differs. `npm run build` runs `content:check`, `course:check` and `course:build -- --check` before `next build`. The loader imports `bundle.json` statically and parses it once.
- [ ] **Step 4:** Run the unit tests, `npm run -s course:check`, `npm run -s course:build`, types and lint. Expected: PASS.
- [ ] **Step 5:** Commit: `Add the course format, its checks and loader`.

### Task 2: Database, access and services

**Files:**
- Create: `supabase/migrations/20261231100000_course.sql`, `lib/course/access.ts`, `lib/course/progress.ts`, `lib/course/review.ts` (pure schedule), `lib/course/cards.ts` (service), `lib/course/plan.ts` (pure), `lib/admin/staff.ts`, tests beside each, `scripts/staff.ts`
- Modify: `supabase/tests/access.sql`, `lib/attempts/test-session.ts` (helpers `givePremium(userId)`, `makeStaff(userId)` for tests), `package.json` (`staff`)

**Interfaces:**
- Tables (all with row-level security; browser roles: `authenticated` may `SELECT` own rows of `lesson_progress`, `lesson_work`, `review_cards`, `access_requests`; nothing on `staff`, `admin_audit`, `problem_reports`):
  - `staff (user_id uuid pk → auth.users on delete cascade, added_at timestamptz default now())`
  - `lesson_progress (user_id, lesson_id text, step int not null default 0, answers jsonb not null default '{}', first_right int, marked int, done_at timestamptz, started_at, updated_at, pk (user_id, lesson_id))`. `answers` maps step id to `{ right: boolean, tries: int }`.
  - `lesson_work (user_id, lesson_id, step_id text, body text check (char_length(body) <= 9000), rev int not null default 0, updated_at, pk (user_id, lesson_id, step_id))`
  - `review_cards (user_id, card_id text, fr text, en text, due date not null, stage int not null default 0, updated_at, pk (user_id, card_id))`
  - `access_requests (user_id pk, note text check (char_length(note) <= 500), created_at, handled_at, handled_by uuid)`
  - `admin_audit (id bigint identity pk, staff_id uuid not null, action text not null, target_user uuid, detail jsonb not null default '{}', at timestamptz default now())`
  - `problem_reports (id bigint identity pk, user_id uuid → auth.users on delete cascade, lesson_id text, step_id text, note text check (char_length(note) <= 500), created_at, resolved_at)`
  - `profiles` gains `daily_minutes smallint check (daily_minutes in (15, 30, 45, 60))`. `test_date` already exists.
  - All foreign keys to `auth.users` cascade on delete, with an index wherever a delete would otherwise scan.
- `lib/course/access.ts`: `hasPremium(userId): Promise<boolean>`; `premiumUntil(userId): Promise<Date | null>`; `canOpen(userId, lessonId): Promise<"ok" | "premium" | "missing">` (free module: ok for any signed-in learner).
- `lib/course/progress.ts`: `getProgress(userId): Promise<Map<string, Progress>>`; `saveStep(userId, lessonId, input: { step: number; answers: Record<string, { right: boolean; tries: number }>; done: boolean }): Promise<Progress>`. Saving merges answers (an existing `right: true` on first try is never lowered), keeps the highest `step`, and on `done` sets `done_at` once, computes `first_right` and `marked` from the lesson, and adds the lesson's phrases as review cards due tomorrow. Refuses a lesson the learner can't open (`AttemptError` codes as elsewhere). `saveWork(userId, lessonId, stepId, body, rev)` and `getWork(...)`, highest revision wins.
- `lib/course/review.ts`: `nextStage(stage: number, remembered: boolean): { stage: number; days: number }` with days 1, 3, 7, 16, 35 for stages 0 to 4, staying at 35; not remembered returns stage 0, 1 day.
- `lib/course/cards.ts`: `dueCards(userId, today: string, limit = 20)`, `answerCard(userId, cardId, remembered, today)`, `countDue(userId, today)`.
- `lib/course/plan.ts`: `today(input: { lessonOrder: string[]; done: Set<string>; open: (id) => boolean; dueCards: number; testDate: string | null; dailyMinutes: number | null; now: string }): { next: string | null; reviews: number; pace: "none" | "ahead" | "on-track" | "tight" | "past"; lessonsLeft: number; daysLeft: number | null; perWeek: number | null }`. `tight` when the lessons left need more than 5 a week.
- `lib/admin/staff.ts`: `isStaff(userId): Promise<boolean>`; `requireStaff(): Promise<{ id; email }>` (calls `notFound()` otherwise); `audit(staffId, action, targetUser, detail)`.
- `scripts/staff.ts`: `npm run staff -- add|remove <email>` against the local database only (it refuses when the URL isn't local).

- [ ] **Step 1: Tests first.** Access SQL: another learner and a signed-out visitor read nothing from each table; a learner can't insert, update or delete any; deleting a user leaves no rows. Service tests against the local database: premium is true only for an unexpired, unrevoked `course` entitlement; `canOpen` for free, premium and unknown lessons; `saveStep` merges, never lowers, sets `done_at` once and adds cards once; a second device's older step number doesn't move progress back; `saveWork` keeps the highest revision; `answerCard` moves the due date by the schedule; `isStaff`. Pure tests for `nextStage` and `today` (no date, date passed, tight pace, nothing left).
- [ ] **Step 2:** Run `npm run -s db:test` and `npm run -s test:db`. Expected: FAIL.
- [ ] **Step 3: Implement,** then `npx supabase migration up`.
- [ ] **Step 4:** Run both database commands, unit tests, types and lint. Expected: PASS.
- [ ] **Step 5:** Commit: `Add course progress, review, access and staff to the database`.

### Task 3: The course page and the lesson player

**Files:**
- Create: `app/learn/page.tsx`, `app/learn/[lesson]/page.tsx`, `app/api/course/[lesson]/progress/route.ts`, `app/api/course/[lesson]/work/route.ts`, `app/api/course/[lesson]/report/route.ts`, `components/course/` (`CourseMap.tsx`, `LessonPlayer.tsx`, one component per step type, `speak-text.ts` for speech synthesis, `lesson-session.ts` for state and saving, tests), `e2e/learn.spec.ts`, `e2e/helpers/course.ts`

**Interfaces:**
- Consumes: Task 1's loader and `answers.ts`; Task 2's `canOpen`, `getProgress`, `saveStep`, `saveWork`; the initial test's `writingTips`, `Tips`, recorder and `ConfirmDialog`.
- Produces: `e2e/helpers/course.ts` with `finishLesson(page, lessonId)` and `premiumLearner(page)`.

- [ ] **Step 1: Failing browser tests:** the course page lists 12 modules with progress and one "Continue"; a learner without premium opens a free lesson, but a premium lesson shows the upgrade page and no lesson text in any response (search the bodies for a sentence of that lesson, and prove the search finds it for a premium learner); each step type can be answered right and wrong, shows its explanation, and can be tried again; a lesson resumes at its step after a reload and on a second device; answers given offline are saved when the connection returns; finishing shows the score and the next lesson, and the course page shows it done; a checkpoint under 70% names lessons to revisit; "Report a problem" stores a report; no French voice: the text is shown with a note; keyboard only; accessibility at 390 and 1280 px.
- [ ] **Step 2:** Run `npx playwright test e2e/learn.spec.ts --reporter=line`. Expected: FAIL.
- [ ] **Step 3: Implement.** The page checks `canOpen` before reading the lesson. The player shows one step at a time with a progress bar, "Check", then the explanation and "Continue"; a wrong answer can be retried; `order` and `match` work by tap and by keyboard, without drag only. Typed answers that differ only by accents say so and show the right spelling. Saving follows `lesson-session.ts`: store on the device first, send, retry with backoff, show "Saved" or "Not saved yet".
- [ ] **Step 4:** Run the unit tests, `e2e/learn.spec.ts`, `e2e/start.spec.ts`, types and lint. Expected: PASS.
- [ ] **Step 5:** Look at the course page and every step type at 390 and 1280 px, light and dark.
- [ ] **Step 6:** Commit: `Add the course page and the lesson player`.

### Task 4: Today, review and account

**Files:**
- Create: `app/today/page.tsx`, `app/review/page.tsx`, `app/account/page.tsx`, `app/account/actions.ts`, `app/api/review/[card]/route.ts`, `app/api/account/export/route.ts`, `components/course/ReviewDeck.tsx`, `lib/account/service.ts` with tests, `e2e/today.spec.ts`, `e2e/account.spec.ts`
- Modify: the header and footer navigation (signed in: Today, Course, Progress, Account), `app/progress/page.tsx` (course progress above test results)

- [ ] **Step 1: Failing tests:** `/today` shows reviews due, the next lesson and the pace sentence for each pace; with no initial test it offers the test first; `/review` shows the French, reveals the English, and "Again" or "I knew it" moves the card by the schedule, also by keyboard; the account page saves an exam date and daily minutes, rejects a past date kindly, shows access and its end date; the export downloads every row of that learner and nothing of another's; deleting the account asks to type the email, removes every row and signs out; accessibility on all three pages.
- [ ] **Step 2:** Run the two specs. Expected: FAIL.
- [ ] **Step 3: Implement.** Deletion uses the auth admin API on the server after confirming the typed email, and relies on the cascades tested in Task 2.
- [ ] **Step 4:** Run unit, database and these browser tests, types and lint. Expected: PASS.
- [ ] **Step 5:** Commit: `Add the daily page, review and account`.

### Task 5: Pricing, access requests and the way in

**Files:**
- Create: `app/pricing/page.tsx`, `app/pricing/actions.ts`, `components/course/Upgrade.tsx`, `e2e/pricing.spec.ts`
- Modify: `app/page.tsx` and landing components (the course is described truthfully, with a link to `/pricing` and `/learn`), `app/start/page.tsx` result (next step leads into the course), `docs/DEVELOPMENT_PLAN.md`, `README.md`

- [ ] **Step 1: Failing tests:** `/pricing` renders signed out and says what is free and what premium adds, with no price promise beyond the plan's "$199 for 12 months" (superseded: the page names no price, see the design and `lib/course/price.ts`) and "Payments are not open yet"; a signed-in learner sends one access request with an optional note, sees that it was received, and can't send a second; a premium learner sees their access instead; the landing page links to the course; accessibility.
- [ ] **Step 2 to 4:** as above.
- [ ] **Step 5:** Commit: `Add pricing, access requests and the way into the course`.

### Task 6: The admin dashboard

**Files:**
- Create: `app/admin/layout.tsx`, `app/admin/page.tsx`, `app/admin/learners/page.tsx`, `app/admin/learners/[id]/page.tsx`, `app/admin/requests/page.tsx`, `app/admin/content/page.tsx`, `app/admin/content/[lesson]/page.tsx`, `app/admin/reports/page.tsx`, `app/admin/actions.ts`, `lib/admin/service.ts` with tests, `e2e/admin.spec.ts`

- [ ] **Step 1: Failing tests:** a learner and a signed-out visitor get "not found" on every admin page and action; staff see totals (learners, active in 7 days, premium, initial tests finished, lessons finished, requests waiting, reports open); the learners list searches by email and pages; a learner's page shows results, course progress and access; staff give premium for 12 months, end it, and both appear in the audit list with the staff member's email; a request can be granted or declined; the content page lists every lesson with its step counts, whether it is written, and a preview that shows the answers; a problem report can be resolved; a removed staff member's next action is refused; accessibility.
- [ ] **Step 2 to 4:** as above.
- [ ] **Step 5:** Commit: `Add the admin dashboard`.

### Task 7: Whole journey, polish and documents

- [ ] A browser test of the whole journey: sign in, initial test result, course, a free lesson, request access, staff grant it, a premium lesson, review the next day (clock moved), account export.
- [ ] Run everything: types, lint, unit together; the two database commands; the whole browser suite alone.
- [ ] Look at every new page at 390 and 1280 px, light and dark.
- [ ] README: how to make someone staff, how to give access, how to add a lesson.
- [ ] Commit: `Test the whole course journey`.

## Content (in parallel with Tasks 1 to 6)

Twelve writers, one module each, follow `content/course/GUIDE.md` and write five files each into `content/course/lessons/`. They change no other file and commit nothing. Each module is then checked by a second agent for wrong French, wrong keys, ambiguous questions and level, and corrected. The controller rebuilds `bundle.json` and commits.

## Improvement rounds

After Task 7: a learner's-eye critique of the whole platform in the browser (three agents: a B1 learner on a phone, a course designer, an accessibility and security reviewer), one fix wave per round, repeated while a round still finds important problems.
