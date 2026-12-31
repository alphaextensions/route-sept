# Four-Skill Initial Test Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A signed-in learner takes one free test of listening, reading, writing and speaking at `/start`, and gets a rough level for the first two and automatic tips for the last two.

**Architecture:** A `checks` row ties one initial test together and holds two attempt ids chosen by the server, so any device resumes the same parts. Listening and reading are normal attempts of set kind `level` in today's test engine. Writing and speaking are new screens; writing tips are plain functions on the saved text, and speaking is measured in the browser, which sends only numbers.

**Tech Stack:** Next.js 16.5.3, React 19, TypeScript, Tailwind 4, Zod 4, Supabase Postgres, Vitest, Playwright, axe-core. No new dependencies.

**Spec:** [Initial test across four skills](../specs/2026-12-30-four-skill-initial-test-design.md)

## Global Constraints

- Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code (AGENTS.md).
- Questions: listening `l16 l21 l22 l26 l27 l32` (324 s); reading `r16 r20 r21 r26 r27 r32` (552 s); writing `A1`; speaking `i3` (45 s) then `t1` (90 s, 30 s to prepare).
- Before a part is finished, no response or page holds its answers, explanations, transcript, model answer, or ideas for and against. `mustCover` is never sent. The existing exception stays: the transcript of a recording that failed to play.
- A recording never leaves the browser and is never stored. Only whole seconds and pause counts are sent.
- Writing and speaking say "Not scored" and never show a level, a dial, or a colour that looks like one. Tips sit under "Tips, not a score". With none: "Nothing to flag in these checks".
- Bands: 0–2 right "Below NCLC 5"; 3–4 "About NCLC 5 to 6"; 5–6 "About NCLC 7 or above", labelled rough. Never promise a score.
- WCAG 2.2 AA, touch targets at least 44 px, French text has `lang="fr"`, light and dark mode, works at 390 px wide.
- Never log learner text. The service key stays in modules that import `server-only`.
- Every migration grants `service_role` what it needs. Apply it online only with the owner's yes, and before the code is deployed.
- `/practice/listening` keeps working exactly as now.

## Review Focus

1. **The test open in two tabs or on two devices:** starting, finishing or submitting twice gives one test and one answer, and the second tab moves on instead of showing an error. (Tasks 2, 5)
2. **Connection lost while writing, then "Finish writing":** the text stays on the device and the page says so; trying again sends it. (Task 5)
3. **French typed without accents, with curly apostrophes, or with split accents from a Mac:** *a bientot* counts as a sign-off, *j’ai* and *j'ai* count the same. (Task 1)
4. **A recording that is silent, cut off, or stopped at once:** "We couldn't measure this one", never "0 seconds" or an error. (Tasks 1, 6)
5. **Leaving the speaking page while it records:** the microphone is switched off. (Task 6)

## Files

```
lib/exam/types.ts, sets.ts                    set kind "level" and its questions
lib/exam/rough-level.ts                       bands and which skill comes next
lib/exam/words.ts                             word count, shared by counter and tips
lib/exam/writing-tips.ts                      five writing checks
lib/exam/speech.ts                            speaking time and long pauses from sound samples
supabase/migrations/20261231000000_checks.sql table, access rules, submit function
lib/checks/types.ts, service.ts               the initial test as a whole
app/api/checks/[id]/{draft,writing,speaking}/route.ts
app/start/page.tsx, actions.ts                overview, result, begin
app/start/[part]/page.tsx                     one part
components/test-runner/place.ts               where a running test lives, for its links and words
components/check/*                            screens of the initial test
```

---

### Task 1: The rules, as plain functions

**Files:**
- Modify: `lib/exam/types.ts`, `lib/exam/sets.ts`, `lib/exam/sets.test.ts`
- Create: `lib/exam/{rough-level,words,writing-tips,speech}.ts`, with a `.test.ts` beside each

**Interfaces — Produces:**

