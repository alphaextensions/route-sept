import type { LessonFile, PaperFile, Step } from "./schema";

const options = ["Un", "Deux", "Trois", "Quatre"];

/** A small valid lesson with one step of every type, for tests. */
export function testLesson(id = "m01-l1"): LessonFile {
  return {
    id,
    minutes: 25,
    steps: [
      { id: "e1", type: "explain", title: "Explain", body: ["Use «être»."], examples: [{ fr: "Je suis là.", en: "I am here.", note: "Present" }] },
      { id: "t1", type: "tip", title: "Tip", body: ["Read the question first."] },
      { id: "c1", type: "choice", prompt: "Which one?", context: "Un seul café.", options, answer: 0, why: "«Un» is one." },
      { id: "g1", type: "gap", prompt: "Complete it.", sentence: "Je ___ là.", answers: ["suis"], hint: "être", why: "«je» takes «suis»." },
      { id: "o1", type: "order", prompt: "Put it in order.", words: ["Je", "suis", "là"], en: "I am here." },
      {
        id: "m1", type: "match", prompt: "Match them.",
        pairs: [{ left: "un", right: "one" }, { left: "deux", right: "two" }, { left: "trois", right: "three" }, { left: "quatre", right: "four" }],
      },
      { id: "d1", type: "dictation", prompt: "Type what you hear.", text: "Je suis là.", en: "I am here." },
      { id: "l1", type: "listen", script: [{ voice: "F", text: "Un café, merci." }], question: "Combien de cafés ?", options, answer: 0, why: "She says «un café»." },
      { id: "r1", type: "read", kind: "Email", text: "Je voudrais un café.", question: "Combien de cafés ?", options, answer: 0, why: "The email says «un café»." },
      {
        id: "w1", type: "write", task: 1, prompt: "Écrivez à un ami.", minWords: 20, maxWords: 40,
        checklist: ["A greeting", "The news", "A sign-off"],
        modelAnswer: "Salut Samir, je suis à Montréal depuis lundi et je cherche un logement. Est-ce que tu es libre samedi pour prendre un café ? À bientôt, Lina",
      },
      { id: "s1", type: "speak", task: 1, prompt: "Présentez-vous.", prepSeconds: 0, seconds: 120, ideas: ["Your name", "Your work"], modelAnswer: "Je m'appelle Lina." },
    ],
    phrases: options.concat("Cinq", "Six").map((fr, i) => ({ fr, en: String(i + 1) })),
  };
}

/** A small valid checkpoint, for tests. */
export function testCheckpoint(id = "m01-check"): LessonFile {
  return {
    id,
    minutes: 15,
    steps: Array.from({ length: 12 }, (_, i) => ({
      id: `g${i + 1}`, type: "gap", lesson: `${id.slice(0, 3)}-l${(i % 4) + 1}`, prompt: "Complete it.", sentence: "Je ___ là.", answers: ["suis"], why: "«je» takes «suis».",
    })),
    phrases: [],
  };
}

const range = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

/** A small valid paper of a mock exam, for tests. */
export function testPaper(id = "x01-listening"): PaperFile {
  const like = <T extends Step["type"]>(type: T) => testLesson().steps.find((step): step is Extract<Step, { type: T }> => step.type === type)!;
  const steps: Record<string, () => Step[]> = {
    listening: () => range(39).map((n) => ({ ...like("listen"), id: `q${n}`, script: [{ voice: "F", text: `Voici le café ${n}.` }] })),
    reading: () => range(39).map((n) => ({ ...like("read"), id: `q${n}`, text: `Voici le café ${n}.` })),
    writing: () => ([[60, 120], [120, 150], [120, 180]] as const).map(([minWords, maxWords], i) => ({
      ...like("write"), id: `w${i + 1}`, task: ([1, 2, 3] as const)[i], prompt: `Sujet ${i + 1}`, minWords, maxWords, modelAnswer: "mot ".repeat(120).trim(),
    })),
    speaking: () => ([[0, 120], [120, 210], [0, 270]] as const).map(([prepSeconds, seconds], i) => ({
      ...like("speak"), id: `s${i + 1}`, task: ([1, 2, 3] as const)[i], prompt: `Sujet ${i + 1}`, prepSeconds, seconds, checklist: ["One", "Two", "Three"],
      ...(i === 0 && { questions: range(5).map((n) => ({ text: `Question ${n} ?`, seconds: 15 })) }),
    })),
  };
  return { id, steps: steps[id.slice(4)]() };
}
