# Route Sept

Preparation for TCF Canada, for learners of French working toward NCLC 7. Sign up with an email and a password, take the initial test across four skills (about 25 minutes) or the 12-question listening test, and find the result on any device. Then follow the course: 18 modules and 72 lessons, eight mock exams, a daily page and spaced review. Its first module is free; premium opens the rest, and staff give it on request, which learners send from `/pricing`. There are no payments yet. Every level it shows is an estimate. In the initial test, listening and reading get a rough level; writing and speaking get automatic tips and no score.

Independent. Not affiliated with France Éducation international or the Government of Canada. Not immigration advice.

It is a Next.js 16 app with its accounts and data in Supabase. What comes next is in [docs/DEVELOPMENT_PLAN.md](docs/DEVELOPMENT_PLAN.md).

## Run it on your computer

You need Node 24 (`nvm use` reads `.nvmrc`) and Docker, running.

```sh
npm ci
npm run db:start
node scripts/with-local-env.ts npx next dev -p 3100
```

Open http://localhost:3100. Use that port and that name: the emailed links point there. No `.env` file is needed, because `scripts/with-local-env.ts` asks the local Supabase for its keys.

No mail leaves your computer. Links to confirm an address and to choose a new password arrive at http://127.0.0.1:54324.

`npm run db:stop` stops the database and keeps its data. `npm run db:reset` empties it and applies the migrations again.

## Checks

| Command | What it checks | Needs |
|---|---|---|
| `npm run typecheck` | Types | |
| `npm run lint` | Code style and common mistakes | |
| `npm test` | Unit tests | |
| `npm run content:check` | The exam content; `build` runs it too | |
| `npm run course:check` | The lessons of the course; `build` runs it too | |
| `npm run build` | The production build, once the course's bundle and outline are up to date | |
| `npm run db:test` | Who may read and write what in the database | `db:start` |
| `npm run test:db` | The services against the database | `db:start` |
| `npm run test:e2e` | The site in a real browser, all of it | `db:start`, port 3100 free, and once `npx playwright install chromium` |
| `npm run test:e2e:area -- admin` | One area of it, and the smoke set | The same |
| `npm run test:e2e:smoke` | Ten browser tests across the site: the smoke set | The same |

Which browser tests to run:

- **While you work on one part:** its area. An area is the name of a file in `e2e/` or its first part, and you can name several: `npm run test:e2e:area -- admin pricing`. `start` runs `start.spec.ts` and every `start-….spec.ts`. Options of `playwright test` go last, such as `--headed`.
- **After a small change anywhere:** the smoke set. `e2e/smoke.list` names its tests. After renaming one of them, change it there too; `npm test` says so if you forget.
- **Before a pull request, and after a change to what many pages share** (`lib/`, `proxy.ts`, sign-in, the layout, packages): the full run. Pull requests run all of it too, split over four machines that each build afresh.

The browser tests use a production build, and make a new one only when a file, a package or a setting that goes into it has changed. `scripts/e2e-build.ts` decides. To build anyway: `E2E_REBUILD=1 npm run test:e2e`. A change to a test alone needs no build, so `npm run typecheck` is what finds a type error there.

A full run asks for about 300 sign-in mails, and the local Supabase sends 1000 an hour (`supabase/config.toml`). After about three full runs in an hour, tests fail with `over_email_send_rate_limit` in the output: wait a while.

`test:db` and `test:e2e` make accounts in the local database and delete them after the last test, also when a test has failed. Accounts of a run that was broken off go with a later run, after a day.

`build`, the browser tests and a running dev server all write to `.next`, so run one at a time. `.github/workflows/ci.yml` runs all of these on pull requests and on `main`.

## Where things are

- `app/`: pages and API routes. `components/test-runner/` is the test screen, `components/results/` the parts of a result.
- `app/start/` and `components/check/`: the initial test, its four parts and its result.
- `lib/exam/`: scoring, shuffling, timing and the automatic checks, as plain functions. `lib/attempts/`: running and finished tests. `lib/checks/`: initial tests.
- `lib/supabase/`, `lib/auth.ts`, `proxy.ts`: the database clients and sign-in.
- `app/learn/`, `app/today/`, `app/review/`, `app/pricing/`, `components/course/`, `lib/course/`: the course, the daily page, review and access.
- `app/admin/`, `components/admin/`, `lib/admin/`: the staff pages.
- `lib/addresses.ts`: the addresses that exist. `proxy.ts` answers 404 to every other one, so a new page or public file must be covered there.
- `content/course/`: the course, described below. `content/tcf-canada.json`: the questions, answers and transcripts. `public/audio/`: the recordings.
- `supabase/`: migrations, access checks, the sign-in email and the local settings.
- `e2e/`: browser tests. Unit tests sit beside the code they test.
- `reference/`: the prototype and starter files this was built from. The app doesn't use them.

