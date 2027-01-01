import { expect, test } from "vitest";
import { MIN_LENGTH, passwordIn, passwordProblem, strengthOf } from "./password";

const email = "marie.tremblay@example.test";

test.each([
  "violet-tram-orage-42", "correct horse battery staple", "mfzqktwpvx", "  spaces at the ends  ", "motdepasse de ma grand-mère", "élève à Québec!",
])("« %s » is accepted", (password) => {
  expect(passwordProblem(password, email)).toBeNull();
});

test("nine characters are too few, ten are enough, and it says so", () => {
  expect(MIN_LENGTH).toBe(10);
  expect(passwordProblem("vtramoqz7", email)).toBe("Use at least 10 characters.");
  expect(passwordProblem("vtramoqz7k", email)).toBeNull();
  expect(passwordProblem("", email)).toBe("Use at least 10 characters.");
  // What people see as one character counts as one, however it is written.
  expect(passwordProblem("🙂🙂🙂🙂🙂", email)).toBe("Use at least 10 characters.");
});

test("more than Supabase can take is refused, not cut short", () => {
  expect(passwordProblem("az7-".repeat(18), email)).not.toMatch(/too long/);
  expect(passwordProblem(`${"abcdefgh-7 ijk".repeat(5)}xyz`, email)).toMatch(/too long/);
  expect(passwordProblem("é".repeat(5) + "ç-ùà 7 ".repeat(7), email)).toMatch(/too long/);
});

test("a huge address beside the password takes no time", () => {
  const start = performance.now();
  for (const own of [`${"1".repeat(20_000)}a@example.test`, `a@${"1".repeat(20_000)}.test`]) expect(passwordProblem("correct horse battery", own)).toBeNull();
  expect(performance.now() - start).toBeLessThan(100);
});

test("a form's password is cut off far above what is accepted, so a huge one is still too long, and nothing works on all of it", () => {
  const form = new FormData();
  form.set("password", "é".normalize("NFD").repeat(500_000));
  expect(passwordIn(form, "password").length).toBeLessThanOrEqual(1_000);
  expect(passwordProblem(passwordIn(form, "password"), email)).toMatch(/too long/);
});

test("a huge text is refused before it is taken apart", () => {
  const start = performance.now();
  expect(passwordProblem("a b".repeat(1_000_000), email)).toMatch(/too long/);
  expect(performance.now() - start).toBeLessThan(50);
});

test.each([
  "password123", "Password123!", "P@ssw0rd2026", "motdepasse1", "MotDePasse!!", "azertyuiop", "qwertyuiop", "qwerty123456", "azerty12345", "1234567890", "0123456789",
  "9876543210", "abcdefghij", "aaaaaaaaaaaa", "abcabcabcabc", "1212121212", "passwordpassword", "iloveyou2026", "jetaime1234", "routesept2027", "tcfcanada2027",
  "1q2w3e4r5t", "1qaz2wsx3edc", "qwertyuiop123", "montreal2026", "bienvenue1", "administrator", "canada123456",
])("« %s » is refused as one of the first that people try", (password) => {
  expect(passwordProblem(password, email)).toBe("This is one of the first passwords that people try. Choose another one.");
});

test.each([email, "MARIE.Tremblay@example.test", "marie.tremblay", "Marie.Tremblay1", "marietremblay", "marie.tremblay@example.test!"])("« %s » is refused because it is the address", (password) => {
  expect(passwordProblem(password, email)).toBe("Don’t use your email address as your password.");
});

test("a short name in the address doesn't forbid a long password that holds it", () => {
  expect(passwordProblem("a violet tram at noon", "a@example.test")).toBeNull();
  expect(passwordProblem("violet-tram-orage", "violet@example.test")).toBeNull();
});

test("the hint says only what it knows: the length, and whether the password is a common one", () => {
  expect(strengthOf("", email)).toEqual({ level: "none", text: "Use at least 10 characters and at most 72. Accents, emoji and other alphabets count for more: in Japanese the most is 24. Do not use your email address, a common password or a pattern like 1234567890. Tip: three or four unrelated words." });
  expect(strengthOf("abc", email)).toEqual({ level: "short", text: "Too short: use at least 10 characters." });
  expect(strengthOf("password123", email)).toEqual({ level: "refused", text: "This is one of the first passwords that people try. Choose another one." });
  expect(strengthOf("vtramoqz7k", email)).toEqual({ level: "enough", text: "Long enough. A longer one is harder to guess." });
  expect(strengthOf("violet-tram-orage", email).level).toBe("long");
  for (const password of ["vtramoqz7k", "violet-tram-orage"]) expect(strengthOf(password, email).text).not.toMatch(/strong|secure|safe/i);
});

test.each([
  ["plain letters", "az7-xq", 12, "x"],
  ["accents", "éàçùôê", 6, "x"],
  ["Russian", "жшыюцф", 6, "ж"],
  ["Japanese", "電車青朝雨花", 4, "木"],
  ["emoji", "🚋🌧🍊🎻🐙🌵", 3, "x"],
])("the most that fits in %s is never refused, and one more is called too long while typing, with what to do", (_, part, times, more) => {
  const most = part.repeat(times);
  expect(passwordProblem(most, email)).toBeNull();
  expect(["enough", "long"]).toContain(strengthOf(most, email).level);
  const { level, text } = strengthOf(most + more, email);
  expect(level).toBe("refused");
  expect(text).toBe("This password is too long. Make it shorter: at most 72 letters without accents, 36 with accents, or 24 in a script like Japanese. Emoji take the most room.");
  expect(passwordProblem(most + more, email)).toBe(text);
});
