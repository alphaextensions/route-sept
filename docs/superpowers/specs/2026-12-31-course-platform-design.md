# Course platform: design

31 December 2026. Asked for by the owner: a full course for premium learners, an admin dashboard, and a complete platform around them, built without check-ins and improved in rounds.

## What we are building

A learner takes the initial test, then follows a structured course to NCLC 7: 12 modules, 48 lessons and 12 checkpoints, each lesson teaching one ability with explanation, marked practice and an exam-form task. Around it: a daily page that says what to do next, spaced review of phrases, an account page, a pricing page, and an admin dashboard where staff see learners, give premium access and watch the content.

## Goals

- A learner always knows the next thing to do, and why.
- Every lesson teaches a method, practises it at least six times with instant, explained marking, and ends in the exam's form.
- Work is never lost: progress and writing are saved as the learner goes, and resume on any device.
- Staff can run the product without a developer: find a learner, give or end access, answer requests, see what content exists.
- Everything said to the learner is true. Nothing promises a score.

## Not in this build

- **Payments.** Stripe needs the owner's account and keys. Premium is given by staff from the dashboard; `/pricing` takes access requests. The `entitlements` table already has the Stripe field for later.
- **AI marking, speech-to-text, recorded voices.** Writing and speaking stay "not scored", with automatic tips, checklists and model answers. Lesson audio is read by the device's own French voice.
- **A teacher's check.** The French is written and cross-checked by AI. The dashboard records which lessons a person has checked; none are, yet. The site never claims teacher-reviewed content.

## Anti-goals

- Pressure: no streaks, no guilt, no countdown that shames.
- Premium content reaching someone without access, in a page, a response or a prefetch.
- An admin action without a record of who did it.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Free and premium | Signed-in learners get module 1, the initial test and the listening test. Premium (`entitlements.product = 'course'`, not expired, not revoked) opens the rest | A real taste of the method before paying |
| Who is staff | A `staff` table, read only by the server. Staff pages answer "not found" to everyone else | No role in a cookie or a profile a learner could edit |
| Lesson marking | Practice answers go to the browser with the lesson and are marked there | Instant feedback, works offline; it is practice, not an exam. Only learners with access receive the lesson at all |
| Progress | The server keeps, per lesson: state, current step, answers given, score. The browser sends after each step and retries; a copy on the device covers a lost connection | Resume anywhere, lose nothing |
| A lesson is done | When every step is passed through. Marked steps count towards a score shown as "9 of 11 first time"; a wrong answer is explained and tried again, never blocking | Mastery by repetition, no dead ends |
| A checkpoint is passed | At 70% first time. Below that it lists the lessons to revisit and can be retaken | Honest signal, cheap to retry |
| Order | Modules open in order of the outline, but nothing is locked: a premium learner can open any lesson | Adults choose; the daily page recommends |
| Review | Each finished lesson adds its phrases as cards. Seen again after 1, 3, 7, 16 and 35 days; "again" restarts at 1 | Simple, proven spacing |
| Daily page | `/today`: reviews due, the next lesson, and pace against the exam date, in kind words. Chosen by plain rules | Explainable, testable |
| Listening in lessons | The browser's speech synthesis with a French voice; if the device has none, the text is shown with a note | No licensed recordings yet, nothing to distribute |
| Writing in lessons | Saved text, the initial test's automatic tips, the lesson's checklist, then the model answer | Reuses tested code |
| Speaking in lessons | The initial test's recorder: recorded on the device only, time and pauses shown, then ideas and a sample answer | Same privacy promise |
| Content storage | JSON files in `content/course`, checked in the build, bundled into one generated file that the server imports | Works on Vercel without reading files at run time |
| Account | Exam date and daily minutes; download my data; delete my account | Needed for the plan, and owed to learners |

## Approaches considered

1. **Lessons in the database with an editor in the dashboard.** Flexible, but needs an editor, versioning and review screens before the first lesson exists. Rejected for now.
2. **Lessons as files, dashboard read-only (chosen).** Content is reviewed like code, checked in the build, and the dashboard shows and tracks it.
3. **Marking on the server for every step.** Hides answers, but adds a round trip to every tap and breaks offline practice, for no gain: the content is practice.

## Pages

| Page | Who | What |
|---|---|---|
| `/learn` | Signed in | The course: modules, lessons, progress, "Continue" |
| `/learn/[lesson]` | Free module: signed in. Others: premium | The lesson player |
| `/today` | Signed in | What to do today |
| `/review` | Signed in | Phrase cards that are due |
| `/account` | Signed in | Exam date, daily minutes, access, export, delete |
| `/pricing` | Everyone | What premium includes; request access |
| `/admin` and below | Staff | Overview, learners, one learner, requests, content |

## Risks

- **Wrong French or a wrong answer key.** Every lesson is cross-checked by a second agent; learners get a "Report a problem" link on each step that staff see. A teacher's check is still needed before selling.
- **Device voices differ.** Tested where a French voice exists; the text fallback covers the rest.
- **Scale of content.** Written module by module in parallel, each checked by the build's content check.
