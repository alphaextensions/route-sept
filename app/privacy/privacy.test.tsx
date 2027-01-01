import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Disclaimer } from "@/components/Disclaimer";
import { DELETED_COOKIE } from "@/lib/account/settings";
import { SEARCH_COOKIE, SEARCH_SECONDS } from "@/lib/admin/settings";
import { isDraft, operator, type Operator } from "@/lib/operator";
import { SIGN_UP_COOKIE, signUpCookieOptions } from "@/lib/sign-up-cookie";
import { flagFor } from "@/lib/supabase/session-cookie";
import { TermsOfUse } from "../terms/TermsOfUse";
import { metadata as terms } from "../terms/page";
import { metadata as privacy } from "./page";
import { COOKIES, PrivacyPolicy } from "./PrivacyPolicy";

// Made up, for these tests only.
const filled: Operator = { name: "Example Operator", email: "privacy@example.test", province: "Example Province", reviewed: true };
const missing: Operator = { name: "[name]", email: "[email]", province: "[province]", reviewed: true };
const DRAFT = "Draft: not yet reviewed";
const textOf = (html: string) => html.replace(/<[^>]+>/g, "").replaceAll("&#x27;", "'");
const pages = [
  ["privacy", PrivacyPolicy],
  ["terms", TermsOfUse],
] as const;

test.each(pages)("%s: the draft notice shows while any fact is missing or nobody has reviewed the text, and goes after both", (_, Page) => {
  const html = (facts: Operator) => renderToStaticMarkup(<Page operator={facts} />);
  expect(html(missing)).toContain(DRAFT);
  for (const fact of ["name", "email", "province"] as const) {
    expect(html({ ...filled, [fact]: missing[fact] }), fact).toContain(DRAFT);
    expect(html({ ...filled, [fact]: " " }), fact).toContain(DRAFT);
  }
  expect(html({ ...filled, reviewed: false })).toContain(DRAFT);
  expect(html({ ...filled, reviewed: false })).not.toContain("square brackets");
  expect(html(filled)).not.toContain(DRAFT);
  expect(html(filled)).not.toContain("[");
  expect(html(filled)).toContain(filled.name);
  expect(html(filled)).toContain('href="mailto:privacy@example.test"');
  expect(html(missing)).not.toContain("mailto:");
});

test("a fact in square brackets is never taken for a real one", () => {
  for (const value of [operator.name, operator.email, operator.province]) expect(value.startsWith("["), value).toBe(value.endsWith("]"));
  expect(isDraft(filled)).toBe(false);
});

test.each(pages)("%s: one h1, headings in order, and a list of contents that leads to every section", (_, Page) => {
  const html = renderToStaticMarkup(<Page operator={filled} />);
  const levels = [...html.matchAll(/<h([1-6])/g)].map(([, level]) => Number(level));
  expect(levels.filter((level) => level === 1)).toHaveLength(1);
  expect(levels[0]).toBe(1);
  levels.slice(1).forEach((level, i) => expect(level - levels[i]).toBeLessThanOrEqual(1));
  const links = [...html.matchAll(/href="#([^"]+)"/g)].map(([, id]) => id);
  const sections = [...html.matchAll(/<section aria-labelledby="([^"]+)"/g)].map(([, id]) => id);
  expect(links).toEqual(sections);
  for (const id of links) expect(html).toContain(`<h2 id="${id}"`);
  expect(html).toContain('<time dateTime="2027-01-01">January 1, 2027</time>');
});

test("the privacy policy names each cookie, with the lifetime that the code gives it", () => {
  const lifetime = (name: string) => COOKIES.find((cookie) => cookie.name === name)?.lifetime;
  const flag = flagFor([{ name: "sb-x-auth-token", value: "x" }])!;
  expect(flag.options.maxAge).toBe(400 * 24 * 60 * 60);
  expect(lifetime(flag.name)).toContain("400 days");
  expect(lifetime("sb-…-auth-token")).toContain("400 days");
  expect(signUpCookieOptions.maxAge).toBe(60 * 60);
  expect(lifetime(SIGN_UP_COOKIE)).toContain("1 hour");
  expect(SEARCH_SECONDS).toBe(15 * 60);
  expect(lifetime(SEARCH_COOKIE)).toContain("15 minutes");
  expect(lifetime(DELETED_COOKIE)).toContain("5 minutes"); // maxAge 300 in app/account/actions.ts
  expect(COOKIES).toHaveLength(5);
});

test("the privacy policy says what is kept, what isn't, and what stays after an account is deleted", () => {
  const text = textOf(renderToStaticMarkup(<PrivacyPolicy operator={filled} />));
  for (const fact of [
    "Your email address", "extra time", "The texts you write", "Your review cards", "how long you spoke", "It is never sent to us",
    "no analytics, no advertising and no trackers", "There are no payments", "Supabase", "Vercel", "PIPEDA", "Law 25",
    "The record of what our staff did stays", "Those pages don’t show the texts you write",
  ]) {
    expect(text.replace(/\s+/g, " "), fact).toContain(fact);
  }
});

test("the terms promise no score, and say that the site is independent", () => {
  const text = textOf(renderToStaticMarkup(<TermsOfUse operator={filled} />));
  for (const fact of [
    "not affiliated with France Éducation international", "IRCC", "any test centre", "We don’t promise a score in the exam, or any immigration outcome",
    "invented for practice", "staff can end it earlier", "the laws of Example Province",
  ]) {
    expect(text, fact).toContain(fact);
  }
});

test("titles, and the links in the footer", () => {
  expect([privacy.title, terms.title]).toEqual(["Privacy · Route Sept", "Terms · Route Sept"]);
  const footer = renderToStaticMarkup(<Disclaimer />);
  expect(footer).toMatch(/href="\/privacy"[^>]*>Privacy</);
  expect(footer).toMatch(/href="\/terms"[^>]*>Terms</);
});
