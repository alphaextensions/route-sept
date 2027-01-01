/** What a password must be. For the browser and the server alike, so nothing secret is here. */

/** The same as `minimum_password_length` in supabase/config.toml, and as in the hosted project. */
export const MIN_LENGTH = 10;
/** Supabase's hash takes no more bytes than this: a plain letter is one, one with an accent or in Russian two, one in Japanese three, an emoji four or more. */
const MAX_BYTES = 72;
/** From here on the hint calls it long. */
const LONG = 16;

const TOO_SHORT = `Use at least ${MIN_LENGTH} characters.`;
const TOO_LONG = `This password is too long. Make it shorter: at most ${MAX_BYTES} letters without accents, ${MAX_BYTES / 2} with accents, or ${MAX_BYTES / 3} in a script like Japanese. Emoji take the most room.`;
const COMMON = "This is one of the first passwords that people try. Choose another one.";

/** Words that lists of leaked passwords begin with, in English and French, and what is near at hand on this site. */
const words = new Set(
  `password passwort passe motdepasse mdp azerty azertyuiop azertyuiopqsdfghjklm qwerty qwertyuiop qwertyuiopasdfghjkl qwertz qwertzuiop asdfgh asdfghjkl
  qsdfghjklm zxcvbn zxcvbnm wxcvbn iloveyou jetaime teamo loulou doudou chouchou soleil marseille bonjour bonsoir coucou bienvenue welcome hello hallo
  letmein admin administrator administrateur root user guest test testing changeme default secret login access master monkey dragon sunshine princess
  princesse football baseball basketball hockey soccer superman batman spiderman pokemon starwars shadow michael jordan jennifer jessica ashley charlie
  daniel thomas nicolas julien camille chocolat chocolate cheese cookie computer ordinateur internet freedom liberte whatever trustno trustnoone
  flower summer winter spring autumn january janvier canada quebec montreal toronto ottawa vancouver france paris francais french english immigration
  routesept tcf tcfcanada tcfquebec nclc entreeexpress expressentry abc abcd abcdef abcdefgh q w e r t y`.split(/\s+/),
);
const rows = ["01234567890123456789", "abcdefghijklmnopqrstuvwxyz", "qwertyuiopasdfghjklzxcvbnm", "azertyuiopqsdfghjklmwxcvbn", "qwertzuiopasdfghjklyxcvbnm"];
/** Zigzags over the keyboard. */
const zigzags = ["1q2w3e4r5t6y7u8i9o0p", "q1w2e3r4t5y6u7i8o9p0", "1a2z3e4r5t6y7u8i9o0p", "1qaz2wsx3edc4rfv5tgb6yhn7ujm", "zaq12wsxcde34rfvbgt56yhn", "123qweasdzxc", "qweasdzxc123", "azeqsdwxc123"];
const backwards = (text: string) => [...text].reverse().join("");
const runs = [...rows, ...zigzags].flatMap((run) => [run, backwards(run)]);

/** As people disguise a word: P@ssw0rd. */
const undisguised = (text: string) => text.replace(/[@4]/g, "a").replace(/0/g, "o").replace(/[1!]/g, "i").replace(/3/g, "e").replace(/[5$]/g, "s");
const isWord = (text: string) => words.has(text) || words.has(text.replace(/^(.+)\1+$/, "$1"));

function isCommon(password: string): boolean {
  const lower = password.toLowerCase();
  if (new Set(lower).size < 4 || /^(.{1,5})\1+$/.test(lower) || runs.some((run) => run.includes(lower))) return true;
  // A common word, or a run of keys, with nothing but digits and signs around it.
  const core = lower.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
  const masked = undisguised(lower.replace(/^[\d\W_]*(?=[\p{L}@$])|[\d\W_]+$/gu, ""));
  return [core, masked].some((text) => isWord(text) || (text.length >= 5 && rows.some((row) => row.includes(text) || backwards(row).includes(text))));
}

/** The letters and digits of a text, without the digits it ends in. In one pass: an address can be as long as somebody likes. */
function core(text: string): string {
  const kept = text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  let end = kept.length;
  while (end > 0 && kept[end - 1] >= "0" && kept[end - 1] <= "9") end--;
  return kept.slice(0, end);
}

function isAddress(password: string, email: string): boolean {
  const typed = core(password);
  return typed !== "" && [email, email.split("@")[0]].some((own) => typed === core(own));
}

/** Why this can't be the password of this account, in words for the learner; null when it can. */
export function passwordProblem(password: string, email: string): string | null {
  // First, so that a huge text isn't taken apart.
  if (password.length > MAX_BYTES || new TextEncoder().encode(password).length > MAX_BYTES) return TOO_LONG;
  if ([...new Intl.Segmenter().segment(password)].length < MIN_LENGTH) return TOO_SHORT;
  if (isAddress(password, email)) return "Don’t use your email address as your password.";
  return isCommon(password) ? COMMON : null;
}

export type Strength = { level: "none" | "short" | "refused" | "enough" | "long"; text: string };

/** What the page says while someone types. It knows the length and the commonest passwords, so it promises no more than that. */
export function strengthOf(password: string, email: string): Strength {
  if (!password) return { level: "none", text: `Use at least ${MIN_LENGTH} characters and at most ${MAX_BYTES}. Accents, emoji and other alphabets count for more: in Japanese the most is ${MAX_BYTES / 3}. Do not use your email address, a common password or a pattern like 1234567890. Tip: three or four unrelated words.` };
  const problem = passwordProblem(password, email);
  if (problem === TOO_SHORT) return { level: "short", text: `Too short: use at least ${MIN_LENGTH} characters.` };
  if (problem) return { level: "refused", text: problem };
  return password.length < LONG
    ? { level: "enough", text: "Long enough. A longer one is harder to guess." }
    : { level: "long", text: "A good length. Do not use this password on any other website." };
}

/** Far above MAX_BYTES, so what is cut off here is too long all the same: it is refused, never used in a shorter form. */
const CUT = 1_000;
/** The password in a form, the same however this device writes its accents. Spaces at the ends belong to it. */
export const passwordIn = (form: FormData, field: string) => String(form.get(field) ?? "").slice(0, CUT).normalize("NFC");
