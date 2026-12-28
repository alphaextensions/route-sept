# Route Sept Thin Slice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A learner signs in, takes the 12-question listening test in exam mode, and sees the saved result on a second device at a private address.

**Architecture:** One Next.js app. Pure exam functions in `lib/exam`; a server-only attempt service in `lib/attempts` that owns every read and write of a running test; thin API routes over it. Supabase provides sign-in and Postgres.

**Tech Stack:** Node 24, Next.js 16 (App Router), React 19, TypeScript strict, Tailwind 4, Zod 4, `@supabase/ssr`, `@supabase/supabase-js`, Vitest, Playwright, axe-core, Supabase CLI (local stack in Docker).

**Spec:** [developer brief](https://claude.ai/artifact/MVX7WaCPUcpyRJqxpVAYXc) and [development plan](../../DEVELOPMENT_PLAN.md). Where they differ, the development plan's "Fix these" table wins.

## Global Constraints

- Name is always "Route Sept", never "Route 7". Say "preparation for TCF Canada".
- Every page carries: "Independent. Not affiliated with France Éducation international or the Government of Canada. Not immigration advice."
- Every score is labelled an estimate. Never promise a score.
- `answer`, `why`, `script`, `level`, `option_order` and `correct` never reach the browser during an exam. The one exception is `script` for a recording that failed to play.
- The browser sends and receives option **positions** (0–3 as displayed), never original option indexes.
- The Supabase service key exists only on the server; modules using it import `server-only`.
- Fonts self-hosted: Schibsted Grotesk (headings), Atkinson Hyperlegible Next (text, 17 px). Colours from the brief's table, light and dark.
- WCAG 2.2 AA; touch targets at least 44 px; French text has `lang="fr"`.
- No learner text in logs.

## Review Focus

1. **Reload in mid-question:** the same question returns, a played recording stays played, the clock keeps running. (Task 6)
2. **Double tap or retried request:** starting or finishing twice gives one attempt and one result. (Task 5)
3. **Connection drops during the last question:** the answer is kept and counted once the connection returns, even just after the deadline. (Tasks 5, 6)
4. **Sign-in link opened in another browser or after expiry:** a clear message and a new-link button, not an error page. (Task 4)
5. **A recording that won't load:** the transcript appears and the test continues. (Task 6)

## Files

```
content/tcf-canada.json, content/schema.ts     exam content and its check
public/audio/*.mp3                             placeholder recordings
lib/content.ts                                 loads and indexes content (server-only)
lib/exam/{types,score,deal,sets}.ts            pure exam rules
lib/supabase/{browser,server,admin}.ts         three clients
lib/attempts/{types,service}.ts                running and finished attempts
app/api/attempts/...                           thin routes
app/(auth)/sign-in, app/auth/callback          sign-in
app/practice/listening, app/progress           pages
components/test-runner/*                       exam screen
supabase/migrations, supabase/tests            database
e2e/*.spec.ts                                  browser tests
```

---

### Task 1: Project, content and automated checks

**Files:** Create the Next.js project, `.nvmrc`, `.env.example`, `.github/workflows/ci.yml`, `lib/content.ts`, `scripts/check-content.ts`. Copy `content/` and `prototype/audio/` from the starter zip (`public/audio/`), and keep `prototype/`, `ai/` and `tests/` under `reference/`. Test: `lib/content.test.ts`.

**Interfaces — Produces:** `content: ExamContent`; `getItem(paper: 'L' | 'R', id: string): Item | undefined`.

- [ ] **Step 1:** Run `git init -b main`, add the remote `https://github.com/alphaextensions/route-sept.git`, set `.nvmrc` to `24`, and create the app in place with TypeScript, Tailwind, ESLint and the App Router. Move `docs/` aside first if the generator refuses a non-empty folder. The remote has no commits: `main` starts with the scaffold, and later tasks go on branches.
- [ ] **Step 2:** Save the brief's text as `docs/brief.md` so the spec travels with the code.
- [ ] **Step 3: Write the failing tests**

```ts
const counts = { A1: 4, A2: 6, B1: 9, B2: 10, C1: 6, C2: 4 };
test.each(['listening', 'reading'] as const)('%s has a full 39-question spread', (p) => {
  expect(content[p]).toHaveLength(39);
  expect(countBy(content[p], 'level')).toEqual(counts);
});
test('ids are unique', () => {
  const ids = [...content.listening, ...content.reading].map((q) => q.id);
  expect(new Set(ids).size).toBe(78);
});
test('every recording exists', () => {
  for (const q of content.listening) expect(existsSync(`public/${q.audio}`)).toBe(true);
});
```

- [ ] **Step 4:** Run `npx vitest run lib/content.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 5:** Implement `lib/content.ts`: parse the JSON through `examContent` at import; index items by id. Make `scripts/check-content.ts` do the same and exit 1 with the Zod path on failure. Set `"build": "npm run content:check && next build"`.
- [ ] **Step 6:** Run the tests. Expected: PASS.
- [ ] **Step 7:** Add CI with parallel jobs `types`, `lint`, `unit`, `build`; commit and push. Expected: all four green.

### Task 2: Exam rules

**Files:** Create `lib/exam/types.ts`, `score.ts`, `deal.ts`, `sets.ts`, with a test beside each.

**Interfaces — Produces:**

```ts
type Paper = 'L' | 'R'; type Skill = Paper | 'W' | 'S';
type Level = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
type SetKind = 'full' | 'short';
type Marked = { level: Level; correct: boolean };
nclcFor(skill: Skill, score: number): number          // 3 (below NCLC 4) to 10
pointsFor(marked: Marked[]): number                   // 0 to 699
estimateShort(marked: Marked[]): number               // 3 to 10
deal(ids: string[], random?: () => number): Record<string, number[]>
itemIds(paper: Paper, kind: SetKind): string[]
durationSeconds(paper: Paper, kind: SetKind): number
```

- [ ] **Step 1: Write the failing tests**

```ts
test.each([
  ['L', 330, 3], ['L', 331, 4], ['L', 457, 6], ['L', 458, 7], ['L', 549, 10],
  ['R', 452, 6], ['R', 453, 7], ['W', 9, 6], ['W', 10, 7], ['S', 16, 10],
] as const)('%s %i is NCLC %i', (s, score, n) => expect(nclcFor(s, score)).toBe(n));

test('a perfect full test is 699', () => expect(pointsFor(allCorrect('L', 'full'))).toBe(699));
test('everything up to B2 is 411', () => expect(pointsFor(correctUpTo('R', 'B2'))).toBe(411));
test('a perfect short test is NCLC 10, an empty one 3', () => {
  expect(estimateShort(allCorrect('L', 'short'))).toBe(10);
  expect(estimateShort(allWrong('L', 'short'))).toBe(3);
});
test('right answers are balanced and never three in a row', () => {
  for (let run = 0; run < 200; run++) {
    const ids = itemIds('L', 'full'), order = deal(ids);
    const at = ids.map((id) => order[id].indexOf(0));
    for (const n of [0, 1, 2, 3]) expect(at.filter((x) => x === n).length).toBeLessThanOrEqual(10);
    expect(at.some((x, i) => i > 1 && x === at[i - 1] && x === at[i - 2])).toBe(false);
    for (const id of ids) expect([...order[id]].sort()).toEqual([0, 1, 2, 3]);
  }
});
test('durations', () => {
  expect(durationSeconds('L', 'full')).toBe(2100);
  expect(durationSeconds('R', 'full')).toBe(3600);
  expect(durationSeconds('L', 'short')).toBe(648);
  expect(durationSeconds('R', 'short')).toBe(1104);
});
```

- [ ] **Step 2:** Run `npx vitest run lib/exam`. Expected: FAIL.
- [ ] **Step 3:** Implement. Points and NCLC minimums come from the content file, not constants. A short set is ids 1 to 12. `estimateShort` adds 1–6 per correct A1–C2 answer, then takes the first match of `[38,10] [33,9] [28,8] [22,7] [17,6] [13,5] [11,4]`, else 3. Port `deal` from `reference/prototype/app.js:33`, but **reshuffle until valid** (the prototype gives up after 200 tries).
- [ ] **Step 4:** Run the tests. Expected: PASS. Commit.

### Task 3: Database and access rules

**Files:** Create `supabase/config.toml`, `supabase/migrations/0001_initial.sql` (timestamped name), `supabase/tests/access.sql`. Modify `ci.yml`.

**Interfaces — Produces:** the brief's tables, plus `attempts.set_id text not null default '1'`, `attempts.heard text[] not null default '{}'`, `attempts.current_index int not null default 0`.

- [ ] **Step 1:** Port `database/test.sql` to run in the local Supabase database inside a transaction that rolls back. Drop its role, `auth` schema and `auth.uid()` setup, which Supabase provides; set the user with `request.jwt.claims`.
- [ ] **Step 2: Add the failing leak tests**, acting as the attempt's owner:

```sql
-- attempt 1 is running, attempt 2 is finished; both belong to the current user
assert (select count(*) from attempts where id = :running) = 0, 'running attempt hidden from its owner';
assert (select count(*) from responses where attempt_id = :running) = 0, 'running answers hidden from their owner';
assert (select count(*) from attempts where id = :finished) = 1, 'finished attempt visible';
assert (select count(*) from responses where attempt_id = :finished) = 1, 'finished answers visible';
```

- [ ] **Step 3:** Run against the original schema. Expected: FAIL on "running attempt hidden from its owner".
- [ ] **Step 4:** Write the migration from `database/schema.sql` with the three new columns, and add `finished_at is not null` to both `own_read` policies (for responses, inside the `exists` on attempts).
- [ ] **Step 5:** Run `npx supabase db reset`, then the tests. Expected: all pass. Add a parallel `database` CI job. Commit.

### Task 4: Sign-in

**Files:** Create `lib/supabase/{browser,server,admin}.ts`, `proxy.ts` (session refresh), `app/(auth)/sign-in/page.tsx`, `app/auth/callback/route.ts`, `lib/auth.ts`, `e2e/helpers/sign-in.ts`. Test: `e2e/sign-in.spec.ts`.

**Interfaces — Produces:** `requireUser(): Promise<{ id: string; email: string }>` (redirects to `/sign-in?next=…`); `apiUser(): Promise<{ id: string } | null>`; test helper `signIn(page, email)`, which reads the link from the local mail inbox.

- [ ] **Step 1: Write failing browser tests:** `signs in by email link and lands on next`; `a used or expired link shows "This link has expired" and a "Send a new link" button`; `next=https://evil.example is ignored and lands on /progress`; `a signed-out visit to /progress redirects to /sign-in`.
- [ ] **Step 2:** Run `npx playwright test e2e/sign-in.spec.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Verify with a token hash in the email link (`verifyOtp`), so a link opened in a different browser still works. Accept `next` only when it starts with a single `/`. Check users with `auth.getUser()` or verified claims on the server, never `getSession()` alone. `admin.ts` imports `server-only`.
- [ ] **Step 4:** Run the tests. Expected: PASS. Commit.

### Task 5: Attempt service and API

**Files:** Create `lib/attempts/types.ts`, `lib/attempts/service.ts`, and routes `app/api/attempts/route.ts`, `app/api/attempts/[id]/route.ts`, `.../answers/route.ts`, `.../heard/route.ts`, `.../finish/route.ts`. Test: `lib/attempts/service.test.ts` (against local Supabase).

**Interfaces — Consumes:** Tasks 2–4. **Produces:**

```ts
type AttemptQuestion = { id: string; audio: string; question: string; options: string[]; heard: boolean; position: number | null; rev: number };
type AttemptView = { status: 'running'; id: string; paper: Paper; setKind: SetKind; deadlineAt: string; serverNow: string; currentIndex: number; questions: AttemptQuestion[] };
type AnswerInput = { itemId: string; position: 0 | 1 | 2 | 3 | null; answeredAt: string; rev: number };
type AttemptResult = { status: 'finished'; id: string; paper: Paper; setKind: SetKind; finishedAt: string; correct: number; total: number; points: number | null; nclc: number;
  review: { id: string; question: string; options: string[]; chosen: number | null; right: number; why: string; script: string }[] };

startAttempt(userId, { id: string, paper: 'L', setKind: 'short' }): Promise<AttemptView>
getAttempt(userId, id): Promise<AttemptView | AttemptResult | null>
saveAnswers(userId, id, answers: AnswerInput[], currentIndex: number): Promise<void>
markHeard(userId, id, itemId, failed: boolean): Promise<{ script?: string }>
finishAttempt(userId, id, answers: AnswerInput[]): Promise<AttemptResult>
listResults(userId): Promise<Omit<AttemptResult, 'review'>[]>
```

| Route | Calls | Errors |
|---|---|---|
| `POST /api/attempts` | `startAttempt` | 400 bad body, 401 signed out |
| `GET /api/attempts/[id]` | `getAttempt` | 404 missing **or another user's** |
| `PUT .../answers` | `saveAnswers` | 409 already finished |
| `POST .../heard` | `markHeard` | 409 already finished |
| `POST .../finish` | `finishAttempt` | 404 as above |

- [ ] **Step 1: Write the failing tests**

```ts
test('a running attempt never contains answer data', async () => {
  const json = JSON.stringify(await startAttempt(a, input));
  for (const key of ['answer', 'why', 'script', 'level', 'optionOrder', 'correct']) expect(json).not.toContain(`"${key}"`);
});
test('starting twice with one id returns the same attempt', async () => {
  const one = await startAttempt(a, input), two = await startAttempt(a, input);
  expect(two.questions).toEqual(one.questions); expect(two.deadlineAt).toBe(one.deadlineAt);
});
test('finishing twice returns the first result', async () => {
  const one = await finishAttempt(a, id, right), two = await finishAttempt(a, id, wrong);
  expect(two).toEqual(one);
});
test('another user gets nothing', async () => {
  expect(await getAttempt(b, id)).toBeNull();
  await expect(startAttempt(b, input)).rejects.toThrow('NOT_FOUND'); // id belongs to a
});
```

Also: `an answer made before the deadline but received 5 minutes after it counts`; `an answer made after the deadline is ignored`; `an answer received more than 24 hours after the deadline is ignored`; `answeredAt in the future is treated as the time received`; `blank questions are stored with a null choice and marked wrong`; `an item outside the attempt is rejected`; `script is returned only when failed is true`; `all right gives 12 of 12, points null, NCLC 10`.

- [ ] **Step 2:** Run `npx vitest run lib/attempts`. Expected: FAIL.
- [ ] **Step 3:** Implement with the admin client, filtering by `user_id` in every query. Insert with "on conflict do nothing", then re-read. Finishing locks the row in one database function, so two requests can't both score. Within a question the highest `rev` wins, so ordering never depends on device clocks; `answeredAt` is used only for the deadline. An expired attempt is not closed by reading it; only `finish` closes it.
- [ ] **Step 4:** Run the tests. Expected: PASS. Add the thin routes with Zod-checked bodies, plus route tests for 400, 401, 404 and 409. Commit.

### Task 6: Listening test screen

**Files:** Create `app/practice/listening/page.tsx`, `components/test-runner/{TestRunner,AudioPlayer,Clock,OptionList}.tsx`, `components/test-runner/answer-queue.ts`, `app/globals.css` tokens, `app/layout.tsx` (fonts, disclaimer). Test: `answer-queue.test.ts`, `e2e/listening.spec.ts`.

**Interfaces — Consumes:** `AttemptView`, `AnswerInput` and Task 5 routes. **Produces:** `createAnswerQueue(attemptId, storage, send)` with `push(answer)`, `flush(): Promise<boolean>` and `pending(): AnswerInput[]`.

- [ ] **Step 1: Write failing queue tests:** `keeps an answer when send fails and resends it on flush`; `keeps only the latest answer per question`; `survives being recreated from the same storage`; `clears after a successful send`.
- [ ] **Step 2: Write failing browser tests**, on 390×844 and 1280×900:
  - `question and options are absent until the recording ends`
  - `a played recording cannot be replayed`
  - `reload on question 5 returns to question 5, still played, with less time left`
  - `a blocked recording shows the transcript and the question`
  - `going offline on question 12, answering, then reconnecting keeps the answer in the result`
  - `the clock reaching zero ends the test with "Time is up"` (Playwright clock)
  - `no answer data appears in any response before finish` (checks every `/api` response body)
  - `no accessibility violations in light and dark mode`
- [ ] **Step 3:** Run both. Expected: FAIL.
- [ ] **Step 4:** Implement. Copy the behaviour and wording of `question()` in `reference/prototype/app.js:145`. The full set of question texts arrives at the start, so a lost connection doesn't stop the test; the screen hides each until its recording ends. The clock uses `deadlineAt - serverNow` measured at load, so a wrong device clock doesn't matter. Keep the attempt id in the browser before calling start, so a retry is harmless.
- [ ] **Step 5:** Run the tests. Expected: PASS. Commit.

### Task 7: Saved result, second device and private address

**Files:** Create `app/progress/page.tsx`, `app/results/[id]/page.tsx`, `app/robots.ts`. Test: `e2e/second-device.spec.ts`. Modify `README.md`.

**Interfaces — Consumes:** `getAttempt`, `listResults`, `requireUser`.

- [ ] **Step 1: Write failing browser tests:** `a result finished in one browser appears in /progress in a second browser signed in with the same email`; `a different learner opening that result address gets a 404`; `the result says "estimate" and lists all 12 questions with the options in the order shown`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement both pages. Show "*n* of 12", "Roughly NCLC *x*" and "Twelve questions give only a hint". Disallow all crawling for now.
- [ ] **Step 4:** Run the full suite. Expected: PASS. Commit.
- [ ] **Step 5: Owner actions:** create the test Supabase project in Canada (Central), a paid Vercel project linked to the repository with deployment protection on, and an email sender. Put keys in Vercel's settings, never in the repository.
- [ ] **Step 6:** Apply the migration to the test project, deploy, then repeat the second-device check by hand on a real phone and a laptop. Record the outcome and revised release estimates in `docs/DEVELOPMENT_PLAN.md`.

## Left for the next plan

Reading, full tests, practice mode, mistakes list and signed-out access belong to milestones 1.1 and 1.2. Approval of French content and replacement voices are needed before launch, not for this private slice.