## The course's content

[docs/course/outline.md](docs/course/outline.md) lists the modules and lessons with their goals. In `content/course/`:

- `course.json`: the modules in order, and each lesson's title and goal. A module with `"free": true` is open to everyone.
- `lessons/<id>.json`: one file per lesson (`m02-l1`), and one per module's checkpoint (`m02-check`).
- `schema.ts`: the format, with a comment on every kind of step. `GUIDE.md`: how to write a lesson, and the only facts about the exam it may state.
- `bundle.json`: all of the above in one file, which the site reads. Never edit it by hand.

To change a lesson, or to write one that the outline already names:

1. Read `GUIDE.md`, then edit `lessons/<id>.json`.
2. `npm run course:check -- m02` checks the files of that module.
3. `npm run course:build` puts the change into the bundle. Without this the site doesn't show it, and the build fails.
4. After a change to `course.json`, also run `npm run course:outline`.
5. Commit the lesson together with `bundle.json` and `outline.md`.

Keep the ids of steps when you change them: learners' answers and texts are stored under them. The format wants exactly four lessons in a module; another number needs a change in `schema.ts`.

**Extra time** is 25% or 50% on every clock, in tests, mock exams and lessons, and there is no pause. The accessibility rule (WCAG 2.2.1) asks for ten times the limit unless the limit is essential. It is here: the mock exams rehearse the exam's own times, and the initial test places a learner by what they do within them. Steps of a lesson that aren't exam tasks have no limit.

## Staff and access

Staff see the pages under `/admin`; for everyone else those addresses don't exist. To make someone staff on your computer, let them sign in once, then:

```sh
npm run staff -- add someone@example.com
npm run staff -- remove someone@example.com
```

The script (`scripts/staff.ts`) refuses any database but the local one. In the hosted project the owner runs this in Supabase's SQL editor, with `false` in place of `true` to end it:

```sql
select set_staff_by_script(id, true) from auth.users where email = 'someone@example.com';
```

Learners ask for premium on `/pricing`. Staff accept or decline at `/admin/requests`, or give premium to a learner directly, and end it, on that learner's page under `/admin/learners`. It ends at the end of the chosen day in Toronto. No email goes out: the learner sees the answer on `/pricing` and `/account`. Everything that staff do is recorded at `/admin/audit`.

## Not built yet

- Payments. Staff give premium by hand.
- Emails about requests, to learners or to staff.
- Marking by a teacher or by AI. Writing and speaking are never scored.
- Recorded audio in the lessons. The learner's own device reads the French aloud; only the listening test has recordings.

## What needs a person before launch

