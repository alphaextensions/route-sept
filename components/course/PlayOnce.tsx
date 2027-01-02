import { useEffect, useEffectEvent, useRef, useState } from "react";
import { questionLang, questionText, Script } from "./Script";
import { useVoice } from "./SpeakButton";
import { speaker, type Line } from "./speak-text";

/**
 * One recording that plays once, as in the exam, with its question asked after it. `played`: it played before a reload, so it doesn't play
 * again. `onPlay` is called at the press, `onGiveBack` when the sound failed and so wasn't heard, `onText` when its text is shown instead.
 */
export function usePlayOnce({ script, question: asked }: { script: Line[]; question: string }, { played, onPlay, onGiveBack, onText }: { played: boolean; onPlay: () => void; onGiveBack: () => void; onText?: () => void }) {
  const voice = useVoice();
  const [heard, setHeard] = useState(played);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reading, setReading] = useState(false);
  const question = useRef<HTMLHeadingElement>(null);
  const noVoice = voice === "no" && !heard;

  async function play() {
    if (playing || heard) return;
    setFailed(false);
    setPlaying(true);
    onPlay();
    const outcome = await speaker.speak(script);
    setPlaying(false);
    if (outcome === "failed") {
      onGiveBack();
      return setFailed(true);
    }
    // The learner has gone, or the time is up.
    if (outcome === "stopped") return;
    setHeard(true);
    // The focus moves once the question has been asked, or a screen reader would read it at the same time.
    if (questionLang(asked) && (await speaker.speak([{ text: asked }])) === "stopped") return;
    question.current?.focus();
  }
  useEffect(() => {
    if (reading) question.current?.focus();
  }, [reading]);
  const asText = noVoice || reading;
  const tellText = useEffectEvent(() => onText?.());
  useEffect(() => {
    if (asText) tellText();
  }, [asText]);

  const open = heard || asText;
  return { script, asked, question, heard, playing, failed, noVoice, reading, open, play, showText: () => setReading(true) };
}
type Playing = ReturnType<typeof usePlayOnce>;

/** The button, or the text on a device that can't play it. */
export function PlayOnce({ script, heard, playing, failed, noVoice, reading, play, showText }: Playing) {
  if (noVoice || reading) {
    return (
      <div className="grid gap-3">
        <p>{noVoice ? "This device has no French voice, so here is the text to read instead. The exam has no text." : "Here is the text, because the sound didn’t play. The exam has no text."}</p>
        <Script lines={script} />
      </div>
    );
  }
  return (
    <div className="grid gap-3">
      <div>
        <button type="button" onClick={() => void play()} aria-disabled={playing || heard} className="btn gap-2 aria-disabled:cursor-default aria-disabled:opacity-60 max-sm:w-full">
          <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="currentColor" aria-hidden="true">
            <path d="M8 5v14l11-7z" />
          </svg>
          Play the recording
        </button>
      </div>
      <p className="text-muted">{heard ? "It was played, and doesn’t play again." : playing ? "It plays once. The question comes after it." : "It plays once, so read the four answers first."}</p>
      <div role="status" className="empty:sr-only">
        {failed && <p>The sound didn’t play. Check the volume and try again, or go on with the text.</p>}
      </div>
      {failed && (
        <div>
          <button type="button" onClick={showText} className="link cursor-pointer">
            Show the text instead
          </button>
        </div>
      )}
    </div>
  );
}

/** The question, which shows only after the recording. */
export const AskedQuestion = ({ question, asked, open }: Playing) => (
  <h3 ref={question} id="question" tabIndex={-1} lang={open ? questionLang(asked) : undefined} className={`scroll-mt-6 font-display text-xl font-extrabold ${open ? "" : "text-muted"}`}>
    {open ? questionText(asked) : "Four possible answers. The question comes after the recording."}
  </h3>
);