```ts
type SetKind = "full" | "short" | "level";
itemIds(paper, "level"); durationSeconds(paper, "level")

// rough-level.ts
type Band = "below-5" | "5-6" | "7-up";
roughBand(right: number): Band
bandText: Record<Band, string>
nextSkill(right: { L: number; R: number }): Paper        // the lower one; "L" when level

// words.ts
countWords(text: string): number

// writing-tips.ts
type WritingTip =
  | { kind: "length"; words: number; min: number; max: number }
  | { kind: "paragraphs" } | { kind: "linking" }
  | { kind: "repeated"; word: string; times: number }
  | { kind: "greeting" } | { kind: "sign-off" };
writingTips(text: string, task: { minWords: number; maxWords: number; message: boolean }): WritingTip[]

// speech.ts
type Speech = { seconds: number; pauses: number };
measureSpeech(samples: Float32Array, sampleRate: number): Speech | null   // null: can't be measured
```

- [ ] **Step 1: Write the failing tests**

```ts
// sets
expect(itemIds("L", "level")).toEqual(["l16", "l21", "l22", "l26", "l27", "l32"]);
expect(itemIds("R", "level")).toEqual(["r16", "r20", "r21", "r26", "r27", "r32"]);
expect([durationSeconds("L", "level"), durationSeconds("R", "level")]).toEqual([324, 552]);
test.each(["L", "R"] as const)("%s: one A2, two B1, two B2, one C1, none in the short test", …);
test("the landing page's sample is in no set but the full one", …);   // SAMPLE_ID

// rough-level
expect([0, 1, 2, 3, 4, 5, 6].map(roughBand)).toEqual(["below-5", "below-5", "below-5", "5-6", "5-6", "7-up", "7-up"]);
expect([nextSkill({ L: 3, R: 3 }), nextSkill({ L: 4, R: 2 }), nextSkill({ L: 1, R: 2 })]).toEqual(["L", "R", "L"]);

// words
expect(countWords("Je ne l'ai pas vu depuis avant-hier.")).toBe(7);
expect(countWords("Bonjour ! Ça va ? 19 h : oui")).toBe(6);
expect(countWords(" \n ")).toBe(0);
expect(countWords(modelAnswer)).toBe(93);

// writing-tips
const task = { minWords: 60, maxWords: 120, message: true };
test("the model answer gets no tips", () => expect(writingTips(modelAnswer, task)).toEqual([]));
test("an empty text gets only the length", () => expect(writingTips("", task)).toEqual([{ kind: "length", words: 0, min: 60, max: 120 }]));
test("60 and 120 words are inside, 59 and 121 are not", …);
test("a word used 5 times is named, 4 times is not", …);
test("small words are never named", …);                    // 6 times each: le, de, je, est, j', un
test("j’ai, j'ai, and split accents count as the same text", …);    // compare tips of text and text.normalize("NFD")
test.each(["Salut Nora,", "bonjour,", "Chère Lina", "Coucou !"])("%s is a greeting", …);
test.each(["À bientôt,\nSofia", "a bientot", "Je t’embrasse,\nLéo", "Bises", "Amitiés"])("%s is a sign-off", …);
test("a greeting word in the middle of the text is not a greeting", …);
test("only et, mais, ou and alors: linking tip; en plus, donc, parce qu'il, par contre: none", …);
test("no greeting or sign-off tip when the task is not a message", …);

// speech: build samples at 8 kHz from [seconds, loudness] pieces; loud pieces are a 200 Hz tone
expect(measure([[2, 0], [10, 0.3], [4, 0], [6, 0.3], [3, 0]])).toEqual({ seconds: 16, pauses: 1 });
expect(measure([[5, 0.3], [2.5, 0], [5, 0.3]])).toEqual({ seconds: 13, pauses: 0 });   // a short stop is speech
test("the same with steady background noise at a tenth of the voice", …);
test("the same with a quiet voice at 0.01 over silence", …);
test("silence, steady noise alone, a single 50 ms click and no samples give null", …);
```

