"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ApiError, createRequest, type FailureReason } from "@/components/test-runner/api";
import { learnerStorage, readObject } from "@/components/test-runner/learner-storage";
import { Notice } from "@/components/test-runner/Notice";
import { OptionList } from "@/components/test-runner/OptionList";
import { PlaceContext, shortTest } from "@/components/test-runner/place";
import { languagesOf } from "@/lib/course/language";
import type { DrillAnswer, DrillQuestion } from "@/lib/course/weak-spots-store";
import { mistakesText } from "@/lib/course/weak-spots";
import { createCourseApi, localDay } from "../api";
import { LessonText } from "../LessonText";
import { AskedQuestion, PlayOnce, usePlayOnce } from "../PlayOnce";
import { ReportProblem } from "../ReportProblem";
import { questionLang, questionText, ReadingText, Script } from "../Script";
import { focusFromTop } from "../show-box";
import { speaker } from "../speak-text";
import { CheckButtons, Continue, MainAction } from "../steps/parts";
import { VoiceCheck } from "../VoiceCheck";

const LIST = "/practice/weak-spots";

/** The recordings that were played in a drill today, so that a reload doesn't give them back. */
const PLAYED = "drill-played";
function playedToday(storage: ReturnType<typeof learnerStorage>): string[] {
  const { day, ids } = readObject(storage, PLAYED) as { day?: string; ids?: string[] };
  return day === localDay() && Array.isArray(ids) ? ids : [];
}

/** One short drill: its start, its questions one by one, each marked at once by the server, and how it went. */
export function Drill({ userId, group, title, questions: given }: { userId: string; group: string; title: string; questions: DrillQuestion[] }) {
  // The list changes with every answer, but not the drill that is on the screen.
  const [questions] = useState(given);
  const [position, setPosition] = useState(-1);
  const [answers, setAnswers] = useState<DrillAnswer[]>([]);
  const screen = useRef<HTMLDivElement>(null);
  const question = questions[position];

  useEffect(() => {
    if (position < 0) return;
    scrollTo(0, 0);
    screen.current!.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }, [position]);
  useEffect(() => {
    const stop = () => speaker.stop();
    addEventListener("pagehide", stop);
    return () => {
      removeEventListener("pagehide", stop);
      stop();
    };
  }, [position]);

  return (
    <PlaceContext value={{ ...shortTest, home: `${LIST}/${group}` }}>
      <main className="lesson mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-5 pt-3 pb-10">
        <header>
          <Link href={LIST} prefetch={false} className="link">
            Your weak spots
          </Link>
          <h1 className="text-xl sm:text-2xl">{title}</h1>
        </header>
        <div ref={screen} className="flex flex-col gap-6">
          {position < 0 ? (
            <Start questions={questions} onStart={() => setPosition(0)} />
          ) : question ? (
            <Question
              key={position}
              userId={userId}
              question={question}
              place={`Question ${position + 1} of ${questions.length}`}
              last={position === questions.length - 1}
              onAnswer={(answer) => setAnswers((all) => [...all, answer])}
              onNext={() => setPosition(position + 1)}
            />
          ) : (
            <End answers={answers} />
          )}
        </div>
      </main>
    </PlaceContext>
  );
}

function Start({ questions, onStart }: { questions: DrillQuestion[]; onStart: () => void }) {
  const listening = questions[0].type === "listen";
  return (
    <>
      <h2 className="text-2xl sm:text-3xl">{questions.length === 1 ? "1 question you got wrong" : `${questions.length} questions you got wrong`}</h2>
      <ul className="grid list-disc gap-2 pl-5 text-lg">
        {listening && <li>Each recording plays once, as in the paper. The question comes after it.</li>}
        <li>There is no clock. After each answer you see what was right, and why.</li>
        <li>You can stop after any question. What you have answered is kept.</li>
      </ul>
      {listening && <VoiceCheck always without="Without a voice, this drill gives you the texts to read instead, so it is no practice of listening." />}
      <MainAction>
        <button type="button" onClick={onStart} className="btn max-sm:w-full sm:min-w-40">
          Start the drill
        </button>
      </MainAction>
    </>
  );
}

type QuestionProps<Q = DrillQuestion> = {
  userId: string;
  question: Q;
  place: string;
  last: boolean;
  onAnswer: (answer: DrillAnswer) => void;
  onNext: () => void;
};

const Question = ({ question, ...props }: QuestionProps) =>
  question.type === "listen" ? <Listening {...props} question={question} /> : <Reading {...props} question={question} />;

function Title({ place, from }: { place: string; from: string }) {
  return (
    <div>
      <h2 tabIndex={-1} className="text-2xl">
        {place}
      </h2>
      <p className="text-muted">{from}</p>
    </div>
  );
}

function Listening(props: QuestionProps<Extract<DrillQuestion, { type: "listen" }>>) {
  const { userId, question } = props;
  const id = `${question.paper} ${question.step}`;
  const [storage] = useState(() => learnerStorage(userId));
  const keep = (ids: string[]) => storage.setItem(PLAYED, JSON.stringify({ day: localDay(), ids }));
  const [played] = useState(() => playedToday(storage).includes(id));
  const playing = usePlayOnce(question, {
    played,
    onPlay: () => keep([...playedToday(storage), id]),
    onGiveBack: () => keep(playedToday(storage).filter((other) => other !== id)),
  });
  const [why, setWhy] = useState<string>();
  return (
    <>
      <Title place={props.place} from={question.from} />
      {why === undefined ? <PlayOnce {...playing} /> : <Script lines={question.script} why={why} />}
      <AskedQuestion {...playing} />
      <Answer {...props} open={playing.open} onAnswer={(answer) => { setWhy(answer.why); props.onAnswer(answer); }} />
    </>
  );
}