- **A French teacher** reads every lesson and exam question. None has been reviewed by one.
- **Someone with real phones** listens to the voices of an iPhone and an Android phone in lessons and review, and tries one without a French voice.
- **A real microphone test** on both phones: step 8 of [Check it on real devices](#3-check-it-on-real-devices), and a speaking step in a lesson.
- **The owner** checks how long Supabase keeps its sign-in logs, which hold email addresses and IP addresses, and whether that fits what the privacy page will say.

## Put it online

For the owner. `supabase/config.toml` holds the settings of the local database only, so each one below has to be set by hand in the hosted project. Never put a key in the repository.

Decide the site's address first (called `https://ADDRESS` here). Sign-in works at exactly one address per Supabase project, because the emailed link is built from that project's site URL. A test site and a live site therefore need a Supabase project each.

### 1. Supabase

1. **Create the project in Canada (Central)**, with **Postgres 17**, the version used here. Both are hard to change later.
2. **Apply the migrations** from this folder. `--remote` matters: without it the command goes to the local database.

   ```sh
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push --remote
   ```

   Do this again for each release that adds a migration, **before** its code is deployed: the new code needs the new tables and functions. Migrations only add things, so the old code goes on working in between.

   Don't run `supabase config push`: it would send the local settings.

   The hosted project doesn't give the server access to new tables by itself, but the local one does. So every migration that adds a table or a function must `grant` what `service_role` needs, or it works here and fails online.
3. **Email and password sign-in** (Authentication → Sign In / Providers → Email). Check all of it before launch, and after any change to these settings:
   - The **Email provider** and **new sign-ups** on. This one provider covers passwords and emailed links.
   - **"Confirm email" on** (it is by default). With it off, anyone who has the publishable key can register someone else's address with a password and is signed in to that account at once, without the mailbox.
   - **Minimum password length: 10**, as in `lib/password.ts`. No required kinds of characters: the site asks for length and refuses the commonest passwords, which helps more.
   - **Leaked password protection on**, if the plan has it (Pro and above). The site then asks for another password and says why.
   - **Secure password change on.** The site doesn't use it, but Supabase's own address for changing a password then asks a session older than a day for a code.
   - **Require current password on**, if the page offers it, for that same address. The site works without it, and the database already drops a password written there, but each such attempt still ends the account's other sessions and its unused links. So with a stolen session someone could keep a learner out for a day.
   - **Anonymous sign-ins and every other provider off.**
   - **Email OTP length: 10.** Each link carries a short code too, which this site never shows, and which someone could otherwise guess.

   How an account is kept safe: a password that someone types at sign-up stays sealed in their own browser, and becomes the password only when the emailed link is used in that same browser. If it is used anywhere else, the account has no password, and whoever opened the link is asked to choose one. The database takes a password only when the server has just asked for it, once each time, and with that request's own one-time name (`20261231200000_chosen_passwords.sql`). So it drops one that a stranger sent to Supabase's own sign-up, and one that somebody with a learner's session sent past the site. At the first sign-in by link every other session of the account ends (`lib/first-sign-in.ts`); later ones leave the learner's password and other devices alone. Supabase can store its password hashes encrypted, and rewrites them when that is turned on or its key changes. The database can't tell such a rewrite from a stranger's new password and keeps the old form, so Supabase would refuse right passwords until they are reset. So leave that off, and try a password after each change of Supabase's auth version. An account keeps its address: the database refuses a change (`20261231190000_no_email_change.sql`), from the admin API and the dashboard too. Supabase's own database address goes on taking an ended session's token until it runs out, an hour by default.
4. **Email templates, all three, before anyone signs up** (Authentication → Emails). Each body is a whole file from `supabase/templates/`. Their links carry `token_hash`, which the site itself checks when the learner presses a button:

   | Template | Subject | Body |
   |---|---|---|
   | Confirm signup | `Confirm your email for Route Sept` | `confirm.html` |
   | Magic link (when someone signs up again with an address that has an account) | `Your Route Sept sign-in link` | `sign-in.html` |
   | Reset password | `Choose your Route Sept password` | `new-password.html` |

   With Supabase's standard emails people get in too, but **each sign-in by link then takes the learner's password away, asks for a new one and ends their other sessions**: that link is used up before the site sees it, by mail scanners too, and what arrives doesn't prove that the mailbox is the learner's.

   The sign-in page doesn't offer a sign-in link for now: `SIGN_IN_BY_LINK` in `lib/sign-in-by-link.ts` turns it back on. Learners without a password choose one with "Forgot your password?".
5. **Site URL:** `https://ADDRESS`, with no slash at the end.
6. **Redirect allow list:** `https://ADDRESS/**`. Without it, sign-in forgets which page the learner came from.
7. **Email link settings** (for confirmation and a new password alike): keep a link valid for one hour: the mails and the pages say so, and less would be unsafe: someone can use up another person's 10 links of the hour, and then the newest one in the inbox is the owner's way in. Set Supabase's wait between two mails to **30 seconds**. The site's own wait is 60 seconds and must stay the longer one: Supabase makes only an address with an account wait, so its refusal would tell who has one. To change the site's, set `LINK_WAIT_SECONDS` for the server.
8. **Email sender:** connect your own SMTP service. Supabase's built-in one is only for trying things out. Turn off link tracking there, because the link holds a one-time token and must arrive unchanged.
9. **Rate limits:** look at the limits for sent emails, sign-ups and sign-ins, token checks, and **token refreshes**. Requests reach Supabase from our server, so a limit per IP address can be shared by all learners. Signing up uses a token check and a password sign-in, or two token checks when the link is opened in another browser; a later sign-in uses one. So allow for a whole class that starts at once. **The limit on token refreshes matters most:** in Supabase it also covers every sign-in with a password, and each learner who is active uses one refresh an hour. Its default is 150 in five minutes, 30 of them at once, for all learners together. Raise it well above what a full class needs. When it is used up, nobody can sign in with a password, a new password is saved but asks the learner to sign in a minute later (the log says `Password saved, but it couldn’t sign in yet`), and sessions that run out aren’t renewed. The site passes on no cookie that is plainly made up, but someone who copies the form of a real one can still use refreshes up. Don't copy the local value of 1000. The site itself allows 10 links an hour for one address, 3 more for a forgotten password, and 30 for one visitor, so keep the hourly limit for sent emails well above 30, or one visitor could use it up for everyone. For passwords it allows 10 wrong ones an hour by one visitor for one address, 50 by one visitor, and 50 for one address from everywhere; after that the emailed link still works. The site's limits don't cover Supabase's own sign-in address, which anyone can call with the public key: there only Supabase's limits hold.
   **Watch the server log** for `Sign-in link not sent: over_email_send_rate_limit`. The pages don't show it, because that would tell who has an account, so learners wait for a mail that never comes when Supabase's own mail limit is used up.
   **Leave CAPTCHA protection off.** The forms don't send a CAPTCHA token yet, so turning it on in Supabase would refuse every sign-in until the form passes one.

### 2. Vercel

1. Create a project on a paid plan and link it to the repository. Check that it uses Node 24, and choose the function region nearest to Canada (Central).
2. Turn **deployment protection** on, for the production address too, so that only invited people can open the site.
3. Set these variables for each environment (production, preview):

   | Name | Value | Secret? |
   |---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | The Supabase project's URL | No, it reaches the browser |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Its publishable key, `sb_publishable_…` | No, it reaches the browser |
   | `SUPABASE_SERVICE_ROLE_KEY` | Its secret key, `sb_secret_…` | **Yes.** It skips every access rule. Mark it sensitive. After a new one, passwords go on working, but the next **emailed link** that a learner opens signs out their other devices and asks for a new password once more |
   | `SITE_URL` | `https://ADDRESS` of that environment, the same as Supabase's site URL | No |

   The two key variables have the names of Supabase's older `anon` and `service_role` keys. Don't use those: they are being retired in early 2027.
4. Deploy. The two `NEXT_PUBLIC_` values are built into the site, so deploy again after changing them.

If every page fails after a deploy, look in the server log: it names any variable that is missing.

If the button in the emailed link leads back to the sign-in page, `SITE_URL` isn't the address in the browser. Preview deployments with a new address each time can't be signed in to for that reason; give the one you want to test a fixed address.

Search engines are kept out by `app/robots.ts` and by `robots` in `app/layout.tsx`. Change both at launch.

### 3. Check it on real devices

Use a real iPhone (Safari), a real Android phone (Chrome) and a laptop. Deployment protection asks for a Vercel sign-in on each one first.

1. On the iPhone, create an account. Let it save a password, and open the emailed link: if the mail app opens it in a browser of its own, the site must ask for a password again. Then sign out, sign in with the saved password, and start the listening test.
2. While a recording plays, lock the phone. Try pause, play, back and skip on the lock screen. Pausing and carrying on is fine; the recording must never go back or start again.
3. Unlock it. The clock must show the real time left, and the question must appear once the recording ends.
4. Finish the test and note the result.
5. On the laptop, open the site, choose "Your progress" and sign in with the same email and password. The test must be there, with the same result and the same answers.
6. Do steps 1 to 5 again on the Android phone.
7. Sign in with another email and open the address of that result. It must say that the page can't be found.
8. **The microphone, on the iPhone and on the Android phone.** Start the initial test at `/start` and go on to speaking:
   - Refuse the microphone first. The page must say so, and let you answer aloud and go on.
   - Allow it, record, play it back and record again. The playback must be loud enough to hear.
   - Record once in a quiet room, once with background noise (a street, a café, a fan) and once in a quiet voice. Each time, count your long pauses yourself: the speaking time and the pauses in the feedback must be about right.
   - While recording, lock the phone or open another app. The recording must stop and keep what you said.
9. Finish the initial test on the phone, then open `/start` on the laptop with the same email. The result must be the same.

Write the outcome in `docs/DEVELOPMENT_PLAN.md`.