- [ ] **Step 2:** Run `npx vitest run --project unit lib/exam`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement.** Decisions the tests don't fix:
  - A word is anything between spaces that holds a letter or digit, as the exam counts.
  - `writingTips` normalises to NFC and `’` to `'` first. Repeated words: lower case, split at apostrophes, letters and inner hyphens only, no numbers, at least 5 uses; the 3 most used at most. The small-word list covers articles, pronouns, prepositions, *et mais ou donc que qui ne pas plus très*, and common forms of *être, avoir, aller, faire*.
  - Greeting, sign-off and linking words are looked for without accents or capitals, as whole words. A greeting must start the first line; a sign-off must be in the last 12 words. *parce qu'* and *parce que* both count. All lists sit at the top of the file, for the teacher's check.
  - An empty text returns the length tip only. Tips come in the order of the design's table.
  - `measureSpeech`: loudness (RMS) of each 50 ms frame; `floor` is the 10th percentile, at least 0.0005; `peak` is the 98th. Null when `peak < 2.5 × floor`. A frame is speech above `sqrt(floor × peak)`; runs shorter than 100 ms don't count, and with none left the result is null. A gap over 3 s between the first and last speech is a long pause. `seconds` is the span without long pauses, rounded, at least 1. Adjust these constants only if a test needs it, and say so in the report.
- [ ] **Step 4:** Run the tests again, then `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** Commit: `Add the rules of the four-skill test`.

### Task 2: Database and the check service

**Files:**
- Create: `supabase/migrations/20261231000000_checks.sql`, `lib/checks/types.ts`, `lib/checks/service.ts`, `lib/checks/service.test.ts`
- Modify: `supabase/tests/access.sql`, `lib/attempts/service.ts`, `lib/attempts/types.ts`, `lib/attempts/service.test.ts`, `lib/content.ts`, `vitest.config.mts` (add the new test to `needsDatabase`)

**Interfaces**
- Consumes: Task 1.
- Produces:

```ts
// lib/content.ts
getWritingTask(id: string); getInterview(id: string); getOpinion(id: string)   // undefined when absent

// lib/checks/types.ts
type Part = "listening" | "reading" | "writing" | "speaking";
type SpeakingInput = { skipped: true } | { skipped: false; i3: Speech | null; t1: Speech | null };
type Check = {
  id: string; startedAt: string; finishedAt: string | null;
  /** The next part to do; null when finished. */
  current: Part | null;
  /** Whether the current part's clock has started. */
  running: boolean;
  listening: { attemptId: string; right: number | null };     // null until finished
  reading: { attemptId: string; right: number | null };
  writing: { text: string } | null;                           // the submitted text
  speaking: SpeakingInput | null;
};

// lib/checks/service.ts — every function takes the user id first and filters by it
beginCheck(userId, now?): Promise<Check>                      // the open one, or a new one
latestCheck(userId): Promise<Check | null>                    // the open one, else the last finished
latestFinishedCheck(userId): Promise<Check | null>
getDraft(userId, checkId): Promise<string>                    // "" when none
saveDraft(userId, checkId, body: string): Promise<void>
submitWriting(userId, checkId, body: string, now?): Promise<void>
finishSpeaking(userId, checkId, input: SpeakingInput, now?): Promise<void>

