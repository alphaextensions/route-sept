import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import type { AttemptView } from "@/lib/attempts/types";
import { createAttemptSession, type SessionState } from "./attempt-session";
import { FinishScreen } from "./FinishScreen";
import { Notice } from "./Notice";
import { PlaceContext } from "./place";
import { QuestionScreen } from "./QuestionScreen";
import { memoryStorage } from "./test-storage";

const view = (paper: "L" | "R"): AttemptView => ({
  status: "running",
  id: "t1",
  paper,
  setKind: "level",
  deadlineAt: "2026-03-01T10:09:12.000Z",
  serverNow: "2026-03-01T10:00:00.000Z",
  currentIndex: 0,
  questions: [
    { id: "x1", audio: "", text: paper === "R" ? "OBJET TROUVÉ\nTrois clés" : null, question: "Que faire ?", options: ["a", "b", "c", "d"], heard: false, position: null, rev: 0 },
  ],
});
const place = {
  home: "/start/reading",
  stillRunning: "Reading is still running",
  lastButton: "Finish reading",
  done: "Saving your answers…",
  ready: { text: "Reading is done.", link: "Go on" },
  after: (id: string, timeUp: boolean) => `/start?${id}-${timeUp}`,
};

function question(paper: "L" | "R") {
  const attempt = view(paper);
  const never = () => Promise.reject(new Error("Not called"));
  const session = createAttemptSession({
    view: attempt,
    storage: memoryStorage(),
    api: { save: never, heard: never, finish: never },
    now: () => Date.parse(attempt.serverNow),
  });
  return renderToStaticMarkup(
    <PlaceContext value={place}>
      <QuestionScreen view={attempt} state={session.getState()} session={session} address={() => ""} />
    </PlaceContext>,
  );
}

test("a reading question shows its text, then the question and its options, with no player", () => {
  const html = question("R");
  expect(html).toMatch(/lang="fr"[^>]*>OBJET TROUVÉ\nTrois clés<.*Que faire \?.*type="radio".*Finish reading/);
  expect(html).not.toMatch(/<audio|Played\./);
});

test("a listening question still shows only its player at first", () => {
  expect(question("L")).toContain("<audio");
  expect(question("L")).not.toMatch(/Que faire|type="radio"/);
});

test("the notices and the last screen lead back to where the test lives", () => {
  const state: SessionState = { index: 0, answers: {}, heard: {}, transcripts: {}, notice: null, finishing: "done", finished: false };
  const html = (children: React.ReactNode) => renderToStaticMarkup(<PlaceContext value={place}>{children}</PlaceContext>);
  expect(html(<Notice notice="other-account" />)).toMatch(/next=%2Fstart%2Freading".*href="\/start\/reading"/);
  expect(html(<Notice notice="missing" />)).toContain('href="/start/reading"');
  expect(html(<FinishScreen state={state} result="/start" onRetry={() => {}} />)).toContain("Saving your answers…");
  expect(html(<FinishScreen state={{ ...state, finished: true }} result="/start" onRetry={() => {}} />)).toMatch(
    /Reading is done\. <a href="\/start"[^>]*>Go on</,
  );
});
