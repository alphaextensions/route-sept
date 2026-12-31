# Route Sept

Preparation for TCF Canada, for learners of French on the road to NCLC 7. Sign in by emailed link, take the initial test across four skills (about 25 minutes) or the 12-question listening test, and find the result on any device. Then follow the course: a lesson player, a daily page and spaced review. Its first module is free; premium opens the rest, and staff give it on request, which learners send from `/pricing`. There are no payments yet. Every level it shows is an estimate. In the initial test, listening and reading get a rough level; writing and speaking get automatic tips and no score.

Independent. Not affiliated with France Éducation international or the Government of Canada. Not immigration advice.

It is a Next.js 16 app with its accounts and data in Supabase. What comes next is in [docs/DEVELOPMENT_PLAN.md](docs/DEVELOPMENT_PLAN.md).

## Run it on your computer

You need Node 24 (`nvm use` reads `.nvmrc`) and Docker, running.

```sh
npm ci
npm run db:start
node scripts/with-local-env.ts npx next dev -p 3100
```

Open http://localhost:3100. Use that port and that name: the sign-in links point there. No `.env` file is needed, because `scripts/with-local-env.ts` asks the local Supabase for its keys.

No mail leaves your computer. Sign-in links arrive at http://127.0.0.1:54324.

`npm run db:stop` stops the database and keeps its data. `npm run db:reset` empties it and applies the migrations again.

## Checks

| Command | What it checks | Needs |
|---|---|---|
| `npm run typecheck` | Types | |
| `npm run lint` | Code style and common mistakes | |
| `npm test` | Unit tests | |
| `npm run content:check` | The exam content; `build` runs it too | |
| `npm run build` | The production build | |
| `npm run db:test` | Who may read and write what in the database | `db:start` |
| `npm run test:db` | The attempt service against the database | `db:start` |
| `npm run test:e2e` | The site in a real browser | `db:start`, port 3100 free, and once `npx playwright install chromium` |

`build`, `test:e2e` and a running dev server all write to `.next`, so run one at a time. `.github/workflows/ci.yml` runs all of these on pull requests and on `main`.

## Where things are

- `app/`: pages and API routes. `components/test-runner/` is the test screen, `components/results/` the parts of a result.
- `app/start/` and `components/check/`: the initial test, its four parts and its result.
- `lib/exam/`: scoring, shuffling, timing and the automatic checks, as plain functions. `lib/attempts/`: running and finished tests. `lib/checks/`: initial tests.
- `lib/supabase/`, `lib/auth.ts`, `proxy.ts`: the database clients and sign-in.
- `content/tcf-canada.json`: the questions, answers and transcripts. `public/audio/`: the recordings.
- `supabase/`: migrations, access checks, the sign-in email and the local settings.
- `e2e/`: browser tests. Unit tests sit beside the code they test.
- `reference/`: the prototype and starter files this was built from. The app doesn't use them.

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

   Don't run `supabase config push`: it would send the local settings.

   The hosted project doesn't give the server access to new tables by itself, but the local one does. So every migration that adds a table or a function must `grant` what `service_role` needs, or it works here and fails online.
3. **Email sign-in:** keep the email provider and new sign-ups on.
4. **Email template** (can wait: Supabase's standard email signs people in too, but its link is used up as soon as anything opens it, mail scanners included): a first sign-in uses the "Confirm signup" template, later ones "Magic link". Give both the subject `Your Route Sept sign-in link` and, as the body, all of `supabase/templates/sign-in.html`.
5. **Site URL:** `https://ADDRESS`, with no slash at the end.
6. **Redirect allow list:** `https://ADDRESS/**`. Without it, sign-in forgets which page the learner came from.
7. **Email link settings:** choose how long a link stays valid and how long someone must wait before asking for another. The wait is 5 seconds locally, only to suit the tests; use a longer one here, such as 60 seconds.
8. **Email sender:** connect your own SMTP service. Supabase's built-in one is only for trying things out. Turn off link tracking there, because the link holds a one-time token and must arrive unchanged.
9. **Rate limits:** look at the limits for sent emails, sign-ups and sign-ins, and token checks. Requests reach Supabase from our server, so a limit per IP address can be shared by all learners. Don't copy the local value of 1000.

### 2. Vercel

1. Create a project on a paid plan and link it to the repository. Check that it uses Node 24, and choose the function region nearest to Canada (Central).
2. Turn **deployment protection** on, for the production address too, so that only invited people can open the site.
3. Set these variables for each environment (production, preview):

   | Name | Value | Secret? |
   |---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | The Supabase project's URL | No, it reaches the browser |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Its publishable key, `sb_publishable_…` | No, it reaches the browser |
   | `SUPABASE_SERVICE_ROLE_KEY` | Its secret key, `sb_secret_…` | **Yes.** It skips every access rule. Mark it sensitive |
   | `SITE_URL` | `https://ADDRESS` of that environment, the same as Supabase's site URL | No |

   The two key variables have the names of Supabase's older `anon` and `service_role` keys. Don't use those: they are being retired in early 2027.
4. Deploy. The two `NEXT_PUBLIC_` values are built into the site, so deploy again after changing them.

If every page fails after a deploy, look in the server log: it names any variable that is missing.

If the button in the emailed link leads back to the sign-in page, `SITE_URL` isn't the address in the browser. Preview deployments with a new address each time can't be signed in to for that reason; give the one you want to test a fixed address.

Search engines are kept out by `app/robots.ts` and by `robots` in `app/layout.tsx`. Change both at launch.

### 3. Check it on real devices

Use a real iPhone (Safari), a real Android phone (Chrome) and a laptop. Deployment protection asks for a Vercel sign-in on each one first.

1. On the iPhone, sign in with the emailed link and start the listening test.
2. While a recording plays, lock the phone. Try pause, play, back and skip on the lock screen. Pausing and carrying on is fine; the recording must never go back or start again.
3. Unlock it. The clock must show the real time left, and the question must appear once the recording ends.
4. Finish the test and note the result.
5. On the laptop, open the site, choose "Your progress" and sign in with the same email. The test must be there, with the same result and the same answers.
6. Do steps 1 to 5 again on the Android phone.
7. Sign in with another email and open the address of that result. It must say that the page can't be found.
8. **The microphone, on the iPhone and on the Android phone.** Start the initial test at `/start` and go on to speaking:
   - Refuse the microphone first. The page must say so, and let you answer aloud and go on.
   - Allow it, record, play it back and record again. The playback must be loud enough to hear.
   - Record once in a quiet room, once with background noise (a street, a café, a fan) and once in a quiet voice. Each time, count your long pauses yourself: the speaking time and the pauses in the feedback must be about right.
   - While recording, lock the phone or open another app. The recording must stop and keep what you said.
9. Finish the initial test on the phone, then open `/start` on the laptop with the same email. The result must be the same.

Write the outcome in `docs/DEVELOPMENT_PLAN.md`.