// lib/attempts/types.ts
AttemptQuestion & AttemptResult["review"][number] gain `text: string | null`   // reading only
AttemptResult["nclc"]: number | null                                           // null for "level"
startAttempt(userId, { id, paper: "L", setKind: "short" } | { id, paper: "L" | "R", setKind: "level" }, now?)
```

- [ ] **Step 1: Write the failing database checks** in `access.sql`: the owner sees exactly their own `checks` row and can't insert, update or delete one; another learner and a signed-out visitor see none; browser roles can't call `submit_check_writing`; deleting the account deletes the row; the expected grant list gains `checks:SELECT` after `attempts:SELECT`.
- [ ] **Step 2: Write the failing service tests**

```ts
test("beginning twice, even at the same moment, gives one open test", async () => {
  const [one, two] = await Promise.all([beginCheck(a), beginCheck(a)]);
  expect(two.id).toBe(one.id);
});
test("a new test is at listening, with nothing running", …);
test("the parts open in order: reading can't start before listening is finished", …);        // INVALID
test("a level attempt can only have the id its learner's open test gave it", …);              // NOT_FOUND
test("the same attempt continues on a second device", …);   // startAttempt twice with one id: same questions and deadline
test("a level attempt has 6 questions, no NCLC, and its reading texts, but no answer data", …);
test("submitting twice is ALREADY_FINISHED and keeps the first text", async () => { … expect((await latestCheck(a))!.writing).toEqual({ text: "un" }); });
test("a draft is kept, and gone once the text is submitted or a new test begins", …);
test("a draft can't be saved, nor speaking finished, before its part or after it", …);
test("speaking finishes the test, skipped or not, and a second call is ALREADY_FINISHED and changes nothing", …);
test("another learner's test is NOT_FOUND for every function", …);
test("level attempts are in neither listResults nor settleUnfinished", …);
```

- [ ] **Step 3:** Run `npm run -s db:test` and `npm run -s test:db`. Expected: FAIL, no table `checks`.
- [ ] **Step 4: Write the migration**

```sql
create table public.checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Chosen here, before the attempts exist, so that every device starts and resumes the same ones.
  listening_id uuid not null unique default gen_random_uuid(),
  reading_id uuid not null unique default gen_random_uuid(),
  submission_id uuid references public.submissions (id) on delete set null,
  speaking_skipped boolean,                  -- null until speaking is finished
  speaking jsonb,                            -- {"i3": {"seconds": 32, "pauses": 1}, "t1": null}; null: not measured
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create unique index checks_one_open on public.checks (user_id) where finished_at is null;
create index checks_user on public.checks (user_id, started_at desc);
```

  Then row level security, the usual `own_read` policy, `revoke all … from anon, authenticated`, `grant select … to authenticated`, `grant all … to service_role`. One function, granted to `service_role` only: `submit_check_writing(p_user uuid, p_check uuid, p_task text, p_body text, p_words int, p_now timestamptz) returns text`. It locks the check's row, inserts the submission (`paper` `'W'`), sets `submission_id`, deletes the draft, and returns `ok`, `finished` when already submitted, or `missing`.
- [ ] **Step 5: Implement the service.**
  - One helper works out `current` and `running` from the two attempts, the submission and `speaking_skipped`; every write checks it. A write for a part already done throws `ALREADY_FINISHED`, for a later part `INVALID`, reusing `AttemptError` and `ServerFault`.
  - `beginCheck` inserts and, on the unique index's `23505`, reads the open row. A new test also deletes the learner's draft of `A1`.
  - `finishSpeaking` is one update guarded by `speaking_skipped is null`; it sets `finished_at`.
  - `startAttempt` with `level` looks up the learner's open test by `listening_id` or `reading_id` and checks the order. `finishAttempt` passes a null `p_nclc` for `level`. Pages that show a short test's `nclc` keep their behaviour.
  - Expiry needs nothing new: opening the part loads the attempt, and the running-test screen finishes it with the saved answers.
- [ ] **Step 6:** Run `npx supabase migration up`, then Step 3's commands and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 7:** Commit: `Store the four-skill test`.

### Task 3: Reading in the test engine, and tests that live elsewhere

**Files:**
- Create: `components/test-runner/place.ts`
- Modify: `components/test-runner/{QuestionScreen,RunningTest,FinishScreen,Notice}.tsx`, `attempt-session.ts`, `attempt-session.test.ts`, `api.ts`, `api.test.ts`; `app/api/attempts/route.ts`, `app/api/attempts/routes.test.ts`; `components/results/QuestionReview.tsx`; `app/results/[id]/page.tsx`

**Interfaces**
- Consumes: Task 2's types.
- Produces:

```ts
// place.ts: a React context, whose default is today's listening test
type Place = { home: string; stillRunning: string; lastButton: string; done: string; after: (id: string, timeUp: boolean) => string };
export const PlaceContext: React.Context<Place>;
// api.ts
createRequest(userId: string)                                  // the shared fetch, with full paths such as "/api/attempts/x"
createAttemptApi(userId).start(id: string, test?: { paper: Paper; setKind: SetKind })   // default: short listening
```

- [ ] **Step 1: Write the failing tests:** in `attempt-session.test.ts`, `a reading question can be answered at once, and nothing is sent as heard`, `reading only moves forward, like listening`; in `routes.test.ts`, bodies `L/level` and `R/level` are accepted, `R/short`, `R/full` and `L/full` get 400; in `api.test.ts`, `start` sends the given paper and set kind.
- [ ] **Step 2:** Run `npx vitest run --project unit components app`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - For paper `R`, the session treats every question as open, and downloads and plays nothing. `QuestionScreen` shows the text (`lang="fr"`, line breaks kept) above the question, and focuses the heading. The progress bar uses `var(--reading)`.
  - Replace the hard-coded `/practice/listening`, "Your listening test is still running", "See my result", "Working out your result…" and the result address with the context's values.
  - `QuestionReview` shows the reading text under "Read it again", with the quoted words marked, instead of the player.
  - `/results/[id]` for a `level` attempt: "*n* of 6", the band, "Six questions give only a rough idea of your level.", every question explained, and a link back to `/start`. No dial, no repeat button, no "Work on this next". Still running: redirect to `/start`.
- [ ] **Step 4:** Run the unit tests, `npx tsc --noEmit`, and `npx playwright test e2e/listening.spec.ts e2e/second-device.spec.ts --reporter=line`. Expected: PASS, with those two spec files unchanged.
- [ ] **Step 5:** Commit: `Let the test engine run reading questions`.

### Task 4: `/start`, with listening and reading

**Files:**
- Create: `app/start/page.tsx`, `app/start/actions.ts`, `app/start/[part]/page.tsx`, `components/check/{Overview,LevelPart}.tsx`, `e2e/helpers/check.ts`, `e2e/start.spec.ts`

**Interfaces**
- Consumes: Tasks 1–3.
- Produces: `begin()` server action (begins or resumes, then goes to `/start`); `partPath(part: Part): string`; test helpers `startCheck(page)`, `finishLevelByApi(page, paper: "L" | "R", right: number)` and `goToPart(page, part)`, which finishes the earlier parts through the API.

- [ ] **Step 1: Write the failing browser tests:** `the page lists four parts in order, with their times, and one button`; `a later part's address goes back to /start, and a finished listening or reading part's goes to its result` (finished writing and speaking show their feedback, from Tasks 5 and 6); `reading shows its text and question together, with no player`; `finishing listening leads to reading, and the finished part says done`; `a reload in the middle of reading keeps the answer and the clock`; `listening started on one device goes on at the same question on another`; `a clock that ran out while away ends the part with the saved answers and opens the next` (`shiftBack`); `no answer data appears in any response or page before a part is finished` (the existing key check over every `/api` body, plus each question's `why` over the page's HTML); accessibility on the overview and a reading question.
- [ ] **Step 2:** Run `npx playwright test e2e/start.spec.ts --reporter=line`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Overview: heading "Initial test", "Four parts, about 25 minutes. Stop after any part and carry on later, on any device.", each part with its time and "To do", "In progress" or "Done". Button: "Start with listening", "Go on to reading", and so on; "Carry on with listening" when running.
  - `LevelPart` loads the attempt by the id the server gave it. Missing: a ready card with the rules and a start button. Running: `RunningTest` inside `PlaceContext`. Finished: `router.replace("/start")` and a refresh. Failures use the same notices and retries as `TestRunner`; move shared pieces out of `TestRunner` rather than copying them.
  - The clock starts only with the part's own button.
- [ ] **Step 4:** Run the same command. Expected: PASS. Run `npx tsc --noEmit` and `npx eslint app components lib e2e`. Expected: clean.
- [ ] **Step 5:** Commit: `Open the initial test with listening and reading`.

### Task 5: Writing

**Files:**
- Create: `app/api/checks/[id]/draft/route.ts` (PUT), `app/api/checks/[id]/writing/route.ts` (POST), `app/api/checks/routes.test.ts`, `components/check/{api,draft}.ts`, `components/check/draft.test.ts`, `components/check/{WritingPart,WritingFeedback,Tips}.tsx`, `e2e/start-writing.spec.ts`
- Modify: `app/start/[part]/page.tsx`

**Interfaces**
- Consumes: `saveDraft`, `submitWriting`, `getDraft`, `writingTips`, `countWords`, `createRequest`, `learnerStorage`, `createRetrier`.
- Produces:

```ts
createCheckApi(userId): { saveDraft(id, body): Promise<void>; submitWriting(id, body): Promise<void>; finishSpeaking(id, input: SpeakingInput): Promise<void> }
createDraft({ checkId, saved, storage, api }): { text(): string; change(text: string): void; submit(): Promise<void>; … }
<Tips tips={ReactNode[]} />        // heading "Tips, not a score", or "Nothing to flag in these checks"
```

- [ ] **Step 1: Write the failing unit tests.** Routes: 204 on success, 400 over 9,000 characters or without a body, 401 signed out, 403 for another account, 404 for another learner's test, 409 when done; nothing of the text is logged. Draft: `text not yet sent wins over the server's after a reload`; `text the server has gives way to the server's newer one`; `typing sends once, a second after the last key`; `a failed submit keeps the text on the device, and the next one sends it`; `submit counts as done when another tab submitted first`.
- [ ] **Step 2: Write the failing browser tests:** `the word counter follows the text`; `a reload keeps the text, online and offline`; `text typed on one device is there on another`; `finishing offline says the text is safe, and works once back online`; `the model answer is in no response or page before "Finish writing"`; `a short single block shows the length, paragraph, linking and sign-off tips, and the model answer`; `the model answer itself gets "Nothing to flag in these checks"`; `the text can't be changed afterwards`; accessibility before and after.
- [ ] **Step 3:** Run `npx vitest run --project unit components/check app/api/checks` and `npx playwright test e2e/start-writing.spec.ts --reporter=line`. Expected: FAIL.
- [ ] **Step 4: Implement.**
  - The task's prompt and text have `lang="fr"`, and the text box has the browser's spelling help off, because the exam has none.
  - An 8-minute clock starts at the first key. At zero it says "8 minutes are up. Take the time you need to finish." and never ends the part.
  - "Finish writing" asks once more only when the text is empty.
  - After it, the server renders the locked text, the tips worded as in the design's table, "They look at the shape of your text, not the quality of your French.", the model answer, and "Go on to speaking". `mustCover` is not passed to any client component.
