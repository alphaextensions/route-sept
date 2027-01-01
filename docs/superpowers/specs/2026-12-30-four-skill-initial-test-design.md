# Initial test across four skills

Status: approved on 31 December 2026.

## Why

The initial test covers only listening. TCF Canada has four papers and the weakest one decides the result, so a learner needs to try all four before knowing what to work on.

## Goals

- One free test with listening, reading, writing and speaking, in about 25 minutes.
- A rough level for listening and reading, and simple automatic feedback for writing and speaking.
- Stop after any part and carry on later, on any device.

## Not in this version

- AI or teacher marking, and any level for writing or speaking.
- A self-check, where learners tick off points themselves. Removed on 31 December.
- Spelling and grammar checks. They come next (see Later steps).
- The 12-question and 39-question reading tests, mock exams, a study plan, payments.
- Questions that get harder or easier with each answer. Everyone gets the same ones.

It has failed if a learner takes the feedback for a score, or thinks a rough level is a promise.

## What the learner does

The test lives at `/start`, after sign-in. The page lists the four parts, each with its time and state (to do, in progress, done), and one button for the next part. The order is fixed, and each clock starts only when its part starts.

| Part | Content | Time |
|---|---|---|
| Listening | 6 questions, each recording plays once: `l16`, `l21`, `l22`, `l26`, `l27`, `l32` | 5 min 24 s |
| Reading | 6 questions: `r16`, `r20`, `r21`, `r26`, `r27`, `r32` | 9 min 12 s |
| Writing | One message of 60 to 120 words: task `A1` | 8 min, shown but not enforced |
| Speaking | `i3`, up to 45 seconds, then `t1`, up to 90 seconds with 30 seconds to prepare | About 3 min |

Each question set has one A2, two B1, two B2 and one C1 question. None is in the 12-question listening test or on the landing page, so those stay new.

**Writing.** Text saves as they type. A counter shows the words. After "Finish writing" the text is locked, and they see it with the automatic feedback and the model answer to compare with.

**Speaking.** They hear and read the question, record, play it back and may record again. After "Finish speaking" they see the automatic feedback, and the opinion question shows its ideas for and against.

**Recordings never leave the device.** They are kept in memory and are gone when the page closes. Only the speaking time and the number of long pauses are saved, and the page says so. Without a microphone, or if it is refused, the learner can answer aloud, but there is no playback and no feedback, and the page says so. "Skip speaking" is always there.

**Running out of time or taking it again.** If a clock runs out, that part ends with the saved answers and the next part opens. The test can be taken again; the questions are the same, and the page says that this makes a second result less reliable. Each result is kept.

## Automatic feedback

Seven checks, by plain counting: no AI, no extra server, no other company. They appear only after a part is finished, under "Tips, not a score". They look at the shape of an answer, not at the quality of the French, and the page says so. They never turn into a level.

| Check | A tip appears when | Example |
|---|---|---|
| Length | The text is outside the task's `minWords` and `maxWords` | "48 words. The task asks for 60 to 120." |
| Paragraphs | The text is one block | "All in one block. Try separating your ideas." |
| Linking words | None is found beyond simple ones such as *et*, *mais* and *ou* | "Try *en plus*, *donc* or *par contre*." |
| Repeated words | A word is used 5 times or more, leaving out small words such as *le*, *de*, *je* and *est* | "You used *bien* 6 times." |
| Greeting and sign-off | One isn't found; messages and letters only | "We didn't find a sign-off, such as *À bientôt*." |
| Speaking time | Always shown, for each question | "You spoke for about 32 of 45 seconds." |
| Long pauses | There is a silence of more than 3 seconds between the first and last words | "About 3 pauses longer than 3 seconds." |

- Suggested words fit the task: everyday ones for a message to a friend, not *cependant*.
- Greetings, sign-offs and linking words come from lists we write, so the wording is always "we didn't find", never "you forgot".
- Speaking time leaves out the silence at the start and end and the long pauses. Silence is judged against the background noise of that recording, on the device. The numbers are called approximate.
- If the sound can't be measured, or there is no microphone, the two speaking checks say so and the test carries on.
- With no tip to give, it says "Nothing to flag in these checks", never "Well done" or "Correct".

