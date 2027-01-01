import { createContext } from "react";

/** Where a running test lives on the site, and what it says there. */
export type Place = {
  /** The test's own page. Signing in and starting again lead back to it. */
  home: string;
  /** The heading for a learner who left and came back. */
  stillRunning: string;
  /** The button on the last question. */
  lastButton: string;
  /** Shown while the server closes the test. */
  done: string;
  /** Shown once it is closed, with a link in case the page doesn't move on by itself. */
  ready: { text: string; link: string };
  /** The address to go to once the test is closed. */
  after: (id: string, timeUp: boolean) => string;
  /** For a visitor without an account: nothing outlives the page, and the result is shown on it instead of at `after`. */
  visitor?: { onFinished: (timeUp: boolean) => void };
};

/** The short listening test, unless a page says otherwise. */
export const shortTest: Place = {
  home: "/practice/listening",
  stillRunning: "Your listening test is still running",
  lastButton: "See my result",
  done: "Working out your result…",
  ready: { text: "Your result is ready.", link: "See your result" },
  after: (id, timeUp) => `/results/${id}${timeUp ? "?time=up" : ""}`,
};
export const PlaceContext = createContext(shortTest);