- [ ] **Step 5:** Run Step 3's commands, `npx tsc --noEmit` and the linter. Expected: PASS.
- [ ] **Step 6:** Commit: `Add the writing part`.

### Task 6: Speaking

**Files:**
- Create: `app/api/checks/[id]/speaking/route.ts` (POST), `components/check/{recorder,SpeakingPart,SpeakingFeedback}.ts(x)`, `components/check/recorder.test.ts`, `e2e/start-speaking.spec.ts`
- Modify: `app/api/checks/routes.test.ts`, `app/start/[part]/page.tsx`

**Interfaces**
- Consumes: `measureSpeech`, `finishSpeaking`, `createCheckApi`, `Tips`.
- Produces: `createRecorder(maxSeconds: number)`: `start(): Promise<"recording" | "no-microphone">`, `stop(): Promise<{ url: string; speech: Speech | null }>`, `release(): void`.

- [ ] **Step 1: Write the failing unit tests.** Route: accepts `{ skipped: true }` and measured or null answers; 400 for seconds over the question's limit, more than 30 pauses, or any other key. Recorder, with stand-ins for `MediaRecorder` and `getUserMedia`: stops by itself at the limit; a refusal or a missing microphone gives `no-microphone`; sound that can't be decoded and an empty recording give `speech: null` and still allow going on; `release` stops every track and frees the address, also while permission is still being asked.
- [ ] **Step 2: Write the failing browser tests**, with Chromium's `--use-fake-device-for-media-stream` and `--use-fake-ui-for-media-stream`: `record, play back, record again, go on to the second question`; `the second question gives 30 seconds to prepare, which can be cut short`; `no recording is sent` (every request during the part: no audio or multipart body, and the final one is exactly the numbers); `ideas for and against are in no response or page before the end`; `the feedback shows speaking time for each question, and is the same on another device`; `leaving the page switches the microphone off`; and without the microphone: `refusing it lets the learner answer aloud and finish`, `"Skip speaking" is always there and gives "Skipped"`; accessibility in each state.
- [ ] **Step 3:** Run `npx vitest run --project unit components/check app/api/checks` and `npx playwright test e2e/start-speaking.spec.ts --reporter=line`. Expected: FAIL.
- [ ] **Step 4: Implement.**
  - The page says first: "Your recording stays on this device and is gone when you close the page. We save only how long you spoke and how many long pauses you made."
  - The microphone is asked for when the learner presses "Record", never earlier. Decode with `AudioContext.decodeAudioData`, average the channels, then `measureSpeech`. Cap the seconds at the question's limit before sending, because a recording can run a moment over.
  - A reload starts speaking again from the first question.
  - Feedback: "You spoke for about 32 of 45 seconds." and "About 3 pauses longer than 3 seconds.", or "We couldn't measure this one.", or, without a microphone, "There is no feedback without a recording." Then the ideas for and against, and "See my result".