## The result

Four rows against NCLC 7, on the same page once all parts are done or skipped:

- **Listening and reading:** "Below NCLC 5" for 0 to 2 right, "About NCLC 5 to 6" for 3 or 4, "About NCLC 7 or above" for 5 or 6. Labelled as rough. The explanations for each question open from here.
- **Writing and speaking:** "Not scored", with the automatic feedback, such as "48 words. The task asks for 60 to 120." A skipped speaking part says "Skipped". Never a level, a dial or a colour that looks like one.
- **Next step:** the lower of listening and reading, and the writing and speaking tips. If listening is the lower one, or they are level, it offers the 12-question listening test.

Six questions can't measure finely. Someone who knows everything up to B1 and guesses the rest gets 5 or more right about 1 time in 6, which is why the bands are wide and the wording is careful.

## Approaches considered

1. **Four parts on one page, each saved separately (chosen).** Listening and reading reuse today's test engine, with its clock, offline answers and scoring. A lost connection affects one part only.
2. **One continuous test with the skills mixed together.** It feels more like one test, but needs a new engine, and stopping halfway is hard to do fairly.
3. **Four separate mini tests.** Quickest, but many learners would do one and never see the whole picture.

For writing and speaking, AI estimates were turned down on 30 December and the self-check on 31 December, leaving the automatic feedback. The learner's text is kept in the table that AI marking would read, so it can be added later.

For the tips, counting on our own site was chosen on 31 December over LanguageTool, a grammar checker that needs its own server.

## Later steps

1. **Spelling and common mistakes, on our own site:** a French dictionary (`nspell`) and 20 to 30 rules we write, such as *je ai* → *j'ai*. First test how fast the dictionary loads and how often it flags correct French.
2. **LanguageTool on its own server,** if learners need wider grammar help.

Each needs its own approval.

## How it is built

- **Listening and reading** are normal attempts with the set kind `level`, which the database already allows. The question screen gains a reading version showing the text. The rough band is worked out from the number right.
- **Writing** uses the existing `drafts` and `submissions` tables.
- **The writing checks** are plain functions in `lib/`, run on the saved text whenever the tips are shown, so nothing extra is stored. **The speaking checks** run in the browser on the recording.
- **One new table, `checks`:** the learner, the ids of their two attempts and their submission, whether speaking was skipped, the speaking time and number of long pauses for each question (empty if not measured), and the finish time. Learners can read only their own rows; only the server writes. It needs explicit grants for the online project.
- **Answers stay on the server** until each part is finished: right options, explanations, the model answer, and the ideas for and against. The task's `mustCover` points are not used and are never sent.
- `/progress` shows the latest initial test above the listening results. A `level` attempt does not appear in the listening list or its chart.
- The landing page's main button becomes "Take the initial test" and says four skills, about 25 minutes, free. The 12-question listening test stays at its address.
- `docs/DEVELOPMENT_PLAN.md`: this replaces the quick check in 1.3; the adaptive version and AI marking stay planned.

## Done when

- A learner finishes all four parts, starting on one device and ending on another. Only the recordings don't follow.
- Reloading in the middle of any part loses no answer and no text.
- Refusing the microphone, or skipping speaking, still gives a result.
- A test proves that no answer or model answer reaches the browser early, and another that no recording is ever sent.
- Each automatic check has tests, including accents, curly apostrophes and an empty text. The task's own model answer gets no tips.
- The pause count is tried on recordings with background noise and a quiet voice.
- One learner can't read or change another's test.
- It passes the accessibility checks and works by keyboard and at phone width.
- Recording is tried on a real iPhone and a real Android phone before learners are invited.

## Calls made without asking

The 25 minutes, the choice of questions, the three bands, keeping the model answer, the fixed order, the untimed writing, the limits that trigger a tip (5 uses of a word, 3 seconds of silence), and saving the two speaking numbers. A French teacher should check the questions, the model answer and the word lists before launch, as already planned for all content.
