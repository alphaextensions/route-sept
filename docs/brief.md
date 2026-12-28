
# Route Sept website: developer brief
 · <mention id='.41' user='u_qP83yUt_WZhFrLYzWVLQAQ' name='Funlingo' self='true'/>
Route Sept is a website that takes French learners from intermediate level to NCLC 7 on the TCF Canada exam by their test date. NCLC 7 in all four skills is the score that opens Canada’s French-language Express Entry draws. A working prototype already covers the practice side; this brief covers turning it into a real product with accounts, payments and AI feedback.

## Start here
Use the [https://claude.ai/artifact/4z4aA5YTAKkzGPtJCX9pkZ] live prototype as the reference for how practice should behave. AI feedback in it needs a Claude sign-in; everything else works without an account.
The prototype’s code, content and tests come separately as route-sept-starter.zip. Ask the author of this brief for it.
In the zip | Use it for | 
prototype/ | The full app in plain HTML, CSS and JavaScript, with 57 recordings | 
content/ | All questions and tasks as one JSON file, plus a Zod schema that validates it | 
ai/ | The three prompts in use and the JSON shape of a feedback answer | 
database/ | Supabase tables and access rules, with a test script | 
tests/ | 127 browser checks that double as a list of expected behaviour | 
First week
Use the prototype for an hour: one full listening test, one writing task, one role-play.
Read the open decisions at the end of this brief and settle the ones marked “Before release 1”.
Create a new repository with Next.js, TypeScript and Tailwind, and a separate Supabase project for testing and for live.
Run database/schema.sql on the test project and load the content file through its schema in the build.
Ship one thin slice to a private address: sign in, take the 12-question listening test, see the saved result on a second device.

## The exam in numbers
TCF Canada has four papers and takes 2 hours 47 minutes. The weakest paper decides the result, so the product always leads with the learner’s weakest skill, never an average.
Paper | Format | Time | Score needed for NCLC 7 | 
Listening | 39 questions, 4 options, each recording plays once | 35 min | 458 of 699 | 
Reading | 39 questions, 4 options | 60 min | 453 of 699 | 
Writing | Task 1: 60–120 words. Task 2: 120–150. Task 3: 120–180 | 60 min | 10 of 20 | 
Speaking | Interview 2 min. Role-play 5 min 30, including 2 min to prepare. Opinion 4 min 30 | 12 min | 10 of 20 | 
These are the lowest scores for each level, from the Government of Canada’s table. Keep them in one versioned file, because they can change.
NCLC | Listening | Reading | Writing and speaking | 
4 | 331 | 342 | 4 | 
5 | 369 | 375 | 6 | 
6 | 398 | 406 | 7 | 
7 | 458 | 453 | 10 | 
8 | 503 | 499 | 12 | 
9 | 523 | 524 | 14 | 
10 and above | 549 | 549 | 16 | 
Exam rules the product must respect
In listening, the question appears after the recording, not before.
A writing task that is missing, off topic or outside its word limits can be marked “A1 non atteint”.
Results are valid for 2 years, and a learner must wait 20 days between sittings.
The exam owner does not publish points per question. The prototype uses the scale prep sites report: 3, 9, 15, 21, 26 and 33 points for A1 to C2, which adds up to 699. Always label the result an estimate.

## What exists and what to build
The practice experience exists; everything that needs a server does not. The prototype saves work only in one browser and relies on the visitor’s own Claude account for feedback.
Area | In the prototype | To build | 
Listening and reading | One full 39-question test each, a 12-question version, practice by level, a list of past mistakes | More tests, scoring on the server, results saved to an account | 
Writing | 3 tests of 3 tasks, word counts, model answers, AI feedback | Feedback through our own server, history, daily allowance | 
Speaking | 6 interview questions, 2 role-plays, 10 opinion topics; the learner dictates or types | Real recording and transcription, playback, feedback | 
Score converter | Works, and matches the official table | A public page that search engines can read | 
Accounts and payments | None | Sign-in, Stripe checkout, refunds, access dates | 
Level test and study plan | None | A 45-minute level test, a weekly plan built around the test date | 
Content tools | Hand-edited files | Import, preview, review status, audio generation | 
The existing Funlingo repository has parts worth copying: spaced-repetition review and the placement check in lib/path, and the Supabase access-rule pattern in supabase/migrations. The site itself is a static export with no server, so it cannot host this product as it stands.

## Pages
Public pages must be rendered on the server so search engines can read them. Pages behind sign-in are kept out of search.
Address | What it does | Who sees it | Release | 
/ | Explains the promise, shows the compass, starts a free test | Everyone | 1 | 
/score-converter | Turns TCF Canada scores into NCLC levels and names the weakest skill | Everyone | 1 | 
/exam-guide | The four papers, timings, rules and what NCLC 7 takes | Everyone | 1 | 
/privacy, /terms, /refunds | Legal pages | Everyone | 1 | 
/practice/listening, /practice/reading | Full, short, by level, and past mistakes | Everyone; results are saved after sign-in | 1 | 
/progress | Compass, attempts, scores by skill | Signed in | 1 | 
/account | Name, test date, language, export or delete my data | Signed in | 1 | 
/pricing | Price, what is included, refund terms | Everyone | 2 | 
/practice/writing, /practice/speaking | Timed tasks, recording, AI feedback, model answers | Tasks open to all; feedback by allowance | 2 | 
/start | Level test across the four skills | Signed in | 3 | 
/today | This week’s plan and today’s tasks | Paying learners | 3 | 
/mock/[id] | A full exam in one sitting, with a report | Paying learners | 3 | 
/admin/content | Import, preview and approve questions | Staff | 1 | 

## How it fits together
The browser talks only to our server, and the server talks to everything else. That keeps keys, answer keys and scores out of the browser.
<embed id='.5814' h='cb7de7dd' caption='System overview · browser, server, four services' ref='node/99b15909-82df'/>Recordings are the one exception: the browser uploads them straight to private storage with a short-lived signed link, so large files don’t pass through the server.
Part | Recommended | Why | 
Website and server | Next.js 16, React 19, TypeScript, Tailwind 4 | Same tools as the current Funlingo site | 
Hosting | Vercel, paid plan | The free plan is for non-commercial use | 
Accounts, database, files | Supabase | Sign-in, Postgres and private storage together; already used in the Funlingo repo | 
Payments | Stripe Checkout | Card details never touch our server | 
AI feedback | Claude API | The prototype’s prompts were written and tested with Claude | 
Email | Any transactional email service | Sign-in links, receipts, reminders | 
Errors and usage | An error monitor and privacy-friendly analytics | Never send learner text or recordings to either | 

## Data and content
Learner data lives in the database; exam content lives in versioned files in the repository. The full schema is in database/schema.sql.
Table | Holds | Who can write | 
profiles | Name, language, exam, test date, target level | The learner | 
attempts, responses | Each listening or reading run and its answers | Server only | 
submissions, feedback | Each writing or speaking answer, its score and corrections | Server only | 
drafts | Unfinished writing | The learner | 
entitlements | What someone has paid for and until when | Server only | 
usage_daily | AI allowance used today | Server only | 
official_results | Real exam results a learner chooses to share | The learner | 
Learners can read only their own rows. Deleting an account deletes all of its rows; recordings in storage must be deleted by the server in the same step.
One listening question in the content file looks like this:
<![CDATA[{
  "id": "l1",
  "level": "A1",
  "audio": "audio/l1.mp3",
  "script": [{ "voice": "F", "text": "Bonjour monsieur, vous désirez ?" }],
  "question": "Où se passe cette conversation ?",
  "options": ["Dans un café.", "Dans une librairie.", "Au musée.", "Dans une pharmacie."],
  "answer": 0,
  "why": "The man orders a coffee and a croissant."
}]]>Rules for content
The right answer is always first in the file. Shuffle the options on the server for each attempt.
Question ids never change or get reused, because past attempts point to them.
A full test has 4 questions at A1, 6 at A2, 9 at B1, 10 at B2, 6 at C1 and 4 at C2, in rising order.
Every question is original. Official sample tests are copyrighted and must not be copied or paraphrased.
A fluent French speaker approves each item before it goes live. The current items have only been checked by AI.

## Test engine rules
Exam mode copies the real test; practice mode teaches. The prototype already behaves this way, and its tests describe each rule.
Behaviour | Exam mode | Practice mode | 
Clock | 35 min listening, 60 min reading; the server sets the end time | None | 
Recording | Plays once, then the question appears | Replays freely, with the transcript after answering | 
Explanations | Only after the test | After every question | 
Leaving and returning | Resumes at the same question; the clock keeps running | Resumes at the same question | 
Time runs out | The test ends and is scored as it stands | Not applicable | 
Answer order: give each attempt its own shuffle, with right answers spread evenly across A to D. Save the order so a review shows what the learner saw.
Scoring: the server adds the points, then looks up the NCLC level. Show both as estimates.
Audio failure: if a recording won’t play, offer the transcript instead of blocking the test.
Phones: sound starts only after a tap, so every recording needs a play button.
Lost connection: keep answers in the browser and send them again later. Attempt ids are made in the browser, so a repeat does no harm.
Mistakes list: a missed question joins the list and leaves it once answered correctly.
Unanswered questions: warn before the learner submits a reading test with blanks.

## AI feedback
AI feedback is the main thing learners will pay for, so it must be fair, repeatable and honest about its limits. Each answer gets a score out of 20, up to six real mistakes with corrections, and one thing to practise next.
What happens when a learner presses “Get feedback”
The server checks sign-in, access, answer length and today’s allowance.
For speaking, it turns the recording into text and lets the learner fix words it misheard.
It saves the submission, then calls Claude with the fixed instructions and the learner’s answer kept separate.
It validates the reply, removes any correction marked “style”, and saves the result with the model and prompt version.
If the call fails, the submission stays saved, the allowance is given back and the learner can retry.
Model: start with Claude Sonnet 5.6 (claude-sonnet-5-6). Test Claude Haiku 5.5 (claude-haiku-5-5) against it before switching; it costs about 20 times less per token.
Reply format: use structured outputs with ai/feedback.schema.json. The API rejects minimum and maximum values in a schema, so check in code that scores are 0 to 20.
<![CDATA[{
  "score": 10,
  "verdict": "Clear and well organised, but basic agreement errors hold it back.",
  "criteria": [{ "name": "Grammar", "score": 8, "note": "Several agreement errors." }],
  "good": ["All three parts of the task are covered."],
  "fixes": [{ "yours": "les voisins est", "better": "les voisins sont", "why": "The verb follows a plural subject.", "type": "error" }],
  "upgrade": { "yours": "C'est très bien.", "better": "C'est un quartier où il fait bon vivre." },
  "next": "Practise subject and verb agreement."
}]]>Rules learned from testing the prototype
Never mark correct French as wrong. Asking Claude to label each fix “error” or “style”, then hiding the style ones, solved this in our tests.
Judge speaking as speech. “Je sais pas” is normal spoken French, not a mistake.
Say when length is the reason for a low score. Aim for 150–250 words in the interview and 350–550 in the opinion task.
Treat the learner’s text as data. Ignore any instructions inside it, and show the reply as plain text, never as HTML.
Show every score as an estimate. Don’t advertise accuracy until real exam results support it.

## Look and feel
The look is snow and spruce: calm, clear and serious, because the exam decides something important. The signature is a compass whose north is NCLC 7, with one needle per skill.
Colour | Light | Dark | Used for | 
Background | #ffffff | #0a1719 | Page | 
Text | #0e2326 | #e8f1ef | Main text | 
Spruce | #134e4a | #6fd6c3 | Buttons and links | 
Maple red | #c42a22 | #ff7a6d | NCLC 7 and warnings only | 
Listening | #0b7477 | #4fd1c5 | Listening paper | 
Reading | #46711b | #a2cf62 | Reading paper | 
Writing | #9a5306 | #f2b544 | Writing paper | 
Speaking | #2456b8 | #8fbaff | Speaking paper | 
Fonts: Schibsted Grotesk for headings, Atkinson Hyperlegible Next for text at 17 px. Host both ourselves.
Name: always “Route Sept”, never “Route 7”. Suggested tagline: “Your road to NCLC 7”.
Phones first: a bottom bar with Home, Listening, Reading, Writing and Speaking; touch targets at least 44 px.
Accessibility: meet WCAG 2.2 AA. Everything works by keyboard, and French text is marked as French so screen readers pronounce it properly.
Tone: plain, kind and specific. No streak pressure and no promise of a score.

## Privacy, security and legal
Voice recordings and exam results are personal data, so collect little, explain it plainly and delete on time. A lawyer should review the privacy policy, terms and refund policy before release 2.
Recordings: ask for consent before the first one. Keep them in private storage and delete them after 30 days, or sooner if the learner asks.
Outside services: the privacy policy names each one that receives learner text or audio, including the AI provider.
Keys: the Supabase service key, Claude key and Stripe key exist only on the server.
Payments: open access only from Stripe’s signed payment notice, never from the “thank you” page. A repeated notice must not grant access twice.
Abuse: limit AI requests per person and per day, and set a monthly spending cap with an alert.
Exam names: say “preparation for TCF Canada”. Don’t put TCF or TEF in the brand, logo or domain, because they belong to the exam owners.
Disclaimer on every page: independent, not affiliated with France Éducation international or the Government of Canada, and not immigration advice.
No guarantees: never promise a score, an invitation or permanent residence.

## Release plan
Build in three releases, about 15 weeks for one full-stack developer. The weeks are planning estimates; the team should replace them after the first thin slice.
<embed id='.14441' h='965e728c' caption='Release plan · three releases, three gates' ref='node/151f7447-a16a'/>The gates are proposals to agree on, not fixed targets.
Content will take longer than code. The prototype has one full test per paper. Release 3 needs roughly 300 listening and reading questions, 15 writing prompts and 20 speaking tasks, all approved by a French teacher. Start writing during release 1.
Every release is done when
Automated tests cover timing, scoring, resume, access and payments, and pass before each deploy.
One learner cannot read another learner’s data, proven by a test.
It works on a mid-range Android phone, an iPhone and a laptop, on a slow connection.
An accessibility scan finds no errors in light or dark mode.
A fluent French speaker has used it from start to finish.

## Running costs
Hosting is cheap; AI use per learner is the cost to watch. These are estimates, so check each vendor’s price page before setting a budget.
Cost | Estimate (US$) | What drives it | 
Hosting, database and small tools | $50–100 a month | Mostly fixed at this size | 
One writing or speaking score | About $0.01–0.02 | About 1,500 tokens in and 700 out with Sonnet 5.6 | 
AI per active learner | $1.70–6.65 a month | How much they speak; the top end includes live voice practice | 
Card fees | About 3–6% of each sale | Higher for foreign cards | 
Claude Sonnet 5.6 costs $2 per million tokens in and $10 out. Haiku 5.5 costs $0.10 and $0.50 for prompts up to 100,000 tokens. Save token counts with every result so real costs replace these estimates.

## Decisions still open
None of these is settled. The recommendation is a starting point for the team.
Decision | Recommendation | Needed | 
Domain | Buy routesept.com; it was unregistered on 28 December 2026 | Before release 1 | 
Trademark | Search “Route Sept” in the Canadian and US databases; not done yet | Before release 1 | 
First exam | TCF Canada only. Keep an exam field everywhere so TEF Canada can follow | Before release 1 | 
Repository | A new one, separate from Funlingo | Before release 1 | 
Voices | Replace all 57 recordings. They use macOS system voices as placeholders | Before release 1 | 
French reviewer | Hire a TCF teacher to check the existing 78 questions first | Before release 1 | 
Data location | A Canadian region, if the vendor offers one | Before release 1 | 
Price and access | Working figure: $199 once for 12 months | Before release 2 | 
Free and paid | Free: listening, reading, converter and one AI score. Paid: the rest | Before release 2 | 
Speech-to-text vendor | Compare two on 20 real learner recordings with different accents | Before release 2 | 
Examiner for gate 2 | A certified TCF examiner scores a sample of real answers | During release 2 | 

## Sources
Checked on 28 December 2026 unless noted.
Exam format and rules: [https://www.france-education-international.fr/test/tcf-canada?langue=fr] France Éducation international, TCF Canada
NCLC score table: [https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/documents/language-test.html] Government of Canada, language test results
Points per question, unofficial: [https://paliertcf.com/tcf-canada] Palier TCF, read on 27 December 2026
Claude prices: [https://platform.claude.com/docs/en/about-claude/pricing] Claude pricing
Reply format and its limits: [https://platform.claude.com/docs/en/build-with-claude/structured-outputs] Claude structured outputs
Hosting, card fee and per-learner AI figures: project estimates from November 2026, partly from third-party price pages