function Reading(props: QuestionProps<Extract<DrillQuestion, { type: "read" }>>) {
  const { question } = props;
  const [why, setWhy] = useState<string>();
  return (
    <>
      <Title place={props.place} from={question.from} />
      <div className="grid gap-2">
        <p className="font-bold text-muted">{question.kind}</p>
        <ReadingText text={question.text} why={why} />
      </div>
      <h3 id="question" lang={questionLang(question.question)} className="font-display text-xl font-extrabold">
        {questionText(question.question, why !== undefined)}
      </h3>
      <Answer {...props} open onAnswer={(answer) => { setWhy(answer.why); props.onAnswer(answer); }} />
    </>
  );
}

const messages: Partial<Record<FailureReason, string>> = {
  unreachable: "No connection right now, so your answer isn’t checked yet. Press “Check” again when it returns.",
  "signed-out": "You are signed out, so your answer isn’t checked yet.",
  "other-account": "Another account is signed in now, so your answer can’t be checked.",
  locked: "This practice isn’t open to you any more, because it is part of premium.",
  missing: "This question isn’t on your list any more. You may have taken its paper again. Go on to the next one.",
};
const FAILED = "Something went wrong on our side, so your answer isn’t checked yet. Press “Check” again in a moment.";

/** The four options, the check by the server, and what the learner hears back. `open`: the question has been asked. */
function Answer({ userId, question, last, open, onAnswer, onNext }: QuestionProps & { open: boolean }) {
  const [request] = useState(() => createRequest(userId));
  const [chosen, setChosen] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<FailureReason | null>(null);
  const [answer, setAnswer] = useState<DrillAnswer | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (answer) focusFromTop(box.current!);
  }, [answer]);

  async function check() {
    // Enter in the options sends the form too, also before the recording was played.
    if (!open || sending || answer || chosen === null) return;
    setSending(true);
    setFailure(null);
    try {
      const { json } = await request("PUT", "/api/weak-spots", { paper: question.paper, step: question.step, position: chosen });
      // A Wi-Fi login page can answer too.
      if (typeof json.right !== "boolean" || typeof json.why !== "string") throw new ApiError("unreachable");
      speaker.stop();
      setAnswer(json as unknown as DrillAnswer);
      onAnswer(json as unknown as DrillAnswer);
    } catch (error) {
      setFailure(error instanceof ApiError ? error.reason : "unreachable");
    }
    setSending(false);
  }

  const next = last ? "See how it went" : "Next question";
  return (
    <>
      <form
        className="grid gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          void check();
        }}
      >
        <OptionList
          name={`${question.paper}-${question.step}`}
          labelledBy="question"
          options={question.options}
          languages={languagesOf(question.options)}
          chosen={chosen}
          onChoose={(position) => !sending && setChosen(position)}
          right={answer?.rightPosition}
        />
        <div role="status" className="empty:sr-only">
          {sending && <p className="text-muted">Checking…</p>}
          {failure && (failure === "missing" || failure === "locked" ? <p className="note">{messages[failure]}</p> : <Notice notice={failure === "finished" ? "server" : failure}>{messages[failure] ?? FAILED}</Notice>)}
        </div>
        {failure === "missing" && <Continue onNext={onNext}>{next}</Continue>}
        {!answer && failure !== "missing" && open && <CheckButtons ready={chosen !== null} missing="Choose an answer first." answered={false} onNext={onNext} />}
      </form>
      {answer && (
        <>
          <div ref={box} tabIndex={-1} role="group" aria-labelledby="result" className={`grid scroll-my-6 gap-3 rounded-2xl border-2 bg-soft px-4 py-4 sm:px-5 ${answer.right ? "border-spruce" : "border-control"}`}>
            <h3 id="result" className="font-display text-xl font-extrabold">
              {answer.right ? "Right" : "Not right"}
            </h3>
            <p>
              <LessonText>{answer.why}</LessonText>
            </p>
            <p className="text-muted">
              {answer.cleared ? "Right on two different days, so it leaves your list." : answer.right ? "Get it right on one more day, and it leaves your list." : "It stays on your list and comes back another day."}
            </p>
          </div>
          <Continue onNext={onNext}>{next}</Continue>
          <Report userId={userId} question={question} />
        </>
      )}
    </>
  );
}

function Report({ userId, question: { paper, step } }: { userId: string; question: DrillQuestion }) {
  const [api] = useState(() => createCourseApi(userId, paper));
  return <ReportProblem onReport={(note) => api.report(step, note)} />;
}

function End({ answers }: { answers: DrillAnswer[] }) {
  const right = answers.filter((answer) => answer.right).length;
  const cleared = answers.filter((answer) => answer.cleared).length;
  return (
    <section aria-labelledby="end" className="panel grid justify-items-start gap-4 p-6 sm:p-8">
      <h2 id="end" tabIndex={-1} className="text-3xl">
        {right} of {answers.length} right
      </h2>
      {cleared > 0 && <p className="text-lg">{mistakesText(cleared)} left your list for good.</p>}
      {cleared < answers.length && <p className="text-lg">{cleared ? "The others come" : "These questions come"} back another day. Each one leaves your list once you get it right on two different days.</p>}
      <Link href={LIST} prefetch={false} className="btn max-sm:w-full">
        Back to my weak spots
      </Link>
    </section>
  );
}
