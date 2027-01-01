# Route Sept development plan

28 December 2026 · Source: [developer brief](https://claude.ai/artifact/MVX7WaCPUcpyRJqxpVAYXc), [live prototype](https://claude.ai/artifact/4z4aA5YTAKkzGPtJCX9pkZ), `route-sept-starter.zip` · Repository: `alphaextensions/route-sept` (private, empty)

Route Sept takes French learners from intermediate level to NCLC 7 on TCF Canada by their test date. This plan turns the prototype into a product with accounts, payments and AI feedback, in the brief's three gated releases. The order differs from the brief in one way, agreed on 28 December: the level test comes first and drives everything after it. The full check and a simple "Today" page move into release 2. The free quick check agreed that day for release 1 was replaced on 31 December by an initial test across four skills, with an adaptive version of it to follow.

The first piece is specified task by task in [the thin-slice plan](superpowers/plans/2026-12-28-thin-slice.md); each later milestone gets its own detailed plan when it starts.

## Fix these before building on the starter files

Found by reading the starter files and running `database/schema.sql` in a throwaway Postgres 17. Its own checks pass.

| # | Problem | Resolution in this plan |
|---|---|---|
| 1 | **The database leaks exam answers.** A signed-in learner can read `responses.correct` and `attempts.option_order` during an exam. Option 0 is always right, so either one gives the answer away. Confirmed by query. | Learners can read attempts and responses only once finished. Running attempts go through our server, which exchanges displayed positions (A–D), never original option numbers. |
| 2 | **Signed-out practice has nowhere to live.** The brief opens tests to everyone and scores on the server, but `attempts.user_id` is required. | Create a Supabase anonymous user when a visitor starts a test. Adding an email keeps the same id. If that email already has an account, a server step moves the attempts across. Anonymous users never get AI feedback. |
| 3 | **`/admin/content` conflicts with content in the repository.** A deployed site can't write to its own files. | Files stay the source and imports arrive as pull requests. The admin page previews items and records approval against a hash of each one, so any edit needs approval again. The live site serves approved items only. |
| 4 | **Tables are missing** for played recordings, test number, staff, recording consent and expiry, and returning an unused allowance. | Added in the milestone that needs each one. |
| 5 | **Offline answers against a server clock.** The brief wants both, but doesn't say what happens to answers sent late. | Accept an answer made before the deadline if it arrives within 24 hours and the test isn't finished. This trusts the browser's clock, which is fine for a self-study estimate. |
| 6 | **The AI cost estimate is probably low.** It assumes 700 output tokens, but [Sonnet 5.6 always thinks](https://platform.claude.com/docs/en/models/sonnet-5-6/overview) and thinking is billed as output. | Measure cost on real answers at several effort settings before fixing the price or free allowance. |

## Decisions

Work proceeds on these defaults, taken from the brief unless marked **new**.

| Decision | Default | Needed by |
|---|---|---|
| Exam | TCF Canada only, with an exam field everywhere | Now |
| Data location (**hard to change later**) | Supabase in Canada (Central); Vercel functions in the nearest region offered | Creating the Supabase projects |
| Sign-in (**new**) | Email link only; no passwords | Thin slice |
| Runtime (**new**) | Node 24. This machine has 20.18, too old for current Supabase and Vitest | Thin slice |
| Domain | `routesept.com` | Release 1 launch |
| Trademark | Search Canadian and US databases before paying for branding | Release 1 launch |
| Interface language (**new**) | English first; text kept in one place so French can follow | Release 1 |
| Price | $199 once for 12 months | Release 2 |
| Free and paid | Free: listening, reading, converter, one AI score. Paid: the rest | Release 2 |
| Email, errors, analytics (**new**) | Resend, Sentry, Plausible; no learner text or audio in any of them | Release 1 |
| Teacher review of one or two answers per buyer (**new**) | Cost it with the reviewer before promising it | Release 2 |
| Speech-to-text vendor | Compare two on 20 real recordings | Release 2 |

## Architecture

- **One Next.js 16 app on Vercel** serves public pages, signed-in pages and the API. The browser never calls Claude, Stripe or speech-to-text.
- **Supabase** holds sign-in, Postgres and private files. Access rules protect rows even if server code has a bug, and every server query also filters by user.
- **Exam rules are plain functions** in `lib/exam` with no database or framework, so scoring, shuffling and timing are cheap to test.
- **Exam content is versioned JSON**, checked in the build. `answer` and `why` leave the server only after a test, or after each practice question.
- **Two environments:** test and live, each with its own Supabase project and keys.

## How the course works

1. **Check.** A test estimates a level for each skill separately and finds the biggest gap.
2. **Plan.** The learner sees each skill against NCLC 7 and what to do today, starting with the weakest.
3. **Practise one ability at a time.** Each skill is split into small abilities, such as "give an opinion with two reasons". Every question and task is tagged with the abilities it uses.
4. **Get feedback and try again.** An ability counts as learned after success on two different days.
5. **Check again** every two weeks, and adjust the plan.

The audience stays B1 to NCLC 7. Someone below that gets an honest result and a waitlist, not a plan that can't work in time. A2 to B1 is the next course, then A1 and C1–C2; tagging by level and ability lets them fit without a rebuild.

## Release 1: Practice site and initial test

| Milestone | Builds | Done when |
|---|---|---|
| **1.0 Thin slice** | Project, automated checks, content check, scoring, database, sign-in, 12-question listening test, saved result | A result made on one device shows on a second, at a private address |
| **1.1 Full test engine** | Reading; 39-question tests; practice by level; mistakes list; explanations; question grid; blank warning; keyboard keys; offline answer queue; question sets that rotate, so a repeat brings new questions; one running attempt per paper; bottom navigation bar | The prototype's listening and reading checks pass against the new site |
| **1.2 Open access** | Anonymous users, moving attempts at sign-in, bot protection, rate limits, removal of stale anonymous users. Done early: passwords sent to Supabase's public API are never stored, so none can open an account | A visitor finishes a test, signs in and keeps it, with a new or existing email |
| **1.3 Initial test** | `/start`: listening, reading, writing and speaking in about 25 minutes, the same questions for everyone; a rough level for listening and reading, automatic tips and no score for writing and speaking ([design](superpowers/specs/2026-12-30-four-skill-initial-test-design.md)). It replaces the quick check planned here before. **Still planned:** the adaptive version, which gets harder or easier with each answer; ability tags on content; waitlist or pre-sale offer | A learner finishes all four parts, starting on one device and ending on another. For the adaptive version: simulated learners at each level land within one level of the truth at least 9 times in 10 |
| **1.4 Public pages** | `/`, `/score-converter`, `/exam-guide`, legal pages, compass, sitemap, disclaimer | Pages render without JavaScript; the converter matches the official table at every boundary |
| **1.5 Progress and account** | `/progress`, `/account`, data export, account deletion, optional sharing of real exam results | Deleting an account leaves no rows |
| **1.6 Content tools** | `/admin/content`, staff role, approval by item hash, audio generation script; finished attempts keep showing the content version they were taken with, needed before any content correction goes live | An edited item loses approval and can't go live |
| **1.7 Launch check** | Error monitor, analytics, slow-network and device tests, accessibility scan, backup restore test | The brief's "done when" list passes |

1.0 comes first and 1.1 follows. After that, 1.2, 1.4 and 1.6 can run side by side; 1.5 needs 1.2, and so does opening 1.3 to visitors who aren't signed in.

**Gate 1:** 10 learners finish a full test and lose no work. Also track how many people who finish the initial test join the waitlist or pre-sale, as the first sign that people will pay.

## Release 2: The paid course

| Milestone | Builds | Done when |
|---|---|---|
| **2.0 Scoring trial** | A script that runs the prompts over sample answers, recording score, tokens and cost by model and effort | Repeat scores are stable, correct French is not marked wrong, and real cost is known |
| **2.1 Writing** | Timed tasks, synced drafts, model answers, feedback, history, daily allowance | A failed call keeps the answer, returns the allowance and allows a retry |
| **2.2 Speaking** | Consent, recording on iPhone and Android, signed upload, transcript the learner can correct, playback, feedback, scripted role-play with a Claude option | Recordings are deleted after 30 days and with the account |
| **2.3 Payments** | `/pricing` (built on 31 December: it takes requests for access and shows the price once `lib/course/price.ts` has one), Stripe Checkout, signed notices, refunds, access dates | A repeated notice grants access once; a refund removes it |
| **2.4 Full check** | AI marking for writing and speaking, with about 35 more minutes of both after the initial test, resumable | It gives all four levels and names the weakest skill |
| **2.5 Today** | `/today`: a daily list of 10, 25 or 45 minutes chosen by simple rules from weakest skill, unlearned abilities and past mistakes; progress bars per skill | Two learners with different results get different days, and finishing a task changes the next one |
| **2.6 Safety** | Per-person limits, monthly spending cap and alert, instruction-injection tests | Hitting the cap stops AI calls and leaves practice working |

Start with 2.0, because its result can change the price and the model. 2.1 and 2.3 can then run side by side; 2.2 reuses the feedback path from 2.1; 2.4 needs both 2.1 and 2.2; 2.5 needs 2.4. Payments open to the public only when 2.5 works, so people buy a course and not just corrections.

**Gate 2:** AI is within 2 points of a certified TCF examiner on 8 answers in 10.

## Release 3: Smarter plan and mock exams

| Milestone | Builds | Done when |
|---|---|---|
| **3.1 Plan to the test date** | A weekly plan built back from the exam, spaced review adapted from Funlingo, re-checks every two weeks | The plan adjusts when the date changes, a week is missed or a re-check moves a level |
| **3.2 Mock exams** | `/mock/[id]`, four papers in one sitting, with a report | A mock survives a closed browser between papers |
| **3.3 Email** | Reminders with an off switch | No streak pressure; one click unsubscribes |
| **3.4 Teacher review** | A queue for a person to review one or two answers per buyer, if the cost works | A learner gets the review within the promised time |

Funlingo's `lib/path/review.ts` schedules vocabulary and can be adapted. Its `placement.ts` is tied to Funlingo's season structure, so copy the idea, not the code.

**Gate 3:** two mock exams approved by a French teacher.

## Work that is not code

These need people and lead time, so they, rather than code, may set the launch date.

| Work | Start | Blocks |
|---|---|---|
| Hire a TCF teacher; review the 78 existing questions, and the initial test's model answer and word lists | Now | Release 1 launch |
| Write the list of abilities per skill with the teacher, and tag the content | After the first review | Adaptive initial test |
| Write and review about 60 questions for the adaptive initial test (5 per level, for listening and reading), so it doesn't use up the full tests | During 1.1 | Adaptive initial test |
| Choose licensed voices; replace all 57 recordings | After the scripts are reviewed | Release 1 launch |
| Buy the domain; search the trademark | Now | Release 1 launch |
| Write and review about 222 more listening and reading questions (300 needed), 6 more writing prompts (15) and 2 more speaking tasks (20) | During release 1 | Release 3 |
| Recruit 10 learners | During 1.1 | Gate 1 |
| Lawyer reviews privacy, terms and refunds. Release 1 already publishes these pages and collects accounts, so ask for a short first review then | During release 1 | Release 2 |
| Collect 20 consented recordings with varied accents | During release 1 | Speaking |
| Book a certified examiner | Start of release 2 | Gate 2 |

The writing and speaking counts assume the brief's targets count individual tasks. Today there are 9 writing tasks (3 tests of 3) and 18 speaking tasks (6 interview, 2 role-play, 10 opinion). If "15 prompts" means 15 full tests, the gap is much larger.

## Schedule

The brief plans about 6, 4 and 5 weeks for one full-stack developer. Moving the level test and the Today page forward makes releases 1 and 2 longer and release 3 shorter. Re-estimate all three after milestone 1.0. If release 1 runs late, move the admin page's import screen first; approval can start as a command-line script.

## How every milestone is checked

- **Tests before code** for scoring, timing, access and payments. Browser tests cover each main path on phone and desktop sizes.
- **On every pull request:** types, lint, content check, unit tests, database access tests, browser tests and an accessibility scan in light and dark mode, run as parallel jobs.
- **Privacy test:** one learner tries to read another's data in every table and through every API route.
- **Before a release:** a mid-range Android phone, an iPhone and a laptop on a slow connection, then a fluent French speaker end to end.

## Main risks

| Risk | Response |
|---|---|
| AI scores disagree with examiners | Run 2.0 before building screens; show every score as an estimate; make no accuracy claims |
| Reviewed content arrives late | Hire the reviewer now; the site can launch only with approved items |
| Recording fails on some phones | Test real devices at the start of 2.2; keep typing as a fallback |
| AI spending runs away | Daily allowances, a monthly cap and token counts saved with every result |
| Estimated scores mislead learners | Label them as estimates and lead with the weakest skill, never an average |
