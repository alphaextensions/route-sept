import Link from "next/link";
import { Email, LegalPage, List, type Section } from "@/app/privacy/LegalPage";
import type { Operator } from "@/lib/operator";

const sectionsFor = ({ name, email, province }: Operator): Section[] => [
  {
    id: "service",
    title: "What Route Sept is",
    body: (
      <>
        <p>
          Route Sept is a website for adults who prepare for TCF Canada on their own. It has tests, lessons, mock exams and phrases to
          review. It is run by <strong>{name}</strong>.
        </p>
        <p>By using the site you agree to these terms. If you don’t agree, please don’t use it.</p>
      </>
    ),
  },
  {
    id: "independent",
    title: "We are independent",
    body: (
      <p>
        Route Sept is not affiliated with France Éducation international, with Immigration, Refugees and Citizenship Canada (IRCC) or any
        other part of the Government of Canada, or with any test centre. None of them has approved this site.
      </p>
    ),
  },
  {
    id: "no-promise",
    title: "No promise of a result",
    body: (
      <>
        <p>
          We don’t promise a score in the exam, or any immigration outcome. Every level that the site shows is an estimate. Only the real
          exam gives an official result.
        </p>
        <p>
          Nothing here is immigration advice. Rules can change, so check them with the Government of Canada or a licensed adviser.
        </p>
      </>
    ),
  },
  {
    id: "content",
    title: "The practice content",
    body: (
      <>
        <p>
          The questions are our own practice material, not questions from the real exam. The people, documents, studies and figures in them
          are invented for practice. Don’t rely on them as facts.
        </p>
        <p>
          The course was written with AI assistance, and no teacher has reviewed it yet. It can contain mistakes. Each step of a lesson has a
          link to report one. Tips on your writing are automatic and can be wrong too.
        </p>
      </>
    ),
  },
  {
    id: "account",
    title: "Your account",
    body: (
      <List
        items={[
          "Use your own email address, and one that you can open.",
          "Choose a password that you use nowhere else, and keep it to yourself.",
          "You are responsible for what is done with your account. If you think someone else uses it, change your password and write to us.",
          "You can delete your account at any time on your account page.",
        ]}
      />
    ),
  },
  {
    id: "fair-use",
    title: "Fair use",
    body: (
      <>
        <p>Use the site for your own study. Please don’t:</p>
        <List
          items={[
            "copy, sell or publish the lessons, tests or recordings;",
            "share your account;",
            "try to get into other accounts or the staff pages, or around the limits of free access;",
            "overload the site or collect its content with automated tools;",
            "send us anything unlawful or abusive, or other people’s private information.",
          ]}
        />
        <p>We can close an account that breaks these rules. The texts you write stay yours. We store them only to run the site for you.</p>
      </>
    ),
  },
  {
    id: "premium",
    title: "Free and premium access",
    body: (
      <>
        <p>
          Part of the site is free. Our staff can give premium access by hand, when someone asks for it. They can say no. Premium ends on the
          day shown on your account page, and staff can end it earlier. When it ends, premium lessons lock, and your progress and texts are
          kept.
        </p>
        <p>There is no price today, and you can’t pay on this site. If that changes, we will show the price and its terms before anyone pays.</p>
      </>
    ),
  },
  {
    id: "changes",
    title: "Changes to the site and these terms",
    body: (
      <p>
        We can change, pause or end the site or any part of it. We can also change these terms. The date at the top shows the last change. If
        you go on using the site after a change, the new terms apply.
      </p>
    ),
  },
  {
    id: "liability",
    title: "Our responsibility",
    body: (
      <>
        <p>
          We offer the site as it is. We don’t promise that it is free of mistakes, always available, or right for your situation. Keep your
          own copy of any text that matters to you.
        </p>
        <p>
          As far as the law allows, we are not responsible for losses that come from using the site or from not being able to use it. That
          includes an exam result, exam fees, an immigration decision or lost work. Some laws don’t allow such limits. These terms don’t take
          away any right that the law gives you.
        </p>
      </>
    ),
  },
  {
    id: "law",
    title: "Governing law",
    body: (
      <p>
        These terms follow the laws of <strong>{province}</strong> and the federal laws of Canada that apply there. If the law where you live
        protects you as a consumer, you keep that protection.
      </p>
    ),
  },
  {
    id: "contact",
    title: "Privacy and contact",
    body: (
      <p>
        The{" "}
        <Link href="/privacy" prefetch={false} className="font-bold text-spruce underline underline-offset-4">
          privacy policy
        </Link>{" "}
        says what we store about you. To reach us, write to <Email address={email} />.
      </p>
    ),
  },
];

export function TermsOfUse({ operator }: { operator: Operator }) {
  return (
    <LegalPage
      title="Terms of use"
      operator={operator}
      intro={
        <p>
          In short: Route Sept helps you practise for TCF Canada. It is independent, it can’t promise a score, and we ask you to use it
          fairly.
        </p>
      }
      sections={sectionsFor(operator)}
    />
  );
}
