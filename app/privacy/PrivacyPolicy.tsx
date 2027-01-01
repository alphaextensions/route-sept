import Link from "next/link";
import type { Operator } from "@/lib/operator";
import { Email, LegalPage, List, Subtitle, type Section } from "./LegalPage";

/** Each cookie that the site sets. Their names and lifetimes stand in the code that sets them: see privacy.test.tsx. */
export const COOKIES: { name: string; purpose: string; lifetime: string }[] = [
  {
    name: "sb-…-auth-token",
    purpose: "Keeps you signed in. It can be split into several numbered cookies.",
    lifetime: "Up to 400 days, counted again each time your session is renewed. Removed when you sign out.",
  },
  {
    name: "signed-in",
    purpose: "Says only that this browser is signed in, so that the right menu shows at once.",
    lifetime: "Up to 400 days. Removed when you sign out.",
  },
  {
    name: "sign-up",
    purpose: "Holds the password you chose at sign-up, encrypted, until you open the link in our email. Scripts on the page can’t read it.",
    lifetime: "1 hour at most. Removed earlier if you sign in with a password or ask for a new one.",
  },
  {
    name: "deleted-account",
    purpose: "Set when you delete your account, so that the next page can also clear your work from this browser.",
    lifetime: "5 minutes at most. Normally removed at once.",
  },
  {
    name: "admin-search",
    purpose: "For our staff only: remembers their last search for a learner.",
    lifetime: "15 minutes.",
  },
];