- [ ] **Step 5:** Run Step 3's commands, `npx tsc --noEmit` and the linter. Expected: PASS.
- [ ] **Step 6:** Commit: `Add the speaking part`.

### Task 7: The result, and the way in

**Files:**
- Create: `components/check/CheckResult.tsx`, `e2e/start-result.spec.ts`
- Modify: `app/start/page.tsx`, `app/progress/page.tsx`, `app/page.tsx`, `app/layout.tsx`, `components/Disclaimer.tsx`, `components/landing/Journey.tsx`, `e2e/landing.spec.ts`, `e2e/second-device.spec.ts`, `docs/DEVELOPMENT_PLAN.md`, `README.md`

- [ ] **Step 1: Write the failing browser tests:** `a finished test shows four rows: two bands, two "Not scored" with tips` (3 right in listening, 5 in reading); `a skipped speaking part says "Skipped"`; `the lower skill is the next step, and equal results offer the 12-question listening test`; `each explanation opens from the result`; `taking it again warns that the questions are the same, starts at listening, and keeps the first result`; `/progress shows the latest finished initial test above the listening results, not in them`; `another learner sees nothing of it`; accessibility on the result and on `/progress`. Update the landing tests to `/start`.
- [ ] **Step 2:** Run `npx playwright test e2e/start-result.spec.ts e2e/landing.spec.ts e2e/second-device.spec.ts --reporter=line`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `/start` shows the result when the latest test is finished: bands labelled "rough", "NCLC 7" as the goal, links to `/results/[id]`, `/start/writing` and `/start/speaking`, then the next step and "Take it again" with the warning. If reading is lower, the next step is its explanations, since there is no reading practice yet.
  - Landing: main button and last button "Take the initial test" to `/start`; "Free, four skills, about 25 minutes."; last heading "Four skills, one place to start"; the lines that say the other three papers are being built, the questions "How exact…" and "What does it cost?", and the first step of the journey now describe the initial test truthfully, including that writing and speaking are not scored. Header "Take the test" and an added footer link go to `/start`.
  - `/progress` without results offers the initial test first and the listening test second.
  - `DEVELOPMENT_PLAN.md`: this replaces the quick check in 1.3; the adaptive version and AI marking stay planned. README: the microphone in the real-device check, on iPhone and Android, with background noise and a quiet voice.
- [ ] **Step 4: Run everything**, in two groups at the same time where they don't share a port: types, lint, unit; then `db:test` and `test:db`; then `npx playwright test --reporter=line` alone. Expected: all pass.
- [ ] **Step 5:** Look at every new screen at 390 px and 1280 px, light and dark, in the preview.
- [ ] **Step 6:** Commit: `Show the four-skill result and lead to the test`.

## Going live

In this order, each only with the owner's yes: push the branch and open a pull request; apply the migration online (`supabase db push --remote --dry-run`, then `--yes`) and check its grants; the owner merges; check `/start` on the live site. The migration only adds a table and a function, so today's site keeps working in between.

Before learners are invited: record on a real iPhone and a real Android phone, and have a French teacher check the questions, the model answer and the word lists.

## Decided in this plan

- Reading moves forward only, like listening today. The question grid comes with milestone 1.1.
- Older initial tests stay in the database, but only the latest finished one is shown.
- Starting a part again on a second device shares one attempt, and the highest revision of each answer wins, as now. For writing, the last text saved wins.
