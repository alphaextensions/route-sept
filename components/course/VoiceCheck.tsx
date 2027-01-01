"use client";

import { useState, type ReactNode } from "react";
import type { Step } from "@/content/course/steps";
import { SpeakButton, useVoice } from "./SpeakButton";
import type { Outcome } from "./speak-text";

const SAMPLE = "Bonjour ! Si vous comprenez cette phrase, la voix fonctionne.";

/** In words that stay true from one version to the next: names of menus change. */
const STEPS: [device: string, how: ReactNode][] = [
  ["Windows", "Open Settings and search for “speech”. Under voices, add one and choose French."],
  ["Mac", "Open System Settings and search for “system voice”. Open the list of voices, choose French, and download one."],
  ["Android", "Open Settings and search for “text-to-speech”. In the settings of its engine, install the voice data for French."],
  ["iPhone or iPad", "Open Settings, then Accessibility, and look for the part where the device reads or speaks text aloud. Under Voices, choose French and download one."],
  ["Chromebook", "Open Settings and search for “text-to-speech”. Under its voices, choose French."],
];

/** The steps of a lesson that the device reads aloud. In speaking tasks it is what the examiner says. */
export const usesVoice = (steps: Step[]) =>
  steps.some((step) => step.type === "listen" || step.type === "dictation" || (step.type === "speak" && !!(step.questions ?? step.replies ?? step.interruptions)));

/**
 * Before a paper or lesson that is read aloud: whether this device can, how to add a voice, and a way to try it.
 * `without`: what happens without one. `always`: the test is there with a voice too.
 */
export function VoiceCheck({ without, always = false }: { without: string; always?: boolean }) {
  const voice = useVoice();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  if (voice === "unknown" || (voice === "yes" && !always && !outcome)) return null;
  const none = voice === "no";
  return (
    <section aria-labelledby="voice" className="note grid justify-items-start gap-3">
      <h2 id="voice" className="font-bold">
        {none ? "No French voice found on this device" : "Test the sound first"}
      </h2>
      <p>{none ? `${without} To hear it, add a French voice first: it is free and takes a few minutes.` : "This device has a French voice. Check that you hear it well before you start."}</p>
      {none && (
        <details className="w-full">
          <summary className="flex min-h-11 cursor-pointer items-center font-bold text-spruce underline underline-offset-4">How to add a French voice</summary>
          <dl className="grid gap-3 pt-2">
            {STEPS.map(([device, how]) => (
              <div key={device}>
                <dt className="font-bold">{device}</dt>
                <dd>{how}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3">
            Then close the browser completely, open it again and come back here. The names can differ a little on your device. If there is still no voice, try another browser: some bring
            a French voice of their own.
          </p>
        </details>
      )}
      <SpeakButton lines={[{ text: SAMPLE }]} className="btn-quiet max-sm:w-full" onDone={setOutcome}>
        Test the French voice
      </SpeakButton>
      <p role="status" className="empty:sr-only">
        {outcome === "failed" && (none ? "Still no French voice. If you have just added one, close the browser completely and open it again." : "The sound didn’t play. Check the volume and try again.")}
        {outcome === "ended" && "That was the French voice. If you heard nothing, check the volume."}
      </p>
    </section>
  );
}