const sectionsFor = ({ name, email }: Operator): Section[] => [
  {
    id: "who",
    title: "Who is responsible",
    body: (
      <p>
        Route Sept is run by <strong>{name}</strong>. For any question or request about your personal information, write to <Email address={email} />.
      </p>
    ),
  },
  {
    id: "stored",
    title: "What we store",
    body: (
      <>
        <p>If you use the site without an account, we don’t save your answers. With an account, we store:</p>
        <List
          items={[
            <><strong>Your email address,</strong> and when your account was made.</>,
            <><strong>Your password,</strong> as a hash: a scrambled form that isn’t meant to be turned back. Our sign-in provider, Supabase, keeps it. Our staff can’t see your password.</>,
            <><strong>Your settings:</strong> your exam date, the minutes you plan to study each day, extra time if you choose it, and the modules you leave for last. We don’t ask why you want extra time.</>,
            <><strong>Your answers and results</strong> in tests, lessons and mock exams, how far you are, and when you did them.</>,
            <><strong>The texts you write</strong> in tests and lessons, drafts included.</>,
            <><strong>Your review cards:</strong> the phrases you practise and when each one comes back.</>,
            <><strong>Numbers about your speaking in the initial test:</strong> how long you spoke and how many long pauses you made.</>,
            <><strong>What you send us:</strong> a request for premium access and its message, and reports of a problem in a lesson.</>,
            <><strong>Your access:</strong> when premium was given to you, and until when.</>,
            <><strong>A record of what our staff did</strong> about your account, such as giving you premium, with a note if they wrote one.</>,
          ]}
        />
        <Subtitle>To keep accounts safe</Subtitle>
        <p>
          When someone asks for an emailed link or types a wrong password, we count it to stop abuse. For that we store coded forms of the
          email address and the network (IP) address, not the addresses themselves. Entries older than a day are cleared when the
          next one of the same kind is made.
        </p>
        <p>
          Supabase also keeps a security log of sign-ins, which can hold email and IP addresses. Our hosting provider, Vercel, handles
          every request to the site, and so your IP address.
        </p>
      </>
    ),
  },
  {
    id: "not-stored",
    title: "What we don’t collect",
    body: (
      <List
        items={[
          <><strong>Your voice.</strong> In speaking tasks your browser can record you so that you can listen back. The recording stays in the memory of that page on your device. It is never sent to us, and it is gone when you leave or close the page.</>,
          <><strong>Payment details.</strong> There are no payments on this site.</>,
          <><strong>Tracking.</strong> The site has no analytics, no advertising and no trackers from other companies.</>,
        ]}
      />
    ),
  },
  {
    id: "use",
    title: "What we use it for",
    body: (
      <>
        <p>
          We use your information to run your account, save your work, show your results, plan your study, answer your requests, fix
          problems in the lessons and keep accounts safe. We also count results across learners to see which questions work badly.
        </p>
        <p>
          The tips on your writing come from automatic checks in our own software. Your texts are not sent to an outside AI service. We have
          no feature that sells your information or shares it for advertising.
        </p>
      </>
    ),
  },
  {
    id: "cookies",
    title: "Cookies and browser storage",
    body: (
      <>
        <p>We set only cookies that the site needs to work:</p>
        <dl className="panel divide-y-2 divide-line">
          {COOKIES.map(({ name, purpose, lifetime }) => (
            <div key={name} className="grid gap-1 px-5 py-4">
              <dt className="font-bold wrap-anywhere">{name}</dt>
              <dd>{purpose}</dd>
              <dd className="text-muted">{lifetime}</dd>
            </div>
          ))}
        </dl>
        <p>
          Your browser also keeps a copy of answers, texts and your place in a test, so that little is lost when the connection drops. This
          copy can stay after you sign out. On a shared computer, clear this site’s data in the browser’s settings.
        </p>
      </>
    ),
  },
  {
    id: "where",
    title: "Where it is kept",
    body: (
      <>
        <p>Two companies run the technical side of the site for us:</p>
        <List
          items={[
            <><strong>Supabase</strong> holds the accounts and the database, and sends our emails.</>,
            <><strong>Vercel</strong> hosts the site.</>,
          ]}
        />
        <p>They may handle information outside your province or outside Canada, where other laws apply.</p>
        <p>
          Lessons are read aloud by the voice of your own device or browser. Some of these voices work online, and then the lesson’s text
          goes to the company that makes them.
        </p>
      </>
    ),
  },
  {
    id: "who-sees",
    title: "Who can see it",
    body: (
      <>
        <p>Other learners can’t see your information. Our staff have pages where they can see:</p>
        <List
          items={[
            "your email address, when you joined and when you were last active;",
            "your exam date;",
            "how far you are in the course, your checkpoint results, and your listening and reading results in the initial test;",
            "your access, your request for premium and its message, and your problem reports;",
            "the record of what staff did about your account.",
          ]}
        />
        <p>
          There, staff can find a learner by email, give or end premium, answer requests and close reports. Those pages don’t show the texts
          you write, your drafts or your single answers. The few people who manage the database could technically reach them.
        </p>
      </>
    ),
  },
  {
    id: "how-long",
    title: "How long we keep it",
    body: (
      <>
        <p>
          We keep your information until you delete your account. We don’t delete accounts automatically when they aren’t used.
        </p>
        <p>Some things can stay after that:</p>
        <List
          items={[
            "The record of what our staff did stays, with your account’s number and without your email address. A note that staff wrote stays in it too, unless they remove it. We tell staff not to put names or contact details in notes.",
            "The coded entries that count sign-in attempts stay until they are cleared, as described above.",
            "Supabase’s security log, and any backups or logs that our providers keep, last as long as those providers keep them.",
          ]}
        />
      </>
    ),
  },
  {
    id: "controls",
    title: "What you can do yourself",
    body: (
      <>
        <p>
          On{" "}
          <Link href="/account" prefetch={false} className="font-bold text-spruce underline underline-offset-4">
            your account page
          </Link>{" "}
          you can:
        </p>
        <List
          items={[
            <><strong>Change your settings and your password.</strong> You can’t change the email address of an account there.</>,
            <><strong>Download your data</strong> in one file (JSON). It leaves out the record of what staff did, the answers of a test that is still running, and technical records such as those for sign-in security.</>,
            <><strong>Delete your account.</strong> This removes your account, settings, progress, answers, texts, review cards, results, requests, reports and premium at once. We can’t bring them back. It also clears your work from the browser you use to do it, but not from other browsers.</>,
          ]}
        />
      </>
    ),
  },
  {
    id: "rights",
    title: "Your rights in Canada",
    body: (
      <>
        <p>
          Canada’s federal privacy law (PIPEDA) and Quebec’s Law 25 give people rights over their personal information. Which law applies
          depends on the situation. In general, you can ask to see your information, ask to have it corrected, and withdraw your consent to
          its use. If you withdraw it, we may no longer be able to offer you an account.
        </p>
        <p>
          To ask, write to <Email address={email} />. You can also complain to the Office of the Privacy Commissioner of Canada or, in
          Quebec, to the <span lang="fr">Commission d’accès à l’information</span>.
        </p>
        <p>This section is general information, not legal advice.</p>
      </>
    ),
  },
  {
    id: "changes",
    title: "Changes to this policy",
    body: <p>When the site starts to handle information in another way, we will change this page and the date at the top.</p>,
  },
];

export function PrivacyPolicy({ operator }: { operator: Operator }) {
  return (
    <LegalPage
      title="Privacy policy"
      operator={operator}
      intro={
        <p>
          We store what you need to study here: your email address, your settings and your work. Your voice recordings never leave your
          device. You can download your data or delete your account at any time.
        </p>
      }
      sections={sectionsFor(operator)}
    />
  );
}
